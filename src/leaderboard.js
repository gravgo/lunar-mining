// 登陆月球 v2.4 · 本机离线排行榜：总榜 Top 10、矿区纪录、生涯统计（五星倍率；旧 1-3 星记录保留兼容）（localStorage，单机无联网）
(function (root) {
  "use strict";

  var DEFAULT_SCORE = { baseOreMult: 10, starMult: [1.0, 1.2, 1.45, 1.75, 2.2], precisionMax: 60, fuelMult: 3, dodgeScore: 20, speedBase: 60, speedMult: 2 };
  var DEFAULT_ORDER = ["calm", "hills", "storm", "rain", "south"];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clampInt(v, a, b) { v = Math.floor(Number(v) || 0); return Math.max(a, Math.min(b, v)); }
  function num(v, d) { return typeof v === "number" && isFinite(v) ? v : d; }

  function defaultCareer() { return { runs: 0, successes: 0, failures: 0, streak: 0, bestStreak: 0, oreEarned: 0 }; }

  function computeScore(cfg, result) {
    var rc = (cfg && cfg.rank) || {};
    var sc = Object.assign({}, DEFAULT_SCORE, rc.score || {});
    var zone = cfg && cfg.zones && cfg.zones[result && result.zoneId];
    if (!zone) return null;
    var stars = clampInt(result.stars, 1, 5);
    var starMult = sc.starMult[stars - 1] != null ? sc.starMult[stars - 1] : 1;
    var base = Math.round((zone.baseOre || 0) * sc.baseOreMult * starMult);
    var offset = Math.max(0, num(result.offset, 0));
    var precision = Math.max(0, Math.round(sc.precisionMax - offset));
    var fuelLeft = Math.max(0, num(result.fuelLeft, 0));
    var fuel = Math.round(fuelLeft * sc.fuelMult);
    var dodged = Math.max(0, Math.round(num(result.dodged, 0)));
    var dodge = dodged * (sc.dodgeScore != null ? sc.dodgeScore : 20);
    var elapsed = Math.max(0, num(result.elapsed, 0));
    var speed = Math.max(0, Math.round((sc.speedBase - elapsed) * sc.speedMult));
    var total = Math.round(base + precision + fuel + dodge + speed);
    return { total: total, base: base, precision: precision, fuel: fuel, dodge: dodge, speed: speed, starMult: starMult };
  }

  function Leaderboard(cfg, storage) {
    this.cfg = cfg || {};
    this.storage = storage || null;
    this.rankCfg = this.cfg.rank || {};
    this.key = this.rankCfg.saveKey || "lunar_mining_rank_v1";
    this.defaultName = this.rankCfg.defaultName || "月面机长";
    this.nameMax = this.rankCfg.nameMax || 8;
    this.topN = this.rankCfg.topN || 10;
    this.keepRecords = this.rankCfg.keepRecords || 50;
    this._seq = 1;
    this.state = this._defaults();
    this.load();
  }

  Leaderboard.prototype._defaults = function () {
    return { v: 1, name: this.defaultName, records: [], career: defaultCareer() };
  };

  Leaderboard.prototype.sanitizeName = function (name) {
    var s = String(name == null ? "" : name).replace(/[<>&"'`]/g, "").replace(/[\u0000-\u001f]/g, "").trim();
    var arr = Array.from(s).slice(0, this.nameMax).join("");
    return arr || this.defaultName;
  };

  Leaderboard.prototype.sanitize = function (raw) {
    var d = this._defaults();
    if (!raw || typeof raw !== "object") return d;
    d.name = this.sanitizeName(raw.name);
    var car = (raw.career && typeof raw.career === "object") ? raw.career : {};
    d.career = {
      runs: clampInt(car.runs, 0, 1e9),
      successes: clampInt(car.successes, 0, 1e9),
      failures: clampInt(car.failures, 0, 1e9),
      streak: clampInt(car.streak, 0, 1e9),
      bestStreak: clampInt(car.bestStreak, 0, 1e9),
      oreEarned: clampInt(car.oreEarned, 0, 1e12)
    };
    if (d.career.runs < d.career.successes + d.career.failures) d.career.runs = d.career.successes + d.career.failures;
    var zones = (this.cfg && this.cfg.zones) || {};
    var recs = [];
    if (Array.isArray(raw.records)) {
      for (var i = 0; i < raw.records.length; i++) {
        var r = raw.records[i];
        if (!r || typeof r !== "object") continue;
        if (!zones[r.zoneId]) continue;
        var score = num(r.score, NaN);
        if (!isFinite(score) || score < 0) continue;
        var stars = clampInt(r.stars, 1, 5);
        recs.push({
          id: String(r.id || ("r" + i)),
          score: Math.round(score),
          zoneId: r.zoneId,
          zoneName: zones[r.zoneId].name || r.zoneId,
          stars: stars,
          elapsed: Math.max(0, Math.round(num(r.elapsed, 0) * 10) / 10),
          offset: Math.max(0, Math.round(num(r.offset, 0))),
          fuelLeft: Math.max(0, Math.round(num(r.fuelLeft, 0))),
          dodged: Math.max(0, Math.round(num(r.dodged, 0))),
          nearMiss: Math.max(0, Math.round(num(r.nearMiss, 0))),
          shipTier: clampInt(r.shipTier, 1, 9) || 1,
          shipName: typeof r.shipName === "string" ? Array.from(r.shipName).slice(0, 8).join("") : "",
          seed: Math.floor(num(r.seed, 0)),
          date: typeof r.date === "string" ? r.date.slice(0, 32) : "",
          ts: Math.max(0, num(r.ts, 0))
        });
      }
    }
    recs.sort(this._cmp);
    d.records = recs.slice(0, this.keepRecords);
    return d;
  };

  Leaderboard.prototype._cmp = function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    if (a.elapsed !== b.elapsed) return a.elapsed - b.elapsed;
    if (a.ts !== b.ts) return a.ts - b.ts;
    return String(a.id).localeCompare(String(b.id));
  };

  Leaderboard.prototype.load = function () {
    if (!this.storage) return this.state;
    try {
      var s = this.storage.getItem(this.key);
      if (s) this.state = this.sanitize(JSON.parse(s));
    } catch (e) { this.state = this._defaults(); }
    return this.state;
  };

  Leaderboard.prototype.save = function () {
    if (!this.storage) return false;
    try { this.storage.setItem(this.key, JSON.stringify(this.state)); return true; } catch (e) { return false; }
  };

  // 结算入账：失败也计生涯（成功/失败/连胜/累计矿石），但不计分、不入榜
  Leaderboard.prototype.addRun = function (result) {
    if (!result || typeof result !== "object") return { score: 0, rank: null, isRecord: false, isTop10: false, record: null, detail: null };
    var car = this.state.career;
    var success = !!result.success;
    car.runs += 1;
    if (success) {
      car.successes += 1;
      car.streak += 1;
      if (car.streak > car.bestStreak) car.bestStreak = car.streak;
    } else {
      car.failures += 1;
      car.streak = 0;
    }
    var earned = (result.rewards && isFinite(result.rewards.totalOre)) ? Math.max(0, Math.round(result.rewards.totalOre)) : 0;
    car.oreEarned += earned;
    if (!success) {
      this.save();
      return { score: 0, rank: null, isRecord: false, isTop10: false, record: null, detail: null };
    }
    var cfg = this.cfg, zone = cfg.zones && cfg.zones[result.zoneId];
    var detail = computeScore(cfg, result);
    if (!zone || !detail) { this.save(); return { score: 0, rank: null, isRecord: false, isTop10: false, record: null, detail: null }; }
    var prevBest = -1;
    for (var i = 0; i < this.state.records.length; i++) {
      if (this.state.records[i].score > prevBest) prevBest = this.state.records[i].score;
    }
    var now = Date.now();
    var rec = {
      id: "r" + now.toString(36) + "_" + (this._seq++),
      score: detail.total,
      zoneId: result.zoneId,
      zoneName: zone.name || result.zoneName || result.zoneId,
      stars: clampInt(result.stars, 1, 5),
      shipName: typeof result.shipName === "string" ? Array.from(result.shipName).slice(0, 8).join("") : "",
      elapsed: Math.max(0, Math.round(num(result.elapsed, 0) * 10) / 10),
      offset: Math.max(0, Math.round(num(result.offset, 0))),
      fuelLeft: Math.max(0, Math.round(num(result.fuelLeft, 0))),
      dodged: Math.max(0, Math.round(num(result.dodged, 0))),
      nearMiss: Math.max(0, Math.round(num(result.nearMiss, 0))),
      shipTier: clampInt(result.shipTier, 1, 9) || 1,
      seed: Math.floor(num(result.seed, 0)),
      date: typeof result.date === "string" ? result.date.slice(0, 32) : new Date(now).toISOString(),
      ts: num(result.ts, now)
    };
    var list = this.state.records.slice();
    list.push(rec);
    list.sort(this._cmp);
    var rank = list.indexOf(rec) + 1;
    for (var j = 0; j < list.length && j < this.keepRecords; j++) {
      if (list[j].id === rec.id) { rank = j + 1; break; }
    }
    var kept = list.slice(0, this.keepRecords);
    var inKept = kept.some(function (x) { return x.id === rec.id; });
    this.state.records = kept;
    this.save();
    return {
      score: detail.total, detail: detail,
      rank: inKept ? rank : null,
      isRecord: detail.total > prevBest,
      isTop10: inKept && rank <= this.topN,
      record: rec
    };
  };

  Leaderboard.prototype.top = function (n) {
    var k = n != null ? n : this.topN;
    return clone(this.state.records.slice(0, k));
  };

  // v3.1 P2-B：最佳五星记录（派生自现有总榜记录，筛 stars===5，复用 _cmp 排序，不另存快照）
  Leaderboard.prototype.fiveStarRecords = function (n) {
    var k = n != null ? n : (this.cfg.daily && this.cfg.daily.board && this.cfg.daily.board.topFive) || 10;
    var five = this.state.records.filter(function (r) { return r.stars === 5; });
    five.sort(this._cmp);
    return clone(five.slice(0, k));
  };

  Leaderboard.prototype.zoneRecords = function () {
    var order = (this.cfg && this.cfg.zoneOrder) || DEFAULT_ORDER;
    var zones = (this.cfg && this.cfg.zones) || {};
    var out = [];
    for (var i = 0; i < order.length; i++) {
      var zid = order[i], z = zones[zid];
      if (!z) continue;
      var best = null;
      for (var j = 0; j < this.state.records.length; j++) {
        var r = this.state.records[j];
        if (r.zoneId !== zid) continue;
        if (!best || this._cmp(r, best) < 0) best = r;
      }
      out.push({ zoneId: zid, zoneName: z.name || zid, unlocked: true, best: best ? clone(best) : null });
    }
    return out;
  };

  Leaderboard.prototype.career = function () {
    var c = clone(this.state.career);
    c.successRate = c.runs > 0 ? c.successes / c.runs : 0;
    return c;
  };

  Leaderboard.prototype.rename = function (name) {
    this.state.name = this.sanitizeName(name);
    this.save();
    return this.state.name;
  };

  Leaderboard.prototype.clear = function () {
    var keepName = this.state.name;
    this.state = this._defaults();
    this.state.name = keepName || this.defaultName;
    this.save();
    return this.state;
  };

  Leaderboard.computeScore = computeScore;

  root.Lunar = root.Lunar || {};
  root.Lunar.Leaderboard = Leaderboard;
})(typeof window !== "undefined" ? window : globalThis);