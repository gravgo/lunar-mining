// 登陆月球 v2.0 · 飞船物理（2D 轻量）：重力、主推进、RCS 侧喷、姿态稳控、燃料、触地采样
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
    this.angle = 0;
    this.fuelMax = typeof opts.fuelMax === "number" ? opts.fuelMax : p.fuelMax;
    this.fuel = typeof opts.fuel === "number" ? opts.fuel : this.fuelMax;
    this.time = 0;
    this.flags = { thrusting: false, rcsLeft: false, rcsRight: false, steadying: false, autoSteady: false, burst: false, noFuel: false };
  };

  Physics.prototype._spend = function (amount) {
    if (this.fuel <= 0) return false;
    this.fuel = Math.max(0, this.fuel - amount);
    return true;
  };

  // 主步进：cmd 为当前操控指令（push/left/right/steady/null），mods 预留增益状态
  Physics.prototype.step = function (dt, cmd, mods) {
    mods = mods || {};
    var p = this.params;
    var ax = 0, ay = p.gravity;
    var f = this.flags;
    f.thrusting = f.rcsLeft = f.rcsRight = f.steadying = f.autoSteady = f.burst = f.noFuel = false;

    var hasFuel = this.fuel > 0;

    if (cmd === "push") {
      if (hasFuel) {
        f.thrusting = true;
        ax += p.thrust * Math.sin(this.angle);
        ay -= p.thrust * Math.cos(this.angle);
        this._spend(p.fuelPushPerSec * dt);
      } else f.noFuel = true;
    } else if (cmd === "left") {
      if (hasFuel) {
        f.rcsLeft = true;
        this.angle = Math.max(-p.maxAngle, this.angle - p.rotateSpeed * dt);
        ax -= p.rcsAccel;
        this._spend(p.fuelRcsPerSec * dt);
      } else f.noFuel = true;
    } else if (cmd === "right") {
      if (hasFuel) {
        f.rcsRight = true;
        this.angle = Math.min(p.maxAngle, this.angle + p.rotateSpeed * dt);
        ax += p.rcsAccel;
        this._spend(p.fuelRcsPerSec * dt);
      } else f.noFuel = true;
    } else if (cmd === "steady") {
      if (hasFuel) {
        f.steadying = true;
        this.angle *= Math.exp(-p.steadyDamp * dt);
        this.vx *= Math.exp(-p.steadyVxDamp * dt);
        this._spend(p.fuelSteadyPerSec * dt);
      } else f.noFuel = true;
    }

    // 预留：自动稳姿 / 爆发反推（养成版当前玩法未启用）
    if (mods.autoSteady) {
      f.autoSteady = true;
      this.angle *= Math.exp(-p.steadyDamp * dt);
      this.vx *= Math.exp(-p.steadyVxDamp * dt);
    }
    if (mods.burst && this.vy > -40) {
      f.burst = true;
      ay -= (mods.burstAccel || 900);
    }

    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.time += dt;

    // 边界软墙（左右）
    if (this.x < 28) { this.x = 28; if (this.vx < 0) this.vx = 0; }
    if (this.x > this.cfg.world.width - 28) { this.x = this.cfg.world.width - 28; if (this.vx > 0) this.vx = 0; }
    // 顶部软墙：连续主推时不让飞船飞出画面顶部
    if (this.y < 180) { this.y = 180; if (this.vy < 0) this.vy = 0; }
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

  // 高度/速度/倾角状态灯（阈值取本局生效参数：起落架升级会放宽）
  Physics.prototype.telemetry = function (terrain) {
    var p = this.params;
    var vAbs = Math.abs(this.vy), vxAbs = Math.abs(this.vx), angDeg = Math.abs(this.angle) * 180 / Math.PI;
    var okV = vAbs <= p.safeMaxVy, okVx = vxAbs <= p.safeMaxVx, okA = angDeg <= p.safeMaxAngleDeg;
    var level = (okV && okVx && okA) ? "green" : ((vAbs > p.safeMaxVy * 1.8 || vxAbs > p.safeMaxVx * 1.8 || angDeg > p.safeMaxAngleDeg * 2) ? "red" : "yellow");
    return {
      height: terrain ? Math.max(0, this.heightAboveGround(terrain)) : 0,
      vy: this.vy, vx: this.vx, angleDeg: this.angle * 180 / Math.PI,
      fuel: this.fuel, fuelMax: this.fuelMax,
      okV: okV, okVx: okVx, okA: okA, level: level,
      safeMaxVy: p.safeMaxVy, safeMaxVx: p.safeMaxVx, safeMaxAngleDeg: p.safeMaxAngleDeg
    };
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Physics = Physics;
})(typeof window !== "undefined" ? window : globalThis);