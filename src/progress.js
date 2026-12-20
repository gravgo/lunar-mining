// 登陆月球 v2.0 · 养成进度：资源、部件升级、矿区解锁、采矿收益与本地存档
(function (root) {
  "use strict";

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function Progress(cfg, storage, preset) {
    this.cfg = cfg;
    this.storage = storage || null;
    this.state = this._defaults();
    if (preset) {
      this._sanitize(preset);
      this.state = this._sanitize(preset);
    } else {
      this.load();
    }
  }

  Progress.prototype._defaults = function () {
    var cfg = this.cfg, levels = {};
    (cfg.partOrder || []).forEach(function (id) { levels[id] = 1; });
    return {
      v: 2,
      ore: (cfg.startResources && cfg.startResources.ore) || 0,
      parts: (cfg.startResources && cfg.startResources.parts) || 0,
      levels: levels,
      cleared: {},
      runs: 0,
      oreMined: 0,
      lastZone: cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]) || "calm"
    };
  };

  // 容错：把外部存档整理成合法结构（等级钳位 1..maxLevel，未知矿区剔除）
  Progress.prototype._sanitize = function (raw) {
    var d = this._defaults(), cfg = this.cfg;
    if (!raw || typeof raw !== "object") return d;
    var maxLv = cfg.partMaxLevel || 6;
    var out = d;
    if (typeof raw.ore === "number" && isFinite(raw.ore)) out.ore = Math.max(0, Math.floor(raw.ore));
    if (typeof raw.parts === "number" && isFinite(raw.parts)) out.parts = Math.max(0, Math.floor(raw.parts));
    if (raw.levels && typeof raw.levels === "object") {
      (cfg.partOrder || []).forEach(function (id) {
        var lv = Math.floor(Number(raw.levels[id]));
        if (isFinite(lv) && lv >= 1) out.levels[id] = Math.min(maxLv, lv);
      });
    }
    if (raw.cleared && typeof raw.cleared === "object") {
      Object.keys(raw.cleared).forEach(function (z) {
        if (cfg.zones && cfg.zones[z]) {
          var s = Math.max(0, Math.min(3, Math.floor(Number(raw.cleared[z]) || 0)));
          if (s > 0) out.cleared[z] = s;
        }
      });
    }
    if (typeof raw.runs === "number" && isFinite(raw.runs)) out.runs = Math.max(0, Math.floor(raw.runs));
    if (typeof raw.oreMined === "number" && isFinite(raw.oreMined)) out.oreMined = Math.max(0, Math.floor(raw.oreMined));
    if (raw.lastZone && cfg.zones && cfg.zones[raw.lastZone]) out.lastZone = raw.lastZone;
    return out;
  };

  Progress.prototype.load = function () {
    if (!this.storage) return this.state;
    try {
      var s = this.storage.getItem(this.cfg.saveKey);
      if (s) this.state = this._sanitize(JSON.parse(s));
    } catch (e) { /* 损坏存档回退默认 */ }
    return this.state;
  };

  Progress.prototype.save = function () {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.cfg.saveKey, JSON.stringify(this.state));
      return true;
    } catch (e) { return false; }
  };

  Progress.prototype.reset = function () {
    this.state = this._defaults();
    this.save();
    return this.state;
  };

  // 飞船评分 = 全部部件等级之和（初始 6，满级 36），用于解锁矿区
  Progress.prototype.score = function () {
    var lv = this.state.levels, s = 0;
    (this.cfg.partOrder || []).forEach(function (id) { s += lv[id] || 1; });
    return s;
  };

  Progress.prototype.partLevel = function (id) { return this.state.levels[id] || 1; };

  // 升级花费：矿石 = round(oreBase * lv^orePow)，lv 为当前等级；lv>=partsFromLevel 起还需月核零件
  Progress.prototype.upgradeCost = function (id) {
    var cfg = this.cfg, lv = this.partLevel(id), maxLv = cfg.partMaxLevel || 6;
    if (!cfg.parts[id] || lv >= maxLv) return null;
    var u = cfg.upgrade || { oreBase: 20, orePow: 1.3, partsFromLevel: 4, partsStep: 1 };
    var ore = Math.round((u.oreBase || 20) * Math.pow(lv, u.orePow || 1.3));
    var parts = lv >= (u.partsFromLevel || 4) ? (lv - (u.partsFromLevel || 4) + 1) * (u.partsStep || 1) : 0;
    return { ore: ore, parts: parts };
  };

  Progress.prototype.upgradeInfo = function (id) {
    var cfg = this.cfg;
    if (!cfg.parts[id]) return null;
    var lv = this.partLevel(id), maxLv = cfg.partMaxLevel || 6;
    var next = this.upgradeCost(id);
    var info = {
      id: id, name: cfg.parts[id].name, desc: cfg.parts[id].desc,
      level: lv, maxLevel: maxLv, maxed: !next, next: next,
      canAfford: !!next && this.state.ore >= next.ore && this.state.parts >= next.parts,
      reason: ""
    };
    if (next) {
      if (this.state.ore < next.ore) info.reason = "not_enough_ore";
      else if (this.state.parts < next.parts) info.reason = "not_enough_parts";
    }
    return info;
  };

  Progress.prototype.upgrade = function (id) {
    var info = this.upgradeInfo(id);
    if (!info) return { ok: false, code: "unknown_part" };
    if (info.maxed) return { ok: false, code: "max_level" };
    if (this.state.ore < info.next.ore) return { ok: false, code: "not_enough_ore", cost: info.next };
    if (this.state.parts < info.next.parts) return { ok: false, code: "not_enough_parts", cost: info.next };
    this.state.ore -= info.next.ore;
    this.state.parts -= info.next.parts;
    this.state.levels[id] = info.level + 1;
    this.save();
    return { ok: true, id: id, level: info.level + 1, cost: info.next };
  };

  // 本局飞船属性：默认物理参数 + 各部件等级加成（矿区重力与燃料上限由 Game 合并）
  Progress.prototype.shipStats = function () {
    var cfg = this.cfg, p = cfg.physics, m = cfg.modifiers, lv = this.state.levels;
    var e = (lv.engine || 1) - 1, t = (lv.tank || 1) - 1, g = (lv.gear || 1) - 1;
    var st = (lv.stabilizer || 1) - 1, r = (lv.rcs || 1) - 1;
    return {
      thrust: p.thrust * (1 + m.engineThrustPerLevel * e),
      fuelPushPerSec: Math.max(m.minPushFuelPerSec, p.fuelPushPerSec - m.engineFuelSavePerLevel * e),
      fuelMax: p.fuelMax + m.tankFuelPerLevel * t,
      safeMaxVy: p.safeMaxVy + m.gearVyPerLevel * g,
      safeMaxVx: p.safeMaxVx + m.gearVxPerLevel * g,
      safeMaxAngleDeg: p.safeMaxAngleDeg + m.gearAnglePerLevel * g,
      steadyDamp: p.steadyDamp * (1 + m.stabilizerPerLevel * st),
      steadyVxDamp: p.steadyVxDamp * (1 + m.stabilizerPerLevel * st),
      rcsAccel: p.rcsAccel + m.rcsAccelPerLevel * r,
      rotateSpeed: p.rotateSpeed + m.rcsRotatePerLevel * r
    };
  };

  // 矿区列表（带解锁与首通状态）
  Progress.prototype.zoneList = function () {
    var self = this, cfg = this.cfg, score = this.score();
    return (cfg.zoneOrder || Object.keys(cfg.zones || {})).map(function (id) {
      var z = cfg.zones[id];
      var item = clone(z);
      item.id = id;
      item.unlocked = score >= (z.unlockScore || 0);
      item.bestStars = self.state.cleared[id] || 0;
      item.firstClear = !self.state.cleared[id];
      return item;
    });
  };

  Progress.prototype.isUnlocked = function (id) {
    var z = this.cfg.zones && this.cfg.zones[id];
    if (!z) return false;
    return this.score() >= (z.unlockScore || 0);
  };

  Progress.prototype.selectZone = function (id) {
    if (!this.cfg.zones || !this.cfg.zones[id]) return { ok: false, code: "unknown_zone" };
    if (!this.isUnlocked(id)) return { ok: false, code: "locked" };
    this.state.lastZone = id;
    this.save();
    return { ok: true, zoneId: id };
  };

  // 采矿收益（纯计算，不改状态）：星级倍率 × 钻探机矿石加成；首通额外矿石；三星 +1 零件；钻探每 3 级 +1 零件
  Progress.prototype.computeReward = function (zoneId, stars, firstClear) {
    var cfg = this.cfg, zone = cfg.zones[zoneId];
    if (!zone) return null;
    var e = cfg.economy || { starMult: [1, 1.3, 1.6], firstClearOreMult: 0.5 };
    var m = cfg.modifiers || {};
    var drillLv = this.partLevel("drill");
    var drillPct = (m.drillOrePerLevel || 0.12) * (drillLv - 1);
    var s = Math.max(1, Math.min(3, Math.floor(stars || 1)));
    var mult = e.starMult[s - 1] || 1;
    var ore = Math.round(zone.baseOre * mult * (1 + drillPct));
    var firstClearBonus = firstClear ? Math.round(zone.baseOre * (e.firstClearOreMult || 0.5) * (1 + drillPct)) : 0;
    var parts = (zone.baseParts || 0) + (s >= 3 ? 1 : 0) + Math.floor((drillLv - 1) / (m.drillPartsEvery || 3));
    return { ore: ore, firstClearBonus: firstClearBonus, parts: parts, mult: mult, drillPct: drillPct, firstClear: !!firstClear };
  };

  // 结算入账：成功发矿石/零件并记录最佳星级与首通；失败扣维修费（不超过现有矿石）
  Progress.prototype.applyResult = function (result) {
    var cfg = this.cfg, zone = cfg.zones && cfg.zones[result.zoneId];
    if (!zone) return null;
    var rw;
    if (result.success) {
      var first = !this.state.cleared[result.zoneId];
      var calc = this.computeReward(result.zoneId, result.stars, first);
      this.state.ore += calc.ore + calc.firstClearBonus;
      this.state.parts += calc.parts;
      this.state.oreMined += calc.ore + calc.firstClearBonus;
      var prev = this.state.cleared[result.zoneId] || 0;
      if (result.stars > prev) this.state.cleared[result.zoneId] = result.stars;
      rw = {
        success: true, ore: calc.ore, firstClear: first, firstClearBonus: calc.firstClearBonus,
        parts: calc.parts, mult: calc.mult, drillPct: calc.drillPct,
        repairCost: 0, repairPaid: 0, totalOre: calc.ore + calc.firstClearBonus, totalParts: calc.parts
      };
    } else {
      var paid = Math.min(this.state.ore, zone.repairCost || 0);
      this.state.ore -= paid;
      rw = {
        success: false, ore: 0, firstClear: false, firstClearBonus: 0, parts: 0, mult: 0, drillPct: 0,
        repairCost: zone.repairCost || 0, repairPaid: paid, totalOre: 0, totalParts: 0
      };
    }
    this.state.runs += 1;
    result.rewards = rw;
    this.save();
    return rw;
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Progress = Progress;
})(typeof window !== "undefined" ? window : globalThis);