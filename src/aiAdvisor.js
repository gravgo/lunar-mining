// 登陆月球 v3.0.1 · 离线 AI 检测助手（规则引擎：读取最近失败记录 → 诊断失误主因 → 对症加强对应部件）
// 绝不偷偷扣资源：只调用 progress.upgrade()（与手动点击完全同一条通路）；旧的「按性价比自动升级」保留为无失误记录时的兜底推荐
// 失误原因 → 部件：垂直速度过大→起落架 / 水平速度过大→稳定器 / 偏离着陆区·撞上地形·被陨石击中→侧推喷口 / 任务超时→引擎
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

  // ============================================================
  // v3.0.1 AI 检测：按失误原因对症加强
  // ============================================================
  var FAIL_LOG_MAX = 12;   // 只参考最近 12 次失败（与 progress.js 一致）
  var FAIL_PRIORITY = ["vy", "vx", "off", "crash", "meteor", "timeout"]; // 同票时的优先级
  var FAIL_META = {
    vy:      { label: "垂直速度过大", part: "gear",       why: "起落架提高安全垂速并增强近月精控，落地更柔" },
    vx:      { label: "水平速度过大", part: "stabilizer", why: "稳定器自动刹停更快，落地前把横移稳稳刹住" },
    off:     { label: "偏离着陆区",   part: "rcs",        why: "侧推喷口平移加速更快，更容易对正着陆区" },
    crash:   { label: "撞上地形",     part: "rcs",        why: "侧推喷口平移加速更快，及时横移避开山头与陨石坑" },
    meteor:  { label: "被陨石击中",   part: "rcs",        why: "侧推喷口横移更快，看到陨石预警能迅速让开" },
    timeout: { label: "任务超时",     part: "engine",     why: "引擎更高效（推力 +10%、油耗仅 +5%），减速落地更利落" }
  };
  // 结算失败原因文本 → 失误代码（与 progress.js 的 failCodesFromReasons 保持一致）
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

  function partNameOf(cfg, id) { return (cfg.parts && cfg.parts[id] && cfg.parts[id].name) || id; }
  function partPickOf(cfg, view, id) {
    var lv = partLv(view.levels, id), cost = costAt(cfg, id, lv);
    if (!cost) return null;
    var gap = { ore: Math.max(0, cost.ore - view.ore), parts: Math.max(0, cost.parts - view.parts) };
    return {
      id: id, name: partNameOf(cfg, id), level: lv, nextLevel: lv + 1, cost: cost,
      canAfford: gap.ore === 0 && gap.parts === 0, gap: gap, maxed: false
    };
  }

  // 诊断：统计最近失败记录里每类失误出现次数 → 排名 → 找到仍可升级的「对症部件」
  // 无失败记录 / 对症部件已全部满级 → fallback=true，按性价比推荐兜底
  function diagnose(cfg, progress) {
    var st = (progress && progress.state) || {};
    var log = (st.failLog && st.failLog.length) ? st.failLog : [];
    var view = viewOf(progress);
    var tally = {}, total = 0, i, j;
    for (i = 0; i < log.length; i++) {
      var codes = (log[i] && log[i].codes) || [];
      if (!codes.length) continue;
      total += 1;
      for (j = 0; j < codes.length; j++) { var c = codes[j]; if (FAIL_META[c]) tally[c] = (tally[c] || 0) + 1; }
    }
    var ranked = [];
    for (i = 0; i < FAIL_PRIORITY.length; i++) {
      var code = FAIL_PRIORITY[i];
      if (tally[code] > 0) {
        ranked.push({
          code: code, label: FAIL_META[code].label, count: tally[code], share: tally[code] / Math.max(1, total),
          part: FAIL_META[code].part, partName: partNameOf(cfg, FAIL_META[code].part), why: FAIL_META[code].why
        });
      }
    }
    ranked.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return FAIL_PRIORITY.indexOf(a.code) - FAIL_PRIORITY.indexOf(b.code);
    });
    var order = orderOf(cfg), allMaxed = true;
    for (i = 0; i < order.length; i++) { if (partPickOf(cfg, view, order[i])) { allMaxed = false; break; } }
    var cause = null, target = null, fallback = false, fallbackReason = "";
    for (i = 0; i < ranked.length; i++) {
      var p = partPickOf(cfg, view, ranked[i].part);
      if (p) { cause = ranked[i]; target = p; break; }
    }
    if (!target && !allMaxed) {
      fallback = true;
      fallbackReason = ranked.length ? "causes_maxed" : "no_history";
      var rec = core(cfg, view, 0);
      if (rec.pick) {
        target = {
          id: rec.pick.id, name: rec.pick.name, level: rec.pick.level, nextLevel: rec.pick.nextLevel,
          cost: rec.pick.cost, canAfford: rec.pick.canAfford, gap: rec.gap, maxed: false
        };
      }
    }
    var score = scoreOf(cfg, view.levels), tier = tierOfScore(cfg, score);
    return {
      hasHistory: total > 0, sample: total, ranked: ranked,
      top: ranked.length ? ranked[0] : null,
      cause: cause ? { code: cause.code, label: cause.label, count: cause.count, share: cause.share, part: cause.part, partName: cause.partName, why: cause.why } : null,
      target: target, fallback: fallback, fallbackReason: fallbackReason, allMaxed: allMaxed,
      score: score, tier: tier, zoneId: tierToZone(cfg, tier)
    };
  }

  // 一键「AI 检测」：诊断 → 对准对症部件连续加强（每次重算花费，直到买不起 / 该部件满级 / 8 次上限）
  function detectAndUpgrade(cfg, progress, maxSteps) {
    var diag = diagnose(cfg, progress);
    if (diag.allMaxed || !diag.target) return { ok: false, code: "max_level", count: 0, diag: diag, cause: diag.cause, sample: diag.sample };
    var target = diag.target;
    if (!target.canAfford) {
      return {
        ok: false, code: target.gap.ore > 0 ? "not_enough_ore" : "not_enough_parts",
        gap: target.gap, pick: target, count: 0, diag: diag, cause: diag.cause, top: diag.top, sample: diag.sample,
        fallback: diag.fallback, fallbackReason: diag.fallbackReason
      };
    }
    var maxN = Math.max(1, Math.min(maxSteps || 8, 8));
    var tierBefore = progress.shipTier(), scoreBefore = progress.score();
    var steps = [], totalOre = 0, totalParts = 0, id = target.id, name = target.name;
    for (var i = 0; i < maxN; i++) {
      var lv = progress.partLevel(id), cost = costAt(cfg, id, lv);
      if (!cost) break;
      if (progress.state.ore < cost.ore || progress.state.parts < cost.parts) break;
      var r = progress.upgrade(id);
      if (!r.ok) break;
      steps.push({ id: id, name: name, from: lv, to: r.level, cost: r.cost });
      totalOre += r.cost.ore; totalParts += r.cost.parts;
    }
    if (!steps.length) return { ok: false, code: "not_enough_ore", gap: target.gap, pick: target, count: 0, diag: diag, cause: diag.cause, sample: diag.sample };
    var first = steps[0], last = steps[steps.length - 1];
    var diagAfter = diagnose(cfg, progress);
    return {
      ok: true, count: steps.length, steps: steps,
      id: id, name: name, from: first.from, to: last.to,
      totalOre: totalOre, totalParts: totalParts,
      score: progress.score(), scoreBefore: scoreBefore,
      tierBefore: tierBefore, tierAfter: progress.shipTier(),
      cause: diag.cause, top: diag.top, sample: diag.sample,
      fallback: diag.fallback, fallbackReason: diag.fallbackReason,
      allMaxed: diagAfter.allMaxed,
      next: (!diagAfter.allMaxed && diagAfter.target) ? { id: diagAfter.target.id, name: diagAfter.target.name, cost: diagAfter.target.cost, gap: diagAfter.target.gap, canAfford: diagAfter.target.canAfford } : null
    };
  }

  function gapText(gap) {
    var g = [];
    if (gap && gap.ore > 0) g.push(gap.ore + " 矿石");
    if (gap && gap.parts > 0) g.push(gap.parts + " 零件");
    return g.join(" + ") || "一点资源";
  }

  // 状态行文案（船坞 AI 卡片）：本次检测战报 / 检测到的失误主因与对症部件 / 暂无记录按性价比 / 全部满级
  function statusLine(cfg, progress, lastReport) {
    var diag = diagnose(cfg, progress);
    if (diag.allMaxed) return "全部部件已满级 · 月神号完工";
    if (lastReport && lastReport.count > 0 && lastReport.name) {
      var line = "AI检测：";
      if (lastReport.cause) line += lastReport.cause.label + "×" + lastReport.cause.count + " → ";
      line += lastReport.name + " Lv." + lastReport.from + "→Lv." + lastReport.to;
      if (lastReport.tierAfter > lastReport.tierBefore) line += " · 外观升级！";
      return line;
    }
    var t = diag.target;
    if (diag.cause && t) {
      var head = "近" + diag.sample + "次失败 " + diag.cause.count + " 次「" + diag.cause.label + "」· ";
      if (t.canAfford) return head + "对症加强 " + t.name + " Lv." + t.nextLevel;
      return head + t.name + " Lv." + t.nextLevel + " 还差 " + gapText(t.gap);
    }
    if (diag.hasHistory && diag.fallbackReason === "causes_maxed") {
      if (t) return "对症部件已满级 · 按性价比加强 " + t.name + " Lv." + t.nextLevel;
      return "全部部件已满级 · 月神号完工";
    }
    if (t) {
      if (t.canAfford) return "暂无失误记录 · 按性价比加强 " + t.name + " Lv." + t.nextLevel;
      return "暂无失误记录 · 下一件：" + t.name + " Lv." + t.nextLevel + "，还差 " + gapText(t.gap);
    }
    return "全部部件已满级 · 月神号完工";
  }

  // 结算界面提示：本局主因 → 建议加强的部件（一句话）
  function failHint(cfg, progress) {
    var diag = diagnose(cfg, progress);
    if (diag.cause && diag.target) return "主因「" + diag.cause.label + "」→ 建议加强「" + diag.target.name + "」（" + diag.cause.why + "）";
    if (diag.cause && !diag.target) return "主因「" + diag.cause.label + "」→ 对症部件「" + diag.cause.partName + "」已满级";
    return "";
  }

  var AiAdvisor = {
    recommend: recommend,
    applyOne: applyOne,
    applyBatch: applyBatch,
    autoUpgrade: applyBatch,
    statusLine: statusLine,
    diagnose: diagnose,
    detectAndUpgrade: detectAndUpgrade,
    failCodesFromReasons: failCodesFromReasons,
    failHint: failHint,
    _core: core,
    _costAt: costAt,
    _statsFor: statsFor,
    _benefitFor: benefitFor,
    _tierOfScore: tierOfScore,
    _tierToZone: tierToZone,
    MAX_AUTO_STEPS: MAX_AUTO_STEPS,
    FAIL_LOG_MAX: FAIL_LOG_MAX,
    FAIL_META: FAIL_META
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.AiAdvisor = AiAdvisor;
})(typeof window !== "undefined" ? window : globalThis);