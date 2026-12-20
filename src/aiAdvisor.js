// 登陆月球 v2.3 · 离线 AI 升级助手（规则引擎，零 Token / 零联网）
// 输入：配置 + 当前进度存档 + 目标矿区 → 输出：主建议、备选、理由、预算/缺口、最快补齐矿区、连升计划
// 绝不偷偷扣资源：只调用 progress.upgrade()（与手动点击完全同一条通路）
(function (root) {
  "use strict";

  var DEFAULT_ORDER = ["engine", "tank", "gear", "stabilizer", "rcs", "drill"];
  var DEFAULT_WEIGHTS = { engine: 1.0, tank: 0.85, gear: 0.9, stabilizer: 0.8, rcs: 0.85, drill: 0.75 };
  var DEFAULT_ADJUST = { heavyGravity: 135, narrowSafe: 110, meteorTier: 3, unlockGapScore: 2, lowOreRatio: 0.5 };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function viewFromProgress(progress) {
    var st = progress.state || {};
    return { ore: st.ore || 0, parts: st.parts || 0, levels: clone(st.levels || {}), cleared: clone(st.cleared || {}), lastZone: st.lastZone || "calm" };
  }
  function partLv(view, id) { return (view.levels && view.levels[id]) || 1; }
  function scoreOf(cfg, levels) {
    var s = 0, order = cfg.partOrder || DEFAULT_ORDER;
    for (var i = 0; i < order.length; i++) s += (levels[order[i]] || 1);
    return s;
  }
  function maxScoreOf(cfg) { return (cfg.partOrder || DEFAULT_ORDER).length * (cfg.partMaxLevel || 9); }
  function costAt(cfg, id, lv) {
    var maxLv = cfg.partMaxLevel || 9;
    if (!cfg.parts || !cfg.parts[id] || lv >= maxLv) return null;
    var u = cfg.upgrade || { oreBase: 20, orePow: 1.3, partsFromLevel: 4, partsStep: 1 };
    var ore = Math.round((u.oreBase || 20) * Math.pow(lv, u.orePow != null ? u.orePow : 1.3));
    var pFrom = u.partsFromLevel != null ? u.partsFromLevel : 4;
    var parts = lv >= pFrom ? (lv - pFrom + 1) * (u.partsStep || 1) : 0;
    return { ore: ore, parts: parts };
  }
  function statsFor(cfg, levels) {
    var p = cfg.physics, m = cfg.modifiers;
    var e = (levels.engine || 1) - 1, t = (levels.tank || 1) - 1, g = (levels.gear || 1) - 1;
    var st = (levels.stabilizer || 1) - 1, r = (levels.rcs || 1) - 1;
    return {
      thrust: p.thrust * (1 + m.engineThrustPerLevel * e),
      fuelPushPerSec: Math.max(m.minPushFuelPerSec, p.fuelPushPerSec - m.engineFuelSavePerLevel * e),
      fuelMax: p.fuelMax + m.tankFuelPerLevel * t,
      safeMaxVy: p.safeMaxVy + m.gearVyPerLevel * g,
      safeMaxVx: p.safeMaxVx + m.gearVxPerLevel * g,
      strafeDamp: p.strafeDamp + m.stabilizerDampPerLevel * st,
      strafeAccel: p.strafeAccel + m.rcsAccelPerLevel * r
    };
  }
  function statsWithPart(cfg, view, id, lv) {
    var lvls = clone(view.levels);
    lvls[id] = lv;
    return statsFor(cfg, lvls);
  }
  // 相对收益（无单位，用于性价比对比）
  function benefitFor(cfg, view, id, lv) {
    var cur = statsFor(cfg, view.levels);
    var next = statsWithPart(cfg, view, id, lv + 1);
    if (id === "engine") {
      var b1 = (next.thrust - cur.thrust) / Math.max(1, cur.thrust);
      var b2 = (cur.fuelPushPerSec - next.fuelPushPerSec) / Math.max(0.01, cur.fuelPushPerSec);
      return b1 * 0.6 + b2 * 0.4;
    }
    if (id === "tank") return (next.fuelMax - cur.fuelMax) / Math.max(1, cur.fuelMax);
    if (id === "gear") return 0.5 * (next.safeMaxVy - cur.safeMaxVy) / Math.max(1, cur.safeMaxVy) + 0.5 * (next.safeMaxVx - cur.safeMaxVx) / Math.max(1, cur.safeMaxVx);
    if (id === "stabilizer") return (next.strafeDamp - cur.strafeDamp) / Math.max(0.01, cur.strafeDamp);
    if (id === "rcs") return (next.strafeAccel - cur.strafeAccel) / Math.max(1, cur.strafeAccel);
    if (id === "drill") {
      var per = (cfg.modifiers && cfg.modifiers.drillOrePerLevel) || 0.12;
      var b = per / (1 + per * (lv - 1));
      // 4、7、9 级跨档额外零件奖励折算
      if (lv + 1 === 4 || lv + 1 === 7 || (lv + 1 === 9 && (cfg.modifiers.drillPartsLevel9Bonus || 1) > 0)) b += 0.12;
      return b;
    }
    return 0.01;
  }
  function zoneUnlocked(cfg, view, zid) {
    var z = cfg.zones[zid];
    return !!z && scoreOf(cfg, view.levels) >= (z.unlockScore || 0);
  }
  function nextLockedZone(cfg, view) {
    var order = cfg.zoneOrder || Object.keys(cfg.zones || {});
    var sc = scoreOf(cfg, view.levels);
    for (var i = 0; i < order.length; i++) {
      var z = cfg.zones[order[i]];
      if (z && sc < (z.unlockScore || 0)) return { id: order[i], zone: z, unlockScore: z.unlockScore || 0, gap: (z.unlockScore || 0) - sc };
    }
    return null;
  }
  // 从当前进度估算升到目标评分的最小花费（贪心最便宜可升项）
  function estimateCostToScore(cfg, view, targetScore) {
    var sim = { ore: 0, parts: 0, levels: clone(view.levels), cleared: view.cleared, lastZone: view.lastZone };
    var order = cfg.partOrder || DEFAULT_ORDER;
    var ai = cfg.aiUpgrade || {};
    var partW = ai.costPartWeight != null ? ai.costPartWeight : 25;
    var sum = { ore: 0, parts: 0 };
    for (var it = 0; it < 80; it++) {
      if (scoreOf(cfg, sim.levels) >= targetScore) break;
      var best = null;
      for (var i = 0; i < order.length; i++) {
        var id = order[i];
        var lv = sim.levels[id] || 1;
        var c = costAt(cfg, id, lv);
        if (!c) continue;
        var cs = c.ore + c.parts * partW;
        if (!best || cs < best.cs) best = { id: id, cost: c, cs: cs, lv: lv };
      }
      if (!best) break;
      sum.ore += best.cost.ore; sum.parts += best.cost.parts;
      sim.levels[best.id] = best.lv + 1;
    }
    return sum;
  }
  function rewardFor(cfg, view, zid, stars) {
    var z = cfg.zones && cfg.zones[zid];
    if (!z) return null;
    var e = cfg.economy || { starMult: [1, 1.3, 1.6] };
    var m = cfg.modifiers || {};
    var s = Math.max(1, Math.min(3, stars || 3));
    var mult = e.starMult[s - 1] || 1;
    var drillLv = partLv(view, "drill");
    var pct = (m.drillOrePerLevel || 0.12) * (drillLv - 1);
    var ore = Math.round(z.baseOre * mult * (1 + pct));
    var dp = Math.floor((drillLv - 1) / (m.drillPartsEvery || 3));
    if (drillLv >= 9) dp += (m.drillPartsLevel9Bonus != null ? m.drillPartsLevel9Bonus : 1);
    var parts = (z.baseParts || 0) + (s >= 3 ? 1 : 0) + dp;
    return { ore: ore, parts: parts };
  }
  function farmZoneFor(cfg, view, gap) {
    if (!gap || (gap.ore <= 0 && gap.parts <= 0)) return null;
    var order = cfg.zoneOrder || Object.keys(cfg.zones || {});
    var sc = scoreOf(cfg, view.levels);
    var best = null;
    for (var i = 0; i < order.length; i++) {
      var zid = order[i], z = cfg.zones[zid];
      if (!z || sc < (z.unlockScore || 0)) continue;
      var rw = rewardFor(cfg, view, zid, 3);
      if (!rw) continue;
      var runsOre = gap.ore > 0 ? Math.ceil(gap.ore / Math.max(1, rw.ore)) : 0;
      var runsParts = gap.parts > 0 ? (rw.parts > 0 ? Math.ceil(gap.parts / rw.parts) : 999) : 0;
      var runs = Math.max(runsOre, runsParts);
      if (runs < 1) runs = 1;
      if (!best || runs < best.runs || (runs === best.runs && rw.ore > best.ore) || (runs === best.runs && rw.ore === best.ore && (z.tier || 0) > best.tier)) {
        best = { id: zid, name: z.name, ore: rw.ore, parts: rw.parts, runs: runs, tier: z.tier || 0 };
      }
    }
    return best;
  }

  function reasonOf(cfg, view, zone, zoneId, pick, ctx, gap, farmZone, allMaxed) {
    if (allMaxed) return "全部部件已到 Lv." + (cfg.partMaxLevel || 9) + "，月神号完工！去南极-艾特肯拿个 3★ 收官吧";
    if (!pick) return "";
    if (!pick.canAfford) {
      var s = "还差 ";
      var parts = [];
      if (gap.ore > 0) parts.push(gap.ore + " 矿石");
      if (gap.parts > 0) parts.push(gap.parts + " 零件");
      s += parts.join(" + ");
      if (farmZone) s += "；去" + farmZone.name + " 3★ 约 " + farmZone.ore + " 矿石 + " + farmZone.parts + " 零件/局（" + farmZone.runs + " 局可补齐）";
      return s;
    }
    var name = pick.name;
    if (pick.id === "drill" && ctx.partsZero && ctx.anyNeedParts) {
      return "零件不够了：钻探机到 Lv.4 每局多 1 零件（Lv.7、Lv.9 还有 +1），先补零件最划算";
    }
    if (pick.id === "rcs" && ctx.meteor) {
      return "陨石区更吃机动：" + (zone.tier || 1) + " 级矿区起陨石增多，侧推加速每级 +" + ((cfg.modifiers && cfg.modifiers.rcsAccelPerLevel) || 25) + " 性价比最高";
    }
    if (pick.id === "engine" && ctx.heavy) {
      return "推力是当前瓶颈：" + zone.name + "重力 " + zone.gravity + "，引擎每级推力 +" + Math.round(((cfg.modifiers && cfg.modifiers.engineThrustPerLevel) || 0.08) * 100) + "%、耗油 −" + ((cfg.modifiers && cfg.modifiers.engineFuelSavePerLevel) || 0.4) + "/s";
    }
    if (pick.id === "drill" && ctx.lowOre) {
      return "矿石缺口 " + (ctx.estOre || 0) + "：钻探机每级矿石 +" + Math.round(((cfg.modifiers && cfg.modifiers.drillOrePerLevel) || 0.12) * 100) + "%，先滚大雪球再升级";
    }
    if (ctx.gapUnlock && ctx.cheapestId === pick.id && ctx.nextUnlock) {
      return "还差 " + ctx.nextUnlock.gap + " 评分就能解锁" + ctx.nextUnlock.zone.name + "，升最便宜的" + name + "最划算";
    }
    if ((pick.id === "stabilizer" || pick.id === "gear") && ctx.narrow) {
      return "着陆区只有 " + zone.safeWidth + "px：" + (pick.id === "stabilizer" ? "稳定器自动刹停每级 +" + ((cfg.modifiers && cfg.modifiers.stabilizerDampPerLevel) || 0.12) + "/s，帮你把横移收住" : "起落架每级安全垂速 +" + ((cfg.modifiers && cfg.modifiers.gearVyPerLevel) || 5) + "、横速 +" + ((cfg.modifiers && cfg.modifiers.gearVxPerLevel) || 4) + "，落地容错更高");
    }
    var defaults = {
      engine: "引擎每级推力 +" + Math.round(((cfg.modifiers && cfg.modifiers.engineThrustPerLevel) || 0.08) * 100) + "%、耗油 −" + ((cfg.modifiers && cfg.modifiers.engineFuelSavePerLevel) || 0.4) + "/s，当前性价比最高",
      tank: "燃料舱每级燃料上限 +" + ((cfg.modifiers && cfg.modifiers.tankFuelPerLevel) || 25) + "，多留一点余量更从容",
      gear: "起落架每级安全垂速 +" + ((cfg.modifiers && cfg.modifiers.gearVyPerLevel) || 5) + "、横速 +" + ((cfg.modifiers && cfg.modifiers.gearVxPerLevel) || 4) + "，落地容错更高",
      stabilizer: "稳定器每级自动刹停 +" + ((cfg.modifiers && cfg.modifiers.stabilizerDampPerLevel) || 0.12) + "/s，横向收得更稳",
      rcs: "侧推喷口每级平移加速 +" + ((cfg.modifiers && cfg.modifiers.rcsAccelPerLevel) || 25) + "，移位更跟手",
      drill: "钻探机每级矿石 +" + Math.round(((cfg.modifiers && cfg.modifiers.drillOrePerLevel) || 0.12) * 100) + "%，长期收益最高"
    };
    return defaults[pick.id] || (name + " 当前性价比最高");
  }

  // 核心：对任意视图（真实进度或模拟视图）给出建议
  function core(cfg, view, zoneId, rotate, skipBatch) {
    var ai = cfg.aiUpgrade || {};
    var weights = ai.weights || DEFAULT_WEIGHTS;
    var adjust = ai.adjust || {};
    var heavyG = adjust.heavyGravity != null ? adjust.heavyGravity : 135;
    var narrowS = adjust.narrowSafe != null ? adjust.narrowSafe : 110;
    var meteorT = adjust.meteorTier != null ? adjust.meteorTier : 3;
    var gapScore = adjust.unlockGapScore != null ? adjust.unlockGapScore : 2;
    var lowRatio = adjust.lowOreRatio != null ? adjust.lowOreRatio : 0.5;
    var partW = ai.costPartWeight != null ? ai.costPartWeight : 25;
    var order = cfg.partOrder || DEFAULT_ORDER;
    var maxLv = cfg.partMaxLevel || 9;
    var zip = zoneId || view.lastZone || "calm";
    var zone = (cfg.zones && cfg.zones[zip]) || (cfg.zones && cfg.zones.calm) || { name: zip, gravity: 130, safeWidth: 190, tier: 1 };
    var score = scoreOf(cfg, view.levels);
    var maxScore = maxScoreOf(cfg);
    var u = cfg.upgrade || { partsFromLevel: 4 };

    var ctx = { heavy: (zone.gravity || 0) >= heavyG, narrow: (zone.safeWidth || 999) <= narrowS, meteor: (zone.tier || 1) >= meteorT };
    // 已解锁矿区里 3★ 通关比例 ≥ 一半
    var zoneOrder = cfg.zoneOrder || Object.keys(cfg.zones || {});
    var unlockedN = 0, cleared3N = 0;
    for (var zi = 0; zi < zoneOrder.length; zi++) {
      var zz = cfg.zones[zoneOrder[zi]];
      if (zz && score >= (zz.unlockScore || 0)) {
        unlockedN++;
        if ((view.cleared && view.cleared[zoneOrder[zi]]) >= 3) cleared3N++;
      }
    }
    ctx.clearHalf = unlockedN > 0 && (cleared3N / unlockedN) >= 0.5;
    ctx.nextUnlock = nextLockedZone(cfg, view);
    ctx.gapUnlock = !!ctx.nextUnlock && ctx.nextUnlock.gap <= gapScore;
    ctx.estOre = ctx.nextUnlock ? estimateCostToScore(cfg, view, ctx.nextUnlock.unlockScore).ore : 0;
    ctx.lowOre = !!ctx.nextUnlock && view.ore < ctx.estOre * lowRatio;
    // 零件为 0 且存在需要零件的升级（已有部件 ≥ partsFromLevel 且未满级）
    var pFrom = u.partsFromLevel != null ? u.partsFromLevel : 4;
    ctx.anyNeedParts = false;
    for (var pi = 0; pi < order.length; pi++) {
      var plv = partLv(view, order[pi]);
      if (plv >= pFrom && plv < maxLv) { ctx.anyNeedParts = true; break; }
    }
    ctx.partsZero = view.parts === 0;

    // 找最便宜的待升项（用于解锁缺口加成）
    var cheapest = null;
    for (var ci = 0; ci < order.length; ci++) {
      var cid = order[ci], clv = partLv(view, cid);
      var cc = costAt(cfg, cid, clv);
      if (!cc) continue;
      var ccs = cc.ore + cc.parts * partW;
      if (!cheapest || ccs < cheapest.cs) cheapest = { id: cid, cs: ccs };
    }
    ctx.cheapestId = cheapest ? cheapest.id : null;

    var items = [];
    for (var i = 0; i < order.length; i++) {
      var id = order[i], lv = partLv(view, id);
      var cost = costAt(cfg, id, lv);
      if (!cost) continue;
      var w = weights[id] != null ? weights[id] : 0.8;
      if (ctx.heavy) { if (id === "engine") w += 0.15; else if (id === "tank") w += 0.10; else if (id === "gear") w += 0.05; }
      if (ctx.narrow) { if (id === "stabilizer") w += 0.15; else if (id === "gear") w += 0.10; else if (id === "rcs") w += 0.05; }
      if (ctx.meteor) { if (id === "rcs") w += 0.20; else if (id === "stabilizer") w += 0.10; }
      if (ctx.clearHalf) { if (id === "gear") w -= 0.10; else if (id === "stabilizer") w -= 0.05; }
      if (ctx.lowOre && id === "drill") w += 0.15;
      if (ctx.partsZero && ctx.anyNeedParts && id === "drill") w += 0.25;
      if (ctx.gapUnlock && ctx.cheapestId === id) w += 0.25;
      w = Math.max(0.3, w);
      var benefit = benefitFor(cfg, view, id, lv);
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
    var alternatives = [];
    if (n > 1) {
      for (var k = 1; k <= Math.min(2, n - 1); k++) alternatives.push(primary[(rot + k) % n]);
    }
    var options = [];
    for (var oi = 0; oi < Math.min(3, n); oi++) options.push(primary[oi]);

    var affordableFlag = !!(pick && pick.canAfford);
    var gap = { ore: 0, parts: 0 };
    if (pick && !affordableFlag) {
      gap.ore = Math.max(0, pick.cost.ore - view.ore);
      gap.parts = Math.max(0, pick.cost.parts - view.parts);
    }
    var farmZone = (!affordableFlag && pick) ? farmZoneFor(cfg, view, gap) : null;
    var reason = reasonOf(cfg, view, zone, zip, pick, ctx, gap, farmZone, allMaxed);

    // 连升计划（最多 maxBatch 次，每次都按最新资源重算；只对主建议 rotate=0 有意义）
    var batchPlan = { count: 0, steps: [], totalOre: 0, totalParts: 0, fromScore: score, toScore: score };
    if (!skipBatch && affordableFlag && rot === 0) {
      var maxBatch = ai.maxBatch || 5;
      var sim = { ore: view.ore, parts: view.parts, levels: clone(view.levels), cleared: view.cleared, lastZone: view.lastZone };
      for (var bi = 0; bi < maxBatch; bi++) {
        var r2 = core(cfg, sim, zip, 0, true);
        if (!r2.pick || !r2.affordable) break;
        sim.ore -= r2.pick.cost.ore;
        sim.parts -= r2.pick.cost.parts;
        sim.levels[r2.pick.id] = r2.pick.level + 1;
        batchPlan.steps.push({ id: r2.pick.id, name: r2.pick.name, from: r2.pick.level, to: r2.pick.level + 1, cost: r2.pick.cost });
        batchPlan.totalOre += r2.pick.cost.ore;
        batchPlan.totalParts += r2.pick.cost.parts;
      }
      batchPlan.count = batchPlan.steps.length;
      batchPlan.toScore = scoreOf(cfg, sim.levels);
    }

    return {
      zoneId: zip, zoneName: zone.name || zip,
      pick: pick, options: options, optionCount: n,
      alternatives: alternatives,
      reason: reason, cost: pick ? pick.cost : null,
      affordable: affordableFlag, gap: gap, farmZone: farmZone,
      batchPlan: batchPlan, allMaxed: allMaxed,
      score: score, maxScore: maxScore,
      tier: tierOfScore(cfg, score), tierAfter: tierOfScore(cfg, batchPlan.toScore)
    };
  }

  function tierOfScore(cfg, score) {
    if (root.Lunar && root.Lunar.ShipArt) return root.Lunar.ShipArt.tierOf(score, cfg);
    var th = (cfg.shipLevels && cfg.shipLevels.thresholds) || [6, 12, 18, 24, 30, 36, 42, 48, 54];
    var t = 1;
    for (var i = 0; i < th.length; i++) if (score >= th[i]) t = i + 1;
    return Math.max(1, Math.min(th.length, t));
  }

  function recommend(cfg, progress, zoneId, rotate) {
    var view = viewFromProgress(progress);
    return core(cfg, view, zoneId || view.lastZone || "calm", rotate || 0, false);
  }

  function applyOne(cfg, progress, zoneId, rotate) {
    var rec = recommend(cfg, progress, zoneId, rotate || 0);
    if (rec.allMaxed || !rec.pick) return { ok: false, code: "max_level" };
    if (!rec.affordable) return { ok: false, code: rec.gap.ore > 0 ? "not_enough_ore" : "not_enough_parts", gap: rec.gap, pick: rec.pick };
    var r = progress.upgrade(rec.pick.id);
    if (!r.ok) return r;
    return { ok: true, id: r.id, name: rec.pick.name, from: rec.pick.level, to: r.level, cost: r.cost, reason: rec.reason, score: rec.score };
  }

  function applyBatch(cfg, progress, zoneId, maxN) {
    var ai = cfg.aiUpgrade || {};
    var limit = Math.max(1, Math.min(maxN || ai.maxBatch || 5, ai.maxBatch || 5));
    var steps = [], totalOre = 0, totalParts = 0;
    for (var i = 0; i < limit; i++) {
      var rec = recommend(cfg, progress, zoneId, 0);
      if (!rec.pick || !rec.affordable) break;
      var r = progress.upgrade(rec.pick.id);
      if (!r.ok) break;
      steps.push({ id: r.id, name: rec.pick.name, from: rec.pick.level, to: r.level, cost: r.cost });
      totalOre += r.cost.ore; totalParts += r.cost.parts;
    }
    return { ok: steps.length > 0, count: steps.length, steps: steps, totalOre: totalOre, totalParts: totalParts, score: progress.score() };
  }

  var AiAdvisor = {
    recommend: recommend,
    applyOne: applyOne,
    applyBatch: applyBatch,
    _core: core,
    _rewardFor: rewardFor,
    _costAt: costAt
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.AiAdvisor = AiAdvisor;
})(typeof window !== "undefined" ? window : globalThis);