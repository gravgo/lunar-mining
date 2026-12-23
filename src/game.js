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
    // v2.4：取消选矿区，矿区由飞船外观等级实时派生（Lv.1-2 静海 / 3-4 澄海 / 5-6 风暴洋 / 7-8 雨海 / 9 南极）
    this.zoneId = (progress && progress.autoZoneId) ? progress.autoZoneId() : ((progress && progress.state && progress.state.lastZone) || cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]));
    if (!cfg.zones || !cfg.zones[this.zoneId]) this.zoneId = cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]);
    this.nearGroundActive = false; // v2.4：本帧是否处于近月精控区
    this.lastZoneChange = null; // v2.4：最近一次自动切矿区 {from,to}
    this.roundGravity = null;   // v2.4.6：本局自然下落重力（按飞船等级 130→194）
    this.roundTier = 1;         // v2.4.6：本局飞船等级 Lv.1~9（决定重力与陨石档位）
    this.targetPlatformId = "main"; // v3.0 P0 M2：当前选中着陆平台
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
    this.dailyMode = false; // v3.1 P7：显式种子开局 = 每日挑战局
    // v3.0 P0 M3：过程高光累计（局内即时数据，不写存档）
    this.highlights = { nearMiss: 0, onTarget: false, fuelSaver: false, fast: false, flawless: true, pushMs: 0, onTargetMs: 0 };
    // v3.1 Juice：擦肩连击窗口 / 对准提示冷却（局内瞬时，不写存档）
    this.juiceCombo = 0;
    this.juiceLastDodge = -999;
    this.juiceTargetPingAt = -999;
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

  // v3.1 Juice：反馈开关与配置（feedback 总开关 / juice 子开关双重守卫）
  Game.prototype._juiceCfg = function () {
    var fb = this.cfg.feedback || {};
    var j = fb.juice || {};
    var on = fb.enabled !== false && j.enabled !== false;
    return { on: on, nearMiss: j.nearMiss || {}, onTarget: j.onTarget || {} };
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

  // v2.4：按当前飞船等级自动同步矿区；返回 {from,to}（发生切换时）或 null
  Game.prototype.syncAutoZone = function () {
    if (!this.progress || !this.progress.autoZoneId) return null;
    var id = this.progress.autoZoneId();
    if (!this.cfg.zones || !this.cfg.zones[id]) return null;
    if (id === this.zoneId) return null;
    var from = this.zoneId;
    this.zoneId = id;
    this.progress.state.lastZone = id;
    this.progress.save();
    this.lastZoneChange = { from: from, to: id, name: this.cfg.zones[id].name, tier: this.progress.shipTier() };
    this._emit("zone_auto", { from: from, to: id, zoneId: id, name: this.cfg.zones[id].name, tier: this.progress.shipTier() });
    return this.lastZoneChange;
  };

  // v2.4：本局限时（按飞船外观等级 120 → 30 秒）
  Game.prototype.timeLimit = function () {
    if (this.cfg.timeLimitsByTier && this.cfg.timeLimitsByTier.length) {
      var tier = (this.progress && this.progress.shipTier) ? this.progress.shipTier() : 1;
      var i = Math.max(1, Math.min(this.cfg.timeLimitsByTier.length, tier)) - 1;
      return this.cfg.timeLimitsByTier[i];
    }
    return this.cfg.physics.timeLimit;
  };

  Game.prototype.goHangar = function () {
    if (this.isRunning()) return { ok: false, code: "already_running" };
    this.phase = this.phases.HANGAR;
    this._resetInput();
    this.syncAutoZone();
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

  // 准备一局：生成该矿区地形 + 按部件等级与本局重力（v2.4.6：重力随飞船等级递增）配置本局物理参数
  Game.prototype._prepareRound = function (seed) {
    var cfg = this.cfg, zone = this.zone();
    var terrain = new root.Lunar.Terrain(cfg, this.zoneId, seed);
    this.terrain = terrain;
    var rng = root.Lunar.mulberry32((terrain.seed ^ 0x9e3779b9) >>> 0);
    var stats = this.progress ? this.progress.shipStats() : {};
    // v2.4.6：自然下落重力按飞船等级 Lv.1→9（130→194 px/s²），不再跟矿区走；缺 gravityByTier 时退回旧逻辑
    var tier = (this.progress && this.progress.shipTier) ? this.progress.shipTier() : 1;
    var gArr = cfg.gravityByTier || [];
    var gi = Math.max(1, Math.min(gArr.length || 1, tier)) - 1;
    var gravity = gArr.length ? gArr[gi] : (zone.gravity != null ? zone.gravity : cfg.physics.gravity);
    var params = Object.assign({}, cfg.physics, stats, {
      gravity: gravity
    });
    // v3.0.1 分级加高：飞船从 Lv.2 起每级加高 30% → 顶部软墙随等级抬高（Lv.1=414 → Lv.9=932.4），船顶始终留在 HUD 下方
    var SA = root.Lunar && root.Lunar.ShipArt;
    var topWall = (SA && typeof SA.flightTopWall === "function") ? SA.flightTopWall(tier) : (198 + 216 * (1 + 0.30 * (tier - 1)));
    params.topWall = topWall;
    // v3.0 P0 节流两档：把脉冲档推力比例注入本局物理参数（开关关闭时 physics 不读该字段，等价满推）
    var gb = cfg.graybox || {}, th = gb.throttle || {};
    if (gb.enabled !== false && th.enabled !== false) {
      params.pulseThrustRatio = th.pulseThrustRatio != null ? th.pulseThrustRatio : 0.5;
    }
    this.physics.configure(params);
    this.roundGravity = gravity;
    this.roundTier = tier;
    var startVxRange = zone.startVxRange != null ? zone.startVxRange : cfg.physics.startVxRange;
    var startVx = (rng() * 2 - 1) * startVxRange;
    // v2.4.5：飞船视觉放大 2× 后横向半宽 92px，出生横漂 ±150 会让右翼钻到右侧「本局目标」面板（x≥746）底下；
    // 收窄到 ±100（x∈[440,640]，右翼最远 732）→ 出生时整艘船都在 HUD 空隙里；仍只抽 1 次 rng，随机序列不变
    var startX = cfg.physics.startX + (rng() * 2 - 1) * 100;
    // v3.0.1：船越高出生点越高——出生 y 不低于顶部软墙（高等级时船顶恰在 y=242，低等级沿用矿区 startY 440~480）
    var startY = Math.max(zone.startY != null ? zone.startY : 470, topWall);
    this.physics.reset({
      x: startX,
      y: startY,
      vx: startVx,
      fuelMax: params.fuelMax
    });
    this.elapsed = 0;
    this._resetInput();
    this.result = null;
    this.targetPlatformId = "main"; // v3.0 P0 M2：每局回到默认主平台
    this.dailyMode = (seed != null); // v3.1 P7：显式传入种子 = 每日挑战局（普通局不传 seed）
    // v3.0 P0 M3：重置过程高光
    this.highlights = { nearMiss: 0, onTarget: false, fuelSaver: false, fast: false, flawless: true, pushMs: 0, onTargetMs: 0 };
    // v3.1 Juice：重置连击窗口与对准冷却
    this.juiceCombo = 0;
    this.juiceLastDodge = -999;
    this.juiceTargetPingAt = -999;
    // v2.3：空中陨石场（每局按地形种子重建，R 重开换种子 → 换陨石序列）；v2.4.6 按飞船等级 9 档加压（难度以躲陨石为主）
    if (root.Lunar.MeteorField && cfg.meteors && cfg.meteors.enabled !== false) {
      this.meteorField = new root.Lunar.MeteorField(cfg, zone, terrain.seed, this.zoneId, tier);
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
    this.syncAutoZone();
    var zone = this.zone();
    if (!zone) return { ok: false, code: "no_zone" };
    if (this.progress && !this.progress.isUnlocked(this.zoneId)) return { ok: false, code: "locked" };
    return this._beginCountdown(seed, false);
  };

  // R「重开本次着陆」：倒计时 / 着陆中可用；立即作废本局（不扣维修费、不计成绩、不加着陆次数），同矿区换新地形重开
  Game.prototype.restartRound = function (seed) {
    if (!this.isRunning()) return { ok: false, code: "not_running" };
    this.syncAutoZone();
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
      // v2.4：五星评价（five / four / three / two / one）
      var st = stars >= 5 ? "five" : (stars === 4 ? "four" : (stars === 3 ? "three" : (stars === 2 ? "two" : "one")));
      if (!(fb.copy && fb.copy[st] && fb.copy[st].length)) st = stars >= 3 ? "three" : (stars === 2 ? "two" : "one");
      fun.pool = st;
      fun.line = this._pickCopy(st, 0);
      var sr = this.cfg.starRules || {};
      var titles = { 5: (sr.five && sr.five.title) || "月神级完美着陆", 4: (sr.four && sr.four.title) || "大师级降落", 3: (sr.three && sr.three.title) || "漂亮着陆", 2: (sr.two && sr.two.title) || "稳了", 1: (sr.one && sr.one.title) || "着陆成功" };
      var starMarks = "★★★★★".slice(0, Math.max(1, Math.min(5, stars)));
      fun.label = starMarks + " " + titles[Math.max(1, Math.min(5, stars))];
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

  // 手动操控：并行双通道 { thrust: bool, strafe: -1|0|1, thrustLevel: 1|2 }；缺失或非法值按「无操作」处理
  Game.prototype.setInput = function (input) {
    var inp = (input && typeof input === "object") ? input : {};
    this.input = {
      thrust: !!inp.thrust,
      strafe: (inp.strafe === -1 || inp.strafe === 1) ? inp.strafe : 0,
      thrustLevel: inp.thrustLevel === 1 ? 1 : 2
    };
  };

  // v3.0 P0 M2：当前目标平台对象（缺省主平台）
  Game.prototype.targetPlatform = function () {
    if (!this.terrain) return null;
    return this.terrain.platformById(this.targetPlatformId) || this.terrain.platforms[0] || this.terrain.safe;
  };
  // v3.0 P0 M2：飞行中切换目标平台
  Game.prototype.selectPlatform = function (id) {
    var pl = this.terrain ? this.terrain.platformById(id) : null;
    if (!pl) return { ok: false, code: "unknown_platform" };
    this.targetPlatformId = pl.id;
    this._emit("platform_select", { id: pl.id, kind: pl.kind, center: pl.center, width: pl.width, oreMult: pl.oreMult });
    return { ok: true, platform: pl };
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
    var target = this.targetPlatform();
    // v3.0 P0 M2：落在任一平台都算着陆接触；落在非目标平台记为偏离目标
    var landed = this.terrain.platformAt(p.x);
    if (!landed) reasons.push(this._zoneText(p.x));
    else if (target && landed.id !== target.id) reasons.push("偏离目标平台");
    if (vy > params.safeMaxVy) reasons.push("垂直速度过大");
    if (vx > params.safeMaxVx) reasons.push("水平速度过大");
    var success = reasons.length === 0;
    this._finish(success, reasons, collision);
  };

  // v2.4：距离下一颗星还差什么（用于结算提示）
  Game.prototype._starGap = function (stars, vy, vx, offset, halfW, fuel) {
    if (stars >= 5) return "";
    var sr = this.cfg.starRules || {};
    var next = stars + 1;
    var key = ["", "", "two", "three", "four", "five"][next] || "five";
    var rule = sr[key] || { vy: 28, vx: 18, offsetRatio: 0.2, minFuel: 15 };
    var parts = [];
    if (vy > rule.vy) parts.push("垂速 −" + Math.ceil(vy - rule.vy));
    if (vx > rule.vx) parts.push("横速 −" + Math.ceil(vx - rule.vx));
    var maxOff = halfW * rule.offsetRatio;
    if (offset > maxOff) parts.push("偏差 −" + Math.ceil(offset - maxOff) + "px");
    if (rule.minFuel && fuel < rule.minFuel) parts.push("余油再留 " + Math.max(1, Math.ceil(rule.minFuel - fuel)) + " L");
    if (!parts.length) return "";
    return "距 " + next + "★：" + parts.join("、");
  };

  // v2.4：失败损坏评估（轻 / 中 / 重 + 超时紧急回收），维修费 = 矿区基础 × 船体等级系数 × 损坏系数
  Game.prototype._assessDamage = function (timeout, hitByMeteor, vy, vx) {
    var cfg = this.cfg, zone = this.zone() || {}, params = this.physics.params;
    var rc = cfg.repair || { tierMultPerLevel: 0.08, light: 0.6, mid: 1.0, heavy: 1.6, timeout: 0.3, lightMaxR: 1.2, heavyMinR: 1.8 };
    var tier = (this.progress && this.progress.shipTier) ? this.progress.shipTier() : 1;
    var base = zone.repairCost || 0;
    var tierMult = 1 + (rc.tierMultPerLevel != null ? rc.tierMultPerLevel : 0.08) * (tier - 1);
    var code = "mid", label = "中度损坏", r = null, coeff = 1;
    if (timeout) { code = "timeout"; label = "超时 · 紧急回收"; coeff = rc.timeout != null ? rc.timeout : 0.3; }
    else if (hitByMeteor) { code = "heavy"; label = "重度损坏"; coeff = rc.heavy != null ? rc.heavy : 1.6; }
    else {
      var denom = Math.sqrt((params.safeMaxVy || 1) * (params.safeMaxVy || 1) + (params.safeMaxVx || 1) * (params.safeMaxVx || 1));
      r = Math.sqrt(vy * vy + vx * vx) / Math.max(1, denom);
      if (r <= (rc.lightMaxR != null ? rc.lightMaxR : 1.2)) { code = "light"; label = "轻度损坏"; coeff = rc.light != null ? rc.light : 0.6; }
      else if (r <= (rc.heavyMinR != null ? rc.heavyMinR : 1.8)) { code = "mid"; label = "中度损坏"; coeff = rc.mid != null ? rc.mid : 1.0; }
      else { code = "heavy"; label = "重度损坏"; coeff = rc.heavy != null ? rc.heavy : 1.6; }
    }
    var cost = 0;
    if (base > 0) {
      if (this.progress && this.progress.repairCost) cost = this.progress.repairCost(this.zoneId, code, tier);
      else cost = Math.max(1, Math.round(base * tierMult * coeff));
    }
    return {
      code: code, label: label, r: r, coeff: coeff, base: base, tier: tier, tierMult: tierMult, cost: cost,
      detail: "损坏程度：" + label + " · 维修费 -" + cost + " 矿石（" + (zone.name || "") + "基础 " + base + " × Lv." + tier + " 船体 " + tierMult.toFixed(2) + " × " + label + " " + coeff + "）"
    };
  };

  Game.prototype._finish = function (success, reasons, collision) {
    var p = this.physics, sr = this.cfg.starRules || {};
    reasons = reasons || [];
    var vy = Math.abs(p.vy), vx = Math.abs(p.vx);
    // v3.0 P0 M2：偏差与半宽按当前目标平台计算
    var target = this.targetPlatform();
    var tCenter = target ? target.center : this.terrain.safe.center;
    var tHalf = target ? target.width / 2 : this.terrain.safe.width / 2;
    var offset = Math.abs(p.x - tCenter);
    var halfW = tHalf;
    var timeout = !success && !collision && reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; });
    var hitByMeteor = !success && reasons.some(function (r) { return String(r).indexOf("被陨石击中") >= 0; });
    var trigger = !success && collision && collision.meteor;
    if (trigger) hitByMeteor = true;
    var stars = 0, starGap = "";
    if (success) {
      // v2.4 五星：从高到低匹配，星级门槛不随装备放宽
      var t5 = sr.five || { vy: 28, vx: 18, offsetRatio: 0.20, minFuel: 15 };
      var t4 = sr.four || { vy: 40, vx: 26, offsetRatio: 0.35, minFuel: 12 };
      var t3 = sr.three || { vy: 55, vx: 36, offsetRatio: 0.52 };
      var t2 = sr.two || { vy: 72, vx: 48, offsetRatio: 0.70 };
      if (vy <= t5.vy && vx <= t5.vx && offset <= halfW * t5.offsetRatio && p.fuel >= (t5.minFuel || 0)) stars = 5;
      else if (vy <= t4.vy && vx <= t4.vx && offset <= halfW * t4.offsetRatio && p.fuel >= (t4.minFuel || 0)) stars = 4;
      else if (vy <= t3.vy && vx <= t3.vx && offset <= halfW * t3.offsetRatio) stars = 3;
      else if (vy <= t2.vy && vx <= t2.vx && offset <= halfW * t2.offsetRatio) stars = 2;
      else stars = 1;
      starGap = this._starGap(stars, vy, vx, offset, halfW, p.fuel);
    }
    // v3.0 P0 M3：结算时收口省油 / 快落 / 无伤高光
    var hlCfg = ((this.cfg.graybox || {}).highlights) || {};
    var hlOn = this.cfg.graybox && this.cfg.graybox.enabled !== false && hlCfg.enabled !== false;
    var hl = this.highlights;
    if (hlOn) {
      var pushRatio = this.elapsed > 0 ? hl.pushMs / 1000 / this.elapsed : 1;
      hl.fuelSaver = success && (p.fuel >= (sr.five && sr.five.minFuel ? sr.five.minFuel : 15) || pushRatio <= (hlCfg.pushTimeRatio != null ? hlCfg.pushTimeRatio : 0.35));
      hl.fast = success && this.elapsed <= this.timeLimit() * (hlCfg.fastTimeMult != null ? hlCfg.fastTimeMult : 0.8);
    }
    var zone = this.zone() || {};
    var damage = success ? null : this._assessDamage(timeout, hitByMeteor, vy, vx);
    this.result = {
      success: success, stars: stars,
      starGap: starGap,
      reasons: reasons.slice(),
      reasonText: reasons.length ? reasons.join("、") : "稳稳落在着陆区",
      timeout: timeout,
      hitBy: hitByMeteor ? "meteor" : null,
      dodged: this.meteorField ? this.meteorField.dodged : 0,
      nearMiss: this.meteorField ? this.meteorField.nearMiss : 0,
      shipTier: (this.progress && this.progress.shipTier) ? this.progress.shipTier() : 1,
      shipName: (this.progress && this.progress.displayShipName) ? this.progress.displayShipName() : "",
      timeLimit: this.timeLimit(),
      elapsed: this.elapsed, fuelLeft: p.fuel, fuelMax: p.fuelMax,
      vy: p.vy, vx: p.vx, impactSpeed: Math.sqrt(p.vy * p.vy + p.vx * p.vx), offset: offset,
      zone: this.terrain.zoneAt(p.x), x: p.x, y: p.y,
      targetPlatform: target ? { id: target.id, kind: target.kind, label: target.label, oreMult: target.oreMult, center: target.center, width: target.width } : null,
      highlights: hlOn ? { nearMiss: hl.nearMiss, onTarget: hl.onTarget, fuelSaver: hl.fuelSaver, fast: hl.fast, flawless: hl.flawless } : null,
      round: this.round, zoneId: this.zoneId, zoneName: zone.name || "",
      seed: this.terrain.seed,
      dailyMode: this.dailyMode === true,
      collisionGroundY: collision && collision.groundY != null ? collision.groundY : null,
      damage: damage,
      repairCost: success ? 0 : (damage ? damage.cost : 0),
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
    // v3.0 P0 M3：高光配置
    var hlCfg = ((this.cfg.graybox || {}).highlights) || {};
    var hlOn = this.cfg.graybox && this.cfg.graybox.enabled !== false && hlCfg.enabled !== false;
    // v2.4 近月精控：离月面 ≤ nearGroundHeight 时，主推/侧推输出 ×(1−P)，并附加近月横向阻尼
    var gp = this.physics.params;
    var groundY = this.terrain.groundY(this.physics.x);
    var altitude = groundY - this.physics.y;
    var near = gp.nearGroundPrecision > 0 && altitude <= (gp.nearGroundHeight || 260) && altitude >= -4;
    this.nearGroundActive = near;
    var stepMods = near ? { thrustScale: 1 - gp.nearGroundPrecision, strafeScale: 1 - gp.nearGroundPrecision, dampAdd: gp.nearGroundDamp || 0 } : {};
    this.physics.step(dt, this.input, stepMods);

    // v3.0 P0 M3：主推时长累计（省油判定用）
    if (hlOn && this.input.thrust) this.highlights.pushMs += dt * 1000;

    // v3.0 P0 M3：准星高光——近月段持续对准目标平台中心
    if (hlOn && near) {
      var tgt = this.targetPlatform();
      if (tgt) {
        var off = Math.abs(this.physics.x - tgt.center);
        var onTarget = off <= (tgt.width / 2) * (hlCfg.onTargetRatio != null ? hlCfg.onTargetRatio : 0.25);
        if (onTarget) {
          this.highlights.onTargetMs += dt * 1000;
          if (this.highlights.onTargetMs >= (hlCfg.onTargetMs != null ? hlCfg.onTargetMs : 400)) this.highlights.onTarget = true;
        } else {
          this.highlights.onTargetMs = 0;
        }
        // v3.1 Juice：对准平台中心且垂速可控 → 轻提示（冷却防刷屏）
        var jc = this._juiceCfg();
        var ot = jc.onTarget;
        var hTol = ot.hTol != null ? ot.hTol : 26;
        var vyMax = ot.vyMax != null ? ot.vyMax : 150;
        var cd = ot.cooldownSec != null ? ot.cooldownSec : 1.2;
        if (jc.on && onTarget && off <= hTol && Math.abs(this.physics.vy) <= vyMax &&
            (this.elapsed - this.juiceTargetPingAt) >= cd) {
          this.juiceTargetPingAt = this.elapsed;
          this._emit("on_target_ping", { x: this.physics.x, y: this.physics.y, center: tgt.center, kind: tgt.kind, label: tgt.label });
        }
      }
    }

    // v2.3：先步进陨石（预警 / 下落 / 碰撞），再判定着陆碰撞
    if (this.meteorField) {
      var mr = this.meteorField.step(dt, this.physics, this.terrain);
      var si, li;
      for (si = 0; si < mr.spawned.length; si++) this._emit("meteor_spawn", mr.spawned[si]);
      for (li = 0; li < mr.landed.length; li++) this._emit("meteor_land", mr.landed[li]);
      if (mr.dodgedEvents && mr.dodgedEvents.length) {
        var jcD = this._juiceCfg();
        var wSec = (jcD.nearMiss.comboWindowSec != null) ? jcD.nearMiss.comboWindowSec : 6;
        for (var di = 0; di < mr.dodgedEvents.length; di++) {
          if (hlOn && mr.dodgedEvents[di].nearMiss) this.highlights.nearMiss = this.meteorField.nearMiss;
          // v3.1 Juice：连击窗口内累加，超时重置为 1
          if (jcD.on) {
            if (this.elapsed - this.juiceLastDodge <= wSec) this.juiceCombo += 1;
            else this.juiceCombo = 1;
            this.juiceLastDodge = this.elapsed;
          } else {
            this.juiceCombo = 0;
          }
          this._emit("meteor_dodge", { id: mr.dodgedEvents[di].id, nearMiss: mr.dodgedEvents[di].nearMiss, dodged: this.meteorField.dodged, nearMissTotal: this.meteorField.nearMiss, combo: this.juiceCombo });
        }
      }
      if (mr.hit) {
        this.highlights.flawless = false;
        this._emit("meteor_hit", mr.hit);
        var hx = this.physics.x, hy = this.physics.y;
        this._finish(false, ["被陨石击中"], { groundY: this.terrain.groundY(hx), x: hx, y: hy, meteor: true, meteorX: mr.hit.x, meteorY: mr.hit.y });
        return;
      }
    }

    var col = this.physics.checkCollision(this.terrain);
    if (col) {
      // v3.0 P0 M3：擦碰地形即非无伤
      if (col.terrain && this.terrain.platformAt(this.physics.x) == null) this.highlights.flawless = false;
      this._judgeLanding(col);
      return;
    }

    if (this.elapsed >= this.timeLimit()) {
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