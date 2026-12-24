// 登陆月球 v2.4 · 飞船 9 级外观：部件 Lv.1~9（评分 6~54），9 档外观逐级加细节与炫目特效
// 9 档外观：1~9 级全部走内联 WebP 精灵（RASTER_SHIPS），船坞大图 / 首航礼 / 分享卡 / 飞行中共用；外观与碰撞体解耦（碰撞判定不变）
// opts: { detail: true(默认，加金属高光/接缝/铆钉/编号/警示灯/喷口内焰/徽标/划痕；false 返回简版), animate: true(默认，逐级特效动画),
//         flight: false(默认)。true = 飞行精灵模式（v2.4.7）：加框 viewBox 252×322 防裁切、强制静态（忽略 animate）、去掉静态火焰（飞行中由 Canvas 实时喷焰） }
// ShipArt.flightBox = { x, y, w, h, anchorX, anchorY }：飞行精灵 viewBox 与脚垫底边锚点，renderer.js 用它对位
(function (root) {
  "use strict";

  var DEFAULT_THRESHOLDS = [6, 12, 18, 24, 30, 36, 42, 48, 54];
  var DEFAULT_NAMES = ["雏鹰号", "鎏金号", "双舷号", "猎隼号", "铁壁号", "流光号", "旭日号", "天眼号", "月神号"];

  // 每档外观的简述与主色（用于船坞提示 / 首航礼 / 结算 / 调试台）
  var LEVELS = [
    { tier: 1, desc: "神羊星舰：白金舰体、盘曲羊角金环、双侧短舱蓝白等离子焰", accent: "#ffe6b8" },
    { tier: 2, desc: "金色环带、机身编号 01、喷口金边", accent: "#ffcf4a" },
    { tier: 3, desc: "副舷窗、双天线、蓝银液压缓冲杆", accent: "#8fd3ff" },
    { tier: 4, desc: "双瓣喷口、分叉蓝焰、散热鳍、侧推喷流", accent: "#5ad0ff" },
    { tier: 5, desc: "深蓝装甲护板、流动金纹、警示灯、警示条", accent: "#3f7bff" },
    { tier: 6, desc: "青色 LED 灯带流动、环形底盘灯、近地光晕", accent: "#5ff3ff" },
    { tier: 7, desc: "金色太阳能翼板展开、翼尖金粒子、散热翼", accent: "#ffd84a" },
    { tier: 8, desc: "顶部雷达碟旋转、扫描扇面、双信标闪烁、小翼", accent: "#9fe6ff" },
    { tier: 9, desc: "金白 × 深空蓝流光、能量光翼、金色月环旋转、星尘环绕", accent: "#fff2b8" }
  ];

  function thresholdsOf(cfg) {
    cfg = cfg || root.LUNAR_CONFIG || {};
    return (cfg.shipLevels && cfg.shipLevels.thresholds) || DEFAULT_THRESHOLDS;
  }
  function namesOf(cfg) {
    cfg = cfg || root.LUNAR_CONFIG || {};
    return (cfg.shipLevels && cfg.shipLevels.names) || DEFAULT_NAMES;
  }
  function clampTier(t) { t = Math.floor(Number(t) || 1); return Math.max(1, Math.min(9, t)); }

  // 内联精灵（WebP，保留透明通道）：box 为图框在 viewBox 坐标中的位置，锚点与 flightBox 一致 (110,279)
  // 飞行精灵 SVG 作为 Image 光栅化时禁止外部图片引用，图片以 base64 data URI 存于 ShipImgData（见 shipImgData.js）
  // 图框由 tools/ship_assets.cjs 按各级 alpha 轮廓自动标定。
  var RASTER_SHIPS = {
    1: { box: { x: -4.0, y: -8.0, w: 228.1, h: 292.4 } },
    2: { box: { x: -3.7, y: -12.1, w: 228.2, h: 292.4 } },
    3: { box: { x: -3.4, y: -13.0, w: 228.2, h: 292.4 } },
    4: { box: { x: -2.8, y: -10.3, w: 228.2, h: 292.4 } },
    5: { box: { x: -3.7, y: -10.7, w: 228.2, h: 292.4 } },
    6: { box: { x: -3.9, y: -9.8, w: 228.2, h: 292.4 } },
    7: { box: { x: -3.9, y: 27.2, w: 228.2, h: 292.4 } },
    8: { box: { x: -3.9, y: -7.6, w: 228.2, h: 292.4 } },
    9: { box: { x: -3.4, y: -13.0, w: 228.2, h: 292.4 } }
  };
  function isRasterTier(t) { return Object.prototype.hasOwnProperty.call(RASTER_SHIPS, clampTier(t)); }
  function rasterData(t) {
    var d = root.Lunar && root.Lunar.ShipImgData;
    return d ? (d[clampTier(t)] || "") : "";
  }
  function tierOf(score, cfg) {
    var th = thresholdsOf(cfg), s = Number(score) || 0, tier = 1;
    for (var i = 0; i < th.length; i++) if (s >= th[i]) tier = i + 1;
    return clampTier(tier);
  }
  function info(score, cfg) {
    var th = thresholdsOf(cfg), names = namesOf(cfg);
    var tier = tierOf(score, cfg);
    var maxed = tier >= th.length;
    return {
      tier: tier, name: names[tier - 1] || "", desc: LEVELS[tier - 1].desc, accent: LEVELS[tier - 1].accent,
      score: Number(score) || 0, maxed: maxed, nextTier: maxed ? null : tier + 1,
      nextName: maxed ? "" : (names[tier] || ""), nextScore: maxed ? null : th[tier],
      toNext: maxed ? 0 : Math.max(0, th[tier] - (Number(score) || 0))
    };
  }

  // ---------------- 渐变与滤镜 ----------------
  function bodyGradient(tier) {
    if (tier >= 9) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="0.28" stop-color="#ffe98a"/><stop offset="0.56" stop-color="#ffc23f"/><stop offset="0.78" stop-color="#4b88ff"/><stop offset="1" stop-color="#0d1f52"/></linearGradient>';
    if (tier === 8) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#ffe27a"/><stop offset="0.68" stop-color="#ffb23a"/><stop offset="1" stop-color="#c97812"/></linearGradient>';
    if (tier === 7) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff8dc"/><stop offset="0.34" stop-color="#ffd866"/><stop offset="0.72" stop-color="#ffab2e"/><stop offset="1" stop-color="#b86f0a"/></linearGradient>';
    if (tier === 6) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2fbff"/><stop offset="0.32" stop-color="#d8f4ff"/><stop offset="0.66" stop-color="#8fd8ff"/><stop offset="1" stop-color="#2a6bd6"/></linearGradient>';
    if (tier === 5) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c9"/><stop offset="0.4" stop-color="#ffcf52"/><stop offset="0.78" stop-color="#e09a22"/><stop offset="1" stop-color="#a8640c"/></linearGradient>';
    if (tier === 4) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.4" stop-color="#ffe07e"/><stop offset="0.78" stop-color="#f0ad2e"/><stop offset="1" stop-color="#c07c12"/></linearGradient>';
    if (tier === 3) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.42" stop-color="#ffdf7a"/><stop offset="0.8" stop-color="#f5b93a"/><stop offset="1" stop-color="#d89520"/></linearGradient>';
    if (tier === 2) return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d6"/><stop offset="0.45" stop-color="#ffd45c"/><stop offset="0.8" stop-color="#f0a92c"/><stop offset="1" stop-color="#c98215"/></linearGradient>';
    return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1cc"/><stop offset="0.45" stop-color="#ffd45c"/><stop offset="0.8" stop-color="#e9a22a"/><stop offset="1" stop-color="#b87612"/></linearGradient>';
  }
  function flameGradient(tier) {
    if (tier >= 9) return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.25" stop-color="#fff3a8"/><stop offset="0.55" stop-color="#9fe6ff"/><stop offset="0.85" stop-color="#3f7bff"/><stop offset="1" stop-color="#3f7bff" stop-opacity="0"/></linearGradient>';
    if (tier >= 6) return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#bfefff"/><stop offset="0.65" stop-color="#3fa8ff"/><stop offset="1" stop-color="#2a6bff" stop-opacity="0"/></linearGradient>';
    if (tier >= 4) return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#9fe4ff"/><stop offset="0.65" stop-color="#3fa8ff"/><stop offset="1" stop-color="#1f6bff" stop-opacity="0"/></linearGradient>';
    return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#ffd45c"/><stop offset="0.7" stop-color="#ff7a1a"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></linearGradient>';
  }
  function glowColor(tier) {
    if (tier >= 9) return "#ffe9a0";
    if (tier === 8) return "#bfeaff";
    if (tier >= 6) return "#7fe6ff";
    if (tier >= 5) return "#6b9bff";
    return "#ffd45c";
  }
  function defs(tier, anim) {
    // v2.4.7：渐变 id 统一按档位生成（原先 animate:false 时前缀为 rkn 与 svg() 的引用前缀不一致，飞行精灵/剪影会丢渐变）
    var g = glowColor(tier), p = "r" + (tier >= 6 ? "k" : "s") + tier + "_";
    var s = '<defs>' + bodyGradient(tier).replace(/id="rkBody"/, 'id="rkBody' + p + '"') + flameGradient(tier).replace(/id="rkFlame"/, 'id="rkFlame' + p + '"') +
      '<radialGradient id="rkGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="' + g + '" stop-opacity="0.5"/><stop offset="1" stop-color="' + g + '" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="rkShine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="rkMetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f8ff"/><stop offset="0.35" stop-color="#9fb0cc"/><stop offset="0.6" stop-color="#e6eeff"/><stop offset="1" stop-color="#4a5670"/></linearGradient>';
    if (tier >= 7) s += '<linearGradient id="rkWing" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe98a"/><stop offset="0.5" stop-color="#ffcf4a"/><stop offset="1" stop-color="#d9961a"/></linearGradient>';
    if (tier >= 8) s += '<linearGradient id="rkScan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe6ff" stop-opacity="0.6"/><stop offset="1" stop-color="#9fe6ff" stop-opacity="0"/></linearGradient>';
    if (tier >= 9) {
      s += '<linearGradient id="rkFlow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="0.5" stop-color="#ffe27a"/><stop offset="1" stop-color="#5b9bff"/></linearGradient>';
      s += '<linearGradient id="rkEnergy" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9fe6ff" stop-opacity="0.12"/><stop offset="1" stop-color="#ffe98a" stop-opacity="0.88"/></linearGradient>';
    }
    return s + "</defs>";
  }
  function animEl(anim, kind, attrs, dur) {
    if (!anim) return "";
    var a = ' dur="' + (dur || 2) + 's" repeatCount="indefinite"';
    if (kind === "rot") return '<animateTransform attributeName="transform" type="rotate" from="' + attrs.from + '" to="' + attrs.to + '"' + a + '/>';
    if (kind === "op") return '<animate attributeName="opacity" values="' + attrs.values + '"' + a + '/>';
    if (kind === "cx") return '<animate attributeName="cx" values="' + attrs.values + '"' + a + '/>';
    if (kind === "cy") return '<animate attributeName="cy" values="' + attrs.values + '"' + a + '/>';
    if (kind === "r") return '<animate attributeName="r" values="' + attrs.values + '"' + a + '/>';
    if (kind === "stroke") return '<animate attributeName="stroke-dashoffset" from="' + attrs.from + '" to="' + attrs.to + '"' + a + '/>';
    return "";
  }

  // 第 7 级起：金色太阳能翼板（在机身之后层）；第 7 级起「展开」动画 + 翼尖金粒子
  function solarWings(tier, anim) {
    var p = "rkWing3_" + tier, leftPath = "M62 140 L2 120 L2 192 L62 186 Z", rightPath = "M158 140 L218 120 L218 192 L158 186 Z";
    var s = '<g>';
    s += '<path d="' + leftPath + '" fill="url(#rkWing)" stroke="#fff3c4" stroke-width="2.5"/>';
    s += '<path d="' + rightPath + '" fill="url(#rkWing)" stroke="#fff3c4" stroke-width="2.5"/>';
    for (var i = 0; i < 4; i++) {
      var x = 18 + i * 22;
      s += '<line x1="' + x + '" y1="128" x2="' + x + '" y2="188" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/>';
      s += '<line x1="' + (220 - x) + '" y1="128" x2="' + (220 - x) + '" y2="188" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/>';
    }
    s += '<line x1="4" y1="150" x2="62" y2="152" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/><line x1="4" y1="174" x2="62" y2="172" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/>';
    s += '<line x1="158" y1="152" x2="216" y2="150" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/><line x1="158" y1="172" x2="216" y2="174" stroke="#a8730c" stroke-width="1.5" opacity="0.8"/>';
    s += '</g>';
    // 翼尖金粒子（Lv.7 起）
    if (tier >= 7) {
      var pts = [[8, 124, 0], [4, 160, 0.8], [10, 190, 1.4], [212, 124, 0.4], [216, 160, 1.1], [210, 190, 1.8]];
      for (var k = 0; k < pts.length; k++) {
        s += '<circle cx="' + pts[k][0] + '" cy="' + pts[k][1] + '" r="' + (tier >= 9 ? 3 : 2.2) + '" fill="#ffe98a" opacity="0.9">' + animEl(anim, "op", { values: "0.2;1;0.2" }, (1.2 + pts[k][2] * 0.4).toFixed(1)) + '</circle>';
      }
    }
    return s;
  }

  // 第 9 级：能量光翼 + 金色月环 + 星尘（底层）
  function divineBase(tier, anim) {
    var s = "";
    s += '<path d="M62 126 L-4 76 L6 172 L64 190 Z" fill="url(#rkEnergy)" stroke="#fff6c9" stroke-width="2.5" opacity="0.82"/>';
    s += '<path d="M158 126 L224 76 L214 172 L156 190 Z" fill="url(#rkEnergy)" stroke="#fff6c9" stroke-width="2.5" opacity="0.82"/>';
    s += '<path d="M60 140 L10 112 M60 156 L4 150 M160 140 L210 112 M160 156 L216 150" stroke="#fffbe0" stroke-width="1.6" opacity="0.65"/>';
    // 金色月环（缓慢旋转）
    s += '<g>' + (anim ? '<animateTransform attributeName="transform" type="rotate" from="0 110 118" to="360 110 118" dur="14s" repeatCount="indefinite"/>' : '') +
      '<ellipse cx="110" cy="118" rx="90" ry="27" fill="none" stroke="#ffd45c" stroke-width="5" opacity="0.85" transform="rotate(-18 110 118)"/>' +
      '<ellipse cx="110" cy="118" rx="90" ry="27" fill="none" stroke="#fffbe0" stroke-width="1.8" opacity="0.92" transform="rotate(-18 110 118)"/></g>';
    // 星尘粒子
    var stars = [[16, 60, 3, "#fff6c9"], [32, 210, 2.4, "#ffe27a"], [196, 52, 3.2, "#fff"], [204, 214, 2.2, "#9fe6ff"], [26, 150, 2, "#fff"], [186, 146, 2.4, "#ffe27a"], [44, 26, 2.2, "#fff"], [172, 24, 2, "#9fe6ff"], [12, 250, 2.4, "#ffe27a"], [206, 252, 2.6, "#fff"], [58, 84, 2, "#fff"], [160, 82, 2, "#ffe9a0"]];
    for (var i = 0; i < stars.length; i++) {
      s += '<circle cx="' + stars[i][0] + '" cy="' + stars[i][1] + '" r="' + stars[i][2] + '" fill="' + stars[i][3] + '" opacity="0.9">' + animEl(anim, "op", { values: "0.25;1;0.25" }, (1.4 + (i % 5) * 0.35).toFixed(1)) + '</circle>';
    }
    return s;
  }

  function flame(tier) {
    var s = "", fl = "url(#rkFlame)";
    if (tier >= 4) {
      s += '<path d="M86 236 Q98 292 104 236 Z" fill="' + fl + '"/><path d="M116 236 Q122 292 134 236 Z" fill="' + fl + '"/>';
      s += '<path d="M93 236 Q99 268 102 236 Z" fill="#ffffff" opacity="0.85"/><path d="M121 236 Q123 268 127 236 Z" fill="#ffffff" opacity="0.85"/>';
    } else {
      s += '<path d="M84 232 Q110 302 136 232 Z" fill="' + fl + '"/><path d="M98 232 Q110 272 122 232 Z" fill="#ffffff" opacity="0.85"/>';
    }
    if (tier >= 6) s += '<path d="M78 236 Q110 316 142 236 Z" fill="#5fd0ff" opacity="0.35"/>';
    if (tier >= 9) s += '<path d="M68 236 Q110 334 152 236 Z" fill="#ffe98a" opacity="0.28"/>';
    return s;
  }

  function legs(tier) {
    var s = "";
    s += '<line x1="68" y1="196" x2="30" y2="270" stroke="#c3c9d6" stroke-width="7" stroke-linecap="round"/>';
    s += '<ellipse cx="30" cy="272" rx="18" ry="7" fill="#e8eeff"/>';
    s += '<line x1="152" y1="196" x2="190" y2="270" stroke="#c3c9d6" stroke-width="7" stroke-linecap="round"/>';
    s += '<ellipse cx="190" cy="272" rx="18" ry="7" fill="#e8eeff"/>';
    if (tier >= 3) {
      s += '<line x1="64" y1="203" x2="36" y2="258" stroke="#3f7bff" stroke-width="4" stroke-linecap="round"/>';
      s += '<line x1="64" y1="203" x2="36" y2="258" stroke="#bfe0ff" stroke-width="1.5" stroke-linecap="round"/>';
      s += '<line x1="156" y1="203" x2="184" y2="258" stroke="#3f7bff" stroke-width="4" stroke-linecap="round"/>';
      s += '<line x1="156" y1="203" x2="184" y2="258" stroke="#bfe0ff" stroke-width="1.5" stroke-linecap="round"/>';
      s += '<circle cx="36" cy="258" r="4" fill="#bfe0ff"/><circle cx="184" cy="258" r="4" fill="#bfe0ff"/>';
    }
    s += '<line x1="110" y1="196" x2="110" y2="244" stroke="#9aa4b8" stroke-width="6" stroke-linecap="round"/>';
    if (tier >= 6) {
      s += '<ellipse cx="30" cy="272" rx="18" ry="7" fill="none" stroke="#5ff3ff" stroke-width="2.5" opacity="0.85"/>';
      s += '<ellipse cx="190" cy="272" rx="18" ry="7" fill="none" stroke="#5ff3ff" stroke-width="2.5" opacity="0.85"/>';
    }
    if (tier >= 7) {
      // 高级脚垫蓝色防滑纹
      s += '<path d="M18 274 L42 274 M178 274 L202 274" stroke="#3f7bff" stroke-width="3" stroke-linecap="round"/>';
    }
    return s;
  }

  function fins(tier) {
    var s = "";
    if (tier >= 5) {
      s += '<path d="M76 94 Q60 140 70 190 L90 190 Q78 140 90 100 Z" fill="#1c2f66" stroke="#ffd45c" stroke-width="3"/>';
      s += '<path d="M144 94 Q160 140 150 190 L130 190 Q142 140 130 100 Z" fill="#1c2f66" stroke="#ffd45c" stroke-width="3"/>';
      s += '<path d="M76 112 Q68 140 74 172" stroke="#ffe9a0" stroke-width="2" fill="none" opacity="0.8"/>';
      s += '<path d="M144 112 Q152 140 146 172" stroke="#ffe9a0" stroke-width="2" fill="none" opacity="0.8"/>';
    }
    s += '<path d="M72 118 L28 204 L72 194 Z" fill="' + (tier >= 5 ? "#2a4a9c" : "#ff9a3c") + '" stroke="' + (tier >= 5 ? "#ffd45c" : "#ffd15c") + '" stroke-width="3"/>';
    s += '<path d="M148 118 L192 204 L148 194 Z" fill="' + (tier >= 5 ? "#2a4a9c" : "#ff9a3c") + '" stroke="' + (tier >= 5 ? "#ffd45c" : "#ffd15c") + '" stroke-width="3"/>';
    if (tier >= 4) {
      s += '<path d="M72 150 L52 166 L52 176 L72 162 Z" fill="#ffb347" stroke="#ffe0a8" stroke-width="2"/>';
      s += '<path d="M148 150 L168 166 L168 176 L148 162 Z" fill="#ffb347" stroke="#ffe0a8" stroke-width="2"/>';
      s += '<path d="M36 208 L18 220 L38 218 Z" fill="#5ad0ff" opacity="0.85"/><path d="M184 208 L202 220 L182 218 Z" fill="#5ad0ff" opacity="0.85"/>';
    }
    if (tier >= 8) {
      s += '<path d="M68 148 L46 164 L68 172 Z" fill="#2a6bd6" stroke="#9fe6ff" stroke-width="2"/>';
      s += '<path d="M152 148 L174 164 L152 172 Z" fill="#2a6bd6" stroke="#9fe6ff" stroke-width="2"/>';
    }
    return s;
  }

  function nozzles(tier) {
    var s = "";
    if (tier >= 4) {
      s += '<path d="M90 198 L100 198 L104 236 L86 236 Z" fill="#4a5266" stroke="#8d95a8" stroke-width="2.5"/><path d="M120 198 L130 198 L134 236 L116 236 Z" fill="#4a5266" stroke="#8d95a8" stroke-width="2.5"/>';
    } else {
      s += '<path d="M92 198 L128 198 L122 236 L98 236 Z" fill="#5a6275" stroke="#8d95a8" stroke-width="3"/>';
    }
    if (tier >= 2) s += '<rect x="93" y="230" width="34" height="7" rx="3" fill="#ffd45c" stroke="#fff3c4" stroke-width="1.5"/>';
    // 喷口内壁发光核心（Lv.5 起）
    if (tier >= 5) {
      var core = tier >= 6 ? "#7fe6ff" : "#ffb347";
      s += '<ellipse cx="95" cy="234" rx="5" ry="3" fill="' + core + '" opacity="0.95"/><ellipse cx="125" cy="234" rx="5" ry="3" fill="' + core + '" opacity="0.95"/>';
    }
    return s;
  }

  function rivets(tier) {
    var s = "";
    if (tier < 2) return s;
    var pts = [[82, 78], [138, 78], [76, 116], [144, 116], [74, 150], [146, 150], [78, 176], [142, 176]];
    for (var i = 0; i < pts.length; i++) s += '<circle cx="' + pts[i][0] + '" cy="' + pts[i][1] + '" r="1.8" fill="#7a4a08" opacity="0.55"/>';
    if (tier >= 4) s += '<circle cx="84" cy="92" r="1.8" fill="#7a4a08" opacity="0.5"/><circle cx="136" cy="92" r="1.8" fill="#7a4a08" opacity="0.5"/>';
    if (tier >= 6) s += '<path d="M96 60 Q110 54 124 60" stroke="#ffffff" stroke-width="2.2" fill="none" opacity="0.7" stroke-linecap="round"/>';
    return s;
  }

  function bodyParts(tier, anim) {
    var s = "", num = (tier < 10 ? "0" : "") + tier;
    s += '<path d="M110 22 C152 62 162 124 152 202 L68 202 C58 124 68 62 110 22 Z" fill="url(#rkBody)" stroke="' + (tier >= 9 ? "#fffbe8" : "#fff6d6") + '" stroke-width="4"/>';
    // 金属高光（斜向亮带，随等级增强）
    s += '<path d="M82 64 C102 86 96 138 88 186 L98 190 C108 138 112 86 92 60 Z" fill="#ffffff" opacity="' + (tier >= 5 ? "0.34" : "0.22") + '"/>';
    if (tier >= 5) {
      // 装甲接缝
      s += '<path d="M72 122 Q110 140 148 122" stroke="#5a3a05" stroke-width="1.8" fill="none" opacity="0.55"/>';
      s += '<path d="M72 178 Q110 192 148 178" stroke="#5a3a05" stroke-width="1.8" fill="none" opacity="0.5"/>';
    }
    if (tier >= 9) {
      s += '<path d="M86 56 C118 92 96 142 134 196" stroke="url(#rkFlow)" stroke-width="9" fill="none" opacity="0.78" stroke-linecap="round">' + animEl(anim, "op", { values: "0.5;1;0.5" }, "2.2") + '</path>';
      s += '<path d="M134 56 C102 92 124 142 86 196" stroke="#5b9bff" stroke-width="3" fill="none" opacity="0.6" stroke-linecap="round"/>';
      s += '<path d="M78 190 L142 190 L146 202 L74 202 Z" fill="#0d1f52" opacity="0.9"/>';
    }
    s += rivets(tier);
    // 磨损划痕（Lv.4 起）
    if (tier >= 4) {
      s += '<path d="M120 168 L130 158 M126 172 L138 164" stroke="#6b4a10" stroke-width="1.4" opacity="0.45" stroke-linecap="round"/>';
      if (tier >= 7) s += '<path d="M84 146 L92 138" stroke="#6b4a10" stroke-width="1.2" opacity="0.4" stroke-linecap="round"/>';
    }
    s += '<rect x="74" y="158" width="72" height="9" rx="4" fill="' + (tier >= 9 ? "#0d1f52" : "#b87814") + '"/>';
    if (tier >= 2) {
      s += '<path d="M67 126 Q110 146 153 126 L153 138 Q110 158 67 138 Z" fill="#ffd45c" stroke="#fff3c4" stroke-width="2"/>';
      s += '<path d="M67 126 Q110 146 153 126" fill="none" stroke="#fff8dc" stroke-width="2" opacity="0.9"/>';
      // 机身编号 01–09
      s += '<text x="110" y="185" text-anchor="middle" font-size="21" font-weight="900" fill="' + (tier >= 9 ? "#ffe98a" : "#7a4a08") + '" font-family="Arial, Helvetica, sans-serif">' + num + '</text>';
    }
    if (tier >= 5) {
      s += '<g><rect x="84" y="212" width="52" height="8" rx="2" fill="#ffd45c"/>' +
        '<rect x="92" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="104" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="116" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="126" y="212" width="6" height="8" fill="#1a1a1a"/></g>';
      // 警示灯（Lv.5 起，闪烁）
      s += '<circle cx="70" cy="188" r="5" fill="#ff5f6e"/>' + animEl(anim, "op", { values: "0.25;1;0.25" }, "1.1");
      s += '<circle cx="150" cy="188" r="5" fill="#ffcf4a"/>' + animEl(anim, "op", { values: "1;0.25;1" }, "1.1");
      // 小徽标（月牙盾徽，Lv.5 起）
      s += '<g transform="translate(92,74)"><circle cx="0" cy="0" r="8" fill="#1c2f66" stroke="#ffd45c" stroke-width="1.6"/><path d="M0 -4 A4.5 4.5 0 1 0 0 4 A3.4 3.4 0 1 1 0 -4 Z" fill="#ffd45c"/></g>';
    }
    if (tier >= 6) {
      // 青色 LED 灯带（沿机身流动）
      s += '<path d="M80 108 L76 168" stroke="#5ff3ff" stroke-width="9" stroke-linecap="round" opacity="0.28"/><path d="M80 108 L76 168" stroke="#d6fdff" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="10 8">' + animEl(anim, "stroke", { from: "18", to: "0" }, "1.2") + '</path>';
      s += '<path d="M140 108 L144 168" stroke="#5ff3ff" stroke-width="9" stroke-linecap="round" opacity="0.28"/><path d="M140 108 L144 168" stroke="#d6fdff" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="10 8">' + animEl(anim, "stroke", { from: "18", to: "0" }, "1.2") + '</path>';
      // 环形底盘灯（Lv.6 起呼吸）
      s += '<ellipse cx="110" cy="204" rx="46" ry="9" fill="none" stroke="#5ff3ff" stroke-width="3.5" opacity="0.85">' + animEl(anim, "op", { values: "0.45;0.95;0.45" }, "1.8") + '</ellipse>';
    }
    // 主舷窗
    var winStroke = tier >= 6 ? "#5ff3ff" : "#7fd3ff";
    s += '<circle cx="110" cy="106" r="28" fill="#0b1a36" stroke="' + winStroke + '" stroke-width="7"/>';
    s += '<circle cx="110" cy="106" r="19" fill="#173a6e"/>';
    s += '<path d="M94 96 Q104 84 120 92" stroke="#bfe9ff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.85"/>';
    s += '<circle cx="99" cy="100" r="3.6" fill="#ffffff" opacity="0.8"/>';
    if (tier >= 3) {
      s += '<circle cx="83" cy="138" r="9" fill="#0b1a36" stroke="#7fd3ff" stroke-width="4"/><circle cx="137" cy="138" r="9" fill="#0b1a36" stroke="#7fd3ff" stroke-width="4"/>';
      s += '<circle cx="85" cy="141" r="3" fill="#ffffff" opacity="0.1"/>';
      s += '<path d="M86 94 Q110 78 134 94" stroke="#9fe6ff" stroke-width="4" fill="none" opacity="0.7"/>';
    }
    if (tier >= 8) {
      s += '<circle cx="84" cy="66" r="5" fill="#ff5f6e"/><circle cx="84" cy="66" r="9" fill="#ff5f6e" opacity="0.3"/>' + animEl(anim, "op", { values: "0.3;1;0.3" }, "0.9");
      s += '<circle cx="136" cy="66" r="5" fill="#5ff3ff"/><circle cx="136" cy="66" r="9" fill="#5ff3ff" opacity="0.3"/>' + animEl(anim, "op", { values: "1;0.3;1" }, "0.9");
    }
    if (tier >= 9) {
      s += '<path d="M92 58 Q110 42 128 58 Q110 50 92 58 Z" fill="#ffe98a" stroke="#fffdf5" stroke-width="1.5"/>';
    }
    return s;
  }

  function antenna(tier, anim) {
    var s = "";
    if (tier >= 8) {
      // 顶部雷达碟（旋转）+ 扫描光（旋转扇面）+ 信标
      s += '<line x1="110" y1="24" x2="110" y2="12" stroke="#c3c9d6" stroke-width="4" stroke-linecap="round"/>';
      s += '<g>' + (anim ? '<animateTransform attributeName="transform" type="rotate" from="0 110 10" to="360 110 10" dur="4s" repeatCount="indefinite"/>' : '') +
        '<ellipse cx="110" cy="10" rx="24" ry="8" fill="url(#rkMetal)" stroke="#9fe6ff" stroke-width="3" transform="rotate(-14 110 10)"/>' +
        '<line x1="110" y1="10" x2="128" y2="4" stroke="#fff" stroke-width="2.4"/><circle cx="128" cy="4" r="3.5" fill="#ff5f6e"/></g>';
      s += '<g opacity="0.45">' + (anim ? '<animateTransform attributeName="transform" type="rotate" from="0 110 10" to="360 110 10" dur="4s" repeatCount="indefinite"/>' : '') +
        '<path d="M110 10 L60 0 A64 64 0 0 1 160 0 Z" fill="#9fe6ff" opacity="0.28"/></g>';
    } else {
      s += '<line x1="110" y1="24" x2="110" y2="4" stroke="#c3c9d6" stroke-width="4" stroke-linecap="round"/>';
      s += '<circle cx="110" cy="4" r="6" fill="#ff5f6e">' + animEl(anim, "op", { values: "0.4;1;0.4" }, "1.3") + '</circle>';
    }
    if (tier >= 3 && tier < 8) {
      s += '<line x1="126" y1="36" x2="138" y2="14" stroke="#c3c9d6" stroke-width="3.5" stroke-linecap="round"/><circle cx="138" cy="14" r="4.5" fill="#7fd3ff"/>';
    } else if (tier >= 8) {
      s += '<line x1="80" y1="42" x2="68" y2="22" stroke="#c3c9d6" stroke-width="3.5" stroke-linecap="round"/><circle cx="68" cy="22" r="4.5" fill="#5ff3ff"/>';
    }
    return s;
  }

  // v2.4.7：飞行精灵画布（四周留 8~16 余量，避免翼板 / 天线 / 星尘贴边裁切；anchorX/anchorY = 脚垫底边中点）
  var FLIGHT_BOX = { x: -16, y: -12, w: 252, h: 322, anchorX: 110, anchorY: 279 };

  // v3.0.1 飞行 / 着陆分级加高：从 Lv.2 起每级高度 +30%（线性：Lv.1=1.0×、Lv.2=1.3× … Lv.9=3.4×），提高每一级识别度。
  // 渲染层以脚垫触地面为锚向上拉伸（宽度与物理判定不变）；Lv.1 船顶墨线相对物理中心 p.y 为 -172，
  // 每 1.0× 高度 = 216px（1× 本地 108 × SHIP_SCALE 2）→ 船顶 = p.y − (216·hF − 44)。
  // 顶部软墙（p.y 下限）= 242 + (216·hF − 44) = 198 + 216·hF：无论多高，船顶始终停在 y=242（HUD 下方）；Lv.1 时为 414，与旧版一致。
  var FLIGHT_HEIGHT_STEP = 0.30, FLIGHT_BASE_PX = 216, FLIGHT_BASE_WALL = 198;
  function heightScale(tier) { return +(1 + FLIGHT_HEIGHT_STEP * (clampTier(tier) - 1)).toFixed(4); }
  function flightTopWall(tier) { return FLIGHT_BASE_WALL + FLIGHT_BASE_PX * heightScale(tier); }

  // WebP 内联精灵分支：输出自带 <image> 的极简 SVG（data URI 自包含，可被 Image 光栅化）
  function rasterSvg(tier, opts, vb, w, h) {
    var meta = RASTER_SHIPS[tier], b = meta.box, src = rasterData(tier);
    var flight = !!opts.flight, big = !!opts.big;
    var cls = "ship-svg ship-svg-t" + tier + (flight ? " ship-svg-flight" : "") + (big ? " ship-svg-big" : "");
    var s = '<svg viewBox="' + vb + '" width="' + w + '" height="' + h + '" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" class="' + cls + '">';
    s += '<circle cx="110" cy="130" r="108" fill="#5ff3ff" opacity="0.16"/>';
    if (src) s += '<image x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" preserveAspectRatio="xMidYMid meet" href="' + src + '" xlink:href="' + src + '"/>';
    return s + "</svg>";
  }

  // 生成某档外观的 SVG（船坞/首航礼/分享卡：viewBox 220×300；opts.flight=true：用 FLIGHT_BOX 并去掉静态火焰、强制静态）
  function svg(tier, opts) {
    opts = opts || {};
    tier = clampTier(tier);
    var flight = !!opts.flight;
    var detail = opts.detail !== false;
    var anim = opts.animate !== false && !flight;
    var big = !!opts.big;
    var w = opts.width || 300, h = opts.height || 410;
    var p = "r" + (tier >= 6 ? "k" : "s") + tier + "_";
    var vb = flight ? (FLIGHT_BOX.x + " " + FLIGHT_BOX.y + " " + FLIGHT_BOX.w + " " + FLIGHT_BOX.h) : "0 0 220 300";
    if (RASTER_SHIPS[tier]) return rasterSvg(tier, opts, vb, w, h);
    var s = '<svg viewBox="' + vb + '" width="' + w + '" height="' + h + '" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" class="ship-svg ship-svg-t' + tier + (flight ? " ship-svg-flight" : "") + (big ? " ship-svg-big" : "") + '">' + defs(tier, anim);
    s += '<circle cx="110" cy="130" r="108" fill="url(#rkGlow)" opacity="' + (tier >= 9 ? "0.82" : "0.56") + '"/>';
    if (tier >= 9) s += divineBase(tier, anim);
    if (tier >= 7) s += solarWings(tier, anim);
    if (!flight) s += flame(tier);
    s += legs(tier);
    s += fins(tier);
    s += nozzles(tier);
    s += bodyParts(tier, anim);
    s += antenna(tier, anim);
    if (tier >= 8) {
      s += '<circle cx="110" cy="106" r="33" fill="none" stroke="#9fe6ff" stroke-width="2" opacity="0.4" stroke-dasharray="4 5">' + (anim ? '<animateTransform attributeName="transform" type="rotate" from="0 110 106" to="360 110 106" dur="9s" repeatCount="indefinite"/>' : '') + '</circle>';
    }
    // v2.4.7：渐变 id 引用统一放到全串拼完后替换（原先在拼机身之前替换，机身/火焰里的 url(#rkBody)、url(#rkFlame) 仍是旧 id，导致金色机身渐变一直未生效、只剩背后光晕；飞行精灵与船坞大图同步修复）
    s = s.replace(/url\(#rkBody\)/g, "url(#rkBody" + p + ")").replace(/url\(#rkFlame\)/g, "url(#rkFlame" + p + ")");
    return s + "</svg>";
  }

  var ShipArt = { thresholds: DEFAULT_THRESHOLDS, names: DEFAULT_NAMES, levels: LEVELS, tierOf: tierOf, info: info, svg: svg, flightBox: FLIGHT_BOX, isRasterTier: isRasterTier, heightScale: heightScale, flightTopWall: flightTopWall, HEIGHT_STEP: FLIGHT_HEIGHT_STEP };

  root.Lunar = root.Lunar || {};
  root.Lunar.ShipArt = ShipArt;
})(typeof window !== "undefined" ? window : globalThis);