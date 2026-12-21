// 登陆月球 v2.4 · 分享文案（预设 70+ 条，先预设后接 AI）
// 对外接口：Lunar.ShareCopy.generate(ctx) → Promise<{ text, source: "preset" | "ai" }>
// ctx = { template: "ship"|"ceremony"|"five"|"record"|"open"|"badge", tier, shipName, stars, zoneName, elapsed, offset, fuelLeft, stationLevel, miles, badges, pilot, avoid }
(function (root) {
  "use strict";

  var ZONE_SHORT = { calm: "静海", hills: "澄海丘陵", storm: "风暴洋裂谷", rain: "雨海矿脉", south: "南极-艾特肯" };

  function pickName(ctx) {
    var n = ctx.shipName ? String(ctx.shipName) : "";
    var tier = ctx.tier || 1;
    var defs = ["雏鹰号", "鎏金号", "双舷号", "猎隼号", "铁壁号", "流光号", "旭日号", "天眼号", "月神号"];
    if (!n || tier < 5) return "Lv." + tier + " " + (defs[Math.max(0, Math.min(8, tier - 1))]);
    return "Lv." + tier + "「" + n + "」";
  }
  function zoneName(ctx) {
    var z = ctx.zoneName || ZONE_SHORT[ctx.zoneId] || "静海";
    for (var k in ZONE_SHORT) if (ZONE_SHORT[k] === z) return z;
    return z;
  }
  function pilotOf(ctx) { return ctx.pilot ? String(ctx.pilot) : "月面机长"; }

  // 每条：{ tpl(ctx) → 文案 }。均控制在 60 字内。
  var POOLS = {
    ship: [
      function (c) { return "我的" + pickName(c) + "已就位，全身细节帅到月球反光！"; },
      function (c) { return "Lv." + (c.tier || 1) + " 登月舱申请出战：采矿、躲陨石、稳稳落地！"; },
      function (c) { return "不是我说，" + pickName(c) + "往月面一停就是风景线。"; },
      function (c) { return "从雏鹰号一路养到" + pickName(c) + "，这波养成值了！"; },
      function (c) { return "这艘" + pickName(c) + "的颜值，月球看了都想收藏。"; },
      function (c) { return "我在月球当机长，" + pickName(c) + "是我的座驾，欢迎来参观。"; },
      function (c) { return "评分每涨一点，飞船帅一档——" + pickName(c) + "，继续冲！"; },
      function (c) { return "月面无滤镜直出：" + pickName(c) + "，帅得很讲道理。"; },
      function (c) { return "别人晒车我晒船，" + pickName(c) + "，泊在月面等你来比。"; },
      function (c) { return "今日份炫耀：" + pickName(c) + "，全套金属高光+专属灯带。"; },
      function (c) { return "养船千日，用船一时，" + pickName(c) + "准备去风暴洋闯一闯。"; },
      function (c) { return pilotOf(c) + "的" + pickName(c) + "已完成月面巡检，颜值性能双在线。"; },
      function (c) { return "如果月亮有停车场，" + pickName(c) + "必须停 C 位。"; },
      function (c) { return "这艘" + pickName(c) + "，是我一船矿一船矿挖出来的！"; }
    ],
    ceremony: [
      function (c) { return "新舰首航！" + pickName(c) + "正式加入我的月面舰队！"; },
      function (c) { return "点火、升空、亮相——" + pickName(c) + "首航成功，帅就一个字！"; },
      function (c) { return pickName(c) + "正式下水！性能全面升级，月面我又来了！"; },
      function (c) { return "从上一档到" + pickName(c) + "，这次升级直接帅出新高度！"; },
      function (c) { return "新舰到港：" + pickName(c) + "，灯带全开，月面让路！"; },
      function (c) { return "叮！你的好友" + pilotOf(c) + "解锁了" + pickName(c) + "，快来围观！"; },
      function (c) { return pickName(c) + "首航仪式开始：推力、燃料、精控，全线升级！"; },
      function (c) { return "别人换新手机，我换新飞船——" + pickName(c) + "，羡慕吗？"; },
      function (c) { return "月面舰队新旗舰：" + pickName(c) + "，今天正式服役！"; },
      function (c) { return "新舰首航，目标是——更狠的矿区、更帅的落地！"; },
      function (c) { return "我把" + pickName(c) + "开出来了，月球的回头率我包了。"; },
      function (c) { return "升级完成！" + pickName(c) + "的外观和性能，都值得发个圈纪念。"; },
      function (c) { return "首航打卡：" + pickName(c) + "已就绪，下一站月神级！"; },
      function (c) { return "这艘" + pickName(c) + "的登场，建议配一段 BGM。"; }
    ],
    five: [
      function (c) { return "五星！" + (c.zoneName || "月面") + "被我一脚落出满分，月神认证！"; },
      function (c) { return "月神级完美着陆！垂直 " + Math.round(c.vy || 0) + "、偏差 " + Math.round(c.offset || 0) + "px，这手感绝了！"; },
      function (c) { return "五星落地，用时 " + Number(c.elapsed || 0).toFixed(1) + " 秒，油还剩 " + Math.round(c.fuelLeft || 0) + "L，稳准省全占！"; },
      function (c) { return "这波五星我自己都服：" + (c.zoneName || "月面") + "完美着陆！"; },
      function (c) { return "月神级着陆达成！月球：这是人能落出来的精度？"; },
      function (c) { return "垂速、横速、落点、余油全达标——五星，收下！"; },
      function (c) { return "把" + pickName(c) + "落在" + (c.zoneName || "月面") + "的针尖上，五星到手！"; },
      function (c) { return "五星！月神认证盖章，欢迎来挑战我的着陆精度。"; },
      function (c) { return "又双叒拿到五星！" + (c.zoneName || "月面") + "，用时 " + Number(c.elapsed || 0).toFixed(1) + "s，求超越！"; },
      function (c) { return "稳到离谱，准到发光——五星完美着陆！"; },
      function (c) { return "五星战绩已截图，月神看了都得鼓掌！"; },
      function (c) { return "这一脚五星，够我吹到下一次登月！"; },
      function (c) { return "从四星到五星，差的那一点我补上了！" + (c.zoneName || "月面") + "封神！"; },
      function (c) { return pilotOf(c) + "在" + (c.zoneName || "月面") + "拿下五星，油还剩 " + Math.round(c.fuelLeft || 0) + "L！"; }
    ],
    record: [
      function (c) { return "在" + (c.zoneName || "月面") + "落出 " + Math.round(c.offset || 0) + "px 偏差，" + (c.stars || 5) + "★，求来个人挑战我！"; },
      function (c) { return (c.zoneName || "月面") + "纪录刷新：" + (c.stars || 5) + "★，用时 " + Number(c.elapsed || 0).toFixed(1) + "s，来战！"; },
      function (c) { return "开着" + pickName(c) + "征服" + (c.zoneName || "月面") + "，这波操作值几分？"; },
      function (c) { return (c.zoneName || "月面") + "已被我拿下：" + (c.stars || 5) + "★，偏差 " + Math.round(c.offset || 0) + "px，战绩在此！"; },
      function (c) { return "月面荣誉榜又多我一条：" + (c.zoneName || "月面") + "，" + (c.stars || 5) + "★ 完成！"; },
      function (c) { return "躲避陨石、稳住船身、" + (c.zoneName || "月面") + "拿下 " + (c.stars || 5) + "★！"; },
      function (c) { return "我的" + pickName(c) + "在" + (c.zoneName || "月面") + "留下最新纪录，欢迎围观！"; },
      function (c) { return "用时 " + Number(c.elapsed || 0).toFixed(1) + "s 解决" + (c.zoneName || "月面") + "，这效率能排第几？"; },
      function (c) { return "余油 " + Math.round(c.fuelLeft || 0) + "L 落地" + (c.zoneName || "月面") + "，" + (c.stars || 5) + "★ 稳稳的！"; },
      function (c) { return "月面打卡：" + (c.zoneName || "月面") + "，" + (c.stars || 5) + "★ 收工，下一站更难的矿区！"; },
      function (c) { return "不吹不黑，" + (c.zoneName || "月面") + "这一落我自己都想回放三遍。"; },
      function (c) { return "开着" + pickName(c) + "，" + (c.zoneName || "月面") + "纪录说刷就刷。"; }
    ],
    open: [
      function (c) { return "分享成功，补给舱落地！第 " + (c.stationLevel || 1) + " 级补给站刚开了一箱，家底又厚了！"; },
      function (c) { return "月面补给站实锤：动动手指分享，补给舱哐当砸在月面上，解压！"; },
      function (c) { return "第 " + (c.miles || 1) + " 次星际货运已签收，补给站等级 Lv." + (c.stationLevel || 1) + "，越开越上瘾！"; },
      function (c) { return "分享=补给！我的月面补给站已经累计里程 " + (c.miles || 0) + "，继续冲满级！"; },
      function (c) { return "又来一箱！月面补给站开到 Lv." + (c.stationLevel || 1) + "，矿石、零件、免修券全都有！"; },
      function (c) { return "别人拼单我拼补给舱，开箱那一刻真的爽！"; },
      function (c) { return "星际货运线打卡：里程 " + (c.miles || 0) + "，纪念章已集 " + (c.badges || 0) + " 枚！"; },
      function (c) { return "在登陆月球，分享就能呼叫补给舱，月面开箱了解一下？"; },
      function (c) { return "刚开了一箱，矿石直接到账！月面补给站，走过路过别错过。"; },
      function (c) { return "补给站日志：今日第 " + (c.miles || 1) + " 单已送达，开箱出金！"; }
    ],
    badge: [
      function (c) { return "纪念章图鉴 +1！已经集了 " + (c.badges || 1) + " 枚月面纪念章，离月神礼包又近了！"; },
      function (c) { return "月面补给出了枚新纪念章，图鉴党表示非常满足！"; },
      function (c) { return "纪念章进度 " + (c.badges || 1) + "/9，月面地标一枚枚点亮，强迫症福音！"; },
      function (c) { return "集章进行中：月面纪念章 " + (c.badges || 1) + " 枚到手，集齐还有月神礼包！"; },
      function (c) { return "这枚纪念章我收下了，月面补给站图鉴又亮一格！"; },
      function (c) { return "分享开箱两不误，纪念章 " + (c.badges || 1) + "/9，目标集齐全部主题！"; },
      function (c) { return "月面纪念章 +1，听说集齐九枚能领月神礼包，冲！"; },
      function (c) { return "补给舱开出纪念章！我的月面收藏又添一员。"; },
      function (c) { return "每一枚纪念章都是一次星际货运的见证，目前 " + (c.badges || 1) + "/9。"; },
      function (c) { return "图鉴党狂喜：纪念章进度 " + (c.badges || 1) + "/9，下一枚会是谁？"; }
    ]
  };

  // 通用兜底（未知模板）
  var GENERIC = [
    function (c) { return "登陆月球 · 月面采矿养成，我的" + pickName(c) + "申请出战！"; },
    function (c) { return "月面采矿打卡：收矿、升级、落地，越玩越上头！"; },
    function (c) { return "我的月面基地今日营业中，快来登陆月球一起挖矿！"; }
  ];

  function fill(tpl, ctx) {
    ctx = ctx || {};
    try { return String(tpl(ctx)).slice(0, 60); } catch (e) { return ""; }
  }

  function listFor(template) { return POOLS[template] || GENERIC; }

  function generate(ctx) {
    ctx = ctx || {};
    var list = listFor(ctx.template);
    var avoid = ctx.avoid;
    var cands = [];
    for (var i = 0; i < list.length; i++) {
      var txt = fill(list[i], ctx);
      if (txt && txt !== avoid) cands.push(txt);
    }
    if (!cands.length) {
      for (var j = 0; j < GENERIC.length; j++) { var g = fill(GENERIC[j], ctx); if (g && g !== avoid) cands.push(g); }
    }
    var text = cands.length ? cands[Math.floor(Math.random() * cands.length)] : "";
    return Promise.resolve({ text: text, source: "preset" });
  }

  // 统计（测试用）
  function stats() {
    var total = 0, bad = [];
    Object.keys(POOLS).forEach(function (k) {
      POOLS[k].forEach(function (fn, i) {
        var s = fill(fn, { template: k, tier: 5, shipName: "广寒号", stars: 5, zoneName: "风暴洋裂谷", elapsed: 42.3, offset: 12, fuelLeft: 38, stationLevel: 3, miles: 7, badges: 4, pilot: "月面机长", vy: 22 });
        total++;
        if (s.length > 60 || /\{[a-z]+\}/i.test(s)) bad.push(k + "#" + i + ":" + s.length);
      });
    });
    return { total: total, bad: bad, pools: Object.keys(POOLS).reduce(function (o, k) { o[k] = POOLS[k].length; return o; }, {}) };
  }

  root.Lunar = root.Lunar || {};
  root.Lunar.ShareCopy = { generate: generate, stats: stats, pools: POOLS, listFor: listFor };
})(typeof window !== "undefined" ? window : globalThis);