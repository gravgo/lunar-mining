// 登陆月球 v2.3 五项新功能版 · 游戏状态机：船坞 HANGAR / 矿区选择 MAP / 倒计时 / 着陆采矿 FLYING / 结算 RESULT
// 玩法：玩家手动操控飞船（左右平移 + 主推进减速）落进绿色着陆区；飞船自动保持垂直；飞行中需躲避空中陨石（撞击一击坠毁）
// 成功按星级与矿区产出矿石、月核零件，失败扣维修费；R「重开本次着陆」作废本局：不扣维修费、不计成绩、不加着陆次数
// v2.2：_finish() 抽签写入 result.fun（金句 / 标签 / 追加句 / 肉疼行 / 连击），失败文案按次交替「自嘲搞笑 / 温柔安慰」
// v2.3：陨石（meteorField）按矿区等级加压；result 增 hitBy / dodged / nearMiss / shipTier；被陨石击中用 failMeteor 文案池
(function (root) {
  "use strict";

  function Game(cfg, progress) {
    this.cfg = cfg;
    this.progress = progress || null;
    this.phases = Object.freeze({ HANGAR: "HANGAR", MAP: "MAP", COUNTDOWN: "COUNTDOWN", FLYING: "FLYING", RESULT: "RESULT" });
    this.zoneId = (progress && progress.state && progress.state.lastZone) || cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]);
    if (!cfg.zones || !cfg.zones[this.zoneId]) this.zoneId = cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]);
    this.phase = this.phases.HANGAR;
    this.round = 0;
    this.accum = 0;
    this.input = { thrust: false, strafe: 0 };
    this.onEvent = null;
    this.events = [];
    this.physics = new root.Lunar.Physics(cfg);
    this.terrain = null;
    this.result = null;
    this.elapsed = 0;
    this.countdownTotal = 3;
    this.countdownRemaining = 3;
    this.autoReturnDelay = 0; // 预留：自动返回船坞时长（当前由界面按钮触发）
    // v2.2 解压反馈：会话内计数（不写存档）
    this.failCount = 0;      // 失败次数（含超时）：奇数抽「自嘲搞笑」、偶数抽「温柔安慰」
    this.successStreak = 0;  // 连续成功次数：失败 / R 重开清零，3 的倍数触发连击彩蛋
    this._lastPick = {};     // 每个文案池上一次抽到的句子（避免连续重复）
    this.meteorField = null; // v2.3：本局陨石场（每局按地形种子重建）
  }

  Game.prototype._resetInput = function () {
    this.input = { thrust: false, strafe: 0 };
  };

  Game.prototype._emit = function (type, data) {
    var ev = { type: type, data: data || {} };
    this.events.push(ev);
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
    if (typeof this.onEvent === "function") this.onEvent(ev);
  };

  Game.prototype.drainEvents = function () {
    var out = this.events.slice();
    this.events.length = 0;
    return out;
  };

  Game.prototype.zone = function () {
    return (this.cfg.zones && this.cfg.zones[this.zoneId]) || null;
  };

  Game.prototype.isRunning = function () {
    return this.phase === this.phases.COUNTDOWN || this.phase === this.phases.FLYING;
  };

  Game.prototype.selectZone = function (id) {
    if (this.isRunning()) return { ok: false, code: "already_running" };
    if (!this.cfg.zones || !this.cfg.zones[id]) return { ok: false, code: "unknown_zone" };
    if (this.progress && !this.progress.isUnlocked(id)) return { ok: false, code: "locked" };
    this.zoneId = id;
    if (this.progress) this.progress.selectZone(id);
    this._emit("zone_select", { zoneId: id, name: this.cfg.zones[id].name });
    return { ok: true, zoneId: id };
  };

  Game.prototype.goHangar = function () {
    if (this.isRunning()) return { ok: false, code: "already_running" };
    this.phase = this.phases.HANGAR;
    this._resetInput();
    this._emit("screen", { screen: "hangar" });
    return { ok: true };
  };

  Game.prototype.goMap = function () {
    if (this.isRunning()) return { ok: false, code: "already_running" };
    this.phase = this.phases.MAP;
    this._resetInput();
    this._emit("screen", { screen: "map" });
    return { ok: true };
  };

  // 准备一局：生成该矿区地形 + 按部件等级与矿区重力配置本局物理参数
  Game.prototype._prepareRound = function (seed) {
    var cfg = this.cfg, zone = this.zone();
    var terrain = new root.Lunar.Terrain(cfg, this.zoneId, seed);
    this.terrain = terrain;
    var rng = root.Lunar.mulberry32((terrain.seed ^ 0x9e3779b9) >>> 0);
    var stats = this.progress ? this.progress.shipStats() : {};
    var params = Object.assign({}, cfg.physics, stats, {
      gravity: zone.gravity != null ? zone.gravity : cfg.physics.gravity
    });
    this.physics.configure(params);
    var startVxRange = zone.startVxRange != null ? zone.startVxRange : cfg.physics.startVxRange;
    var startVx = (rng() * 2 - 1) * startVxRange;
    var startX = cfg.physics.startX + (rng() * 2 - 1) * 150;
    this.physics.reset({
      x: startX,
      y: zone.startY != null ? zone.startY : 250,
      vx: startVx,
      fuelMax: params.fuelMax
    });
    this.elapsed = 0;
    this._resetInput();
    this.result = null;
    // v2.3：空中陨石场（每局按地形种子重建，R 重开换种子 → 换陨石序列）
    if (root.Lunar.MeteorField && cfg.meteors && cfg.meteors.enabled !== false) {
      this.meteorField = new root.Lunar.MeteorField(cfg, zone, terrain.seed, this.zoneId);
      this.meteorField.terrain = terrain;
    } else {
      this.meteorField = null;
    }
  };

  Game.prototype._beginCountdown = function (seed, restart) {
    var zone = this.zone();
    this._prepareRound(seed);
    this.round += 1;
    this.phase = this.phases.COUNTDOWN;
    this.countdownTotal = 3;
    this.countdownRemaining = 3;
    var data = { round: this.round, seed: this.terrain.seed, zoneId: this.zoneId, zoneName: zone.name };
    if (restart) data.restart = true;
    this._emit("round_start", data);
    return { ok: true, round: this.round, seed: this.terrain.seed, restart: !!restart };
  };

  Game.prototype.startRound = function (seed) {
    if (this.isRunning()) return { ok: false, code: "already_running" };
    var zone = this.zone();
    if (!zone) return { ok: false, code: "no_zone" };
    if (this.progress && !this.progress.isUnlocked(this.zoneId)) return { ok: false, code: "locked" };
    return this._beginCountdown(seed, false);
  };

  // R「重开本次着陆」：倒计时 / 着陆中可用；立即作废本局（不扣维修费、不计成绩、不加着陆次数），同矿区换新地形重开
  Game.prototype.restartRound = function (seed) {
    if (!this.isRunning()) return { ok: false, code: "not_running" };
    var zone = this.zone();
    if (!zone) return { ok: false, code: "no_zone" };
    this.successStreak = 0; // R 重开清零连胜（不算失败，failCount 不变）
    return this._beginCountdown(seed, true);
  };

  Game.prototype.canAcceptInput = function () { return this.phase === this.phases.FLYING; };

  // ---------- v2.2 解压反馈：文案抽签（确定性 + 同池不连续重复） ----------
  // idx = (round * 7 + seed + salt) % pool.length；抽中与上次同池相同的句子则顺延一位
  Game.prototype._pickCopy = function (poolName, salt) {
    var fb = this.cfg.feedback || {};
    var pool = (fb.copy && fb.copy[poolName]) || [];
    if (!pool.length) return "";
    var seed = (this.terrain && this.terrain.seed) || 0;
    var n = pool.length;
    var idx = ((this.round * 7 + seed + (salt || 0)) % n + n) % n;
    if (this._lastPick[poolName] === pool[idx]) idx = (idx + 1) % n;
    this._lastPick[poolName] = pool[idx];
    return pool[idx];
  };

  // 组装本次结算的解压反馈数据：金句 / 上方小标签 / 追加句 / 肉疼行 / 连击彩蛋
  Game.prototype._buildFun = function (success, stars, timeout) {
    var fb = this.cfg.feedback || {};
    var fun = { pool: "", line: "", label: "", tag: "", firstLine: "", extra: "", extraBadge: "", combo: false };
    if (success) {
      var st = stars >= 3 ? "three" : (stars === 2 ? "two" : "one");
      fun.pool = st;
      fun.line = this._pickCopy(st, 0);
      fun.label = stars >= 3 ? "★★★ 完美着陆" : (stars === 2 ? "★★ 漂亮着陆" : "★ 着陆成功");
      fun.tag = "success";
      fun.combo = this.successStreak > 0 && this.successStreak % 3 === 0;
      if (this.result && this.result.rewards && this.result.rewards.firstClear) {
        fun.tag = "firstClear";
        fun.firstLine = this._pickCopy("firstClear", 0);
      }
    } else if (timeout) {
      fun.pool = "failTimeout";
      fun.line = this._pickCopy("failTimeout", 0);
      fun.label = "超时打卡";
      fun.tag = "timeout";
    } else if (this.result && this.result.hitBy === "meteor" && fb.copy && fb.copy.failMeteor && fb.copy.failMeteor.length) {
      // v2.3：被陨石击中 → 专属 failMeteor 文案池与标签
      fun.pool = "failMeteor";
      fun.line = this._pickCopy("failMeteor", 0);
      fun.label = "轰！被陨石签收";
      fun.tag = "failMeteor";
    } else {
      var selfTurn = this.failCount % 2 === 1;
      fun.pool = selfTurn ? "failSelf" : "failComfort";
      fun.line = this._pickCopy(fun.pool, selfTurn ? 0 : 1);
      fun.label = "轰！飞船下线";
      fun.tag = fun.pool; // failSelf / failComfort
    }
    if (!success) {
      var rw = (this.result && this.result.rewards) || {};
      var paid = rw.repairPaid || 0;
      var ex = (fb.copy && fb.copy.failExtra) || {};
      if (paid <= 0) fun.extra = ex.zero || "";
      else fun.extra = (ex.normal || "").replace("{n}", String(paid));
      if (paid > 0 && paid >= (fb.bigBadgeOre || 10) && paid >= (rw.repairCost || 0)) fun.extraBadge = ex.bigBadge || "";
    }
    return fun;
  };

  // 手动操控：并行双通道 { thrust: bool, strafe: -1|0|1 }；缺失或非法值按「无操作」处理
  Game.prototype.setInput = function (input) {
    var inp = (input && typeof input === "object") ? input : {};
    this.input = {
      thrust: !!inp.thrust,
      strafe: (inp.strafe === -1 || inp.strafe === 1) ? inp.strafe : 0
    };
  };

  Game.prototype._zoneText = function (x) {
    var z = this.terrain.zoneAt(x);
    if (z === "pit") return "落入陨石坑";
    if (z === "peak") return "撞上山头";
    if (z === "ore") return "撞上矿石堆";
    if (z === "safe") return "着陆区";
    return "偏离着陆区";
  };

  Game.prototype._judgeLanding = function (collision) {
    var p = this.physics, params = p.params;
    var vy = Math.abs(p.vy), vx = Math.abs(p.vx);
    var reasons = [];
    if (!this.terrain.inSafe(p.x)) reasons.push(this._zoneText(p.x));
    if (vy > params.safeMaxVy) reasons.push("垂直速度过大");
    if (vx > params.safeMaxVx) reasons.push("水平速度过大");
    var success = reasons.length === 0;
    this._finish(success, reasons, collision);
  };

  Game.prototype._finish = function (success, reasons, collision) {
    var p = this.physics, sr = this.cfg.starRules;
    reasons = reasons || [];
    var vy = Math.abs(p.vy), vx = Math.abs(p.vx);
    var offset = Math.abs(p.x - this.terrain.safe.center);
    var halfW = this.terrain.safe.width / 2;
    var timeout = !success && !collision && reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; });
    var hitByMeteor = !success && reasons.some(function (r) { return String(r).indexOf("被陨石击中") >= 0; });
    var stars = 0;
    if (success) {
      var t3 = (sr && sr.three) || { vy: 45, vx: 30, offsetRatio: 0.35, minFuel: 15 };
      var t2 = (sr && sr.two) || { vy: 65, vx: 45, offsetRatio: 0.6 };
      if (vy <= t3.vy && vx <= t3.vx && offset <= halfW * t3.offsetRatio && p.fuel >= (t3.minFuel || 0)) stars = 3;
      else if (vy <= t2.vy && vx <= t2.vx && offset <= halfW * t2.offsetRatio) stars = 2;
      else stars = 1;
    }
    var zone = this.zone() || {};
    this.result = {
      success: success, stars: stars,
      reasons: reasons.slice(),
      reasonText: reasons.length ? reasons.join("、") : "稳稳落在着陆区",
      timeout: timeout,
      hitBy: hitByMeteor ? "meteor" : null,
      dodged: this.meteorField ? this.meteorField.dodged : 0,
      nearMiss: this.meteorField ? this.meteorField.nearMiss : 0,
      shipTier: (this.progress && this.progress.shipTier) ? this.progress.shipTier() : 1,
      elapsed: this.elapsed, fuelLeft: p.fuel, fuelMax: p.fuelMax,
      vy: p.vy, vx: p.vx, impactSpeed: Math.sqrt(p.vy * p.vy + p.vx * p.vx), offset: offset,
      zone: this.terrain.zoneAt(p.x), x: p.x, y: p.y,
      round: this.round, zoneId: this.zoneId, zoneName: zone.name || "",
      seed: this.terrain.seed,
      collisionGroundY: collision && collision.groundY != null ? collision.groundY : null,
      rewards: null,
      fun: null
    };
    if (this.meteorField) this.meteorField.active = false;
    if (this.progress) this.progress.applyResult(this.result);
    // v2.2：更新会话计数并抽签（在 applyResult 之后，才能读到 rewards.firstClear）
    if (success) { this.successStreak += 1; } else { this.successStreak = 0; this.failCount += 1; }
    this.result.fun = this._buildFun(success, stars, timeout);
    this.phase = this.phases.RESULT;
    this._resetInput();
    this._emit(success ? "land" : "crash", this.result);
  };

  Game.prototype._step = function (dt) {
    var cfg = this.cfg;
    if (this.phase === this.phases.COUNTDOWN) {
      this.countdownRemaining -= dt;
      if (this.countdownRemaining <= 0) {
        this.countdownRemaining = 0;
        this.phase = this.phases.FLYING;
        this.elapsed = 0;
        this._emit("flying", { round: this.round, zoneId: this.zoneId });
      }
      return;
    }
    if (this.phase !== this.phases.FLYING) return;

    this.elapsed += dt;
    this.physics.step(dt, this.input, {});

    // v2.3：先步进陨石（预警 / 下落 / 碰撞），再判定着陆碰撞
    if (this.meteorField) {
      var mr = this.meteorField.step(dt, this.physics, this.terrain);
      var si, li;
      for (si = 0; si < mr.spawned.length; si++) this._emit("meteor_spawn", mr.spawned[si]);
      for (li = 0; li < mr.landed.length; li++) this._emit("meteor_land", mr.landed[li]);
      if (mr.dodgedEvents && mr.dodgedEvents.length) {
        for (var di = 0; di < mr.dodgedEvents.length; di++) {
          this._emit("meteor_dodge", { id: mr.dodgedEvents[di].id, nearMiss: mr.dodgedEvents[di].nearMiss, dodged: this.meteorField.dodged, nearMissTotal: this.meteorField.nearMiss });
        }
      }
      if (mr.hit) {
        this._emit("meteor_hit", mr.hit);
        var hx = this.physics.x, hy = this.physics.y;
        this._finish(false, ["被陨石击中"], { groundY: this.terrain.groundY(hx), x: hx, y: hy, meteor: true, meteorX: mr.hit.x, meteorY: mr.hit.y });
        return;
      }
    }

    var col = this.physics.checkCollision(this.terrain);
    if (col) { this._judgeLanding(col); return; }

    if (this.elapsed >= cfg.physics.timeLimit) {
      this._finish(false, ["任务超时，燃料即将耗尽"], null);
    }
  };

  Game.prototype.tick = function (dt) {
    if (!(dt > 0)) return;
    var step = 1 / (this.cfg.logicHz || 60);
    this.accum += dt;
    if (this.accum > 0.5) this.accum = 0.5;
    var guard = 0;
    while (this.accum >= step && guard++ < 120) {
      this.accum -= step;
      this._step(step);
      if (this.phase === this.phases.RESULT) { this.accum = 0; break; }
    }
  };

  Game.prototype.telemetry = function () {
    return this.physics.telemetry(this.terrain);
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Game = Game;
})(typeof window !== "undefined" ? window : globalThis);