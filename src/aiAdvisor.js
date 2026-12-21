// 登陆月球 v2.4 · 离线 AI 升级助手（规则引擎，极简：一枚大开关，按性价比自动升级）
// 绝不偷偷扣资源：只调用 progress.upgrade()（与手动点击完全同一条通路），一次批量升级合并成一张「升级战报」
(function (root) {
  "use strict";

  var DEFAULT_ORDER = ["engine", "tank", "gear", "stabilizer", "rcs", "drill"];
  var DEFAULT_WEIGHTS = { engine: 1.0, tank: 1.0, gear: 1.05, stabilizer: 0.95, rcs: 0.95, drill: 0.9 };
  var MAX_AUTO_STEPS = 48;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function orderOf(cfg) { return cfg.partOrder || DEFAULT_ORDER; }
  function maxLvOf(cfg) { return cfg.partMaxLevel || 9; }
  function partLv(levels, id) { return (levels && levels[id]) || 1; }
  function scoreOf(cfg, levels) {
    var s = 0, order = orderOf(cfg);
    for (var i = 0; i < order.length; i++) s += partLv(levels, order[i]);
    return s;
  }
  function maxScoreOf(cfg) { return orderOf(cfg).length * maxLvOf(cfg); }

  function tierOfScore(cfg, score) {
    var th = (cfg.shipLevels && cfg.shipLevels.thresholds) || [6, 12, 18, 24, 30, 36, 42, 48, 54];
    var t = 1;
    for (var i = 0; i < th.length; i++) if (score >= th[i]) t = i + 1;
    return Math.max(1, Math.min(th.length, t));
  }
  function tierToZone(cfg, tier) {
    var map = cfg.zoneByTier || ["calm", "calm", "hills", "hills", "storm", "storm", "rain", "rain", "south"];
    var i = Math.max(1, Math.min(map.length, tier)) - 1;
    return map[i] || "calm";
  }

  // 升级花费（与 Progress.upgradeCost 完全一致）：lv→lv+1
  function costAt(cfg, id, lv) {
    var maxLv = maxLvOf(cfg);
    if (!cfg.parts || !cfg.parts[id] || lv >= maxLv) return null;
    var u = cfg.upgrade || { oreBase: 20, orePow: 1.35, partsFromLevel: 4, partsMult: 1.2 };
    var ore = Math.round((u.oreBase || 20) * Math.pow(lv, u.orePow != null ? u.orePow : 1.35));
    var pFrom = u.partsFromLevel != null ? u.partsFromLevel : 4;
    var parts = lv >= pFrom ? Math.floor((lv - pFrom + 1) * (u.partsMult != null ? u.partsMult : 1.2)) : 0;
    return { ore: ore, parts: parts };
  }

  // 本局属性（与 Progress.shipStats 完全一致）
  function statsFor(cfg, levels) {
    var p = cfg.physics, m = cfg.modifiers;
    var e = partLv(levels, "engine") - 1, t = partLv(levels, "tank") - 1, g = partLv(levels, "gear") - 1;
    var st = partLv(levels, "stabilizer") - 1, r = partLv(levels, "rcs") - 1, d = partLv(levels, "drill") - 1;
    return {
      thrust: p.thrust * Math.pow(m.engineThrustMultPerLevel || 1.10, e),
      fuelPushPerSec: p.fuelPushPerSec * Math.pow(m.engineFuelMultPerLevel || 1.05, e),
      fuelMax: (m.tankFuelBase != null ? m.tankFuelBase : 60) * Math.pow(m.tankFuelMultPerLevel || 1.25, t),
      safeMaxVy: p.safeMaxVy + (m.gearVyPerLevel != null ? m.gearVyPerLevel : 4) * g,
      safeMaxVx: p.safeMaxVx + (m.gearVxPerLevel != null ? m.gearVxPerLevel : 3) * g,
      strafeDamp: p.strafeDamp + (m.stabilizerDampPerLevel != null ? m.stabilizerDampPerLevel : 0.08) * st,
      strafeAccel: p.strafeAccel * Math.pow(m.rcsAccelMultPerLevel || 1.08, r),
      fuelStrafePerSec: p.fuelStrafePerSec * Math.pow(m.rcsFuelMultPerLevel || 1.03, r),
      nearGroundPrecision: (m.nearGroundPrecisionPerLevel || 0.04) * g,
      nearGroundDamp: (m.nearGroundDampPerLevel || 0.06) * st,
      drillOrePct: (m.drillOrePerLevel || 0.10) * d
    };
  }
  function statsWithPart(cfg, lvls, id, lv) {
    var c = clone(lvls); c[id] = lv;
    return statsFor(cfg, c);
  }

  // 相对收益（无单位，用于性价比对比）
  function benefitFor(cfg, lvls, id, lv) {
    var cur = statsFor(cfg, lvls), next = statsWithPart(cfg, lvls, id, lv + 1);
    if (id === "engine") {
      var effNow = next.thrust / Math.max(0.01, next.fuelPushPerSec);
      var effCur = cur.thrust / Math.max(0.01, cur.fuelPushPerSec);
      return (effNow - effCur) / Math.max(0.01, effCur) + 0.02; // 净效率 ≈ +4.8%/级
    }
    if (id === "tank") return (next.fuelMax - cur.fuelMax) / Math.max(1, cur.fuelMax);
    if (id === "gear") {
      var b = 0.35 * (next.safeMaxVy - cur.safeMaxVy) / Math.max(1, cur.safeMaxVy)
        + 0.35 * (next.safeMaxVx - cur.safeMaxVx) / Math.max(1, cur.safeMaxVx)
        + 0.50 * (next.nearGroundPrecision - cur.nearGroundPrecision) / 0.04 * 0.08;
      return b;
    }
    if (id === "stabilizer") return (next.strafeDamp - cur.strafeDamp) / Math.max(0.01, cur.strafeDamp);
    if (id === "rcs") {
      var a = (next.strafeAccel - cur.strafeAccel) / Math.max(1, cur.strafeAccel);
      var f = (next.fuelStrafePerSec - cur.fuelStrafePerSec) / Math.max(0.01, cur.fuelStrafePerSec);
      return a - f * 0.5;
    }
    if (id === "drill") {
      var per = (cfg.modifiers && cfg.modifiers.drillOrePerLevel) || 0.10;
      var b2 = per / (1 + per * (lv - 1));
      var nextLv = lv + 1;
      var pl = (cfg.modifiers && cfg.modifiers.drillPartsLevels) || [4, 6, 8];
      if (pl.indexOf(nextLv) >= 0) b2 += 0.14;
      if (nextLv === 9) b2 += 0.18;
      return b2;
    }
    return 0.01;
  }

  // 单次评估：zone 按当前飞船等级自动派生（忽略旧 lastZone）
  function core(cfg, view, rotate) {
    var ai = cfg.aiUpgrade || {};
    var weights = ai.weights || DEFAULT_WEIGHTS;
    var partW = ai.costPartWeight != null ? ai.costPartWeight : 25;
    var order = orderOf(cfg), maxLv = maxLvOf(cfg);
    var score = scoreOf(cfg, view.levels);
    var tier = tierOfScore(cfg, score);
    var zip = tierToZone(cfg, tier);
    var zone = (cfg.zones && cfg.zones[zip]) || { name: zip, gravity: 130, safeWidth: 190, tier: 1 };
    var items = [];
    for (var i = 0; i < order.length; i++) {
      var id = order[i], lv = partLv(view.levels, id);
      var cost = costAt(cfg, id, lv);
      if (!cost) continue;
      var w = weights[id] != null ? weights[id] : 0.9;
      var benefit = benefitFor(cfg, view.levels, id, lv);
      var costScore = cost.ore + cost.parts * partW;
      var perf = benefit * w / Math.max(1, costScore) * 1000;
      items.push({
        id: id, name: (cfg.parts[id] && cfg.parts[id].name) || id,
        level: lv, nextLevel: lv + 1, cost: cost, benefit: benefit, weight: w,
        score: perf, costScore: costScore,
        canAfford: view.ore >= cost.ore && view.parts >= cost.parts,
        orderIndex: i
      });
    }
    var allMaxed = items.length === 0;
    items.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.costScore !== b.costScore) return a.costScore - b.costScore;
      return a.orderIndex - b.orderIndex;
    });
    var affordable = items.filter(function (x) { return x.canAfford; });
    var primary = affordable.length ? affordable : items;
    var n = primary.length;
    var rot = n > 0 ? (((rotate | 0) % n) + n) % n : 0;
    var pick = n > 0 ? primary[rot] : null;
    var gap = { ore: 0, parts: 0 };
    if (pick && !pick.canAfford) {
      gap.ore = Math.max(0, pick.cost.ore - view.ore);
      gap.parts = Math.max(0, pick.cost.parts - view.parts);
    }
    return {
      zoneId: zip, zoneName: zone.name || zip, tier: tier,
      pick: pick, optionCount: n,
      affordable: !!(pick && pick.canAfford),
      gap: gap, allMaxed: allMaxed,
      score: score, maxScore: maxScoreOf(cfg),
      tierAfter: tier
    };
  }

  function viewOf(progress) {
    var st = progress.state || {};
    return { ore: st.ore || 0, parts: st.parts || 0, levels: clone(st.levels || {}), cleared: clone(st.cleared || {}) };
  }

  function recommend(cfg, progress, zoneId, rotate) {
    return core(cfg, viewOf(progress), rotate || 0);
  }

  function applyOne(cfg, progress, zoneId, rotate) {
    var rec = recommend(cfg, progress, 0, rotate || 0);
    if (rec.allMaxed || !rec.pick) return { ok: false, code: "max_level" };
    if (!rec.affordable) return { ok: false, code: rec.gap.ore > 0 ? "not_enough_ore" : "not_enough_parts", gap: rec.gap, pick: rec.pick };
    var r = progress.upgrade(rec.pick.id);
    if (!r.ok) return r;
    return { ok: true, id: r.id, name: rec.pick.name, from: rec.pick.level, to: r.level, cost: r.cost };
  }

  // 自动按性价比连续升级（v2.4 核心）：每次重算，直到买不起 / 全部满级 / 达到 maxN（默认上限 48 次）
  function applyBatch(cfg, progress, zoneId, maxN) {
    var ai = cfg.aiUpgrade || {};
    var limit = Math.max(1, Math.min(maxN || MAX_AUTO_STEPS, MAX_AUTO_STEPS));
    var tierBefore = progress.shipTier();
    var scoreBefore = progress.score();
    var steps = [], totalOre = 0, totalParts = 0;
    for (var i = 0; i < limit; i++) {
      var rec = recommend(cfg, progress, 0, 0);
      if (!rec.pick || !rec.affordable) break;
      var r = progress.upgrade(rec.pick.id);
      if (!r.ok) break;
      steps.push({ id: r.id, name: rec.pick.name, from: rec.pick.level, to: r.level, cost: r.cost });
      totalOre += r.cost.ore; totalParts += r.cost.parts;
    }
    var recEnd = recommend(cfg, progress, 0, 0);
    return {
      ok: steps.length > 0, count: steps.length, steps: steps, totalOre: totalOre, totalParts: totalParts,
      score: progress.score(), scoreBefore: scoreBefore, tierBefore: tierBefore, tierAfter: progress.shipTier(),
      allMaxed: recEnd.allMaxed,
      next: (!recEnd.allMaxed && recEnd.pick) ? { id: recEnd.pick.id, name: recEnd.pick.name, cost: recEnd.pick.cost, gap: recEnd.gap } : null
    };
  }

  // 状态行文案：本次自动升级 / 下一件还差 X / 全部满级
  function statusLine(cfg, progress, lastReport) {
    var rec = recommend(cfg, progress, 0, 0);
    if (rec.allMaxed) return "全部部件已满级 · 月神号完工";
    if (lastReport && lastReport.count > 0) {
      var line = "本次自动升级 " + lastReport.count + " 次";
      if (lastReport.tierAfter > lastReport.tierBefore) line += " · 外观升到 Lv." + lastReport.tierAfter + "！";
      else if (lastReport.score) line += " · 评分升到 " + lastReport.score + "/" + maxScoreOf(cfg);
      return line;
    }
    if (rec.pick && !rec.affordable) {
      var g = [];
      if (rec.gap.ore > 0) g.push(rec.gap.ore + " 矿石");
      if (rec.gap.parts > 0) g.push(rec.gap.parts + " 零件");
      return "下一件：" + rec.pick.name + " Lv." + rec.pick.nextLevel + "，还差 " + (g.join(" + ") || "一点资源");
    }
    if (rec.pick) return "已就绪：" + rec.pick.name + " Lv." + rec.pick.nextLevel + "，点「AI升级」自动升";
    return "全部部件已满级 · 月神号完工";
  }

  var AiAdvisor = {
    recommend: recommend,
    applyOne: applyOne,
    applyBatch: applyBatch,
    autoUpgrade: applyBatch,
    statusLine: statusLine,
    _core: core,
    _costAt: costAt,
    _statsFor: statsFor,
    _benefitFor: benefitFor,
    _tierOfScore: tierOfScore,
    _tierToZone: tierToZone,
    MAX_AUTO_STEPS: MAX_AUTO_STEPS
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.AiAdvisor = AiAdvisor;
})(typeof window !== "undefined" ? window : globalThis);