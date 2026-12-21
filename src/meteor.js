// 登陆月球 v2.4.6 · 空中陨石（按飞船等级 Lv.1~9 九档加压：越高级越密 / 越快 / 越大 / 同屏越多，撞击一击坠毁）
// 纯逻辑模块（无 DOM）：预警 → 斜向下落 + 自转 → 圆-圆碰撞；公平性保证（不砸死玩家、不连封着陆区）
(function (root) {
  "use strict";

  var W = 1080, H = 1920;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function MeteorField(cfg, zone, seed, zoneId, shipTier) {
    this.cfg = cfg || {};
    this.meteorsCfg = this.cfg.meteors || {};
    this.zone = zone || {};
    if (!zoneId) {
      var zs = this.cfg.zones || {};
      for (var k in zs) { if (zs[k] === zone) { zoneId = k; break; } }
    }
    this.zoneId = zoneId || "calm";
    var zmap = this.meteorsCfg.zones || {};
    var fallback = zmap[this.zoneId] || zmap.calm || {
      intervalMin: 8.5, intervalMax: 11.0, vyMin: 150, vyMax: 210, vxRatio: 0.25,
      radiusMin: 24, radiusMax: 34, maxAlive: 1, doubleChance: 0, firstDelay: 2.4
    };
    // v2.4.6：难度以躲避陨石为主——按飞船等级（1~9）取 meteors.byTier 九档参数；
    // 未传等级（旧调用 / 单测）或未配置 byTier 时回退到 meteors.zones[zoneId]
    var byTier = this.meteorsCfg.byTier;
    var hasTier = shipTier != null && isFinite(shipTier) && byTier && byTier.length;
    var t = hasTier ? Math.max(1, Math.min(byTier.length, Math.floor(shipTier))) : 0;
    this.tier = t || null;
    this.params = (t && byTier[t - 1]) ? byTier[t - 1] : fallback;
    this.seed = (((seed != null ? seed : (this.zone.seed || 1)) >>> 0) ^ 0x0e7e0a11) >>> 0;
    this.terrain = null;
    this.reset();
  }

  MeteorField.prototype.reset = function () {
    this.rng = root.Lunar.mulberry32(this.seed);
    this.time = 0;
    this.timer = this.params.firstDelay != null ? this.params.firstDelay : 2.0;
    this.secondIn = -1;
    this.lastSide = 0;
    this.meteors = [];
    this.impacts = [];
    this.dodged = 0;
    this.nearMiss = 0;
    this.nextId = 1;
    this._safeCrossStreak = 0;
    this._lastSafeCross = -99;
    this.active = true;
  };

  MeteorField.prototype.enabled = function () {
    var m = this.meteorsCfg;
    return !!(m && m.enabled !== false && (this.cfg.zones && this.cfg.zones[this.zoneId]));
  };

  MeteorField.prototype._makePoly = function (r) {
    var n = 9, arr = [];
    for (var i = 0; i < n; i++) {
      arr.push({ a: (i / n) * Math.PI * 2 + (this.rng() - 0.5) * 0.32, rad: r * (0.76 + this.rng() * 0.36) });
    }
    return arr;
  };

  // 尝试生成一颗陨石（预警阶段）；返回气象对象或 null（公平性重掷失败）
  MeteorField.prototype._trySpawn = function (ship, terrain, opts) {
    opts = opts || {};
    var p = this.params, mc = this.meteorsCfg;
    if (this.meteors.length >= (p.maxAlive || 1)) return null;
    var r = p.radiusMin + this.rng() * (p.radiusMax - p.radiusMin);
    var vy = p.vyMin + this.rng() * (p.vyMax - p.vyMin);
    var vx = vy * (p.vxRatio || 0.25) * (opts.side === -1 ? -1 : (opts.side === 1 ? 1 : (this.rng() < 0.5 ? -1 : 1)));
    var warn = mc.warnTime != null ? mc.warnTime : 0.8;
    var shipX = (ship && isFinite(ship.x)) ? ship.x : W / 2;
    var shipY = (ship && isFinite(ship.y)) ? ship.y : 900;
    var shipVx = (ship && isFinite(ship.vx)) ? ship.vx : 0;
    var tArr = Math.max(0.2, (shipY + r) / vy);
    var predX = shipX + shipVx * tArr;
    var fairness = mc.fairnessGap != null ? mc.fairnessGap : 110;
    var sx = null, landX = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      var cand;
      if (opts.side === -1) cand = 70 + this.rng() * (W * 0.4);
      else if (opts.side === 1) cand = W - 70 - this.rng() * (W * 0.4);
      else cand = 80 + this.rng() * (W - 160);
      var lx = cand + vx * tArr;
      if (Math.abs(lx - predX) < fairness) continue;
      sx = cand; landX = lx;
      break;
    }
    if (sx === null) return null;
    // 与同屏已存在陨石的落点保持间距
    for (var j = 0; j < this.meteors.length; j++) {
      var o = this.meteors[j];
      var oT = o.state === "falling" ? Math.max(0, (shipY - o.y) / o.vy) : (o.warnLeft + (shipY + o.r) / o.vy);
      var oLx = (o.state === "falling" ? o.x : o.startX) + o.vx * oT;
      if (Math.abs(oLx - landX) < 70) return null;
    }
    // 着陆区封堵规则：穿过着陆区的陨石不能连续封死；高级矿区最多连 2 颗且间隔 ≥0.8s
    if (terrain && terrain.safe) {
      var tg = terrain.groundY ? terrain.groundY(sx) : 1700;
      var gT = Math.max(0.01, (tg + r) / vy);
      var gx = sx + vx * gT;
      var padL = terrain.safe.center - terrain.safe.width / 2 - r;
      var padR = terrain.safe.center + terrain.safe.width / 2 + r;
      if (gx >= padL && gx <= padR) {
        var limit = (p.doubleChance || 0) > 0 ? 2 : 1;
        var gapNeed = this._safeCrossStreak >= 1 ? 0.8 : 1.2;
        if (!(this._safeCrossStreak < limit && (this.time - this._lastSafeCross) >= gapNeed)) return null;
        this._safeCrossStreak += 1;
        this._lastSafeCross = this.time;
      }
    }
    var m = {
      id: this.nextId++,
      state: "warning",
      warnLeft: warn, warnMax: warn,
      startX: sx, x: sx, y: -r,
      r: r, vy: vy, vx: vx,
      rot: this.rng() * Math.PI * 2,
      rotSpeed: (this.rng() < 0.5 ? -1 : 1) * (1.2 + this.rng() * 2.4),
      age: 0, minDist: 1e9, nearMissed: false,
      poly: this._makePoly(r),
      side: vx < 0 ? 1 : -1
    };
    this.meteors.push(m);
    if (sx < W / 2) this.lastSide = -1; else this.lastSide = 1;
    return m;
  };

  // 每帧步进：返回 { spawned:[], landed:[], dodged:0, nearMiss:0, hit:null }
  MeteorField.prototype.step = function (dt, ship, terrain) {
    var res = { spawned: [], landed: [], dodged: 0, nearMiss: 0, hit: null };
    if (!this.enabled() || !this.active) return res;
    if (!(dt > 0)) return res;
    terrain = terrain || this.terrain || null;
    this.time += dt;

    // 刷新重生与计时
    if (!this.secondIn || this.secondIn < 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        var sp = this._trySpawn(ship, terrain, {});
        if (sp) {
          res.spawned.push(this._spawnInfo(sp));
          var p = this.params;
          this.timer = p.intervalMin + this.rng() * (p.intervalMax - p.intervalMin);
          if ((p.doubleChance || 0) > 0 && this.rng() < p.doubleChance) {
            this.secondIn = 0.25 + this.rng() * 0.25;
          }
        } else {
          this.timer = 0.5;
        }
      }
    } else {
      this.secondIn -= dt;
      if (this.secondIn <= 0) {
        var sp2 = this._trySpawn(ship, terrain, { side: this.lastSide === -1 ? 1 : -1 });
        if (sp2) {
          res.spawned.push(this._spawnInfo(sp2));
          this.secondIn = -1;
        } else {
          this.secondIn = 0.5;
        }
      }
    }

    var hitR = this.meteorsCfg.hitRadius != null ? this.meteorsCfg.hitRadius : 26;
    var hitScale = this.meteorsCfg.hitScale != null ? this.meteorsCfg.hitScale : 0.8;
    var nearGap = this.meteorsCfg.nearMiss != null ? this.meteorsCfg.nearMiss : 26;

    for (var i = this.meteors.length - 1; i >= 0; i--) {
      var m = this.meteors[i];
      if (m.state === "warning") {
        m.warnLeft -= dt;
        if (m.warnLeft <= 0) {
          m.state = "falling";
          m.warnLeft = 0;
          m.x = m.startX;
          m.y = -m.r;
        }
        continue;
      }
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.rot += m.rotSpeed * dt;
      if (m.x < -m.r * 3 || m.x > W + m.r * 3) {
        // 横向飞出画面
        this.meteors.splice(i, 1);
        this._countDodge(m, res);
        continue;
      }
      var groundY = terrain && terrain.groundY ? terrain.groundY(m.x) : H + m.r;
      if (m.y - m.r > H + 40) {
        this.meteors.splice(i, 1);
        this._countDodge(m, res);
        continue;
      }
      if (m.y + m.r * 0.6 >= groundY) {
        var imp = { id: m.id, x: m.x, y: groundY, r: m.r, rot: m.rot };
        this.meteors.splice(i, 1);
        res.landed.push(imp);
        this.impacts.push(imp);
        if (this.impacts.length > 12) this.impacts.shift();
        this._countDodge(m, res);
        continue;
      }
      if (ship && isFinite(ship.x) && isFinite(ship.y)) {
        var dx = m.x - ship.x, dy = m.y - ship.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < m.minDist) m.minDist = d;
        var hitDist = hitR + m.r * hitScale;
        if (d <= hitDist) {
          this.meteors.splice(i, 1);
          res.hit = {
            id: m.id, x: m.x, y: m.y, r: m.r, rot: m.rot,
            groundY: terrain && terrain.groundY ? terrain.groundY(m.x) : groundY
          };
          return res;
        }
        if (!m.nearMissed && d <= hitDist + nearGap) {
          m.nearMissed = true;
        }
      }
    }
    return res;
  };

  MeteorField.prototype._spawnInfo = function (m) {
    return { id: m.id, x: m.startX, startX: m.startX, r: m.r, vy: m.vy, vx: m.vx, warnLeft: m.warnMax, warnMax: m.warnMax };
  };

  MeteorField.prototype._countDodge = function (m, res) {
    this.dodged += 1;
    res.dodged += 1;
    var near = !!m.nearMissed;
    if (near) { this.nearMiss += 1; res.nearMiss += 1; }
    res.dodgedEvents = res.dodgedEvents || [];
    res.dodgedEvents.push({ id: m.id, nearMiss: near });
  };

  // 屏幕上的预警列表
  MeteorField.prototype.warnings = function () {
    var arr = [];
    for (var i = 0; i < this.meteors.length; i++) {
      var m = this.meteors[i];
      if (m.state === "warning") arr.push({ id: m.id, x: m.startX, r: m.r, warnLeft: m.warnLeft, warnMax: m.warnMax, vx: m.vx });
    }
    return arr;
  };

  // 空中正在下落的陨石列表
  MeteorField.prototype.list = function () {
    var arr = [];
    for (var i = 0; i < this.meteors.length; i++) {
      var m = this.meteors[i];
      if (m.state === "falling") arr.push(m);
    }
    return arr;
  };

  // 清空所有在屏陨石（重开 / 回船坞）
  MeteorField.prototype.clear = function () {
    this.meteors = [];
    this.impacts = [];
    this.timer = this.params.firstDelay != null ? this.params.firstDelay : 2.0;
    this.secondIn = -1;
    this._safeCrossStreak = 0;
    this._lastSafeCross = -99;
  };

  MeteorField.WIDTH = W;
  MeteorField.HEIGHT = H;

  root.Lunar = root.Lunar || {};
  root.Lunar.MeteorField = MeteorField;
})(typeof window !== "undefined" ? window : globalThis);