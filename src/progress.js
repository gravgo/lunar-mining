// 登陆月球 v2.4 · 养成进度：资源、部件升级（Lv.1~9）、自动矿区、采矿收益（五星）、按损维修与免修券、自定义舰名、补给站存档
(function (root) {
  "use strict";

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function toChars(s) { return Array.from ? Array.from(String(s)) : String(s).split(""); }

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

  Progress.prototype._supplyDefaults = function () {
    return { miles: 0, opened: 0, coupons: 0, totalOre: 0, badges: {}, themeIndex: 0, gifts: 0 };
  };

  Progress.prototype._defaults = function () {
    var cfg = this.cfg, levels = {};
    (cfg.partOrder || []).forEach(function (id) { levels[id] = 1; });
    var tier = 1;
    var zoneByTier = cfg.zoneByTier || [];
    var aid = zoneByTier[tier - 1] || cfg.startZone || (cfg.zoneOrder && cfg.zoneOrder[0]) || "calm";
    return {
      v: 2,
      ore: (cfg.startResources && cfg.startResources.ore) || 0,
      parts: (cfg.startResources && cfg.startResources.parts) || 0,
      levels: levels,
      cleared: {},
      runs: 0,
      oreMined: 0,
      lastZone: aid,
      shipName: "",
      supply: this._supplyDefaults(),
      shareStats: { shares: 0, boxes: 0 },
      failLog: [], // v3.0.1：最近失败记录（最多 12 条，供 AI 检测按失误原因对症推荐）
      chapter: this._chapterDefaults(), // v3.1 N1：五章任务链进度
      career: this._careerDefaults(), // v3.1 N3：三职业倾向 / 结局记录
      daily: this._dailyDefaults(), // v3.1 P7：每日挑战当日状态
      ach: this._achDefaults(), // v3.1 P7：成就解锁与累计进度
      codex: this._codexDefaults(), // v3.1 P2-A：平台/词条图鉴见过集合
      ads: this._adsDefaults() // v3.1 Track B：广告激励限次记账（纯记录，不发奖以外的乘区）
    };
  };

  // v3.1 Track B：广告限次记账默认结构
  Progress.prototype._adsDefaults = function () {
    return { date: "", run: { doubleOre: 0, repairWaiver: 0, supplyExtra: 0, revive: 0 }, day: { supplyExtra: 0 } };
  };

  // v3.1 P2-A：图鉴默认结构
  Progress.prototype._codexDefaults = function () {
    return { platforms: [], tags: [] };
  };

  // v3.1 P7：每日挑战默认结构
  Progress.prototype._dailyDefaults = function () {
    return { date: "", seed: 0, zoneId: "", platform: "main", tag: "", bestStars: 0, bestScore: 0, done: false, runs: 0, history: [] };
  };

  // v3.1 P7：成就默认结构
  Progress.prototype._achDefaults = function () {
    return { unlocked: {}, progress: {}, hl: { flawless: 0, fuelSaver: 0, fast: 0, nearMiss: 0 } };
  };

  // v3.1 N3：职业倾向默认结构
  Progress.prototype._careerDefaults = function () {
    return { lean: { steady: 0, rich: 0, agile: 0 }, ending: null, reset: false };
  };

  // v3.1 N1：章节进度默认结构（数组长度随配置章数，默认 5）
  Progress.prototype._chapterDefaults = function () {
    var n = (this.cfg.story && this.cfg.story.chapters) ? this.cfg.story.chapters.length : 5;
    n = Math.max(1, Math.floor(n) || 5);
    return {
      current: 0,
      done: new Array(n).fill(false),
      stars: new Array(n).fill(0),
      missions: new Array(n).fill(0),
      firstClear: new Array(n).fill(false)
    };
  };

  function clampInt(v, a, b) { v = Math.floor(Number(v) || 0); return Math.max(a, Math.min(b, v)); }

  // v3.0.1：结算失败原因文本 → 失误代码（与 aiAdvisor.js 的 failCodesFromReasons 保持一致）
  var FAIL_LOG_MAX = 12;
  var FAIL_CODE_SET = { vy: 1, vx: 1, off: 1, crash: 1, meteor: 1, timeout: 1 };
  function failCodesFromReasons(reasons) {
    var out = [];
    (reasons || []).forEach(function (r) {
      var s = String(r || ""), c = "";
      if (s.indexOf("垂直速度过大") >= 0) c = "vy";
      else if (s.indexOf("水平速度过大") >= 0) c = "vx";
      else if (s.indexOf("陨石击中") >= 0) c = "meteor";
      else if (s.indexOf("任务超时") >= 0) c = "timeout";
      else if (s.indexOf("偏离") >= 0) c = "off";
      else if (s.indexOf("陨石坑") >= 0 || s.indexOf("山头") >= 0 || s.indexOf("矿石堆") >= 0) c = "crash";
      if (c && out.indexOf(c) < 0) out.push(c);
    });
    return out;
  }

  // 容错：把外部存档整理成合法结构（等级钳位 1..maxLevel，未知矿区剔除，新字段补默认值）
  Progress.prototype._sanitize = function (raw) {
    var d = this._defaults(), cfg = this.cfg;
    if (!raw || typeof raw !== "object") return d;
    var maxLv = cfg.partMaxLevel || 9;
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
          var s = Math.max(0, Math.min(5, Math.floor(Number(raw.cleared[z]) || 0)));
          if (s > 0) out.cleared[z] = s;
        }
      });
    }
    if (typeof raw.runs === "number" && isFinite(raw.runs)) out.runs = Math.max(0, Math.floor(raw.runs));
    if (typeof raw.oreMined === "number" && isFinite(raw.oreMined)) out.oreMined = Math.max(0, Math.floor(raw.oreMined));
    if (raw.lastZone && cfg.zones && cfg.zones[raw.lastZone]) out.lastZone = raw.lastZone;
    // v2.4 自定义舰名
    if (typeof raw.shipName === "string") {
      var maxN = (cfg.shipLevels && cfg.shipLevels.nameMax) || 8;
      out.shipName = toChars(raw.shipName.trim()).slice(0, maxN).join("");
    }
    // v2.4 补给站
    if (raw.supply && typeof raw.supply === "object") {
      var s = raw.supply, sd = out.supply;
      if (typeof s.miles === "number" && isFinite(s.miles)) sd.miles = Math.max(0, Math.floor(s.miles));
      if (typeof s.opened === "number" && isFinite(s.opened)) sd.opened = Math.max(0, Math.floor(s.opened));
      if (typeof s.coupons === "number" && isFinite(s.coupons)) sd.coupons = Math.max(0, Math.floor(s.coupons));
      if (typeof s.totalOre === "number" && isFinite(s.totalOre)) sd.totalOre = Math.max(0, Math.floor(s.totalOre));
      if (typeof s.themeIndex === "number" && isFinite(s.themeIndex)) sd.themeIndex = Math.max(0, Math.floor(s.themeIndex));
      if (typeof s.gifts === "number" && isFinite(s.gifts)) sd.gifts = Math.max(0, Math.floor(s.gifts));
      if (s.badges && typeof s.badges === "object") {
        Object.keys(s.badges).forEach(function (k) { if (s.badges[k]) sd.badges[k] = true; });
      }
    }
    if (raw.shareStats && typeof raw.shareStats === "object") {
      if (typeof raw.shareStats.shares === "number" && isFinite(raw.shareStats.shares)) out.shareStats.shares = Math.max(0, Math.floor(raw.shareStats.shares));
      if (typeof raw.shareStats.boxes === "number" && isFinite(raw.shareStats.boxes)) out.shareStats.boxes = Math.max(0, Math.floor(raw.shareStats.boxes));
    }
    // v3.0.1 失败记录：只保留合法失误代码、合法矿区，最多 FAIL_LOG_MAX 条（旧的坏数据直接丢弃）
    if (raw.failLog && typeof raw.failLog === "object" && raw.failLog.length) {
      var fl = [];
      for (var fi = 0; fi < raw.failLog.length; fi++) {
        var e = raw.failLog[fi];
        if (!e || !e.codes || typeof e.codes !== "object" || !e.codes.length) continue;
        var cc = [];
        for (var ci = 0; ci < e.codes.length && cc.length < 4; ci++) {
          var code = String(e.codes[ci] || "");
          if (FAIL_CODE_SET[code] && cc.indexOf(code) < 0) cc.push(code);
        }
        if (!cc.length) continue;
        fl.push({ codes: cc, z: (e.z && cfg.zones && cfg.zones[e.z]) ? e.z : "", t: clampInt(e.t, 1, 9) });
      }
      out.failLog = fl.slice(-FAIL_LOG_MAX);
    }
    // v3.1 N1：章节进度迁移（旧档缺字段补默认；非法值重建；current 钳位）
    out.chapter = this._sanitizeChapter(raw.chapter, d.chapter);
    // v3.1 N3：职业倾向 / 结局迁移
    out.career = this._sanitizeCareer(raw.career, d.career);
    // v3.1 P7：每日挑战 / 成就迁移
    out.daily = this._sanitizeDaily(raw.daily, d.daily);
    out.ach = this._sanitizeAch(raw.ach, d.ach);
    out.codex = this._sanitizeCodex(raw.codex, d.codex);
    out.ads = this._sanitizeAds(raw.ads, d.ads);
    return out;
  };

  // v3.1 Track B：广告记账子段钳位（日期非法 / 跨天由 _adsRollDay 处理；计数 ≥0 整数；槽位白名单）
  Progress.prototype._sanitizeAds = function (raw, dft) {
    var d = dft || this._adsDefaults();
    var slots = ["doubleOre", "repairWaiver", "supplyExtra", "revive"];
    var run = {}, day = { supplyExtra: 0 };
    slots.forEach(function (s) { run[s] = 0; });
    if (raw && typeof raw === "object") {
      if (raw.run && typeof raw.run === "object") slots.forEach(function (s) { run[s] = Math.max(0, Math.floor(Number(raw.run[s]) || 0)); });
      if (raw.day && typeof raw.day === "object") day.supplyExtra = Math.max(0, Math.floor(Number(raw.day.supplyExtra) || 0));
    }
    var date = (raw && typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)) ? raw.date : "";
    return { date: date, run: run, day: day };
  };

  // v3.1 P7：每日挑战子段钳位
  Progress.prototype._sanitizeDaily = function (raw, dft) {
    var d = dft || this._dailyDefaults();
    if (!raw || typeof raw !== "object") return d;
    var zoneId = (raw.zoneId && this.cfg.zones && this.cfg.zones[raw.zoneId]) ? raw.zoneId : "";
    var platform = ["main", "rich", "buffer"].indexOf(raw.platform) >= 0 ? raw.platform : "main";
    return {
      date: typeof raw.date === "string" ? raw.date.slice(0, 10) : "",
      seed: clampInt(raw.seed, 0, 0xffffffff),
      zoneId: zoneId,
      platform: platform,
      tag: typeof raw.tag === "string" ? raw.tag.slice(0, 24) : "",
      bestStars: clampInt(raw.bestStars, 0, 5),
      bestScore: Math.max(0, Math.floor(Number(raw.bestScore) || 0)),
      done: !!raw.done,
      runs: clampInt(raw.runs, 0, 1e9),
      history: this._sanitizeDailyHistory(raw.history, d.history)
    };
  };

  // v3.1 P2-B：每日榜历史钳位（按 date 校验、去重、超上限裁剪最近 N 天）
  Progress.prototype._sanitizeDailyHistory = function (raw, dft) {
    var maxDays = (this.cfg.daily && this.cfg.daily.board && this.cfg.daily.board.maxDays) || 30;
    var zones = this.cfg.zones || {};
    var plats = ["main", "rich", "buffer"];
    var out = [], seen = {};
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var r = raw[i];
        if (!r || typeof r !== "object") continue;
        var date = typeof r.date === "string" ? r.date.slice(0, 10) : "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seen[date]) continue;
        if (r.zoneId && !zones[r.zoneId]) continue;
        var rec = {
          date: date,
          bestStars: clampInt(r.bestStars, 0, 5),
          bestScore: Math.max(0, Math.floor(Number(r.bestScore) || 0)),
          runs: clampInt(r.runs, 0, 1e9),
          zoneId: r.zoneId || "",
          platform: plats.indexOf(r.platform) >= 0 ? r.platform : "main",
          tag: typeof r.tag === "string" ? r.tag.slice(0, 24) : "",
          done: !!r.done
        };
        seen[date] = true;
        out.push(rec);
      }
    }
    out.sort(function (a, b) { return b.date < a.date ? -1 : (b.date > a.date ? 1 : 0); });
    return out.slice(0, maxDays);
  };

  // v3.1 P7：成就子段钳位（仅保留配置内合法 id）
  Progress.prototype._sanitizeAch = function (raw, dft) {
    var d = dft || this._achDefaults();
    if (!raw || typeof raw !== "object") return d;
    var valid = {}, items = (this.cfg.achievements && this.cfg.achievements.items) || [];
    items.forEach(function (it) { valid[it.id] = true; });
    var unlocked = {};
    if (raw.unlocked && typeof raw.unlocked === "object") {
      Object.keys(raw.unlocked).forEach(function (id) {
        if (!valid[id]) return;
        var e = raw.unlocked[id] || {};
        unlocked[id] = { at: clampInt(e.at, 0, 1e9), stars: clampInt(e.stars, 0, 5) };
      });
    }
    var progress = {};
    if (raw.progress && typeof raw.progress === "object") {
      Object.keys(raw.progress).forEach(function (id) {
        if (!valid[id]) return;
        progress[id] = Math.max(0, Math.floor(Number(raw.progress[id]) || 0));
      });
    }
    var hl = { flawless: 0, fuelSaver: 0, fast: 0, nearMiss: 0 };
    if (raw.hl && typeof raw.hl === "object") {
      hl.flawless = clampInt(raw.hl.flawless, 0, 1e9);
      hl.fuelSaver = clampInt(raw.hl.fuelSaver, 0, 1e9);
      hl.fast = clampInt(raw.hl.fast, 0, 1e9);
      hl.nearMiss = clampInt(raw.hl.nearMiss, 0, 1e9);
    }
    return { unlocked: unlocked, progress: progress, hl: hl };
  };

  // v3.1 P2-A：图鉴子段钳位（平台仅合法 kind；词条截断去重；旧档补空）
  Progress.prototype._sanitizeCodex = function (raw, dft) {
    var d = dft || this._codexDefaults();
    var validKinds = ["main", "rich", "buffer"];
    var platforms = [], tags = [];
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.platforms)) {
        raw.platforms.forEach(function (k) {
          k = String(k || "");
          if (validKinds.indexOf(k) >= 0 && platforms.indexOf(k) < 0) platforms.push(k);
        });
      }
      if (Array.isArray(raw.tags)) {
        raw.tags.forEach(function (t) {
          t = String(t || "").slice(0, 24);
          if (t && tags.indexOf(t) < 0) tags.push(t);
        });
      }
    }
    return { platforms: platforms, tags: tags };
  };

  Progress.prototype._sanitizeCareer = function (raw, dft) {
    var d = dft || this._careerDefaults();
    if (!raw || typeof raw !== "object") return d;
    var lean = { steady: 0, rich: 0, agile: 0 };
    if (raw.lean && typeof raw.lean === "object") {
      ["steady", "rich", "agile"].forEach(function (k) {
        var v = Math.floor(Number(raw.lean[k]) || 0);
        lean[k] = Math.max(0, v);
      });
    }
    var ending = null;
    if (raw.ending && typeof raw.ending === "object" && raw.ending.line) {
      ending = { line: String(raw.ending.line), text: String(raw.ending.text || ""), clearedAt: clampInt(raw.ending.clearedAt, 0, 99) };
    }
    return { lean: lean, ending: ending, reset: !!raw.reset };
  };

  Progress.prototype._sanitizeChapter = function (raw, dft) {
    var d = dft || this._chapterDefaults(), n = d.done.length;
    if (!raw || typeof raw !== "object") return d;
    var arr = function (key, fill) {
      var a = new Array(n).fill(fill);
      if (Array.isArray(raw[key])) {
        for (var i = 0; i < n; i++) {
          var v = raw[key][i];
          if (typeof v === "number" && isFinite(v)) a[i] = Math.max(0, Math.floor(v));
          else if (typeof v === "boolean") a[i] = v;
        }
      }
      return a;
    };
    var out = {
      current: clampInt(raw.current, 0, n - 1),
      done: arr("done", false).map(Boolean),
      stars: arr("stars", 0),
      missions: arr("missions", 0),
      firstClear: arr("firstClear", false).map(Boolean)
    };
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
    this.state.lastZone = this.autoZoneId();
    this.save();
    return this.state;
  };

  // 飞船评分 = 全部部件等级之和（初始 6，满级 54）
  Progress.prototype.score = function () {
    var lv = this.state.levels, s = 0;
    (this.cfg.partOrder || []).forEach(function (id) { s += lv[id] || 1; });
    return s;
  };

  Progress.prototype._shipThresholds = function () {
    return (this.cfg.shipLevels && this.cfg.shipLevels.thresholds) || [6, 12, 18, 24, 30, 36, 42, 48, 54];
  };

  Progress.prototype._shipNames = function () {
    return (this.cfg.shipLevels && this.cfg.shipLevels.names) || ["雏鹰号", "鎏金号", "双舷号", "猎隼号", "铁壁号", "流光号", "旭日号", "天眼号", "月神号"];
  };

  Progress.prototype.maxScore = function () {
    return (this.cfg.partOrder || []).length * ((this.cfg.partMaxLevel || 9));
  };

  Progress.prototype.shipTier = function () {
    var th = this._shipThresholds(), sc = this.score(), tier = 1;
    for (var i = 0; i < th.length; i++) if (sc >= th[i]) tier = i + 1;
    return Math.max(1, Math.min(th.length, tier));
  };

  Progress.prototype.shipTierInfo = function () {
    var th = this._shipThresholds(), names = this._shipNames();
    var tier = this.shipTier(), sc = this.score();
    var maxed = tier >= th.length;
    return {
      tier: tier, name: names[tier - 1] || ("Lv." + tier), score: sc, maxScore: this.maxScore(),
      maxed: maxed, nextTier: maxed ? null : tier + 1,
      nextName: maxed ? "" : (names[tier] || ""),
      nextScore: maxed ? null : th[tier],
      toNext: maxed ? 0 : Math.max(0, th[tier] - sc)
    };
  };

  // ---------- v2.4 自定义舰名（Lv.5 起解锁） ----------
  Progress.prototype.nameUnlockTier = function () {
    return (this.cfg.shipLevels && this.cfg.shipLevels.nameUnlockTier) || 5;
  };
  Progress.prototype.canNameShip = function () { return this.shipTier() >= this.nameUnlockTier(); };
  Progress.prototype.setShipName = function (name) {
    var maxN = (this.cfg.shipLevels && this.cfg.shipLevels.nameMax) || 8;
    var v = toChars(String(name == null ? "" : name).trim()).slice(0, maxN).join("");
    this.state.shipName = v;
    this.save();
    return v;
  };
  Progress.prototype.displayShipName = function () {
    var names = this._shipNames(), tier = this.shipTier();
    if (this.canNameShip() && this.state.shipName) return this.state.shipName;
    return names[tier - 1] || ("Lv." + tier);
  };

  // ---------- v2.4 矿区随飞船等级自动匹配 ----------
  Progress.prototype.zoneForTier = function (tier) {
    var map = this.cfg.zoneByTier || ["calm", "calm", "hills", "hills", "storm", "storm", "rain", "rain", "south"];
    var t = Math.max(1, Math.min(map.length, Math.floor(Number(tier) || 1)));
    return map[t - 1] || "calm";
  };
  Progress.prototype.autoZoneId = function () { return this.zoneForTier(this.shipTier()); };

  // 本局限时（按飞船外观等级）
  Progress.prototype.timeLimitForTier = function (tier) {
    var arr = this.cfg.timeLimitsByTier || [120, 101, 85, 71, 60, 50, 42, 36, 30];
    var t = Math.max(1, Math.min(arr.length, Math.floor(Number(tier) || 1)));
    return arr[t - 1];
  };
  Progress.prototype.timeLimit = function () { return this.timeLimitForTier(this.shipTier()); };

  // v2.4.6 本局自然下落重力：随飞船等级递增（Lv.1 130 → Lv.9 194 px/s²），与矿区无关
  Progress.prototype.gravityForTier = function (tier) {
    var arr = this.cfg.gravityByTier || [130, 138, 146, 154, 162, 170, 178, 186, 194];
    var t = Math.max(1, Math.min(arr.length, Math.floor(Number(tier) || 1)));
    return arr[t - 1] != null ? arr[t - 1] : ((this.cfg.physics && this.cfg.physics.gravity) || 130);
  };
  Progress.prototype.gravity = function () { return this.gravityForTier(this.shipTier()); };

  Progress.prototype.partLevel = function (id) { return this.state.levels[id] || 1; };

  // 升级花费：矿石 = round(oreBase * lv^orePow)；lv>=partsFromLevel 起还需月核零件 = floor((lv - from + 1) * partsMult)
  Progress.prototype.upgradeCost = function (id) {
    var cfg = this.cfg, lv = this.partLevel(id), maxLv = cfg.partMaxLevel || 9;
    if (!cfg.parts[id] || lv >= maxLv) return null;
    var u = cfg.upgrade || { oreBase: 20, orePow: 1.35, partsFromLevel: 4, partsMult: 1.2 };
    var ore = Math.round((u.oreBase || 20) * Math.pow(lv, u.orePow != null ? u.orePow : 1.35));
    var pFrom = u.partsFromLevel != null ? u.partsFromLevel : 4;
    var parts = lv >= pFrom ? Math.floor((lv - pFrom + 1) * (u.partsMult != null ? u.partsMult : 1.2)) : 0;
    return { ore: ore, parts: parts };
  };

  Progress.prototype.upgradeInfo = function (id) {
    var cfg = this.cfg;
    if (!cfg.parts[id]) return null;
    var lv = this.partLevel(id), maxLv = cfg.partMaxLevel || 9;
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
    this._addLean(id);
    this.save();
    return { ok: true, id: id, level: info.level + 1, cost: info.next };
  };

  // v3.1 N3：部件 → 职业线映射；返回所属线 id（无映射返回 null）
  Progress.prototype._partLine = function (partId) {
    var c = this.cfg.career;
    if (!c || !c.enabled) return null;
    var lines = c.lines || {};
    var keys = Object.keys(lines);
    for (var i = 0; i < keys.length; i++) {
      var parts = lines[keys[i]].parts || [];
      if (parts.indexOf(partId) >= 0) return keys[i];
    }
    return null;
  };

  // 升级成功后给所属线加倾向（历史投入模型）
  Progress.prototype._addLean = function (partId) {
    if (!this.careerEnabled()) return;
    var line = this._partLine(partId);
    if (!line) return;
    var w = (this.cfg.career.partWeight != null) ? this.cfg.career.partWeight : 1;
    if (!this.state.career) this.state.career = this._careerDefaults();
    this.state.career.lean[line] = (this.state.career.lean[line] || 0) + w;
    this.state.career.reset = false;
  };

  // 钻探机零件加成：Lv.4/6/8 各 +1，Lv.9 再 +2（共 +5）
  Progress.prototype.drillPartsBonus = function (lv) {
    lv = lv || this.partLevel("drill");
    var m = this.cfg.modifiers || {};
    var levels = m.drillPartsLevels || [4, 6, 8];
    var n = 0;
    for (var i = 0; i < levels.length; i++) if (lv >= levels[i]) n += 1;
    if (lv >= 9) n += (m.drillPartsLevel9Bonus != null ? m.drillPartsLevel9Bonus : 2);
    return n;
  };

  // 本局飞船属性（v2.4）：全部按比例成长 + 近月精控
  Progress.prototype.shipStats = function () {
    var cfg = this.cfg, p = cfg.physics, m = cfg.modifiers, lv = this.state.levels;
    var e = (lv.engine || 1) - 1, t = (lv.tank || 1) - 1, g = (lv.gear || 1) - 1;
    var st = (lv.stabilizer || 1) - 1, r = (lv.rcs || 1) - 1, d = (lv.drill || 1) - 1;
    var thrustMult = Math.pow(m.engineThrustMultPerLevel || 1.10, e);
    var fuelMult = Math.pow(m.engineFuelMultPerLevel || 1.05, e);
    var tankBase = m.tankFuelBase != null ? m.tankFuelBase : 60;
    var tankMult = Math.pow(m.tankFuelMultPerLevel || 1.25, t);
    return {
      thrust: p.thrust * thrustMult,
      fuelPushPerSec: p.fuelPushPerSec * fuelMult,
      fuelMax: tankBase * tankMult,
      safeMaxVy: p.safeMaxVy + (m.gearVyPerLevel != null ? m.gearVyPerLevel : 4) * g,
      safeMaxVx: p.safeMaxVx + (m.gearVxPerLevel != null ? m.gearVxPerLevel : 3) * g,
      strafeDamp: p.strafeDamp + (m.stabilizerDampPerLevel != null ? m.stabilizerDampPerLevel : 0.08) * st,
      strafeAccel: p.strafeAccel * Math.pow(m.rcsAccelMultPerLevel || 1.08, r),
      fuelStrafePerSec: p.fuelStrafePerSec * Math.pow(m.rcsFuelMultPerLevel || 1.03, r),
      nearGroundHeight: m.nearGroundHeight != null ? m.nearGroundHeight : 260,
      nearGroundPrecision: (m.nearGroundPrecisionPerLevel || 0) * g,
      nearGroundDamp: (m.nearGroundDampPerLevel || 0) * g,
      drillOrePct: (m.drillOrePerLevel || 0.10) * d,
      drillParts: this.drillPartsBonus(lv.drill || 1)
    };
  };

  // 矿区列表（带解锁与首通状态；unlocked 仅作旧字段保留，玩法已按等级自动匹配）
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

  // 采矿收益（纯计算，不改状态）：五星倍率 × 钻探机矿石加成；首通 +50%；4★ +1 零件、5★ +2 零件；钻探机加成见 drillPartsBonus
  // v3.0 P0 M2：platformOreMult 为所选平台收益倍率（高产台 >1，缓冲台 <1）
  Progress.prototype.computeReward = function (zoneId, stars, firstClear, platformOreMult) {
    var cfg = this.cfg, zone = cfg.zones[zoneId];
    if (!zone) return null;
    var e = cfg.economy || { starMult: [1.0, 1.2, 1.45, 1.75, 2.2], firstClearOreMult: 0.5 };
    var m = cfg.modifiers || {};
    var drillLv = this.partLevel("drill");
    var drillPct = (m.drillOrePerLevel || 0.10) * (drillLv - 1);
    var s = Math.max(1, Math.min(5, Math.floor(stars || 1)));
    var mult = e.starMult[s - 1] != null ? e.starMult[s - 1] : 1;
    var platMult = platformOreMult != null ? platformOreMult : 1;
    var ore = Math.round(zone.baseOre * mult * platMult * (1 + drillPct));
    var firstClearBonus = firstClear ? Math.round(zone.baseOre * platMult * (e.firstClearOreMult || 0.5) * (1 + drillPct)) : 0;
    var drillParts = this.drillPartsBonus(drillLv);
    var starParts = s >= 5 ? 2 : (s >= 4 ? 1 : 0);
    var parts = (zone.baseParts || 0) + starParts + drillParts;
    return { ore: ore, firstClearBonus: firstClearBonus, parts: parts, mult: mult, platMult: platMult, drillPct: drillPct, firstClear: !!firstClear, drillParts: drillParts, starParts: starParts };
  };

  // 维修报价：矿区基础维修费 × 船体等级系数 × 损坏系数
  Progress.prototype.repairCost = function (zoneId, damage, tier) {
    var cfg = this.cfg, z = cfg.zones && cfg.zones[zoneId];
    if (!z) return 0;
    var rc = cfg.repair || { tierMultPerLevel: 0.08, light: 0.6, mid: 1.0, heavy: 1.6, timeout: 0.3 };
    var base = z.repairCost || 0;
    if (!base) return 0;
    var t = tier != null ? tier : this.shipTier();
    var tm = 1 + (rc.tierMultPerLevel != null ? rc.tierMultPerLevel : 0.08) * (Math.max(1, t) - 1);
    var dm = rc[damage] != null ? rc[damage] : 1;
    return Math.max(1, Math.round(base * tm * dm));
  };

  // 结算入账：成功发矿石/零件并记录最佳星级与首通；失败按损坏维修费扣矿石（有免修券自动抵扣）
  Progress.prototype.applyResult = function (result) {
    var cfg = this.cfg, zone = cfg.zones && cfg.zones[result.zoneId];
    if (!zone) return null;
    var rw;
    if (result.success) {
      var first = !this.state.cleared[result.zoneId];
      var platMult = result.targetPlatform && result.targetPlatform.oreMult != null ? result.targetPlatform.oreMult : 1;
      var calc = this.computeReward(result.zoneId, result.stars, first, platMult);
      this.state.ore += calc.ore + calc.firstClearBonus;
      this.state.parts += calc.parts;
      this.state.oreMined += calc.ore + calc.firstClearBonus;
      var prev = this.state.cleared[result.zoneId] || 0;
      if (result.stars > prev) this.state.cleared[result.zoneId] = result.stars;
      rw = {
        success: true, ore: calc.ore, firstClear: first, firstClearBonus: calc.firstClearBonus,
        parts: calc.parts, mult: calc.mult, drillPct: calc.drillPct,
        repairCost: 0, repairPaid: 0, couponUsed: 0, totalOre: calc.ore + calc.firstClearBonus, totalParts: calc.parts
      };
    } else {
      var cost = (result.repairCost != null && result.repairCost >= 0) ? Math.round(result.repairCost) : (zone.repairCost || 0);
      var paid = 0, couponUsed = 0;
      if (this.state.supply && this.state.supply.coupons > 0 && cost > 0) {
        this.state.supply.coupons -= 1;
        couponUsed = 1;
        paid = 0;
      } else {
        paid = Math.min(this.state.ore, cost);
        this.state.ore -= paid;
      }
      rw = {
        success: false, ore: 0, firstClear: false, firstClearBonus: 0, parts: 0, mult: 0, drillPct: 0,
        repairCost: cost, repairPaid: paid, couponUsed: couponUsed, totalOre: 0, totalParts: 0
      };
      // v3.0.1：记下本局失误原因（AI 检测据此对症推荐部件）
      var fc = failCodesFromReasons(result.reasons);
      if (fc.length) {
        if (!this.state.failLog) this.state.failLog = [];
        this.state.failLog.push({ codes: fc, z: result.zoneId || "", t: Math.max(1, Math.min(9, result.shipTier || 1)) });
        while (this.state.failLog.length > FAIL_LOG_MAX) this.state.failLog.shift();
      }
    }
    this.state.runs += 1;
    result.rewards = rw;
    // v3.1 N1：章节任务判定与进度推进（开关关闭则不写入）
    result.chapter = this.applyChapterProgress(result);
    // v3.1 N4：委托完成固定小奖入账（先记委托奖；职业加权按单局封顶余量叠加）
    var mbOre = 0, mbLabel = "";
    if (result.success && result.chapter) {
      var mb = result.chapter.mission && result.chapter.mission.bonus > 0 ? result.chapter.mission.bonus : 0;
      mbLabel = (result.chapter.mission && result.chapter.mission.label) || "";
      if (mb > 0) {
        rw.missionBonus = mb;
        rw.ore += mb; rw.totalOre += mb;
        this.state.ore += mb; this.state.oreMined += mb;
        mbOre = mb;
      }
    }
    // v3.1 N3：职业倾向加权入账（受单局封顶余量约束）+ 终章结局锁定
    result.career = this.applyCareerOnResult(result, rw, mbOre);
    // v3.1 P7：成就判定入账（一次性小额矿石，已解锁不重复发）+ 每日挑战记录
    result.achievement = this.evaluateAchievements(result, rw);
    result.daily = this.recordDailyResult(result, undefined, result.dailyMode);
    // v3.1 P2-A：平台/词条图鉴见过集合收集（纯记录，不发奖、不抬高经济）
    this._collectCodex(result);
    this.recordEnding(result, result.chapter);
    this.save();
    return rw;
  };

  // ================= v3.1 N1 章节任务链 =================

  Progress.prototype.storyEnabled = function () {
    return !!(this.cfg.story && this.cfg.story.enabled !== false && (this.cfg.story.chapters || []).length);
  };

  Progress.prototype.chapterList = function () {
    var self = this, ch = this.cfg.story && this.cfg.story.chapters || [];
    var st = this.state.chapter || this._chapterDefaults();
    return ch.map(function (c, i) {
      return self._chapterItem(c, i, st);
    });
  };

  Progress.prototype._chapterItem = function (c, i, st) {
    st = st || this.state.chapter || this._chapterDefaults();
    var unlocked = this.isChapterUnlocked(i, st);
    var goalDone = st.missions[i] >= ((c.goal && c.goal.count) || 1);
    return {
      id: c.id, zone: c.zone, order: c.order, name: c.name, client: c.client,
      brief: c.brief, risk: c.risk, goal: c.goal, unlock: c.unlock,
      missions: c.missions || [], tags: c.tags || [],
      index: i, unlocked: unlocked, done: !!st.done[i],
      stars: st.stars[i] || 0, missionsDone: st.missions[i] || 0,
      goalDone: goalDone, firstClear: !!st.firstClear[i],
      final: !!(c.unlock && c.unlock.final)
    };
  };

  Progress.prototype.currentChapter = function () {
    var list = this.chapterList();
    if (!list.length) return null;
    var idx = Math.min(this.state.chapter ? this.state.chapter.current : 0, list.length - 1);
    // 已通关当前章则推进到下一个未完成章
    while (idx < list.length - 1 && list[idx].done) idx += 1;
    return list[idx];
  };

  // v3.1 N3：读取存档当前章（不自动跳过已完成章），供标签 / 结局按章节节奏判定
  Progress.prototype._currentStoredChapter = function () {
    var list = this.chapterList();
    if (!list.length) return null;
    var idx = Math.min(this.state.chapter ? this.state.chapter.current : 0, list.length - 1);
    return list[idx];
  };

  Progress.prototype.isChapterUnlocked = function (index, st) {
    st = st || this.state.chapter || this._chapterDefaults();
    if (index <= 0) return true;
    return !!st.done[index - 1];
  };

  // 判定本章目标 / 局内委托是否达成（读 result）
  Progress.prototype._goalMet = function (goal, result) {
    if (!result.success) return false;
    var stars = result.stars || 0;
    var need = (goal && goal.stars) || 3;
    if (stars < need) return false;
    var hl = result.highlights || {};
    switch (goal.type) {
      case "richPlatform":
        return !!(result.targetPlatform && result.targetPlatform.kind === "rich");
      case "flawless":
        return !!hl.flawless;
      case "fuelSaver":
        return !!hl.fuelSaver;
      case "fuelLeft":
        var min = (goal.fuelMin != null) ? goal.fuelMin : 12;
        return (result.fuelLeft != null) && result.fuelLeft >= min;
      case "fast":
        return !!hl.fast;
      case "final":
        return !!(hl.flawless || hl.fuelSaver || hl.fast || hl.onTarget || hl.nearMiss > 0 ||
          (result.targetPlatform && result.targetPlatform.kind === "rich"));
      case "stars":
      default:
        return true;
    }
  };

  // v3.1 N2：按章任务池 + seed/round 确定性抽一个局内委托（同池不连续重复）
  Progress.prototype.pickMission = function (cfg, result) {
    var pool = (cfg && cfg.missions) || [];
    if (!pool.length) {
      // 无任务池：回退 N1 章节 goal 兜底
      var g = cfg && cfg.goal ? cfg.goal : { type: "stars", stars: 3 };
      return { id: "goal", type: g.type, name: "章节目标", desc: "", stars: g.stars, fuelMin: g.fuelMin };
    }
    var seed = (result && result.seed) || 0;
    var round = (result && result.round) || 0;
    var order = (cfg && cfg.order) || 0;
    var n = pool.length;
    var idx = ((round * 7 + seed + order) % n + n) % n;
    var m = pool[idx];
    return { id: m.id, type: m.type, name: m.name, desc: m.desc || "", stars: m.stars, fuelMin: m.fuelMin };
  };

  // v3.1 N2：抽环境词条（纯叙事，不改物理）
  Progress.prototype.pickTag = function (cfg, result) {
    var pool = (cfg && cfg.tags) || [];
    if (!pool.length) return "";
    var seed = (result && result.seed) || 0;
    var round = (result && result.round) || 0;
    var order = (cfg && cfg.order) || 0;
    var n = pool.length;
    var idx = ((round * 13 + seed + order * 5) % n + n) % n;
    return pool[idx];
  };

  // v3.1 N2：失败主因 → 委托人短评
  Progress.prototype._failQuip = function (cfg, result) {
    var fq = (this.cfg.story && this.cfg.story.failQuips) || {};
    var reasons = (result && result.reasons) || [];
    var join = reasons.join("、");
    var map = [
      ["vy", /垂直速度过大/], ["vx", /水平速度过大/],
      ["off", /偏离目标平台/], ["crash", /落入陨石坑|撞上地形|地形/],
      ["meteor", /被陨石击中/], ["timeout", /任务超时/], ["fuel", /燃料|余油/]
    ];
    for (var i = 0; i < map.length; i++) {
      if (map[i][1].test(join)) return this._pickFromPool(fq[map[i][0]], result, map[i][0]);
    }
    var q = cfg.quips || {};
    return this._pickFromPool(q.shaky, result, "shaky");
  };

  // v3.1 N4：主因 code → 可执行改进提示（失败结算一行）
  Progress.prototype._failHint = function (result) {
    if (!this.storyEnabled()) return "";
    var fh = (this.cfg.story && this.cfg.story.failHints) || {};
    var reasons = (result && result.reasons) || [];
    var join = reasons.join("、");
    var map = [
      ["vy", /垂直速度过大/], ["vx", /水平速度过大/],
      ["off", /偏离目标平台/], ["crash", /落入陨石坑|撞上地形|地形/],
      ["meteor", /被陨石击中/], ["timeout", /任务超时/], ["fuel", /燃料|余油/]
    ];
    for (var i = 0; i < map.length; i++) {
      if (map[i][1].test(join)) return fh[map[i][0]] || "";
    }
    return "";
  };

  // v3.1 N4：文案池确定性取条（数组池按 seed/round/order/salt 取一条；字符串/空池回退兜底）
  Progress.prototype._pickFromPool = function (pool, result, salt) {
    if (pool == null) return "";
    var arr = Array.isArray(pool) ? pool : [pool];
    arr = arr.filter(function (x) { return x != null && x !== ""; });
    if (!arr.length) return "";
    if (arr.length === 1) return arr[0];
    var seed = (result && result.seed) || 0;
    var round = (result && result.round) || 0;
    var order = (result && result.chapter && result.chapter.order) || 0;
    var s = String(salt || "");
    var off = s.length ? s.charCodeAt(0) : 0;
    var idx = Math.abs(round * 13 + seed + order * 7 + off) % arr.length;
    return arr[idx];
  };

  // v3.1 N2：成功评语按高光组合拼接（主评语 + 高光追加，固定顺序去重）
  Progress.prototype._composeQuip = function (cfg, result, goalDone) {
    var q = cfg.quips || {};
    if (!result.success) return this._failQuip(cfg, result);
    var stars = result.stars || 0;
    var hl = result.highlights || {};
    var baseKey = stars >= 5 && hl.flawless ? "perfect" : (stars >= 4 ? "steady" : "shaky");
    var base = this._pickFromPool(q[baseKey], result, baseKey);
    var tags = (this.cfg.story && this.cfg.story.highlightTags) || {};
    var extra = [];
    var push = function (key) {
      var t = this._pickFromPool(tags[key], result, key);
      if (t && extra.indexOf(t) < 0) extra.push(t);
    }.bind(this);
    if (hl.flawless) push("flawless");
    if (hl.fuelSaver) push("fuelSaver");
    if (hl.fast) push("fast");
    if (hl.onTarget) push("onTarget");
    if (result.targetPlatform && result.targetPlatform.kind === "rich") push("richPlatform");
    if (hl.nearMiss > 0) push("nearMiss");
    // 最多两条追加，窄屏不溢出
    extra = extra.slice(0, 2);
    return extra.length ? base + " · " + extra.join("、") : base;
  };

  Progress.prototype.applyChapterProgress = function (result) {
    if (!this.storyEnabled()) return null;
    var ch = this.cfg.story.chapters, st = this.state.chapter;
    var idx = Math.min(st.current, ch.length - 1);
    var cfg = ch[idx];
    if (!cfg) return null;
    var item = this._chapterItem(cfg, idx, st);
    var goalDone = this._goalMet(cfg.goal, result);
    // v3.1 N2：抽本局委托与环境词条，判定委托是否完成
    var mission = this.pickMission(cfg, result);
    var tag = this.pickTag(cfg, result);
    var missionDone = this._goalMet(mission, result);
    var unlockedNext = false, completed = false;

    if (result.success) {
      // 仅目标达标的局才计入章节星级 / 任务次数，避免非目标局抬高通关门槛
      if (goalDone) {
        if ((result.stars || 0) > st.stars[idx]) st.stars[idx] = result.stars || 0;
        st.missions[idx] = Math.max(st.missions[idx] || 0, (cfg.goal.count || 1));
      }
      // 通关条件：目标达标 且 累计星级 / 成功局数满足 unlock
      var u = cfg.unlock || {};
      var starOk = st.stars[idx] >= (u.stars || 0);
      var runsOk = !u.runs || (st.missions[idx] >= 1);
      if (!st.done[idx] && goalDone && starOk && runsOk) {
        st.done[idx] = true;
        st.firstClear[idx] = true;
        completed = true;
        if (idx < ch.length - 1) { st.current = idx + 1; unlockedNext = true; }
      } else if (st.done[idx]) {
        completed = true;
      }
    }

    var quip = this._composeQuip(cfg, result, goalDone);
    var mb = this.missionBonusReward(result, missionDone);
    var hint = this._failHint(result);
    return {
      index: idx, order: cfg.order, id: cfg.id, name: cfg.name, zone: cfg.zone,
      goalDone: goalDone, completed: completed, unlockedNext: unlockedNext,
      stars: st.stars[idx], missions: st.missions[idx],
      message: quip, hint: hint,
      mission: { id: mission.id, type: mission.type, name: mission.name, desc: mission.desc, tag: tag, done: missionDone, bonus: mb.ore, label: mb.label }
    };
  };
  Progress.prototype.chapterProgress = function (index) {
    var list = this.chapterList();
    return list[index] || null;
  };

  // ================= v3.1 N3 职业倾向 / 标签 / 加权 / 洗点 / 结局 =================

  Progress.prototype.careerEnabled = function () {
    return !!(this.cfg.career && this.cfg.career.enabled !== false && this.storyEnabled());
  };

  // 读取三线历史投入倾向（旧档按等级基线补累计）
  Progress.prototype.leanValues = function () {
    var c = this.cfg.career;
    var d = { steady: 0, rich: 0, agile: 0 };
    if (!this.careerEnabled()) return d;
    var saved = (this.state.career && this.state.career.lean) || {};
    var w = (c.partWeight != null) ? c.partWeight : 1;
    var self = this;
    Object.keys(d).forEach(function (k) {
      if (typeof saved[k] === "number" && isFinite(saved[k])) { d[k] = Math.max(0, Math.floor(saved[k])); return; }
      // 旧档补累计：线内部件 (level − 1) × 权重
      var parts = (c.lines[k] && c.lines[k].parts) || [];
      var acc = 0;
      parts.forEach(function (p) { acc += Math.max(0, self.partLevel(p) - 1); });
      d[k] = acc * w;
    });
    return d;
  };

  // 标签判定：混合新手 / 老机长 / 拓矿者 / 尖兵；前 labelChapter 章强制混合
  Progress.prototype.careerLabel = function () {
    if (!this.careerEnabled()) return { line: null, name: "", hybrid: true };
    var c = this.cfg.career, lb = c.label || {};
    var lean = this.leanValues();
    var keys = Object.keys(lean);
    var leader = keys[0], second = keys[1];
    keys.forEach(function (k) {
      if (lean[k] > lean[leader]) { second = leader; leader = k; }
      else if (k !== leader) second = k;
    });
    var minLead = lb.minLead != null ? lb.minLead : 2;
    var minSum = lb.minSum != null ? lb.minSum : 4;
    var sum = lean.steady + lean.rich + lean.agile;
    var cur = this._currentStoredChapter();
    var order = cur ? (cur.order || 1) : 1;
    var labelChapter = lb.labelChapter != null ? lb.labelChapter : 4;
    if (sum < minSum || lean[leader] - lean[second] < minLead || order < labelChapter) {
      return { line: null, name: lb.hybridName || "混合新手", hybrid: true };
    }
    var line = c.lines[leader] || {};
    return { line: leader, name: line.name || leader, hybrid: false, alias: line.alias || "" };
  };

  // 本局委托 / 高光类型 → 命中线 + 固定额度（成功局入账）
  Progress.prototype.careerBonus = function (goalType, result) {
    if (!this.careerEnabled() || !result.success) return { line: null, ore: 0 };
    var bonus = (this.cfg.career.bonus || {})[goalType];
    if (!bonus) return { line: null, ore: 0 };
    var label = this.careerLabel();
    var keys = Object.keys(bonus);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === label.line) return { line: keys[i], ore: bonus[keys[i]] };
    }
    return { line: null, ore: 0 };
  };

  // 成功局叠小额倾向加成，写 result.career 上下文；career 小奖受单局封顶余量约束
  Progress.prototype.applyCareerOnResult = function (result, reward, alreadyBonus) {
    if (!this.careerEnabled() || !result.success) return null;
    var mission = result.mission || {};
    var type = mission.type || (result.targetPlatform && result.targetPlatform.kind === "rich" ? "richPlatform" : "stars");
    var b = this.careerBonus(type, result);
    var mb = this.missionBonusCfg();
    var cap = mb.maxPerRun != null ? mb.maxPerRun : 2;
    var room = Math.max(0, cap - (alreadyBonus || 0));
    var applied = Math.min(b.ore, room);
    if (applied > 0 && reward) {
      reward.ore += applied;
      reward.totalOre += applied;
      if (reward.missionBonus == null) reward.missionBonus = 0;
    }
    var label = this.careerLabel();
    return { label: label.name, line: label.line, bonus: applied, bonusLine: b.line };
  };

  // 终章通关时锁首通结局（不被后续局覆盖）
  Progress.prototype.recordEnding = function (result, chapterCtx) {
    if (!this.careerEnabled() || !chapterCtx) return null;
    var cfg = this.cfg.career;
    var isFinal = !!(this.cfg.story.chapters[chapterCtx.index] && this.cfg.story.chapters[chapterCtx.index].unlock && this.cfg.story.chapters[chapterCtx.index].unlock.final);
    if (!isFinal || !chapterCtx.completed) return null;
    if (this.state.career && this.state.career.ending) return this.state.career.ending; // 首通锁定
    var label = this.careerLabel();
    var line = label.hybrid ? "hybrid" : label.line;
    var text = label.hybrid ? cfg.endingHybrid : (cfg.lines[label.line] && cfg.lines[label.line].ending) || cfg.endingHybrid;
    var ending = { line: line, text: text, clearedAt: chapterCtx.index };
    if (!this.state.career) this.state.career = this._careerDefaults();
    this.state.career.ending = ending;
    return ending;
  };

  // 洗点：扣矿石、清空倾向、保留部件等级 / 章节 / 结局
  Progress.prototype.resetCareer = function () {
    if (!this.careerEnabled()) return { ok: false, code: "disabled" };
    var cost = (this.cfg.career.reset && this.cfg.career.reset.oreCost) || 30;
    if (this.state.ore < cost) return { ok: false, code: "not_enough_ore", cost: cost };
    this.state.ore -= cost;
    if (!this.state.career) this.state.career = this._careerDefaults();
    this.state.career.lean = { steady: 0, rich: 0, agile: 0 };
    this.state.career.reset = true;
    this.save();
    return { ok: true, cost: cost };
  };

  Progress.prototype.careerSummary = function () {
    var label = this.careerLabel();
    var lean = this.leanValues();
    var ending = (this.state.career && this.state.career.ending) || null;
    return { label: label.name, line: label.line, hybrid: label.hybrid, lean: lean, ending: ending };
  };

  // ================= v3.1 N4 委托完成固定小奖 =================

  Progress.prototype.missionBonusCfg = function () {
    var mb = (this.cfg.story && this.cfg.story.missionBonus) || {};
    return {
      enabled: mb.enabled !== false,
      ore: mb.ore != null ? mb.ore : 2,
      maxPerRun: mb.maxPerRun != null ? mb.maxPerRun : 2,
      label: mb.label || "委托完成"
    };
  };

  // 委托完成小奖：仅成功且 missionDone；返回额度（受单局封顶约束）
  Progress.prototype.missionBonusReward = function (result, missionDone) {
    var cfg = this.missionBonusCfg();
    if (!cfg.enabled || !this.storyEnabled() || !result.success || !missionDone) return { ore: 0, label: cfg.label };
    return { ore: cfg.ore, label: cfg.label };
  };

  // ================= v2.4 月面补给站（原创分享玩法） =================
  Progress.prototype.supplyCfg = function () {
    return this.cfg.supply || {
      oreMin: 1, oreMax: 4, orePerLevel: 0, couponChance: 0.12, couponPerLevel: 0.01,
      partChance: 0.06, partPerLevel: 0.01, badgeChance: 0.15, badgePerLevel: 0.01, badgeDupOre: 2,
      levels: [{ level: 1, name: "临时补给点", miles: 0 }, { level: 2, name: "轨道补给站", miles: 5 }, { level: 3, name: "月面货运站", miles: 15 }, { level: 4, name: "星际中转港", miles: 30 }, { level: 5, name: "月神补给基地", miles: 60 }],
      gift: { ore: 50, parts: 2, coupons: 1 },
      themes: [{ name: "月球地标", badges: ["静海", "澄海", "风暴洋", "雨海", "南极", "月桂树", "玉兔号", "环形山", "地球升起"] }]
    };
  };

  Progress.prototype.supplyLevelInfo = function () {
    var sc = this.supplyCfg(), levels = sc.levels || [];
    var miles = (this.state.supply && this.state.supply.miles) || 0;
    var cur = levels[0] || { level: 1, name: "临时补给点", miles: 0 };
    var next = null;
    for (var i = 0; i < levels.length; i++) {
      if (miles >= levels[i].miles) { cur = levels[i]; next = levels[i + 1] || null; }
    }
    return { level: cur.level || 1, name: cur.name || "临时补给点", miles: miles, next: next };
  };

  Progress.prototype.supplyTheme = function () {
    var sc = this.supplyCfg(), themes = sc.themes || [];
    var idx = (this.state.supply && this.state.supply.themeIndex) || 0;
    return { themeIndex: idx, theme: themes[idx % themes.length] || { name: "月球地标", badges: [] }, cycle: Math.floor(idx / Math.max(1, themes.length)) };
  };

  Progress.prototype.supplyBadgeKey = function (themeIndex, badgeIdx) { return themeIndex + "-" + badgeIdx; };

  Progress.prototype.supplyBadgeProgress = function () {
    var info = this.supplyTheme(), total = (info.theme.badges || []).length, got = 0;
    for (var i = 0; i < total; i++) if (this.state.supply.badges[this.supplyBadgeKey(info.themeIndex, i)]) got += 1;
    return { themeName: info.theme.name, total: total, got: got, badges: info.theme.badges || [], themeIndex: info.themeIndex };
  };

  // 开一箱补给舱（每个分享动作调用一次）：里程 +1、按补给站等级发奖、纪念章优先出未收集、集齐发月神礼包并切主题
  Progress.prototype.supplyOpen = function (rng) {
    rng = typeof rng === "function" ? rng : Math.random;
    var sc = this.supplyCfg(), s = this.state.supply;
    var beforeLvl = this.supplyLevelInfo().level;
    s.miles = (s.miles || 0) + 1;
    s.opened = (s.opened || 0) + 1;
    var after = this.supplyLevelInfo();
    var lvl = after.level;
    // 矿石：oreMin..oreMax + (lvl-1)*orePerLevel（N4 起等级不再叠矿石区间）
    var lo = sc.oreMin, hi = sc.oreMax + (lvl - 1) * (sc.orePerLevel || 0);
    var ore = lo + Math.floor(rng() * (hi - lo + 1));
    var clamp01 = function (v) { return Math.max(0, Math.min(0.5, v)); };
    var coupon = rng() < clamp01((sc.couponChance || 0) + (lvl - 1) * (sc.couponPerLevel || 0));
    var part = rng() < clamp01((sc.partChance || 0) + (lvl - 1) * (sc.partPerLevel || 0));
    var badgeHit = rng() < clamp01((sc.badgeChance || 0) + (lvl - 1) * (sc.badgePerLevel || 0));
    var badge = null, gift = false, giftInfo = null;
    if (badgeHit) {
      var info = this.supplyTheme(), badges = info.theme.badges || [];
      var missing = [];
      for (var i = 0; i < badges.length; i++) if (!s.badges[this.supplyBadgeKey(info.themeIndex, i)]) missing.push(i);
      if (missing.length) {
        var bi = missing[Math.floor(rng() * missing.length)];
        s.badges[this.supplyBadgeKey(info.themeIndex, bi)] = true;
        badge = { index: bi, name: badges[bi], dup: false, theme: info.theme.name };
        // 集齐本轮 → 月神礼包 + 切下一主题
        var all = true;
        for (var j = 0; j < badges.length; j++) if (!s.badges[this.supplyBadgeKey(info.themeIndex, j)]) { all = false; break; }
        if (all && badges.length > 0) {
          var g = sc.gift || { ore: 50, parts: 2, coupons: 1 };
          s.themeIndex = info.themeIndex + 1;
          s.gifts = (s.gifts || 0) + 1;
          ore += g.ore || 0; this.state.parts += g.parts || 0; s.coupons += g.coupons || 0;
          gift = true; giftInfo = { ore: g.ore || 0, parts: g.parts || 0, coupons: g.coupons || 0, theme: info.theme.name, nextTheme: this.supplyTheme().theme.name };
        }
      } else {
        ore += sc.badgeDupOre || 3;
        badge = { index: -1, name: "重复纪念章", dup: true, theme: info.theme.name };
      }
    }
    this.state.ore += ore;
    s.totalOre = (s.totalOre || 0) + ore;
    if (part) this.state.parts += 1;
    if (coupon) s.coupons += 1;
    this.state.shareStats.boxes = (this.state.shareStats.boxes || 0) + 1;
    this.save();
    return {
      ore: ore, part: part ? 1 : 0, coupon: coupon ? 1 : 0, badge: badge, gift: gift, giftInfo: giftInfo,
      levelBefore: beforeLvl, levelAfter: lvl, levelUp: after.level > beforeLvl ? { from: beforeLvl, to: after.level, name: after.name } : null,
      progress: this.supplyBadgeProgress(), levelInfo: after
    };
  };

  // ================= v3.1 P7 留存钩子：每日挑战 / 成就 / 档案 =================

  Progress.prototype.dailyCfg = function () {
    var d = this.cfg.daily || {};
    return {
      enabled: d.enabled !== false,
      seedSalt: d.seedSalt != null ? d.seedSalt : 0,
      targetStars: d.targetStars != null ? d.targetStars : 3,
      reward: d.reward || { enabled: true, ore: 3, label: "每日挑战" },
      copy: d.copy || {}
    };
  };

  Progress.prototype.achievementsEnabled = function () {
    return !!(this.cfg.achievements && this.cfg.achievements.enabled !== false);
  };

  // 当日日期字符串（本机日历 YYYY-MM-DD）；可显式传入便于测试复现
  Progress.prototype._todayStr = function (nowDate) {
    if (typeof nowDate === "string" && nowDate) return nowDate.slice(0, 10);
    var d = new Date();
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  };

  // 按日期派生确定性种子（同一天恒定、跨天变化）
  Progress.prototype._dailySeed = function (dayStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayStr || "");
    var dayCode = m ? (Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3])) : 0;
    var salt = this.dailyCfg().seedSalt;
    return ((dayCode ^ salt ^ 0x9e3779b9) >>> 0);
  };

  // 当日挑战配置：日期不一致时重置并重抽组合；返回当日状态
  Progress.prototype.dailyChallenge = function (nowDate) {
    var dc = this.dailyCfg(), st = this.state.daily;
    var day = this._todayStr(nowDate);
    if (st.date !== day) {
      var seed = this._dailySeed(day);
      var rng = root.Lunar && root.Lunar.mulberry32 ? root.Lunar.mulberry32(seed) : function () { return 0; };
      var zones = (this.cfg.zoneOrder && this.cfg.zoneOrder.length) ? this.cfg.zoneOrder : Object.keys(this.cfg.zones || {});
      var plats = ["main", "rich", "buffer"];
      var tags = [];
      (this.cfg.story && this.cfg.story.chapters || []).forEach(function (ch) {
        (ch.tags || []).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); });
      });
      st.date = day;
      st.seed = seed;
      st.zoneId = zones[Math.floor(rng() * zones.length)] || "";
      st.platform = plats[Math.floor(rng() * plats.length)];
      st.tag = tags.length ? tags[Math.floor(rng() * tags.length)] : "";
      st.bestStars = 0; st.bestScore = 0; st.done = false; st.runs = 0;
    }
    return {
      date: st.date, seed: st.seed, zoneId: st.zoneId, platform: st.platform, tag: st.tag,
      bestStars: st.bestStars, bestScore: st.bestScore, done: st.done, runs: st.runs
    };
  };

  // 挑战局入账：runs+1；成功且达门槛置 done、更新最佳；返回当日状态
  Progress.prototype.recordDailyResult = function (result, nowDate, dailyMode) {
    if (root.__P7DBG) console.log("[daily] dailyMode=", dailyMode, "result.dailyMode=", result && result.dailyMode, "success=", result && result.success);
    if (!this.dailyCfg().enabled) return this.dailyChallenge(nowDate);
    var st = this.state.daily;
    this.dailyChallenge(nowDate);
    st.runs += 1;
    if (result && result.success) {
      var stars = clampInt(result.stars, 0, 5);
      var score = this._resultScore(result);
      var hit = stars >= this.dailyCfg().targetStars;
      if (hit) st.done = true;
      if (stars > st.bestStars || (stars === st.bestStars && score > st.bestScore)) {
        st.bestStars = stars; st.bestScore = score;
      }
      // 当日首次达标给一次性小额矿石；仅挑战模式发放，同日重复达标不重复发
      var rew = this.dailyCfg().reward || {};
      var awarded = 0;
      if (dailyMode && rew.enabled !== false && hit && !st._rewarded) {
        awarded = rew.ore != null ? rew.ore : 3;
        st._rewarded = true;
      }
      if (result.rewards) {
        result.rewards.dailyBonus = awarded;
        if (awarded > 0) {
          result.rewards.ore += awarded; result.rewards.totalOre += awarded;
          this.state.ore += awarded; this.state.oreMined += awarded;
        }
      }
    }
    this._recordDailyHistory(st);
    return {
      date: st.date, seed: st.seed, zoneId: st.zoneId, platform: st.platform, tag: st.tag,
      bestStars: st.bestStars, bestScore: st.bestScore, done: st.done, runs: st.runs, rewarded: !!st._rewarded
    };
  };

  // v3.1 P2-B：把当日最佳写回历史表（同日覆盖、按 date 去重、超上限裁剪）；纯失败日不建条
  Progress.prototype._recordDailyHistory = function (st) {
    if (!st || !st.date) return;
    if (st.bestStars <= 0 && !st.done) return;
    var hist = Array.isArray(st.history) ? st.history : [];
    var idx = -1;
    for (var i = 0; i < hist.length; i++) {
      if (hist[i].date === st.date) { idx = i; break; }
    }
    var rec = {
      date: st.date,
      bestStars: clampInt(st.bestStars, 0, 5),
      bestScore: Math.max(0, Math.floor(Number(st.bestScore) || 0)),
      runs: clampInt(st.runs, 0, 1e9),
      zoneId: st.zoneId || "",
      platform: ["main", "rich", "buffer"].indexOf(st.platform) >= 0 ? st.platform : "main",
      tag: typeof st.tag === "string" ? st.tag.slice(0, 24) : "",
      done: !!st.done
    };
    if (idx >= 0) hist[idx] = rec; else hist.push(rec);
    var maxDays = (this.cfg.daily && this.cfg.daily.board && this.cfg.daily.board.maxDays) || 30;
    hist.sort(function (a, b) { return b.date < a.date ? -1 : (b.date > a.date ? 1 : 0); });
    st.history = hist.slice(0, maxDays);
  };

  // v3.1 P2-B：每日榜开关（复用挑战开关）
  Progress.prototype.dailyBoardEnabled = function () {
    return !!(this.cfg.daily && this.cfg.daily.enabled !== false);
  };

  // v3.1 P2-B：每日榜历史只读聚合（倒序）；五星记录由 leaderboard 派生
  Progress.prototype.dailyBoardSummary = function () {
    var st = this.state.daily || this._dailyDefaults();
    var hist = Array.isArray(st.history) ? st.history.slice() : [];
    hist.sort(function (a, b) { return b.date < a.date ? -1 : (b.date > a.date ? 1 : 0); });
    return {
      days: hist.length,
      history: hist,
      today: {
        date: st.date, bestStars: st.bestStars, bestScore: st.bestScore,
        done: st.done, runs: st.runs, zoneId: st.zoneId, platform: st.platform, tag: st.tag
      }
    };
  };

  // 复用排行榜计分口径算本局分数（仅用于挑战最佳比较，不入榜）
  Progress.prototype._resultScore = function (result) {
    var lb = null;
    try { lb = new root.Lunar.Leaderboard(this.cfg, null); } catch (e) { lb = null; }
    if (lb && typeof lb.computeScore === "function") {
      var d = lb.computeScore(this.cfg, result);
      return d ? d.total : 0;
    }
    return 0;
  };

  // 单条成就是否命中（累计型读 progress；其余按本局 result 即时判定）
  Progress.prototype._achHit = function (item, result, agg) {
    var hl = result && result.highlights;
    switch (item.type) {
      case "firstClear":
        return !!(result && result.success);
      case "zonesCleared":
        return agg.zonesCleared >= agg.zonesTotal;
      case "stars":
        return !!(result && result.success && clampInt(result.stars, 1, 5) >= (item.threshold || 5));
      case "flawless":
        return !!(hl && hl.flawless);
      case "nearMiss":
        return (agg.nearMiss || 0) >= (item.threshold || 5);
      case "fuelSaver":
        return !!(hl && hl.fuelSaver);
      case "fast":
        return !!(hl && hl.fast);
      case "careerLine": {
        var label = this.careerSummary();
        return !!(label.line && item.line && label.line === item.line);
      }
      default:
        return false;
    }
  };

  // 逐条目判定累计/解锁；首次解锁按条目额度入账（受单局封顶）；返回解锁清单
  Progress.prototype.evaluateAchievements = function (result, reward) {
    if (!this.achievementsEnabled()) return { unlocked: [], awarded: 0 };
    if (!result || !result.success) return { unlocked: [], awarded: 0 }; // 失败局不判定成就
    var cfg = this.cfg.achievements || {};
    var items = cfg.items || [];
    var cap = cfg.maxPerRun != null ? cfg.maxPerRun : 8;
    var agg = this._achAggregate(result);
    var unlocked = [], awarded = 0;
    var self = this;
    // 累计型：当值并入 progress（避免重复累计），达阈值解锁一次
    if (agg.nearMissDelta > 0) {
      this.state.ach.progress["near_miss"] = agg.nearMiss;
    }
    // 高光计数累计（成功局）：供驾驶档案聚合展示
    var hl = result && result.highlights;
    var hlStore = this.state.ach.hl;
    if (hl) {
      if (hl.flawless) hlStore.flawless += 1;
      if (hl.fuelSaver) hlStore.fuelSaver += 1;
      if (hl.fast) hlStore.fast += 1;
      hlStore.nearMiss += agg.nearMissDelta;
    }
    items.forEach(function (item) {
      if (!item || !item.id) return;
      if (self.state.ach.unlocked[item.id]) return; // 已解锁不重复发
      var hit = self._achHit(item, result, agg);
      if (!hit) return;
      var ore = item.ore != null ? item.ore : (cfg.reward && cfg.reward.ore != null ? cfg.reward.ore : 3);
      var room = Math.max(0, cap - awarded);
      var applied = Math.min(ore, room);
      self.state.ach.unlocked[item.id] = { at: self.state.runs, stars: clampInt(result.stars, 0, 5) };
      unlocked.push({ id: item.id, title: item.title || item.id, ore: applied });
      awarded += applied;
    });
    if (reward && awarded > 0) {
      // 成就一次性里程碑：叠在主矿石之上，进 reward.ore/totalOre 与 state.ore/oreMined；不抬高 firstClearBonus、parts、职业加权与榜分
      reward.achievement = awarded;
      reward.ore += awarded;
      reward.totalOre += awarded;
      this.state.ore += awarded;
      this.state.oreMined += awarded;
    }
    return { unlocked: unlocked, awarded: awarded };
  };

  // 成就聚合：已解锁矿区数、总数、累计擦肩（当值并入累计，供累计型判定）
  Progress.prototype._achAggregate = function (result) {
    var zones = Object.keys(this.cfg.zones || {});
    var cleared = 0;
    zones.forEach(function (z) { if (this.state.cleared[z]) cleared += 1; }, this);
    var nearMiss = Math.max(0, Math.floor(Number(result && result.nearMiss) || 0));
    var saved = this.state.ach.progress["near_miss"] || 0;
    return { zonesCleared: cleared, zonesTotal: zones.length, nearMiss: saved + nearMiss, nearMissDelta: nearMiss };
  };

  // 驾驶档案聚合（只读现有 state / 生涯，不新增采集）
  Progress.prototype.archiveSummary = function () {
    var label = this.careerSummary();
    var runs = this.state.runs || 0;
    // 从本机排行榜成功局记录聚合（高光计数；平台类型记录未存，最爱平台回退 —）
    var recs = [];
    try { if (root.Lunar.Leaderboard) { var lb = new root.Lunar.Leaderboard(this.cfg, null); recs = lb.state.records || []; } } catch (e) { recs = []; }
    var successes = 0, starsSum = 0, nearMiss = 0;
    recs.forEach(function (r) {
      successes += 1;
      starsSum += clampInt(r.stars, 0, 5);
      nearMiss += Math.floor(r.nearMiss || 0);
    });
    var avgStars = successes > 0 ? Math.round(starsSum / successes * 10) / 10 : null;
    var car = null;
    try { if (root.Lunar.Leaderboard) { var lb2 = new root.Lunar.Leaderboard(this.cfg, null); car = lb2.career(); } } catch (e) { car = null; }
    var hlStore = (this.state.ach && this.state.ach.hl) || { flawless: 0, fuelSaver: 0, fast: 0, nearMiss: 0 };
    return {
      style: label.name || "混合新手",
      line: label.line,
      hybrid: label.hybrid,
      avgStars: avgStars,
      favPlatform: null,
      highlights: { flawless: hlStore.flawless || 0, fuelSaver: hlStore.fuelSaver || 0, fast: hlStore.fast || 0, nearMiss: hlStore.nearMiss || 0 },
      streak: car ? car.streak : 0,
      bestStreak: car ? car.bestStreak : 0,
      successes: successes,
      failures: car ? car.failures : 0,
      successRate: car && car.successRate != null ? car.successRate : (runs ? successes / runs : 0),
      oreEarned: this.state.oreMined || 0,
      runs: runs
    };
  };

  // ================= v3.1 P2-A：平台/词条图鉴 =================

  Progress.prototype.codexEnabled = function () {
    return !!(this.cfg.codex && this.cfg.codex.enabled !== false);
  };

  // 收集当局平台 kind 与词条；纯记录去重，不产生奖励
  Progress.prototype._collectCodex = function (result) {
    if (!this.codexEnabled() || !result) return;
    var st = this.state.codex || this._codexDefaults();
    var validKinds = ["main", "rich", "buffer"];
    var pl = result.targetPlatform;
    if (pl && pl.kind && validKinds.indexOf(pl.kind) >= 0 && st.platforms.indexOf(pl.kind) < 0) {
      st.platforms.push(pl.kind);
    }
    var tag = (result.chapter && result.chapter.mission && result.chapter.mission.tag) || "";
    tag = String(tag || "").slice(0, 24);
    if (tag && st.tags.indexOf(tag) < 0) st.tags.push(tag);
    this.state.codex = st;
  };

  // 词条池：汇总章节 tags 去重（与每日挑战同一汇总口径）
  Progress.prototype._codexTagPool = function () {
    var pool = [];
    (this.cfg.story && this.cfg.story.chapters || []).forEach(function (ch) {
      (ch.tags || []).forEach(function (t) {
        t = String(t || "");
        if (t && pool.indexOf(t) < 0) pool.push(t);
      });
    });
    return pool;
  };

  // 图鉴聚合：平台清单 + 词条池，各自见过/未见过状态与计数
  Progress.prototype.codexSummary = function () {
    var cx = this.cfg.codex || {};
    var st = this.state.codex || this._codexDefaults();
    var platSeen = {}, tagSeen = {};
    st.platforms.forEach(function (k) { platSeen[k] = true; });
    st.tags.forEach(function (t) { tagSeen[t] = true; });
    var platforms = (cx.platforms || []).map(function (p) {
      return { id: p.id, label: p.label || p.id, desc: p.desc || "", seen: !!platSeen[p.id] };
    });
    var tags = this._codexTagPool().map(function (t) {
      return { text: t, seen: !!tagSeen[t] };
    });
    var platGot = platforms.filter(function (p) { return p.seen; }).length;
    var tagGot = tags.filter(function (t) { return t.seen; }).length;
    return {
      platforms: platforms,
      tags: tags,
      platGot: platGot, platTotal: platforms.length,
      tagGot: tagGot, tagTotal: tags.length
    };
  };

  // ===== v3.1 Track B：IAA 限次记账与发放（纯记账 + 可选增量，不抬高星级 / 零件 / 首通 / 职业加权 / 榜分） =====
  Progress.prototype.adsEnabled = function () {
    return !!(this.cfg.ads && this.cfg.ads.enabled !== false);
  };

  Progress.prototype._adsRollDay = function (today) {
    var st = this.state.ads || this._adsDefaults();
    var day = today || this._todayStr();
    if (st.date !== day) { st.date = day; st.day = { supplyExtra: 0 }; this.state.ads = st; }
    return st;
  };

  Progress.prototype._adsSlotCfg = function (slot) {
    var slots = (this.cfg.ads && this.cfg.ads.slots) || {};
    return slots[slot] || null;
  };

  Progress.prototype.adsSlotState = function (slot, today) {
    var base = { available: false, reason: "disabled", perRun: 0, perDay: 0, usedRun: 0, usedDay: 0, label: "", copy: "" };
    if (!this.adsEnabled()) return base;
    var cfgSlot = this._adsSlotCfg(slot);
    if (!cfgSlot) { base.reason = "unknown"; return base; }
    var st = this._adsRollDay(today);
    var perRun = cfgSlot.perRun || 0, perDay = cfgSlot.perDay || 0;
    var usedRun = st.run[slot] || 0, usedDay = st.day[slot] || 0;
    var runOk = perRun === 0 || usedRun < perRun;
    var dayOk = perDay === 0 || usedDay < perDay;
    var avail = runOk && dayOk;
    base.perRun = perRun; base.perDay = perDay; base.usedRun = usedRun; base.usedDay = usedDay;
    base.label = cfgSlot.label || ""; base.copy = cfgSlot.copy || "";
    base.available = avail;
    base.reason = avail ? "ok" : (usedRun >= perRun ? "run_limit" : "day_limit");
    return base;
  };

  Progress.prototype.canUseAdSlot = function (slot, today) { return this.adsSlotState(slot, today).available; };

  Progress.prototype.markAdWatched = function (slot, today) {
    if (!this.adsEnabled()) return false;
    var st = this._adsRollDay(today);
    if (st.run[slot] == null) st.run[slot] = 0;
    st.run[slot] += 1;
    if (st.day[slot] != null) st.day[slot] += 1;
    this.state.ads = st;
    return true;
  };

  // 新局清空 run 限次（main 开局调用）；day 计数随跨天滚动
  Progress.prototype.resetAdRun = function () {
    if (!this.state.ads) this.state.ads = this._adsDefaults();
    var slots = ["doubleOre", "repairWaiver", "supplyExtra", "revive"];
    var st = this.state.ads;
    slots.forEach(function (s) { st.run[s] = 0; });
  };

  // 双倍矿石：按本局已得矿石等额补发（不补零件 / 首通 / 职业 / 榜分）
  Progress.prototype.adRewardDoubleOre = function (amount) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (amount <= 0) return 0;
    this.state.ore += amount;
    this.state.oreMined += amount;
    return amount;
  };

  // 免修：返还本次已扣维修费（上限 repairPaid，不回补到超过结算前）
  Progress.prototype.adRepairWaiver = function (repairPaid) {
    var refund = Math.max(0, Math.floor(Number(repairPaid) || 0));
    if (refund <= 0) return 0;
    this.state.ore += refund;
    return refund;
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Progress = Progress;
})(typeof window !== "undefined" ? window : globalThis);