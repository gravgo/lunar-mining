// 登陆月球 v2.3 · 飞船 9 级外观（B 方案）：部件 Lv.1~9，评分 6~54，共 9 档外观
// 纯 SVG 字符串生成（无 DOM），船坞大图与飞行中飞船共用；外观与碰撞体解耦（碰撞判定不变）
(function (root) {
  "use strict";

  var DEFAULT_THRESHOLDS = [6, 12, 18, 24, 30, 36, 42, 48, 54];
  var DEFAULT_NAMES = ["雏鹰号", "鎏金号", "双舷号", "猎隼号", "铁壁号", "流光号", "旭日号", "天眼号", "月神号"];

  // 每档外观的简述与主色（用于船坞提示 / 结算 / 调试台）
  var LEVELS = [
    { tier: 1, desc: "初始登月舱", accent: "#ffd45c" },
    { tier: 2, desc: "金色环带 · 机身编号 01 · 喷口金边", accent: "#ffcf4a" },
    { tier: 3, desc: "副舷窗 · 双天线 · 液压缓冲杆（蓝银）", accent: "#8fd3ff" },
    { tier: 4, desc: "双瓣喷口 · 分叉尾焰 · 散热鳍 · 蓝焰", accent: "#5ad0ff" },
    { tier: 5, desc: "深蓝装甲护板 · 金色纹饰 · 警示条", accent: "#3f7bff" },
    { tier: 6, desc: "青色 LED 灯带 · 环形底盘灯 · 蓝白尾焰", accent: "#5ff3ff" },
    { tier: 7, desc: "金色太阳能翼板", accent: "#ffd84a" },
    { tier: 8, desc: "顶部雷达碟 · 扫描光 · 双信标 · 小翼", accent: "#9fe6ff" },
    { tier: 9, desc: "金白 × 深空蓝流光 · 能量光翼 · 金色月环 · 星尘", accent: "#fff2b8" }
  ];

  function thresholdsOf(cfg) {
    cfg = cfg || root.LUNAR_CONFIG || {};
    return (cfg.shipLevels && cfg.shipLevels.thresholds) || DEFAULT_THRESHOLDS;
  }
  function namesOf(cfg) {
    cfg = cfg || root.LUNAR_CONFIG || {};
    return (cfg.shipLevels && cfg.shipLevels.names) || DEFAULT_NAMES;
  }
  function clampTier(t) {
    t = Math.floor(Number(t) || 1);
    return Math.max(1, Math.min(9, t));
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
      tier: tier,
      name: names[tier - 1] || "",
      desc: LEVELS[tier - 1].desc,
      accent: LEVELS[tier - 1].accent,
      score: Number(score) || 0,
      maxed: maxed,
      nextTier: maxed ? null : tier + 1,
      nextName: maxed ? "" : (names[tier] || ""),
      nextScore: maxed ? null : th[tier],
      toNext: maxed ? 0 : Math.max(0, th[tier] - (Number(score) || 0))
    };
  }

  // ---------------- SVG 生成 ----------------
  function bodyGradient(tier) {
    if (tier >= 9) {
      return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="0.32" stop-color="#ffe27a"/><stop offset="0.62" stop-color="#ffbe3a"/><stop offset="0.82" stop-color="#3f7bff"/><stop offset="1" stop-color="#0d1f52"/></linearGradient>';
    }
    if (tier >= 6) {
      return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.4" stop-color="#ffe27a"/><stop offset="0.75" stop-color="#ffb23a"/><stop offset="1" stop-color="#d98a1a"/></linearGradient>';
    }
    if (tier >= 5) {
      return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="0.45" stop-color="#ffcf52"/><stop offset="0.8" stop-color="#e09a22"/><stop offset="1" stop-color="#b4710f"/></linearGradient>';
    }
    if (tier >= 3) {
      return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.42" stop-color="#ffdf7a"/><stop offset="0.8" stop-color="#f5b93a"/><stop offset="1" stop-color="#d89520"/></linearGradient>';
    }
    return '<linearGradient id="rkBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d6"/><stop offset="0.45" stop-color="#ffd45c"/><stop offset="0.8" stop-color="#f0a92c"/><stop offset="1" stop-color="#c98215"/></linearGradient>';
  }

  function flameGradient(tier) {
    if (tier >= 6) {
      return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#bfefff"/><stop offset="0.65" stop-color="#3fa8ff"/><stop offset="1" stop-color="#2a6bff" stop-opacity="0"/></linearGradient>';
    }
    if (tier >= 4) {
      return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#9fe4ff"/><stop offset="0.65" stop-color="#3fa8ff"/><stop offset="1" stop-color="#1f6bff" stop-opacity="0"/></linearGradient>';
    }
    return '<linearGradient id="rkFlame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.3" stop-color="#ffd45c"/><stop offset="0.7" stop-color="#ff7a1a"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></linearGradient>';
  }

  function glowColor(tier) {
    if (tier >= 9) return "#ffe9a0";
    if (tier >= 6) return "#7fe6ff";
    if (tier >= 5) return "#5b8cff";
    return "#ffd45c";
  }

  function defs(tier) {
    var g = glowColor(tier);
    var s = "<defs>" + bodyGradient(tier) + flameGradient(tier) +
      '<radialGradient id="rkGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="' + g + '" stop-opacity="0.45"/><stop offset="1" stop-color="' + g + '" stop-opacity="0"/></radialGradient>';
    if (tier >= 7) {
      s += '<linearGradient id="rkWing" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe98a"/><stop offset="0.5" stop-color="#ffcf4a"/><stop offset="1" stop-color="#e6a022"/></linearGradient>';
    }
    if (tier >= 8) {
      s += '<linearGradient id="rkScan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe6ff" stop-opacity="0.55"/><stop offset="1" stop-color="#9fe6ff" stop-opacity="0"/></linearGradient>';
    }
    if (tier >= 9) {
      s += '<linearGradient id="rkFlow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="0.5" stop-color="#ffe27a"/><stop offset="1" stop-color="#5b9bff"/></linearGradient>';
      s += '<linearGradient id="rkEnergy" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9fe6ff" stop-opacity="0.15"/><stop offset="1" stop-color="#ffe98a" stop-opacity="0.85"/></linearGradient>';
    }
    return s + "</defs>";
  }

  // 第 7 级起：金色太阳能翼板（在机身之后层）
  function solarWings() {
    var left = '<g><path d="M62 140 L4 122 L4 190 L62 184 Z" fill="url(#rkWing)" stroke="#fff3c4" stroke-width="2.5"/>' +
      '<line x1="24" y1="130" x2="24" y2="188" stroke="#a8730c" stroke-width="1.6"/><line x1="44" y1="136" x2="44" y2="186" stroke="#a8730c" stroke-width="1.6"/>' +
      '<line x1="4" y1="150" x2="62" y2="152" stroke="#a8730c" stroke-width="1.6"/><line x1="4" y1="172" x2="62" y2="170" stroke="#a8730c" stroke-width="1.6"/></g>';
    var right = '<g><path d="M158 140 L216 122 L216 190 L158 184 Z" fill="url(#rkWing)" stroke="#fff3c4" stroke-width="2.5"/>' +
      '<line x1="196" y1="130" x2="196" y2="188" stroke="#a8730c" stroke-width="1.6"/><line x1="176" y1="136" x2="176" y2="186" stroke="#a8730c" stroke-width="1.6"/>' +
      '<line x1="158" y1="152" x2="216" y2="150" stroke="#a8730c" stroke-width="1.6"/><line x1="158" y1="170" x2="216" y2="172" stroke="#a8730c" stroke-width="1.6"/></g>';
    return left + right;
  }

  // 第 9 级：能量光翼 + 金色月环 + 星尘（底层）
  function divineBase() {
    var s = "";
    // 能量光翼
    s += '<path d="M62 126 L0 80 L8 168 L64 190 Z" fill="url(#rkEnergy)" stroke="#fff6c9" stroke-width="2.5" opacity="0.8"/>';
    s += '<path d="M158 126 L220 80 L212 168 L156 190 Z" fill="url(#rkEnergy)" stroke="#fff6c9" stroke-width="2.5" opacity="0.8"/>';
    // 金色月环
    s += '<ellipse cx="110" cy="118" rx="86" ry="26" fill="none" stroke="#ffd45c" stroke-width="5" opacity="0.85" transform="rotate(-18 110 118)"/>';
    s += '<ellipse cx="110" cy="118" rx="86" ry="26" fill="none" stroke="#fffbe0" stroke-width="1.8" opacity="0.9" transform="rotate(-18 110 118)"/>';
    // 星尘粒子
    var stars = [[16, 60, 3, "#fff6c9"], [32, 210, 2.4, "#ffe27a"], [196, 52, 3.2, "#fff"], [204, 214, 2.2, "#9fe6ff"], [26, 150, 2, "#fff"], [186, 146, 2.4, "#ffe27a"], [44, 26, 2.2, "#fff"], [172, 24, 2, "#9fe6ff"], [12, 250, 2.4, "#ffe27a"], [206, 252, 2.6, "#fff"]];
    for (var i = 0; i < stars.length; i++) {
      s += '<circle cx="' + stars[i][0] + '" cy="' + stars[i][1] + '" r="' + stars[i][2] + '" fill="' + stars[i][3] + '" opacity="0.9"/>';
    }
    return s;
  }

  function flame(tier) {
    var s = "";
    if (tier >= 4) {
      // 双瓣喷口 + 分叉尾焰
      s += '<path d="M86 236 Q98 292 104 236 Z" fill="url(#rkFlame)"/>';
      s += '<path d="M116 236 Q122 292 134 236 Z" fill="url(#rkFlame)"/>';
      s += '<path d="M93 236 Q99 268 102 236 Z" fill="#ffffff" opacity="0.85"/>';
      s += '<path d="M121 236 Q123 268 127 236 Z" fill="#ffffff" opacity="0.85"/>';
    } else {
      s += '<path d="M84 232 Q110 302 136 232 Z" fill="url(#rkFlame)"/>';
      s += '<path d="M98 232 Q110 272 122 232 Z" fill="#ffffff" opacity="0.85"/>';
    }
    if (tier >= 6) {
      // 蓝白等离子外焰
      s += '<path d="M78 236 Q110 316 142 236 Z" fill="#5fd0ff" opacity="0.35"/>';
    }
    if (tier >= 9) {
      s += '<path d="M70 236 Q110 330 150 236 Z" fill="#ffe98a" opacity="0.28"/>';
    }
    return s;
  }

  function legs(tier) {
    var s = "";
    s += '<line x1="68" y1="196" x2="30" y2="270" stroke="#c3c9d6" stroke-width="7" stroke-linecap="round"/>';
    s += '<ellipse cx="30" cy="272" rx="18" ry="7" fill="#e8eeff"/>';
    s += '<line x1="152" y1="196" x2="190" y2="270" stroke="#c3c9d6" stroke-width="7" stroke-linecap="round"/>';
    s += '<ellipse cx="190" cy="272" rx="18" ry="7" fill="#e8eeff"/>';
    if (tier >= 3) {
      // 液压缓冲杆（蓝银）
      s += '<line x1="64" y1="203" x2="36" y2="258" stroke="#3f7bff" stroke-width="4" stroke-linecap="round"/>';
      s += '<line x1="64" y1="203" x2="36" y2="258" stroke="#bfe0ff" stroke-width="1.5" stroke-linecap="round"/>';
      s += '<line x1="156" y1="203" x2="184" y2="258" stroke="#3f7bff" stroke-width="4" stroke-linecap="round"/>';
      s += '<line x1="156" y1="203" x2="184" y2="258" stroke="#bfe0ff" stroke-width="1.5" stroke-linecap="round"/>';
      s += '<circle cx="36" cy="258" r="4" fill="#bfe0ff"/><circle cx="184" cy="258" r="4" fill="#bfe0ff"/>';
      // 中央支杆
      s += '<line x1="110" y1="196" x2="110" y2="244" stroke="#9aa4b8" stroke-width="6" stroke-linecap="round"/>';
    } else {
      s += '<line x1="110" y1="196" x2="110" y2="244" stroke="#9aa4b8" stroke-width="6" stroke-linecap="round"/>';
    }
    if (tier >= 6) {
      // 脚垫光环
      s += '<ellipse cx="30" cy="272" rx="18" ry="7" fill="none" stroke="#5ff3ff" stroke-width="2.5" opacity="0.85"/>';
      s += '<ellipse cx="190" cy="272" rx="18" ry="7" fill="none" stroke="#5ff3ff" stroke-width="2.5" opacity="0.85"/>';
    }
    return s;
  }

  function fins(tier) {
    var s = "";
    if (tier >= 5) {
      // 深蓝装甲肩甲
      s += '<path d="M76 94 Q60 140 70 190 L90 190 Q78 140 90 100 Z" fill="#1c2f66" stroke="#ffd45c" stroke-width="3"/>';
      s += '<path d="M144 94 Q160 140 150 190 L130 190 Q142 140 130 100 Z" fill="#1c2f66" stroke="#ffd45c" stroke-width="3"/>';
      s += '<path d="M76 112 Q68 140 74 172" stroke="#ffe9a0" stroke-width="2" fill="none" opacity="0.8"/>';
      s += '<path d="M144 112 Q152 140 146 172" stroke="#ffe9a0" stroke-width="2" fill="none" opacity="0.8"/>';
    }
    s += '<path d="M72 118 L28 204 L72 194 Z" fill="' + (tier >= 5 ? "#2a4a9c" : "#ff9a3c") + '" stroke="' + (tier >= 5 ? "#ffd45c" : "#ffd15c") + '" stroke-width="3"/>';
    s += '<path d="M148 118 L192 204 L148 194 Z" fill="' + (tier >= 5 ? "#2a4a9c" : "#ff9a3c") + '" stroke="' + (tier >= 5 ? "#ffd45c" : "#ffd15c") + '" stroke-width="3"/>';
    if (tier >= 4) {
      // 散热鳍
      s += '<path d="M72 150 L52 166 L52 176 L72 162 Z" fill="#ffb347" stroke="#ffe0a8" stroke-width="2"/>';
      s += '<path d="M148 150 L168 166 L168 176 L148 162 Z" fill="#ffb347" stroke="#ffe0a8" stroke-width="2"/>';
      // 蓝色侧推喷流
      s += '<path d="M36 208 L18 220 L38 218 Z" fill="#5ad0ff" opacity="0.85"/>';
      s += '<path d="M184 208 L202 220 L182 218 Z" fill="#5ad0ff" opacity="0.85"/>';
    }
    if (tier >= 8) {
      // 小翼
      s += '<path d="M68 148 L46 164 L68 172 Z" fill="#2a6bd6" stroke="#9fe6ff" stroke-width="2"/>';
      s += '<path d="M152 148 L174 164 L152 172 Z" fill="#2a6bd6" stroke="#9fe6ff" stroke-width="2"/>';
    }
    return s;
  }

  function nozzles(tier) {
    var s = "";
    if (tier >= 4) {
      s += '<path d="M90 198 L100 198 L104 236 L86 236 Z" fill="#4a5266" stroke="#8d95a8" stroke-width="2.5"/>';
      s += '<path d="M120 198 L130 198 L134 236 L116 236 Z" fill="#4a5266" stroke="#8d95a8" stroke-width="2.5"/>';
    } else {
      s += '<path d="M92 198 L128 198 L122 236 L98 236 Z" fill="#5a6275" stroke="#8d95a8" stroke-width="3"/>';
    }
    if (tier >= 2) {
      s += '<rect x="93" y="230" width="34" height="7" rx="3" fill="#ffd45c" stroke="#fff3c4" stroke-width="1.5"/>';
    }
    return s;
  }

  function bodyParts(tier) {
    var s = "";
    s += '<path d="M110 22 C152 62 162 124 152 202 L68 202 C58 124 68 62 110 22 Z" fill="url(#rkBody)" stroke="' + (tier >= 9 ? "#fffbe8" : "#fff6d6") + '" stroke-width="4"/>';
    if (tier >= 9) {
      // 流光纹路
      s += '<path d="M86 56 C118 92 96 142 134 196" stroke="url(#rkFlow)" stroke-width="9" fill="none" opacity="0.75" stroke-linecap="round"/>';
      s += '<path d="M134 56 C102 92 124 142 86 196" stroke="#5b9bff" stroke-width="3" fill="none" opacity="0.6" stroke-linecap="round"/>';
      s += '<path d="M78 190 L142 190 L146 202 L74 202 Z" fill="#0d1f52" opacity="0.9"/>';
    }
    s += '<rect x="74" y="158" width="72" height="9" rx="4" fill="' + (tier >= 9 ? "#0d1f52" : "#b87814") + '"/>';
    if (tier >= 2) {
      // 金色环带
      s += '<path d="M67 126 Q110 146 153 126 L153 138 Q110 158 67 138 Z" fill="#ffd45c" stroke="#fff3c4" stroke-width="2"/>';
      s += '<path d="M67 126 Q110 146 153 126" fill="none" stroke="#fff8dc" stroke-width="2" opacity="0.9"/>';
      // 机身编号 01
      s += '<text x="110" y="184" text-anchor="middle" font-size="21" font-weight="900" fill="' + (tier >= 9 ? "#ffe98a" : "#7a4a08") + '" font-family="Arial, Helvetica, sans-serif">01</text>';
    }
    if (tier >= 5) {
      // 警示条
      s += '<g><rect x="84" y="212" width="52" height="8" rx="2" fill="#ffd45c"/>' +
        '<rect x="92" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="104" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="116" y="212" width="6" height="8" fill="#1a1a1a"/><rect x="126" y="212" width="6" height="8" fill="#1a1a1a"/></g>';
    }
    if (tier >= 6) {
      // 青色 LED 灯带
      s += '<path d="M80 108 L76 168" stroke="#5ff3ff" stroke-width="8" stroke-linecap="round" opacity="0.28"/>';
      s += '<path d="M80 108 L76 168" stroke="#d6fdff" stroke-width="3" stroke-linecap="round"/>';
      s += '<path d="M140 108 L144 168" stroke="#5ff3ff" stroke-width="8" stroke-linecap="round" opacity="0.28"/>';
      s += '<path d="M140 108 L144 168" stroke="#d6fdff" stroke-width="3" stroke-linecap="round"/>';
      // 环形底盘灯
      s += '<ellipse cx="110" cy="204" rx="46" ry="9" fill="none" stroke="#5ff3ff" stroke-width="3.5" opacity="0.85"/>';
    }
    // 主舷窗
    var winStroke = tier >= 6 ? "#5ff3ff" : "#7fd3ff";
    s += '<circle cx="110" cy="106" r="28" fill="#0b1a36" stroke="' + winStroke + '" stroke-width="7"/>';
    s += '<circle cx="110" cy="106" r="19" fill="#173a6e"/>';
    s += '<path d="M94 96 Q104 84 120 92" stroke="#bfe9ff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.85"/>';
    if (tier >= 3) {
      // 副舷窗 + 面罩反光
      s += '<circle cx="83" cy="138" r="9" fill="#0b1a36" stroke="#7fd3ff" stroke-width="4"/>';
      s += '<circle cx="137" cy="138" r="9" fill="#0b1a36" stroke="#7fd3ff" stroke-width="4"/>';
      s += '<path d="M86 94 Q110 78 134 94" stroke="#9fe6ff" stroke-width="4" fill="none" opacity="0.7"/>';
    }
    if (tier >= 8) {
      // 双信标
      s += '<circle cx="84" cy="66" r="5" fill="#ff5f6e"/><circle cx="84" cy="66" r="9" fill="#ff5f6e" opacity="0.3"/>';
      s += '<circle cx="136" cy="66" r="5" fill="#5ff3ff"/><circle cx="136" cy="66" r="9" fill="#5ff3ff" opacity="0.3"/>';
    }
    if (tier >= 9) {
      // 月神冠：机身额饰
      s += '<path d="M92 58 Q110 42 128 58 Q110 50 92 58 Z" fill="#ffe98a" stroke="#fffdf5" stroke-width="1.5"/>';
    }
    return s;
  }

  function antenna(tier) {
    var s = "";
    if (tier >= 8) {
      // 顶部雷达碟 + 扫描光
      s += '<line x1="110" y1="24" x2="110" y2="12" stroke="#c3c9d6" stroke-width="4" stroke-linecap="round"/>';
      s += '<ellipse cx="110" cy="10" rx="24" ry="8" fill="#c3c9d6" stroke="#9fe6ff" stroke-width="3" transform="rotate(-14 110 10)"/>';
      s += '<path d="M104 18 L52 0 L168 0 Z" fill="url(#rkScan)" opacity="0.45"/>';
      s += '<circle cx="130" cy="6" r="4" fill="#ff5f6e"/>';
    } else {
      s += '<line x1="110" y1="24" x2="110" y2="4" stroke="#c3c9d6" stroke-width="4" stroke-linecap="round"/>';
      s += '<circle cx="110" cy="4" r="6" fill="#ff5f6e"/>';
    }
    if (tier >= 3 && tier < 8) {
      // 第二根天线
      s += '<line x1="126" y1="36" x2="138" y2="14" stroke="#c3c9d6" stroke-width="3.5" stroke-linecap="round"/>';
      s += '<circle cx="138" cy="14" r="4.5" fill="#7fd3ff"/>';
    } else if (tier >= 8) {
      s += '<line x1="80" y1="42" x2="68" y2="22" stroke="#c3c9d6" stroke-width="3.5" stroke-linecap="round"/>';
      s += '<circle cx="68" cy="22" r="4.5" fill="#5ff3ff"/>';
    }
    return s;
  }

  // 生成某档外观的船坞 SVG（220×300 viewBox，300×410 显示）
  function svg(tier) {
    tier = clampTier(tier);
    var s = '<svg viewBox="0 0 220 300" width="300" height="410" aria-hidden="true">' + defs(tier);
    s += '<circle cx="110" cy="130" r="108" fill="url(#rkGlow)" opacity="' + (tier >= 9 ? "0.8" : "0.55") + '"/>';
    if (tier >= 9) s += divineBase();
    if (tier >= 7) s += solarWings();
    s += flame(tier);
    s += legs(tier);
    s += fins(tier);
    s += nozzles(tier);
    s += bodyParts(tier);
    s += antenna(tier);
    if (tier >= 8) {
      s += '<circle cx="110" cy="106" r="33" fill="none" stroke="#9fe6ff" stroke-width="2" opacity="0.4" stroke-dasharray="4 5"/>';
    }
    return s + "</svg>";
  }

  var ShipArt = {
    thresholds: DEFAULT_THRESHOLDS,
    names: DEFAULT_NAMES,
    levels: LEVELS,
    tierOf: tierOf,
    info: info,
    svg: svg
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.ShipArt = ShipArt;
  // 暴露到 window.Lunar（与 root 一致）
})(typeof window !== "undefined" ? window : globalThis);