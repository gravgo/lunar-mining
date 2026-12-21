// 登陆月球 v2.1 · 飞船物理（2D 轻量）：重力、主推进（竖直向上）、左右平移喷口、稳定器自动阻尼、燃料、触地采样
// 飞船姿态恒为垂直（无旋转操控，tilt 仅作视觉倾斜）；输入为并行双通道 { thrust: bool, strafe: -1|0|1 }
// 支持按「飞船部件等级 + 矿区」注入本局参数（configure），默认使用 cfg.physics
(function (root) {
  "use strict";

  function Physics(cfg) {
    this.cfg = cfg;
    this.p = cfg.physics;
    this.params = Object.assign({}, cfg.physics);
    this.reset();
  }

  // 本局生效参数（配置默认值 + 部件加成 + 矿区重力等）
  Physics.prototype.configure = function (overrides) {
    this.params = Object.assign({}, this.p, overrides || {});
    return this.params;
  };

  Physics.prototype.reset = function (opts) {
    opts = opts || {};
    var p = this.params;
    this.x = typeof opts.x === "number" ? opts.x : p.startX;
    this.y = typeof opts.y === "number" ? opts.y : 190;
    this.vx = typeof opts.vx === "number" ? opts.vx : 0;
    this.vy = typeof opts.vy === "number" ? opts.vy : 0;
    this.angle = 0; // 物理姿态恒定垂直
    this.tilt = 0;  // 视觉倾斜（仅渲染，不影响物理与判定）
    this.fuelMax = typeof opts.fuelMax === "number" ? opts.fuelMax : p.fuelMax;
    this.fuel = typeof opts.fuel === "number" ? opts.fuel : this.fuelMax;
    this.time = 0;
    this.flags = { thrusting: false, strafeLeft: false, strafeRight: false, damping: false, autoSteady: false, burst: false, noFuel: false, thrustLevel: 2 };
  };

  Physics.prototype._spend = function (amount) {
    if (this.fuel <= 0) return false;
    this.fuel = Math.max(0, this.fuel - amount);
    return true;
  };

  // 输入规范化：非法输入按「无操作」处理
  // thrustLevel：0 关 / 1 脉冲档（小推力）/ 2 满推档；缺省按满推兼容旧调用
  Physics.prototype._normInput = function (input) {
    var inp = (input && typeof input === "object") ? input : {};
    var strafe = (inp.strafe === -1 || inp.strafe === 1) ? inp.strafe : 0;
    var level = inp.thrustLevel === 1 ? 1 : 2;
    return { thrust: !!inp.thrust, strafe: strafe, thrustLevel: level };
  };

  // 主步进：input = { thrust, strafe }；thrust 与 strafe 可同时生效；mods 预留增益状态
  Physics.prototype.step = function (dt, input, mods) {
    mods = mods || {};
    var p = this.params, inp = this._normInput(input);
    var ax = 0, ay = p.gravity;
    var f = this.flags;
    f.thrusting = f.strafeLeft = f.strafeRight = f.damping = f.autoSteady = f.burst = f.noFuel = false;

    var hasFuel = this.fuel > 0;
    // v2.4 近月精控：步进时可注入推力/侧推缩放（<1 更柔和）与额外阻尼
    var thrustScale = mods.thrustScale != null ? mods.thrustScale : 1;
    var strafeScale = mods.strafeScale != null ? mods.strafeScale : 1;
    var damping = (p.strafeDamp || 0) + (mods.dampAdd || 0);

    // 主推进：竖直向上（主推不改变横向速度）
    if (inp.thrust) {
      if (hasFuel) {
        f.thrusting = true;
        // v3.0 P0 节流两档：脉冲档（thrustLevel=1）推力与油耗按比例缩放；满推档 100%
        var thrRatio = inp.thrustLevel === 1 ? (p.pulseThrustRatio != null ? p.pulseThrustRatio : 0.5) : 1;
        f.thrustLevel = inp.thrustLevel;
        ay -= p.thrust * thrRatio * thrustScale;
        this._spend(p.fuelPushPerSec * thrRatio * dt);
      } else {
        f.noFuel = true;
      }
    }

    // 左右平移：水平方向加速；松开后由稳定器被动阻尼自动刹停（不耗油）
    if (inp.strafe !== 0) {
      if (hasFuel) {
        if (inp.strafe < 0) f.strafeLeft = true; else f.strafeRight = true;
        ax += inp.strafe * p.strafeAccel * strafeScale;
        this._spend(p.fuelStrafePerSec * dt);
      } else {
        f.noFuel = true;
      }
    } else if (damping > 0 && Math.abs(this.vx) > 0.5) {
      f.damping = true;
    }

    // 预留：自动稳姿 / 爆发反推（养成版当前玩法未启用）
    if (mods.autoSteady) {
      f.autoSteady = true;
      this.vx *= Math.exp(-damping * dt);
    }
    if (mods.burst && this.vy > -40) {
      f.burst = true;
      ay -= (mods.burstAccel || 900);
    }

    this.vx += ax * dt;
    this.vy += ay * dt;
    if (inp.strafe === 0 && damping > 0) this.vx *= Math.exp(-damping * dt);
    if (Math.abs(this.vx) < 0.3 && inp.strafe === 0) this.vx = 0;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.time += dt;

    // 边界软墙（左右）
    if (this.x < 28) { this.x = 28; if (this.vx < 0) this.vx = 0; }
    if (this.x > this.cfg.world.width - 28) { this.x = this.cfg.world.width - 28; if (this.vx > 0) this.vx = 0; }
    // 顶部软墙：连续主推时不让飞船飞出画面顶部。
    // v2.4.5：飞行飞船视觉放大 2× 后船顶到 p.y-172，软墙从 180 提高到 414 → 船顶最高到 y=242，
    // 始终露在「顶部栏(0..156) + 操控横幅/任务简报条(158..234)」下方，不会被 HUD 盖住。
    // v3.0.1：飞船从 Lv.2 起每级加高 30%，软墙随等级抬高（由 game._prepareRound 经 params.topWall 注入：Lv.1=414 → Lv.9=932.4），
    // 保证任何等级的船顶墨线最高都停在 y=242；未经 configure 注入时保持旧值 414。
    var topWall = (p.topWall != null && isFinite(p.topWall)) ? p.topWall : 414;
    if (this.y < topWall) { this.y = topWall; if (this.vy < 0) this.vy = 0; }

    // 视觉倾斜：平移时轻微侧倾用于反馈，物理姿态始终为 0
    var tiltTarget = (inp.strafe !== 0 && hasFuel) ? inp.strafe * (p.visualTilt != null ? p.visualTilt : 0.09) : 0;
    this.tilt += (tiltTarget - this.tilt) * Math.min(1, dt * 10);
    this.angle = 0;
    return f;
  };

  // 飞船底部三个触地点（世界坐标）
  Physics.prototype.contactPoints = function () {
    var p = this.params, hw = p.footHalfWidth, hh = p.shipHalfHeight;
    var c = Math.cos(this.angle), s = Math.sin(this.angle);
    var locals = [[-hw, hh], [0, hh], [hw, hh]];
    var out = [];
    for (var i = 0; i < 3; i++) {
      var lx = locals[i][0], ly = locals[i][1];
      out.push({ x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c });
    }
    return out;
  };

  // 检测触地：返回 {hit, penetration, groundY} 或 null
  Physics.prototype.checkCollision = function (terrain) {
    var pts = this.contactPoints();
    var maxPen = -Infinity, maxY = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var g = terrain.groundY(pts[i].x);
      var pen = pts[i].y - g;
      if (pen > maxPen) maxPen = pen;
      if (g > maxY) maxY = g;
    }
    if (maxPen >= 0) return { hit: true, penetration: maxPen, groundY: maxY, points: pts };
    return null;
  };

  Physics.prototype.heightAboveGround = function (terrain) {
    var pts = this.contactPoints();
    var h = Infinity;
    for (var i = 0; i < pts.length; i++) h = Math.min(h, terrain.groundY(pts[i].x) - pts[i].y);
    return h;
  };

  // 高度 / 速度 / 落点偏差 / 状态灯（阈值取本局生效参数：起落架升级会放宽）
  Physics.prototype.telemetry = function (terrain) {
    var p = this.params;
    var vAbs = Math.abs(this.vy), vxAbs = Math.abs(this.vx);
    var okV = vAbs <= p.safeMaxVy, okVx = vxAbs <= p.safeMaxVx;
    var offset = 0, half = 0, okPos = true;
    if (terrain && terrain.safe) {
      offset = this.x - terrain.safe.center;
      half = terrain.safe.width / 2;
      okPos = Math.abs(offset) <= half;
    }
    var danger = (vAbs > p.safeMaxVy * 1.8) || (vxAbs > p.safeMaxVx * 1.8);
    var level = (okV && okVx && okPos) ? "green" : (danger ? "red" : "yellow");
    return {
      height: terrain ? Math.max(0, this.heightAboveGround(terrain)) : 0,
      vy: this.vy, vx: this.vx,
      fuel: this.fuel, fuelMax: this.fuelMax,
      okV: okV, okVx: okVx, okPos: okPos,
      offset: offset, safeHalf: half,
      level: level,
      safeMaxVy: p.safeMaxVy, safeMaxVx: p.safeMaxVx
    };
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Physics = Physics;
})(typeof window !== "undefined" ? window : globalThis);