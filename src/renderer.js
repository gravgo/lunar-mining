// 登陆月球 v2.3 五项新功能版 · Canvas 渲染层：深空背景、月球地形、着陆区、9 级飞船外观（内联 WebP 精灵，船坞与飞行共用）、陨石与预警、粒子特效（含失败增强特效）、HUD 仪表、全屏金句贴纸闪字（Canvas 绘制，不遮挡 DOM 结算卡）
(function (root) {
  "use strict";
  var W = 1080, H = 1920;

  var C = {
    bgTop: "#050816", bgMid: "#0b1430", bgLow: "#101a38",
    groundTop: "#c9c6bd", groundMid: "#5d5c64", groundDeep: "#26252c",
    safe: "#59f0a0", safeDim: "rgba(89,240,160,0.28)",
    gold: "#ffd45c", amber: "#ffb347", cyan: "#7fd3ff", green: "#58e08a", yellow: "#ffd15c", red: "#ff5f5f",
    ink: "#e8eeff", inkDim: "#8fa3c8", inkFaint: "rgba(232,238,255,0.45)",
    panel: "rgba(9,14,32,0.82)", panelBorder: "rgba(120,160,255,0.28)"
  };

  // v2.1 平移操控：操控状态由两通道输入 { thrust, strafe } 决定（画布不再绘制按键面板，触屏按钮为 DOM 层）
  // v2.3 解压反馈默认参数（cfg.feedback 缺失时兜底；实际以 root.LUNAR_CONFIG.feedback 为准）
  var DEFAULT_FB = {
    enabled: true, slowmoMs: 200, slowmoScale: 0.05, slowmoRebound: 1.3,
    resultDelay: { success: 2.0, fail: 2.2, timeout: 2.0 },
    shake: { three: 0.32, two: 0.22, one: 0.16, crash: 1.35, timeout: 0.15 },
    flash: { three: 0.26, two: 0.20, one: 0.14, crash: 1.0, timeout: 0.15 },
    confetti: { three: 26, two: 14, one: 8 },
    text: { y: 560, maxWidth: 940, fontBase: 112, life: 2.0 }
  };
  // v2.3 失败增强特效默认参数
  var DEFAULT_FAIL_FX = {
    enabled: true, slowmoMs: 320, freezeMs: 60, slowmoScale: 0.04, rebound: 1.25,
    shake: 1.8, aftershock: 0.5, aftershockDelay: 0.30, rotShake: 0.6,
    flash: 1.0, vignette: 0.45, fireball: true, rings: 5, sparks: 110, drips: 30,
    debris: 46, bigDebris: 6, smoke: 28, puffs: 10, cracks: 7, meteorChunks: 8,
    wreckFallMs: 600, mobileScale: 0.85,
    timeout: { shake: 0.22, flash: 0.3, vignette: 0.4, puffs: 12, blink: 2 }
  };
  var CONFETTI_COLORS = ["#ffd45c", "#fff6d6", "#58e08a", "#7fd3ff", "#ffb347", "#ffffff"];
  // v2.4.5：飞行/着陆飞船视觉放大（只放大画面，不改物理判定尺寸 footHalfWidth / shipHalfHeight）
  var SHIP_SCALE = 2;
  // 放大后飞船的视觉外沿（相对物理中心 p.y）：Lv.1 船顶约 -172（含天线），船底 +46（锚点 p.y+shipHalfHeight=44，脚垫仍贴地）
  // 飘在飞船上方/落在飞船上的提示文字用这两个常量避让，避免压住放大后的船身
  var SHIP_TOP_OFF = 172;
  var SHIP_LABEL_UP = SHIP_TOP_OFF + 24; // 196：贴着头顶上方 24px
  // v3.0.1：从 Lv.2 起每级加高 30%（线性：Lv.1=1.0× … Lv.9=3.4×），提高每一级识别度。
  // 1× 本地船身从脚垫线到船顶墨线高 108，经 SHIP_SCALE=2 放大后为 216/hF；船顶相对 p.y 的上移量 = 216*hF − shipHalfHeight(44)
  var SHIP_BASE_H_PX = 216;
  var SHIP_HEIGHT_STEP = 0.30;
  function shipHeightScale(tier) {
    var SA = root.Lunar && root.Lunar.ShipArt;
    if (SA && typeof SA.heightScale === "function") return SA.heightScale(tier);
    var t = Math.max(1, Math.min(9, Math.floor(Number(tier) || 1)));
    return +(1 + SHIP_HEIGHT_STEP * (t - 1)).toFixed(4);
  }
  function shipTopOffAt(tier, anchorY) {
    return SHIP_BASE_H_PX * shipHeightScale(tier) - (anchorY != null ? anchorY : 44);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 超宽文字截断并追加省略号（HUD 事件提示流防溢出）
  function ellipsisText(ctx, text, maxW) {
    if (!text || ctx.measureText(text).width <= maxW) return text;
    var s = String(text);
    while (s.length > 1 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
    return s + "…";
  }

  function makeStars(seed, n) {
    var rnd = root.Lunar.mulberry32(seed);
    var arr = [];
    for (var i = 0; i < n; i++) {
      arr.push({
        x: rnd() * W, y: rnd() * 1350, r: 0.6 + rnd() * 1.9,
        phase: rnd() * Math.PI * 2, speed: 0.4 + rnd() * 1.6, base: 0.35 + rnd() * 0.65
      });
    }
    return arr;
  }

  function Renderer(canvas, cfg, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cfg = cfg || root.LUNAR_CONFIG || {};
    this._opts = opts || {};
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.feed = [];
    this.beams = [];
    this.giftBanner = null;
    this.resultDelay = 0;
    this.stars = makeStars(24601, 230);
    this.time = 0;
    this.flash = 0;
    this.shake = 0;
    this.thrustAcc = 0;
    this.steadyAcc = 0;
    // v2.2 解压反馈：慢动作 / 闪屏颜色 / 全屏贴纸闪字 / 减少动态效果
    this.slowmoLeft = 0;
    this.fxTimeScale = 1;
    this.slowmoMode = "success";
    this.slowmoTotal = 0.2;
    this.slowmoScale = 0.05;
    this.slowmoRebound = 1.3;
    this.slowmoFreeze = 0;
    this.sticker = null;
    this.flashColor = "255,220,180";
    this.flashDecay = 1.8;
    this.flashSwitch = null;
    this.shakeDecay = 1.6;
    this.shakeRotActive = false;
    this.aftershock = null;
    this.vignette = null;
    // v2.3 失败增强特效容器
    this.fireballs = [];
    this.cracks = [];
    this.scorches = [];
    this.wreckFalls = [];
    this.reducedMotion = (typeof root.matchMedia === "function") ? !!root.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
    // v2.4.7：飞行皮肤精灵缓存（船坞同款 ShipArt SVG → 离屏 canvas）+ 最近一次 _drawShip 的绘制信息（测试/自检用）
    this._shipSprites = {};
    this._shipDrawInfo = null;
    // v2.4.8：动态太空背景「空间站看地球」（spaceBg.js 程序化银河星空 + 缓慢自转地球 + 空间站前景）
    // v2.4.9：新增第二套动态主题「深空星海」（starBg.js），可在构造时通过 opts.bgTheme 指定启动主题（默认「空间站看地球」）；
    // 两套主题各自按需创建并缓存（启动只创建所选主题，避免多花一份初始化时间）
    this.bgTheme = (opts && typeof opts.bgTheme === "string" && BG_THEMES.indexOf(opts.bgTheme) >= 0) ? opts.bgTheme : BG_THEMES[0];
    this._bgCache = {};
    this._bgFailed = {};
    this.spaceBg = null;
    this.spaceBgFailed = false;
    this._initSpaceBg();
    this.resize();
    this._preloadShipSprites();
  }

  // v2.2：读取解压反馈配置（浅合并兜底）
  Renderer.prototype._fb = function () {
    var c = (this.cfg && this.cfg.feedback) || (root.LUNAR_CONFIG && root.LUNAR_CONFIG.feedback) || {};
    if (!c.enabled && c.enabled !== undefined) return c;
    if (c.slowmoMs == null && c.text == null) return DEFAULT_FB;
    return c;
  };

  // v2.3：读取失败增强特效配置（缺字段用默认值补齐）
  Renderer.prototype._failFx = function () {
    var fb = (this.cfg && this.cfg.feedback) || {};
    var fx = fb.failFx || {};
    var out = {};
    for (var k in DEFAULT_FAIL_FX) {
      if (k === "timeout") out.timeout = Object.assign({}, DEFAULT_FAIL_FX.timeout, fx.timeout || {});
      else out[k] = fx[k] != null ? fx[k] : DEFAULT_FAIL_FX[k];
    }
    out.enabled = fx.enabled !== false && fb.enabled !== false;
    return out;
  };

  // 启动慢动作（成功：0.2s 顿帧回弹；失败：320ms = 60ms 定格 → 40ms 回弹 1.25 → 线性回 1.0）
  Renderer.prototype._startSlowmo = function (mode, fx) {
    var fb = this._fb();
    if (!fb.enabled || this.reducedMotion) { this.slowmoLeft = 0; this.fxTimeScale = 1; return; }
    if (mode === "fail" && fx) {
      this.slowmoMode = "fail";
      this.slowmoTotal = (fx.slowmoMs != null ? fx.slowmoMs : 320) / 1000;
      this.slowmoFreeze = (fx.freezeMs != null ? fx.freezeMs : 60) / 1000;
      this.slowmoScale = fx.slowmoScale != null ? fx.slowmoScale : 0.04;
      this.slowmoRebound = fx.rebound != null ? fx.rebound : 1.25;
      this.slowmoLeft = this.slowmoTotal;
      this.fxTimeScale = 0;
    } else {
      this.slowmoMode = "success";
      this.slowmoTotal = (fb.slowmoMs != null ? fb.slowmoMs : 200) / 1000;
      this.slowmoFreeze = 0;
      this.slowmoScale = fb.slowmoScale != null ? fb.slowmoScale : 0.05;
      this.slowmoRebound = fb.slowmoRebound != null ? fb.slowmoRebound : 1.3;
      this.slowmoLeft = this.slowmoTotal;
      this.fxTimeScale = this.slowmoScale;
    }
  };

  Renderer.prototype._startVignette = function (color, strength, dur) {
    if (this.reducedMotion || !(strength > 0)) return;
    this.vignette = { color: color || "255,60,50", strength: strength, life: 0, maxLife: dur || 0.55 };
  };

  // 窄屏（手机）粒子缩放
  Renderer.prototype._fxScale = function (fx) {
    var narrow = (typeof root.innerWidth === "number" && root.innerWidth <= 820);
    return narrow && fx && fx.mobileScale ? fx.mobileScale : 1;
  };

  // 彩纸撒花（成功）：从画面上沿两侧斜落
  Renderer.prototype._spawnConfetti = function (n) {
    for (var i = 0; i < n; i++) {
      var leftSide = i % 2 === 0;
      var x = leftSide ? 60 + Math.random() * 380 : 640 + Math.random() * 380;
      var y = 150 + Math.random() * 260;
      var ang = (leftSide ? 1 : 1) * (Math.PI / 2) + (leftSide ? 0.45 : -0.45) + (Math.random() - 0.5) * 0.5;
      this.particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * (120 + Math.random() * 140), vy: Math.sin(ang) * (120 + Math.random() * 160),
        life: 0, maxLife: 1.9 + Math.random() * 0.9,
        size: 14 + Math.random() * 10,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        gravity: 200, drag: 0.5, shape: "confetti",
        rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 14
      });
    }
  };

  // 烟团（坠毁：上升白烟；超时：灰烟；减缓飘散）
  Renderer.prototype._spawnPuffs = function (n, cx, cy, color, up) {
    for (var i = 0; i < n; i++) {
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 150, y: cy + (Math.random() - 0.5) * 24,
        vx: (Math.random() - 0.5) * 60, vy: up ? -(70 + Math.random() * 90) : -(20 + Math.random() * 40),
        life: 0, maxLife: 2.2 + Math.random() * 0.8,
        size: 30 + Math.random() * 26, color: color,
        gravity: up ? -40 : -15, drag: 1.4, shape: "smoke",
        rot: 0, rotSpeed: 0
      });
    }
  };

  // v2.3 失败特效：屏幕裂痕（以撞击点为圆心向外折线，白 → 橙红 → 透明 0.8s）
  Renderer.prototype._spawnCracks = function (cx, cy, n) {
    var lines = [];
    var count = Math.max(1, Math.min(10, Math.round(n || 7)));
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      var pts = [];
      var len = 150 + Math.random() * 280;
      var steps = 5 + Math.floor(Math.random() * 3);
      var x = cx, y = cy;
      pts.push({ x: x, y: y });
      for (var s = 0; s < steps; s++) {
        var a2 = ang + (Math.random() - 0.5) * 0.7;
        var d = len / steps;
        x += Math.cos(a2) * d;
        y += Math.sin(a2) * d;
        pts.push({ x: x, y: y });
      }
      lines.push({ pts: pts, width: 3.5 + Math.random() * 3 });
    }
    this.cracks.push({ x: cx, y: cy, life: 0, maxLife: 0.8, lines: lines });
  };

  Renderer.prototype.resize = function () {
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    this.canvas.width = W * dpr;
    this.canvas.height = H * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  // ---------- 粒子 / 文本 / 滚动消息 ----------
  Renderer.prototype.spawn = function (x, y, o) {
    if (this.particles.length > 520) this.particles.splice(0, 40);
    o = o || {};
    var a = o.angle != null ? o.angle : Math.random() * Math.PI * 2;
    var sp = (o.speed != null ? o.speed : 120) * (0.45 + Math.random() * 0.8);
    this.particles.push({
      x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0, maxLife: (o.life || 0.9) * (0.7 + Math.random() * 0.6),
      size: (o.size || 5) * (0.6 + Math.random() * 0.8),
      color: o.color || "#ffd45c", gravity: o.gravity != null ? o.gravity : 160,
      drag: o.drag != null ? o.drag : 0.6, shape: o.shape || "circle",
      rot: Math.random() * Math.PI * 2,
      rotSpeed: o.rotSpeed != null ? o.rotSpeed : (Math.random() - 0.5) * 16
    });
  };

  Renderer.prototype.ring = function (x, y, o) {
    o = o || {};
    this.rings.push({ x: x, y: y, life: 0, maxLife: o.life || 0.8, r0: o.r0 || 20, r1: o.r1 || 180, color: o.color || C.gold, width: o.width || 5 });
  };

  Renderer.prototype.floatText = function (x, y, text, color, size) {
    this.texts.push({ x: x, y: y, text: text, color: color || C.gold, size: size || 34, life: 1.6, maxLife: 1.6 });
  };

  Renderer.prototype.addFeed = function (text, color) {
    this.feed.push({ text: text, color: color || C.ink, life: 4.5 });
    if (this.feed.length > 6) this.feed.shift();
  };

  Renderer.prototype.resetRound = function () {
    this.particles.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
    this.beams.length = 0;
    this.giftBanner = null;
    this.resultDelay = 0;
    this.flash = 0;
    this.shake = 0;
    // v2.2
    this.slowmoLeft = 0;
    this.fxTimeScale = 1;
    this.sticker = null;
    this.flashSwitch = null;
    this.flashDecay = 1.8;
    this.shakeDecay = 1.6;
    this.shakeRotActive = false;
    this.aftershock = null;
    this.vignette = null;
    this.fireballs.length = 0;
    this.cracks.length = 0;
    this.scorches.length = 0;
    this.wreckFalls.length = 0;
  };

  Renderer.prototype.pushEvent = function (ev) {
    var d = ev.data || {};
    if (ev.type === "round_start") {
      this.resetRound();
      this.addFeed("开始着陆 · " + (d.zoneName || d.zoneId || ""), C.gold);
    } else if (ev.type === "gift") {
      var g = d.gift || {};
      var ship = this._shipPos || { x: 540, y: 600 };
      var colorMap = { fuel: C.green, shield: C.cyan, autosteady: C.cyan, burst: C.amber, blessing: C.gold };
      var col = colorMap[g.effect] || C.gold;
      this._giftFx(g, col, ship, d);
      this.giftBanner = { text: d.nickname + " 送出 " + g.name + ((d.count || 1) > 1 ? " ×" + d.count : ""), sub: d.text || "", color: col, life: 0, maxLife: 2.8 };
      this.addFeed(d.nickname + " 送出「" + g.name + "」：" + d.text, col);
    } else if (ev.type === "land") {
      var x = d.x, gy = d.collisionGroundY != null ? d.collisionGroundY : (this._terrain ? this._terrain.groundY(x) : 1620);
      for (var j = 0; j < 40; j++) this.spawn(x + (Math.random() - 0.5) * 70, gy - 4, { color: "#cfd2d8", speed: 190, life: 1.2, gravity: 60, size: 7, angle: Math.PI + (Math.random() - 0.5) * 1.6 });
      for (var j2 = 0; j2 < 16; j2++) this.spawn(x + (Math.random() - 0.5) * 140, gy - 10 - Math.random() * 30, { color: j2 % 2 ? C.gold : "#fff1c9", shape: "star", speed: 150, life: 1.1, gravity: -60, size: 9, drag: 1.4 });
      this.ring(x, gy, { color: C.safe, r0: 30, r1: 300, life: 1.1, width: 6 });
      this.ring(x, gy, { color: "#d7ffe7", r0: 18, r1: 190, life: 0.75, width: 4 });
      // v2.4.5：飞船放大 2× 后船顶在 gy-216（落地时），着陆提示文字整体上移，避免压在船身上
      this.floatText(x, gy - 240, d.stars >= 3 ? "完美着陆！" : (d.stars === 2 ? "漂亮着陆！" : "着陆成功"), C.gold, 44);
      if (d.rewards) this.floatText(x, gy - 300, "矿石 +" + d.rewards.totalOre + (d.rewards.parts ? " · 月核零件 +" + d.rewards.parts : ""), C.green, 30);
      // ---------- v2.2 解压反馈（成功） ----------
      var fb = this._fb(), tier = d.stars >= 3 ? "three" : (d.stars === 2 ? "two" : "one");
      var fun = d.fun || {};
      if (fb.enabled) {
        var sh = (fb.shake || DEFAULT_FB.shake)[tier], fl = (fb.flash || DEFAULT_FB.flash)[tier];
        var cfN = (fb.confetti || DEFAULT_FB.confetti)[tier];
        if (!this.reducedMotion) {
          this.shake = Math.max(this.shake, sh || 0);
          this.flash = Math.max(this.flash, fl || 0);
          this.flashColor = "255,214,110";
          this._startSlowmo();
        }
        this._spawnConfetti(cfN || 0);
        var tx = fb.text || DEFAULT_FB.text;
        if (fun.line) {
          this.sticker = {
            text: fun.line, label: fun.label || "", sub: fun.firstLine || "",
            success: true, age: 0, life: tx.life || 2.0, y: tx.y || 560
          };
        }
        this.resultDelay = (fb.resultDelay || DEFAULT_FB.resultDelay).success;
      } else {
        this.resultDelay = 0.45;
      }
    } else if (ev.type === "crash") {
      var fbc = this._fb();
      var fx = this._failFx();
      var funC = d.fun || {};
      var isTimeout = !!d.timeout || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; }));
      var isMeteor = d.hitBy === "meteor" || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("被陨石击中") >= 0; }));
      var sp = this._fxScale(fx);
      var groundY = d.collisionGroundY != null ? d.collisionGroundY : (this._terrain ? this._terrain.groundY(d.x) : null);
      var cx, cy;
      if (isMeteor) {
        cx = Math.max(80, Math.min(1000, d.x)); cy = Math.max(120, Math.min(1560, d.y));
      } else {
        cx = Math.max(160, Math.min(920, d.x)); cy = Math.min((groundY != null ? groundY : d.y + 20) - 14, 1628);
      }
      var enhanced = !isTimeout && fx.enabled && fbc.enabled !== false;
      if (enhanced) {
        // 火球（径向渐变：白芯 → 橙 → 暗红，0.12s 膨胀后 0.45s 淡出）
        if (fx.fireball !== false && !this.reducedMotion) {
          this.fireballs.push({ x: cx, y: cy, life: 0, maxLife: 0.65, r: (isMeteor ? 170 : 150) * sp });
        }
        // 5 层冲击波：白色快环 + 金 / 橙 / 亮 / 暗橙慢环
        var rings5 = [
          { color: "#fff6e0", r0: 10, r1: Math.round(240 * sp), life: 0.35, width: 7 },
          { color: "#ffd15c", r0: 20, r1: Math.round(460 * sp), life: 0.75, width: 14 },
          { color: "#ff7a3a", r0: 12, r1: Math.round(330 * sp), life: 0.6, width: 9 },
          { color: "#fff1c9", r0: 6, r1: Math.round(220 * sp), life: 0.45, width: 6 },
          { color: "#c2561f", r0: 16, r1: Math.round(560 * sp), life: 1.0, width: 12 }
        ];
        var ringN = Math.min(rings5.length, Math.max(1, fx.rings || 5));
        for (var r5 = 0; r5 < ringN; r5++) this.ring(cx, cy, rings5[r5]);
        // 拉丝火花 110
        var sparkN = Math.round((fx.sparks != null ? fx.sparks : 110) * sp);
        var sparkCols = ["#ff7a1a", "#ffd15c", "#ff5f5f", "#fff1c9"];
        for (var k = 0; k < sparkN; k++) {
          this.spawn(cx, cy, { color: sparkCols[k % 4], shape: "streak", speed: 520, life: 1.2, gravity: 260, size: 8, drag: 0.4 });
        }
        // 熔滴（重力下坠的亮橙小粒）
        var dripN = Math.round((fx.drips != null ? fx.drips : 30) * sp);
        for (var dr = 0; dr < dripN; dr++) {
          this.spawn(cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 50, { color: dr % 2 ? "#ffb347" : "#ff6a1a", shape: "ember", speed: 300, life: 1.4, gravity: 620, size: 5, drag: 0.1 });
        }
        // 船体碎片 46（含 6 大块残骸：1.4 倍体积、带火星拖尾感）
        var debrisCols = ["#e8c45a", "#c3c9d6", "#8d95a8", "#565d70", "#ff7a1a", "#c79a2e"];
        var debN = Math.round((fx.debris != null ? fx.debris : 46) * sp);
        var bigN = Math.round((fx.bigDebris != null ? fx.bigDebris : 6) * sp);
        for (var dbi = 0; dbi < debN; dbi++) {
          var isBig = dbi < bigN;
          this.spawn(cx + (Math.random() - 0.5) * 20, cy + (Math.random() - 0.5) * 20, {
            color: debrisCols[dbi % debrisCols.length], shape: isBig ? "wreckFrag" : "debris",
            speed: isBig ? 320 : 420, life: isBig ? 2.4 : 2.0, gravity: 560,
            size: isBig ? 26 : 15, drag: 0.15, rotSpeed: (Math.random() - 0.5) * 22
          });
        }
        // 陨石命中额外 8 块陨石碎屑
        if (isMeteor) {
          var mcN = Math.round((fx.meteorChunks != null ? fx.meteorChunks : 8) * sp);
          for (var mc = 0; mc < mcN; mc++) {
            this.spawn(cx + (Math.random() - 0.5) * 30, cy + (Math.random() - 0.5) * 30, { color: mc % 3 === 0 ? "#ff8a3a" : "#5a5f6e", shape: "meteorChunk", speed: 380, life: 1.8, gravity: 600, size: 12, drag: 0.12, rotSpeed: (Math.random() - 0.5) * 26 });
          }
        }
        // 烟尘 28 + 上升白烟 10
        var smokeN = Math.round((fx.smoke != null ? fx.smoke : 28) * sp);
        for (var si = 0; si < smokeN; si++) {
          this.spawn(cx + (Math.random() - 0.5) * 110 * sp, cy + (Math.random() - 0.5) * 50, { color: si % 3 === 0 ? "#5a5e6a" : "#7b7f8c", shape: "smoke", speed: 160, life: 2.0, gravity: -70, size: 34, drag: 1.6 });
        }
        var puffN = Math.round((fx.puffs != null ? fx.puffs : 10) * sp);
        this._spawnPuffs(puffN, cx, cy - 30, "#e3e7ef", true);
        // 屏幕裂痕（手机 5 条）+ 焦黑贴花（地面坠毁立即生成；陨石命中等残骸 0.6s 落地后生成）
        if (!this.reducedMotion) {
          var crN = (typeof root.innerWidth === "number" && root.innerWidth <= 820) ? Math.min(5, fx.cracks || 7) : (fx.cracks || 7);
          this._spawnCracks(cx, cy, crN);
          if (!isMeteor) this.scorches.push({ x: cx, y: groundY != null ? groundY : cy, life: 0, maxLife: 2.5, r: 70 });
        }
        if (isMeteor) {
          this.wreckFalls.push({ delay: (fx.wreckFallMs != null ? fx.wreckFallMs : 600) / 1000, x: cx, y: cy, groundY: groundY != null ? groundY : (this._terrain ? this._terrain.groundY(cx) : 1620), done: false });
        }
        // 白 → 橙红双帧闪（每帧 0.05s）+ 红色暗角 + 双轴震动 + 旋转抖 + 320ms 慢动作
        if (!this.reducedMotion) {
          this.flash = fx.flash != null ? fx.flash : 1.0;
          this.flashColor = "255,252,240";
          this.flashDecay = 2.0;
          this.flashSwitch = { left: 0.05, color: "255,140,80" };
          this.shake = fx.shake != null ? fx.shake : 1.8;
          this.shakeDecay = this.shake / 0.55;
          this.shakeRotActive = (fx.rotShake || 0) > 0;
          this.aftershock = { delay: fx.aftershockDelay != null ? fx.aftershockDelay : 0.30, dur: 0.25, strength: fx.aftershock != null ? fx.aftershock : 0.5 };
          this._startVignette("255,60,50", fx.vignette != null ? fx.vignette : 0.45, 0.55);
          this._startSlowmo("fail", fx);
        } else { this.shake = 0; this.flash = 0; }
        // v2.4.5：坠毁文字整体上移到 2× 船体（船顶约 cy-172）之外
        this.floatText(cx, Math.max(170, cy - 246), isMeteor ? "被陨石击中！" : "坠毁！", C.red, 56);
        this.floatText(cx, Math.max(214, cy - 190), isMeteor ? "空中现炸 · 飞船解体" : "重摔落地 · 飞船解体", "#ffb3b3", 26);
        if (d.rewards) this.floatText(cx, Math.max(110, cy - 302), "维修费 -" + d.rewards.repairPaid + " 矿石", "#ffb3b3", 26);
      } else if (!isTimeout) {
        // 兼容路径（failFx 关闭时沿用旧版三层冲击波）
        this.ring(cx, cy, { color: "#ffd15c", r0: 20, r1: 460, life: 0.75, width: 14 });
        this.ring(cx, cy, { color: "#ff7a3a", r0: 12, r1: 330, life: 0.6, width: 9 });
        this.ring(cx, cy, { color: "#fff1c9", r0: 6, r1: 220, life: 0.45, width: 6 });
        for (var k2 = 0; k2 < 56; k2++) this.spawn(cx, cy, { color: ["#ff7a1a", "#ffd15c", "#ff5f5f", "#fff1c9"][k2 % 4], shape: "streak", speed: 520, life: 1.2, gravity: 260, size: 8, drag: 0.4 });
        var dcols = ["#e8c45a", "#c3c9d6", "#8d95a8", "#565d70", "#ff7a1a", "#c79a2e"];
        for (var d2 = 0; d2 < 30; d2++) this.spawn(cx, cy, { color: dcols[d2 % dcols.length], shape: "debris", speed: 420, life: 2.4, gravity: 560, size: 16, drag: 0.15, rotSpeed: (Math.random() - 0.5) * 22 });
        for (var s2 = 0; s2 < 18; s2++) this.spawn(cx + (Math.random() - 0.5) * 70, cy + (Math.random() - 0.5) * 30, { color: "#7b7f8c", shape: "smoke", speed: 140, life: 2.0, gravity: -70, size: 34, drag: 1.6 });
        var fsh = (fbc.flash || DEFAULT_FB.flash).crash, fsk = (fbc.shake || DEFAULT_FB.shake).crash;
        this.flash = fsh != null ? fsh : 0.8;
        this.flashColor = "255,170,120";
        this.flashDecay = 1.8;
        this.shake = fbc.enabled ? (fsk != null ? fsk : 1.0) : 1.0;
        this.shakeDecay = 1.6;
        this.shakeRotActive = false;
        this.floatText(cx, cy - 246, "坠毁！", C.red, 56);
        this.floatText(cx, cy - 190, "重摔落地 · 飞船解体", "#ffb3b3", 26);
        if (d.rewards) this.floatText(cx, cy - 302, "维修费 -" + d.rewards.repairPaid + " 矿石", "#ffb3b3", 26);
        if (fbc.enabled) this._spawnPuffs(6, cx, cy - 30, "#e3e7ef", true);
        if (!this.reducedMotion && fbc.enabled) this._startSlowmo("success");
      }
      // ---------- 失败 / 超时 解压反馈 ----------
      if (fbc.enabled) {
        if (isTimeout) {
          var tfx = fx.timeout || DEFAULT_FAIL_FX.timeout;
          this._spawnPuffs(tfx.puffs != null ? tfx.puffs : 12, cx, Math.min(cy, 1500) - 30, "#aab2c4", false);
          if (!this.reducedMotion) {
            this.flash = Math.max(this.flash, tfx.flash != null ? tfx.flash : 0.3);
            this.flashColor = "220,225,235";
            this.flashDecay = 1.8;
            this.shake = Math.max(this.shake, tfx.shake != null ? tfx.shake : 0.22);
            this.shakeDecay = 1.6;
            this.shakeRotActive = false;
            this._startVignette("200,205,220", tfx.vignette != null ? tfx.vignette : 0.4, 0.55);
          } else { this.shake = 0; this.flash = 0; }
          this.floatText(cx, Math.min(cy, 1500) - 282, "任务超时", C.inkDim, 44);
          this.floatText(cx, Math.min(cy, 1500) - 226, "任务超时 · 电量耗尽", C.inkDim, 30);
        }
        if (this.reducedMotion) { this.shake = 0; this.flash = 0; }
        var txC = fbc.text || DEFAULT_FB.text;
        if (funC.line) {
          this.sticker = {
            text: funC.line, label: funC.label || (isTimeout ? "超时打卡" : "轰！飞船下线"), sub: "",
            success: false, age: 0, life: txC.life || 2.0, y: txC.y || 560
          };
        }
        this.resultDelay = isTimeout ? (fbc.resultDelay || DEFAULT_FB.resultDelay).timeout : (fbc.resultDelay || DEFAULT_FB.resultDelay).fail;
      } else {
        this.resultDelay = 1.0;
      }
    } else if (ev.type === "meteor_land") {
      // 陨石落地：尘烟 + 小尘环 + 2.5s 焦痕（不改地形）
      if (!this.reducedMotion) this.scorches.push({ x: d.x, y: d.y, life: 0, maxLife: 2.5, r: d.r || 30 });
      this.ring(d.x, d.y, { color: "rgba(200,190,170,0.8)", r0: 8, r1: (d.r || 30) * 2.6, life: 0.5, width: 5 });
      for (var ml = 0; ml < 8; ml++) {
        this.spawn(d.x + (Math.random() - 0.5) * (d.r || 30) * 2, d.y - 4, { color: "#8a867c", shape: "smoke", speed: 90, life: 0.9, gravity: -30, size: 16, drag: 1.6, angle: -Math.PI / 2 + (Math.random() - 0.5) * 1.6 });
      }
    } else if (ev.type === "meteor_dodge") {
      var sx = this._shipPos ? this._shipPos.x : 540, sy = this._shipPos ? this._shipPos.y : 600;
      if (d.nearMiss) {
        var combo = d.combo || 1;
        var jcTag = (combo >= 2) ? " ×" + combo + " 连击" : "";
        var jcSize = combo >= 3 ? 36 : 30;
        var jcCol = combo >= 3 ? C.gold : C.cyan;
        this.floatText(sx, sy - this._shipLabelUp(), "擦肩而过！" + jcTag, jcCol, jcSize);
      }
    } else if (ev.type === "on_target_ping") {
      // v3.1 Juice：对准平台中心轻提示（不震动、不闪屏，reducedMotion 下仅留字）
      this.floatText(d.x != null ? d.x : sx, (d.y != null ? d.y : sy) - this._shipLabelUp(), "🎯 对准", C.gold, 28);
    } else if (ev.type === "like_fuel") {} else if (ev.type === "like_fuel") {
      this.floatText((this._shipPos ? this._shipPos.x : 540), (this._shipPos ? this._shipPos.y : 600) - this._shipLabelUp(), "点赞助力 燃料+" + (d.fuelDelta || ""), C.green, 28);
    } else if (ev.type === "window") {
      var sp2 = this._shipPos || { x: 540, y: 600 };
      if (d.comboReward > 0) {
        this.floatText(sp2.x, sp2.y - (this._shipLabelUp() + 8), "全房合力 ×" + d.combo + " · 燃料 +" + d.comboReward, C.gold, 34);
        this.ring(sp2.x, sp2.y, { color: C.gold, r0: 24, r1: 210, life: 0.7, width: 5 });
      } else if (d.combo >= 3) {
        this.floatText(sp2.x, sp2.y - this._shipLabelUp(), "全房合力 ×" + d.combo, C.gold, 28);
      }
    }
  };

  // 逐档礼物差异化视觉：小星星 / 能量棒 / 护盾 / 机器人 / 超级反推 / 月球祝福
  Renderer.prototype._giftFx = function (g, col, ship, d) {
    var x = ship.x, y = ship.y, i, id = g.id || "";
    var cnt = d.count || 1;
    if (id === "star") {
      this.floatText(x, y - this._shipLabelUp(), "小星星 · 燃料 +" + (g.amount || 6) * cnt, C.gold, 34);
      for (i = 0; i < 14; i++) this.spawn(x + (Math.random() - 0.5) * 110, y + (Math.random() - 0.5) * 110, { color: i % 2 ? "#fff1c9" : C.gold, shape: "star", speed: 150, life: 1.0, gravity: -30, size: 12, drag: 1.6 });
      this.ring(x, y, { color: C.gold, r0: 20, r1: 130, life: 0.55, width: 4 });
    } else if (id === "energy") {
      this.floatText(x, y - this._shipLabelUp(), "能量棒 · 燃料 +" + (g.amount || 15) * cnt, C.green, 38);
      this.beams.push({ kind: "column", x: x, y: y, color: C.green, life: 0, maxLife: 0.75, w: 30 });
      for (i = 0; i < 26; i++) this.spawn(x + (Math.random() - 0.5) * 120, y + 30 + Math.random() * 60, { color: i % 3 === 0 ? "#eaffef" : C.green, speed: 260, life: 0.9, gravity: -420, angle: -Math.PI / 2 + (Math.random() - 0.5) * 0.5, size: 6 });
      this.ring(x, y, { color: C.green, r0: 24, r1: 170, life: 0.6, width: 5 });
    } else if (id === "shield") {
      this.floatText(x, y - this._shipLabelUp(), "能量护盾 +" + cnt, C.cyan, 38);
      this.ring(x, y, { color: C.cyan, r0: 30, r1: 300, life: 1.0, width: 8 });
      this.ring(x, y, { color: "#bfe9ff", r0: 20, r1: 200, life: 0.7, width: 5 });
      for (i = 0; i < 26; i++) {
        var a = Math.random() * Math.PI * 2;
        this.spawn(x + Math.cos(a) * 70, y + Math.sin(a) * 70, { color: C.cyan, speed: 120, life: 0.9, gravity: 0, angle: a, size: 5 });
      }
    } else if (id === "robot") {
      this.floatText(x, y - this._shipLabelUp(), "月球机器人 · 自动稳姿 " + (g.seconds || 6) * cnt + "s", C.cyan, 36);
      this.ring(x, y, { color: C.cyan, r0: 30, r1: 240, life: 0.8, width: 6 });
      for (i = 0; i < 20; i++) {
        var a2 = Math.random() * Math.PI * 2;
        this.spawn(x + Math.cos(a2) * 80, y + Math.sin(a2) * 80, { color: "#9fe8ff", shape: "streak", speed: 200, life: 0.8, gravity: 0, angle: a2, size: 5 });
      }
    } else if (id === "reverse") {
      this.floatText(x, y - (this._shipLabelUp() + 8), "超级反推!!", C.amber, 48);
      this.ring(x, y, { color: C.amber, r0: 20, r1: 420, life: 0.75, width: 12 });
      this.ring(x, y, { color: "#fff1c9", r0: 10, r1: 300, life: 0.55, width: 7 });
      for (i = 0; i < 46; i++) this.spawn(x + (Math.random() - 0.5) * 60, y + 40, { color: ["#ffd15c", "#ff7a1a", "#fff1c9"][i % 3], speed: 420, life: 1.0, gravity: 240, angle: Math.PI / 2 + (Math.random() - 0.5) * 1.0, size: 8 });
      this.flash = Math.max(this.flash, 0.28);
      this.shake = Math.max(this.shake, 0.45);
    } else if (id === "blessing") {
      this.floatText(x, y - (this._shipLabelUp() + 8), "月球祝福!!", C.gold, 52);
      this.ring(x, y, { color: C.gold, r0: 30, r1: 460, life: 1.1, width: 12 });
      this.ring(x, y, { color: "#fff1c9", r0: 20, r1: 330, life: 0.85, width: 8 });
      this.ring(x, y, { color: C.safe, r0: 10, r1: 220, life: 0.6, width: 5 });
      this.beams.push({ kind: "pillar", x: x, y: y, color: C.gold, life: 0, maxLife: 1.3, w: 150 });
      for (i = 0; i < 64; i++) this.spawn(x + (Math.random() - 0.5) * 180, y + (Math.random() - 0.5) * 120, { color: ["#ffd45c", "#fff1c9", "#ffb347", "#58e08a"][i % 4], shape: i % 3 === 0 ? "star" : "circle", speed: 300, life: 1.6, gravity: -70, size: 7, drag: 1.4 });
      this.flash = Math.max(this.flash, 0.32);
      this.shake = Math.max(this.shake, 0.28);
    } else {
      this.floatText(x, y - this._shipLabelUp(), g.name + " ×" + cnt, col, 36);
      for (i = 0; i < 22; i++) this.spawn(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 40, { color: col, speed: 260, life: 1.1, gravity: -40, size: 6 });
      this.ring(x, y, { color: col, r0: 30, r1: 260, life: 0.9, width: 7 });
    }
  };

  // ---------- 绘制：背景 ----------
  // v2.4.8：优先使用 spaceBg.js 的动态太空背景（空间站看地球）；模块缺失或初始化失败则回退旧版静态星空
  // v2.4.9：可切换主题（station-earth「空间站看地球」/ deep-starfield「深空星海」），各自按需创建并缓存；请求的主题不可用时退回默认主题再退旧静态背景
  var BG_THEMES = ["station-earth", "deep-starfield"];
  var BG_CTORS = { "station-earth": "SpaceBg", "deep-starfield": "StarBg" };

  // 取（或首次创建）指定主题的背景实例；失败返回 null 并记住失败，不反复重试
  Renderer.prototype._ensureBgTheme = function (theme) {
    var t = theme || this.bgTheme || BG_THEMES[0];
    if (!this._bgCache) this._bgCache = {};
    if (!this._bgFailed) this._bgFailed = {};
    if (this._bgCache[t]) return this._bgCache[t];
    if (this._bgFailed[t]) return null;
    var ctorName = BG_CTORS[t];
    var Ctor = (root.Lunar && ctorName) ? root.Lunar[ctorName] : null;
    if (typeof Ctor !== "function") { this._bgFailed[t] = true; return null; }
    try {
      var inst = new Ctor({ width: W, height: H });
      if (!inst || (inst.isReady && !inst.isReady())) { this._bgFailed[t] = true; return null; }
      this._bgCache[t] = inst;
      return inst;
    } catch (e) {
      this._bgFailed[t] = true;
      return null;
    }
  };

  Renderer.prototype._initSpaceBg = function (theme) {
    var t = theme || this.bgTheme || BG_THEMES[0];
    if (BG_THEMES.indexOf(t) < 0) t = BG_THEMES[0];
    this.bgTheme = t;
    var inst = this._ensureBgTheme(t);
    if (!inst && t !== BG_THEMES[0]) {
      // 请求的主题不可用：退回默认主题（仍失败则回退旧版静态星空）
      this.bgTheme = BG_THEMES[0];
      inst = this._ensureBgTheme(BG_THEMES[0]);
    }
    this.spaceBg = inst || null;
    this.spaceBgFailed = !this.spaceBg;
    return this.spaceBg;
  };

  // v2.4.9 切换太空背景主题：成功则 this.bgTheme / this.spaceBg 指向新主题实例并返回 true；主题未知或初始化失败返回 false（保持原主题不变）
  Renderer.prototype.setBgTheme = function (theme) {
    if (BG_THEMES.indexOf(theme) < 0) return false;
    var inst = this._ensureBgTheme(theme);
    if (!inst) return false;
    this.bgTheme = theme;
    this.spaceBg = inst;
    this.spaceBgFailed = false;
    return true;
  };

  Renderer.prototype.hasBgTheme = function (theme) {
    return BG_THEMES.indexOf(theme) >= 0 && !(this._bgFailed && this._bgFailed[theme]);
  };

  Renderer.prototype._drawBackground = function (game) {
    var bg = this.spaceBg || this._initSpaceBg();
    if (bg) {
      // 减少动态效果偏好：定格在 t=0 的静止画面
      var bgT = this.reducedMotion ? 0 : this.time;
      if (bg.draw(this.ctx, bgT)) return;
    }
    this._drawBackgroundLegacy(game);
  };

  Renderer.prototype._drawBackgroundLegacy = function (game) {
    var ctx = this.ctx, t = this.time;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, C.bgTop);
    g.addColorStop(0.55, C.bgMid);
    g.addColorStop(1, C.bgLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 星云
    var neb = ctx.createRadialGradient(780, 520, 20, 780, 520, 520);
    neb.addColorStop(0, "rgba(90,70,200,0.16)");
    neb.addColorStop(0.5, "rgba(50,90,200,0.07)");
    neb.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, 1400);
    var neb2 = ctx.createRadialGradient(180, 900, 20, 180, 900, 420);
    neb2.addColorStop(0, "rgba(40,140,180,0.10)");
    neb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, W, 1500);

    // 星星
    for (var i = 0; i < this.stars.length; i++) {
      var s = this.stars[i];
      var tw = 0.65 + 0.35 * Math.sin(t * s.speed + s.phase);
      ctx.globalAlpha = s.base * tw;
      ctx.fillStyle = i % 7 === 0 ? "#ffe9b0" : "#dbe6ff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 远景地球
    var ex = 850, ey = 330, er = 118;
    var glow = ctx.createRadialGradient(ex, ey, er * 0.6, ex, ey, er * 1.9);
    glow.addColorStop(0, "rgba(90,170,255,0.35)");
    glow.addColorStop(1, "rgba(90,170,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(ex, ey, er * 1.9, 0, Math.PI * 2); ctx.fill();
    var eg = ctx.createRadialGradient(ex - 40, ey - 40, 10, ex, ey, er);
    eg.addColorStop(0, "#7fd0ff");
    eg.addColorStop(0.55, "#2f7fe0");
    eg.addColorStop(1, "#123a7a");
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(80,220,160,0.45)";
    ctx.beginPath(); ctx.ellipse(ex - 30, ey - 20, 46, 22, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(ex + 36, ey + 34, 38, 18, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath(); ctx.ellipse(ex - 20, ey - 46, 60, 14, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    var shade = ctx.createRadialGradient(ex, ey, er * 0.2, ex + er * 0.4, ey + er * 0.4, er * 1.5);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(2,4,14,0.7)");
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  };

  // ---------- 绘制：地形与着陆区 ----------
  Renderer.prototype._drawTerrain = function (game) {
    var ctx = this.ctx, terrain = game.terrain, pts = terrain.points;
    // 地面填充
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var i = 0; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineTo(W, H);
    ctx.closePath();
    var gg = ctx.createLinearGradient(0, 1420, 0, H);
    gg.addColorStop(0, C.groundTop);
    gg.addColorStop(0.35, C.groundMid);
    gg.addColorStop(1, C.groundDeep);
    ctx.fillStyle = gg;
    ctx.fill();

    // 表面纹理：小坑点
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var j = 0; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.clip();
    var rnd = root.Lunar.mulberry32((terrain.seed ^ 0x51ed) >>> 0);
    for (var r = 0; r < 70; r++) {
      var rx = rnd() * W, ry = 1500 + rnd() * 420, rr = 6 + rnd() * 22;
      ctx.fillStyle = r % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.10)";
      ctx.beginPath(); ctx.ellipse(rx, ry, rr, rr * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 陨石坑阴影
    for (var p = 0; p < terrain.pits.length; p++) {
      var pit = terrain.pits[p];
      var py = terrain.groundY(pit.c);
      var sg = ctx.createRadialGradient(pit.c, py, 4, pit.c, py, pit.w / 2);
      sg.addColorStop(0, "rgba(0,0,0,0.34)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.ellipse(pit.c, py + 4, pit.w / 2.2, pit.d * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // 地表亮线
    ctx.beginPath();
    for (var k = 0; k < pts.length; k++) {
      if (k === 0) ctx.moveTo(pts[k].x, pts[k].y); else ctx.lineTo(pts[k].x, pts[k].y);
    }
    ctx.strokeStyle = "rgba(238,236,228,0.85)";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.stroke();

    // 矿石堆：发光晶体
    for (var o = 0; o < terrain.ores.length; o++) {
      var ore = terrain.ores[o];
      var gy = terrain.groundY(ore.c);
      ctx.save();
      ctx.shadowColor = "rgba(255,170,70,0.9)";
      ctx.shadowBlur = 16;
      var crystals = [
        { dx: 0, w: ore.w * 0.34, h: ore.h * 1.25, col: "#ffd27a" },
        { dx: -ore.w * 0.22, w: ore.w * 0.22, h: ore.h * 0.8, col: "#ff9f4a" },
        { dx: ore.w * 0.24, w: ore.w * 0.2, h: ore.h * 0.65, col: "#ffc35c" }
      ];
      for (var q = 0; q < crystals.length; q++) {
        var cr = crystals[q];
        ctx.beginPath();
        ctx.moveTo(ore.c + cr.dx, gy - cr.h - 4);
        ctx.lineTo(ore.c + cr.dx + cr.w * 0.55, gy - cr.h * 0.4);
        ctx.lineTo(ore.c + cr.dx + cr.w * 0.3, gy + 6);
        ctx.lineTo(ore.c + cr.dx - cr.w * 0.3, gy + 6);
        ctx.lineTo(ore.c + cr.dx - cr.w * 0.55, gy - cr.h * 0.4);
        ctx.closePath();
        ctx.fillStyle = cr.col;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,240,200,0.8)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 山头标记（小旗）
    for (var m = 0; m < terrain.peaks.length; m++) {
      var pk = terrain.peaks[m];
      var pgy = terrain.groundY(pk.c);
      ctx.strokeStyle = "rgba(255,95,95,0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(pk.c, pgy); ctx.lineTo(pk.c, pgy - 46); ctx.stroke();
      ctx.fillStyle = "#ff5f5f";
      ctx.beginPath(); ctx.moveTo(pk.c, pgy - 46); ctx.lineTo(pk.c + 30, pgy - 36); ctx.lineTo(pk.c, pgy - 26); ctx.closePath(); ctx.fill();
    }

    // 安全着陆区（v3.0 P0 M2：多平台灰盒绘制；主平台沿用原绿色，高产橙、缓冲蓝）
    var safe = terrain.safe, t = this.time;
    var pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    var platforms = terrain.platforms || [{ id: "main", kind: "main", center: safe.center, x0: safe.x0, x1: safe.x1, width: safe.width, y: safe.y, oreMult: 1, label: "标准台" }];
    var targetId = game.targetPlatformId || "main";
    var PLAT_STYLE = {
      main:   { fill: "rgba(89,240,160,0.30)", line: C.safe, beam: "rgba(89,240,160,", label: "着陆区" },
      rich:   { fill: "rgba(255,179,71,0.26)", line: C.amber, beam: "rgba(255,179,71,", label: "高产台" },
      buffer: { fill: "rgba(127,211,255,0.24)", line: C.cyan, beam: "rgba(127,211,255,", label: "缓冲台" }
    };
    for (var pi = 0; pi < platforms.length; pi++) {
      var pl = platforms[pi], st = PLAT_STYLE[pl.kind] || PLAT_STYLE.main;
      var sy = pl.y, isTarget = pl.id === targetId;
      var alpha = isTarget ? 1 : 0.55;
      // 光柱
      var beam = ctx.createLinearGradient(0, sy - 170, 0, sy);
      beam.addColorStop(0, st.beam + "0)");
      beam.addColorStop(1, st.beam + (0.16 * alpha + 0.10 * pulse * alpha) + ")");
      ctx.fillStyle = beam;
      ctx.fillRect(pl.x0, sy - 170, pl.width, 170);
      // 平台底座
      ctx.fillStyle = st.fill;
      roundRect(ctx, pl.x0, sy - 4, pl.width, 16, 8);
      ctx.fill();
      ctx.strokeStyle = st.line;
      ctx.lineWidth = isTarget ? 3.5 : 2;
      roundRect(ctx, pl.x0, sy - 4, pl.width, 16, 8);
      ctx.stroke();
      // 标签
      ctx.globalAlpha = alpha;
      ctx.fillStyle = st.line;
      ctx.font = "800 26px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(st.label, pl.center, sy - 104);
      if (pl.kind !== "main") {
        ctx.font = "600 17px 'PingFang SC','Microsoft YaHei',sans-serif";
        ctx.fillStyle = st.beam + "0.85)";
        ctx.fillText("矿石 ×" + pl.oreMult, pl.center, sy - 72);
      }
      ctx.globalAlpha = 1;
      // 目标平台：白色高亮描边 + 预告虚线
      if (isTarget) {
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 2;
        roundRect(ctx, pl.x0 - 3, sy - 7, pl.width + 6, 22, 9);
        ctx.stroke();
        if (game.phase === "FLYING" || game.phase === "COUNTDOWN") {
          ctx.save();
          ctx.setLineDash([10, 10]);
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(game.physics.x, game.physics.y + 24);
          ctx.lineTo(pl.center, sy - 10);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  };

// ---------- 绘制：飞船 ----------
  // v2.4.7：飞行中的飞船直接复用船坞 9 级皮肤（ShipArt.svg 生成 → 离屏光栅化为精灵 → drawImage），
  // 与船坞大图 / 首航礼 / 分享卡同一套美术；火焰、警示灯、LED 灯带、雷达扫描、星尘等动效由 Canvas 实时叠加。
  // 精灵未就绪 / 加载失败时回退到旧版矢量飞船（_drawShipLegacyBody），不会白屏。
  var SHIP_SPRITE_S = 0.384;   // 精灵 viewBox 单位 → 1× 本地坐标（外层还有 SHIP_SCALE=2 放大；船顶与 SHIP_TOP_OFF=172 对齐）
  var SHIP_SPRITE_RASTER = 2.5; // 光栅倍率：252×322 → 630×805，DPR 2 下仍清晰
  var SHIP_FLIGHT_FALLBACK_BOX = { x: -16, y: -12, w: 252, h: 322, anchorX: 110, anchorY: 279 };

  // v2.4.11：内联 WebP 精灵的实时动态光影配置（viewBox 252×322 坐标，中心 x=110，锚点 y=279）
  // halo 呼吸光晕 / beacons 翼尖·天线信标（vx,vy,相位,颜色）/ core 聚变核心脉动 / engines 喷口辉光点 / ring 月环流光
  var RASTER_FX = [
    { halo: { x: 111.6, y: 149, rx: 99.3, ry: 162.5, color: "#bfe8ff" }, beacons: [[69.4, 33.1, 0, "#ffd45c"], [153.7, 33.1, 1.3, "#ffd45c"]], core: null, engines: [[111, 268.8, 1.25], [49.9, 267, 0.92], [170.3, 267, 0.92]], lenScale: 3.2, widthScale: 2.5 },
    { halo: { x: 110, y: 132, rx: 76, ry: 118, color: "#5ff3ff" }, beacons: [[110, 18, 0, "#ff5f5f"], [70, 150, 1.1, "#5ff3ff"], [150, 150, 2.0, "#5ff3ff"]], core: null, engines: [[110, 240]] },
    { halo: { x: 110, y: 128, rx: 96, ry: 110, color: "#8fd3ff" }, beacons: [[24, 150, 0, "#8fd3ff"], [196, 150, 1.6, "#8fd3ff"], [110, 16, 0.8, "#ff5f5f"]], core: null, engines: [[92, 226], [128, 226]] },
    { halo: { x: 110, y: 132, rx: 100, ry: 110, color: "#5ad0ff" }, beacons: [[26, 150, 0, "#ffd84a"], [194, 150, 1.5, "#ffd84a"], [110, 20, 0.7, "#ff5f5f"]], core: null, engines: [[92, 228], [128, 228]] },
    { halo: { x: 110, y: 132, rx: 92, ry: 110, color: "#6b9bff" }, beacons: [[34, 150, 0, "#ff5f5f"], [186, 150, 1.4, "#ffd15c"], [110, 16, 0.6, "#8fd3ff"]], core: null, engines: [[94, 224], [126, 224]] },
    { halo: { x: 110, y: 130, rx: 100, ry: 114, color: "#5ff3ff" }, beacons: [[30, 140, 0, "#5ff3ff"], [190, 140, 1.5, "#5ff3ff"], [110, 24, 0.7, "#ff5f5f"]], core: null, engines: [[94, 226], [126, 226]] },
    { halo: { x: 110, y: 136, rx: 96, ry: 114, color: "#5ad0ff" }, core: { x: 110, y: 128, r: 26, color: "#7fd3ff" }, beacons: [[22, 170, 0, "#ffd84a"], [198, 170, 1.5, "#ffd84a"]], engines: [[92, 228], [128, 228]] },
    { halo: { x: 110, y: 130, rx: 96, ry: 110, color: "#9fe6ff" }, core: { x: 110, y: 120, r: 24, color: "#5ff3ff" }, beacons: [[26, 160, 0, "#9fe6ff"], [194, 160, 1.5, "#9fe6ff"]], engines: [[96, 224], [124, 224]] },
    { halo: { x: 110, y: 116, rx: 104, ry: 122, color: "#ffe9a0" }, ring: true, beacons: [[16, 60, 0.3, "#fff6d6"], [196, 52, 1.4, "#fff6d6"], [26, 150, 2.2, "#9fe6ff"], [186, 146, 0.9, "#ffe27a"], [44, 26, 1.8, "#ffffff"], [172, 24, 2.6, "#9fe6ff"]], core: null, engines: [[92, 210], [128, 210]] }
  ];
  function hexRgb(hex) {
    var h = String(hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) { var c = hexRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (+a).toFixed(3) + ")"; }

  function shipSpriteBox() {
    var SA = root.Lunar && root.Lunar.ShipArt;
    return (SA && SA.flightBox) || SHIP_FLIGHT_FALLBACK_BOX;
  }

  // v3.0.1：飘字高度跟随当前飞船等级（船越高，飘字越靠上，不会压在船身上）；未绘制过飞船时回退旧常量
  Renderer.prototype._shipLabelUp = function () {
    return (this._shipTopOff != null ? this._shipTopOff : SHIP_TOP_OFF) + 24;
  };

  // 精灵 viewBox → 飞船本地坐标（与旧手绘同一坐标系；脚垫底边 viewBox y=279 对齐本地锚点 y=anchorY 物理触地面）
  Renderer.prototype._shipSpriteGeometry = function (anchorY) {
    var b = shipSpriteBox(), S = SHIP_SPRITE_S;
    return {
      S: S, box: b, anchorY: anchorY,
      dx: (b.x - b.anchorX) * S,
      dy: anchorY + (b.y - b.anchorY) * S,
      dw: b.w * S,
      dh: b.h * S,
      lx: function (vx) { return (vx - b.anchorX) * S; },
      ly: function (vy) { return anchorY + (vy - b.anchorY) * S; }
    };
  };

  // 取得某档皮肤精灵（懒创建；构造函数里已预热 1~9 档）
  Renderer.prototype._shipSprite = function (tier) {
    tier = Math.max(1, Math.min(9, Math.floor(Number(tier) || 1)));
    var rec = this._shipSprites[tier];
    if (rec) return rec;
    rec = { tier: tier, state: "none", img: null, canvas: null, svg: "", w: 0, h: 0 };
    this._shipSprites[tier] = rec;
    var SA = root.Lunar && root.Lunar.ShipArt;
    if (!SA || typeof SA.svg !== "function" || typeof Image === "undefined" || typeof document === "undefined") { rec.state = "fail"; return rec; }
    try {
      var w = Math.round(SHIP_FLIGHT_FALLBACK_BOX.w * SHIP_SPRITE_RASTER);
      var h = Math.round(SHIP_FLIGHT_FALLBACK_BOX.h * SHIP_SPRITE_RASTER);
      var svgStr = SA.svg(tier, { detail: true, animate: false, flight: true, width: w, height: h });
      rec.svg = svgStr; rec.w = w; rec.h = h; rec.state = "loading";
      var img = new Image();
      rec.img = img;
      img.onload = function () {
        try {
          var cv = document.createElement("canvas");
          cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          rec.canvas = cv; rec.state = "ready";
        } catch (e) { rec.state = "fail"; }
      };
      img.onerror = function () { rec.state = "fail"; };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
    } catch (e) { rec.state = "fail"; }
    return rec;
  };

  Renderer.prototype._preloadShipSprites = function () {
    for (var t = 1; t <= 9; t++) this._shipSprite(t);
  };

  // 内联 WebP 精灵的实时动态光影：呼吸光晕 / 信标闪烁 / 核心脉动 / 月环流光 / 喷口辉光（纯叠加层，不改物理判定）
  Renderer.prototype._drawRasterFx = function (ctx, tier, t, g, power) {
    var tt = this.reducedMotion ? 0 : t;
    var S = g.S, lx = g.lx, ly = g.ly;
    var cfg = RASTER_FX[Math.max(1, Math.min(9, Math.floor(Number(tier) || 1))) - 1];
    if (!cfg) return;
    var breathe = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(tt * 2.2);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 1. 机身呼吸光晕（椭圆柔辉，罩在精灵外缘，不遮主体）
    var h = cfg.halo, hx = lx(h.x), hy = ly(h.y);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale((h.rx * S) / (h.ry * S), 1);
    var hg = ctx.createRadialGradient(0, 0, 8 * S, 0, 0, h.ry * S);
    var hA = 0.10 + 0.08 * breathe;
    hg.addColorStop(0, rgba(h.color, hA));
    hg.addColorStop(1, rgba(h.color, 0));
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, 0, h.ry * S, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 2. 翼尖 / 天线信标闪烁（相位错开，左红右白或同色柔光点）
    var bl = cfg.beacons || [];
    for (var bi = 0; bi < bl.length; bi++) {
      var bp = bl[bi], bx = lx(bp[0]), by = ly(bp[1]);
      var ba = this.reducedMotion ? 0.8 : 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(tt * 4.2 + bp[2] * 2.2));
      var bg = ctx.createRadialGradient(bx, by, 0.5 * S, bx, by, 7 * S);
      bg.addColorStop(0, rgba(bp[3], 0.9 * ba));
      bg.addColorStop(1, rgba(bp[3], 0));
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(bx, by, 7 * S, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba("#ffffff", Math.min(1, ba + 0.1));
      ctx.beginPath(); ctx.arc(bx, by, 1.8 * S, 0, Math.PI * 2); ctx.fill();
    }

    // 3. 高阶聚变核心脉动（t7 / t8）
    if (cfg.core) {
      var c = cfg.core, cx = lx(c.x), cy = ly(c.y);
      var cp = this.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(tt * 3.1);
      var cg = ctx.createRadialGradient(cx, cy, 1 * S, cx, cy, c.r * S);
      cg.addColorStop(0, rgba("#ffffff", 0.55 + 0.3 * cp));
      cg.addColorStop(0.4, rgba(c.color, 0.4 + 0.25 * cp));
      cg.addColorStop(1, rgba(c.color, 0));
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(cx, cy, c.r * S, 0, Math.PI * 2); ctx.fill();
    }

    // 4. t9 金月环流光弧段（缓慢旋转）
    if (cfg.ring) {
      ctx.save();
      ctx.translate(lx(110), ly(108));
      ctx.rotate((-18 * Math.PI) / 180);
      var ra0 = this.reducedMotion ? 0 : tt * 1.1;
      ctx.strokeStyle = rgba("#fffbe0", 0.85);
      ctx.lineWidth = 3 * S;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.ellipse(0, 0, 88 * S, 26 * S, 0, ra0, ra0 + 0.72); ctx.stroke();
      ctx.restore();
    }

    // 5. 推进时喷口辉光脉动（火焰已烘焙在贴图内，这里只叠一圈随推力强弱的辉光）
    if (power > 0) {
      var en = cfg.engines || [];
      var eg = Math.min(1, power);
      for (var ei = 0; ei < en.length; ei++) {
        var ex = lx(en[ei][0]), ey = ly(en[ei][1]);
        var pulse = this.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(tt * 18);
        var eg2 = ctx.createRadialGradient(ex, ey, 1 * S, ex, ey, 15 * S);
        eg2.addColorStop(0, rgba("#ffffff", 0.5 * eg * (0.7 + 0.3 * pulse)));
        eg2.addColorStop(0.5, rgba(cfg.halo.color, 0.32 * eg));
        eg2.addColorStop(1, rgba(cfg.halo.color, 0));
        ctx.fillStyle = eg2;
        ctx.beginPath(); ctx.arc(ex, ey, 15 * S, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  };

  // 飞行中实时叠加的动效（与船坞 SVG 里的 SMIL 动画一一对应：警示灯 / LED 灯带 / 底盘灯 / 翼尖粒子 / 雷达扫描 / 星尘 / 月环流光）
  Renderer.prototype._drawShipLiveFx = function (ctx, tier, t, g, power) {
    var tt = this.reducedMotion ? 0 : t;
    var S = g.S, lx = g.lx, ly = g.ly;
    // 内联 WebP 级：走专门标定的 raster 实时光影（呼吸光晕 / 信标 / 核心 / 月环 / 喷口辉光）
    var SAf = root.Lunar && root.Lunar.ShipArt;
    if (SAf && SAf.isRasterTier && SAf.isRasterTier(tier)) { this._drawRasterFx(ctx, tier, t, g, power); return; }
    ctx.save();
    // Lv.5+ 警示灯闪烁（机腹左红右黄）
    if (tier >= 5) {
      var warn = [[70, 188, "255,95,110", 0.5 + 0.5 * Math.sin(tt * 5.7)], [150, 188, "255,207,74", 0.5 + 0.5 * Math.sin(tt * 5.7 + Math.PI)]];
      for (var wi = 0; wi < warn.length; wi++) {
        var wx = lx(warn[wi][0]), wy = ly(warn[wi][1]), wa = 0.25 + 0.75 * warn[wi][3];
        var wg = ctx.createRadialGradient(wx, wy, 0.5 * S, wx, wy, 11 * S);
        wg.addColorStop(0, "rgba(" + warn[wi][2] + "," + (0.85 * wa).toFixed(3) + ")");
        wg.addColorStop(1, "rgba(" + warn[wi][2] + ",0)");
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.arc(wx, wy, 11 * S, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Lv.6+ 青色 LED 灯带流动 + 环形底盘灯呼吸
    if (tier >= 6) {
      ctx.save();
      ctx.strokeStyle = "rgba(214,253,255,0.95)";
      ctx.shadowColor = "#5ff3ff";
      ctx.shadowBlur = 10;
      ctx.lineWidth = 3.2 * S;
      ctx.lineCap = "round";
      ctx.setLineDash([10 * S, 8 * S]);
      ctx.lineDashOffset = -((tt * 15 * S) % (18 * S));
      var strips = [[80, 108, 76, 168], [140, 108, 144, 168]];
      for (var si = 0; si < strips.length; si++) {
        ctx.beginPath();
        ctx.moveTo(lx(strips[si][0]), ly(strips[si][1]));
        ctx.lineTo(lx(strips[si][2]), ly(strips[si][3]));
        ctx.stroke();
      }
      ctx.restore();
      var ba = this.reducedMotion ? 0.7 : 0.45 + 0.45 * Math.sin(tt * 3.5);
      ctx.strokeStyle = "rgba(95,243,255," + ba.toFixed(3) + ")";
      ctx.lineWidth = 3.5 * S;
      ctx.beginPath();
      ctx.ellipse(lx(110), ly(204), 46 * S, 9 * S, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Lv.7+ 翼尖金粒子闪烁
    if (tier >= 7) {
      var tips = [[8, 124, 0], [4, 160, 0.8], [10, 190, 1.4], [212, 124, 0.4], [216, 160, 1.1], [210, 190, 1.8]];
      var tr = tier >= 9 ? 3 : 2.2;
      for (var pi = 0; pi < tips.length; pi++) {
        var pa = this.reducedMotion ? 0.9 : 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(tt * 2.6 + tips[pi][2] * 2.2));
        var px = lx(tips[pi][0]), py = ly(tips[pi][1]);
        var pg = ctx.createRadialGradient(px, py, 0, px, py, tr * 3 * S);
        pg.addColorStop(0, "rgba(255,233,138," + pa.toFixed(3) + ")");
        pg.addColorStop(1, "rgba(255,233,138,0)");
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(px, py, tr * 3 * S, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,246,201," + Math.min(1, pa + 0.1).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(px, py, tr * S, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Lv.8+ 顶部雷达碟扫描扇面 + 舷窗虚线环旋转
    if (tier >= 8) {
      ctx.save();
      ctx.translate(lx(110), ly(10));
      ctx.rotate(tt * 1.5708); // 与船坞 SVG 雷达 4s 一圈同速
      var rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 52 * S);
      rg.addColorStop(0, "rgba(159,230,255,0.34)");
      rg.addColorStop(1, "rgba(159,230,255,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.arc(0, 0, 52 * S, -0.52, 0.22); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(214,246,255,0.75)";
      ctx.lineWidth = 2 * S;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(0.22) * 52 * S, Math.sin(0.22) * 52 * S); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = "rgba(159,230,255,0.5)";
      ctx.lineWidth = 2 * S;
      ctx.setLineDash([4 * S, 5 * S]);
      ctx.lineDashOffset = -((tt * 19 * S) % (9 * S));
      ctx.beginPath(); ctx.arc(lx(110), ly(106), 33 * S, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Lv.9 星尘环绕 + 月环流光
    if (tier >= 9) {
      var stars = [[16, 60, 3, "255,246,201"], [32, 210, 2.4, "255,226,122"], [196, 52, 3.2, "255,255,255"], [204, 214, 2.2, "159,230,255"], [26, 150, 2, "255,255,255"], [186, 146, 2.4, "255,226,122"], [44, 26, 2.2, "255,255,255"], [172, 24, 2, "159,230,255"], [12, 250, 2.4, "255,226,122"], [206, 252, 2.6, "255,255,255"], [58, 84, 2, "255,255,255"], [160, 82, 2, "255,233,160"]];
      for (var xi = 0; xi < stars.length; xi++) {
        var xa = this.reducedMotion ? 0.9 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(tt * (1.6 + (xi % 5) * 0.3) + xi * 1.7));
        var sx = lx(stars[xi][0]), sy = ly(stars[xi][1]);
        ctx.fillStyle = "rgba(" + stars[xi][3] + "," + xa.toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(sx, sy, stars[xi][2] * S, 0, Math.PI * 2); ctx.fill();
      }
      // 月环上的流光弧段（椭圆 rx90 ry27，整体旋转 -18°，与船坞一致）
      ctx.save();
      ctx.translate(lx(110), ly(118));
      ctx.rotate((-18 * Math.PI) / 180);
      ctx.strokeStyle = "rgba(255,251,224,0.95)";
      ctx.lineWidth = 3.2 * S;
      ctx.lineCap = "round";
      var ra0 = tt * 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 90 * S, 27 * S, 0, ra0, ra0 + 0.72);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  // 内联精灵级实时尾焰：焰长 / 焰宽随等级递增，分档配色，贴合 RASTER_FX 标定的喷口位置
  Renderer.prototype._drawRasterThrust = function (ctx, tier, power, t, g) {
    if (power <= 0 || !g) return;
    var tt = this.reducedMotion ? 0 : t;
    var S = g.S, lx = g.lx, ly = g.ly;
    var tv = Math.max(1, Math.min(9, Math.floor(Number(tier) || 1)));
    var cfg = RASTER_FX[tv - 1];
    var engines = (cfg && cfg.engines) || [[110, 236]];
    // 等级越高焰越长越宽：viewBox 单位 Lv.1 焰长 31 → Lv.9 71，半宽 5.2 → 10.8，再乘 S 转本地像素
    var lenBase = (26 + tv * 5) * S;
    var halfW = (4.5 + tv * 0.7) * S;
    if (cfg && cfg.lenScale) lenBase *= cfg.lenScale;
    if (cfg && cfg.widthScale) halfW *= cfg.widthScale;
    var flick = this.reducedMotion ? 0.1 : 0.5 * Math.sin(tt * 46) + Math.random() * 0.5;
    var len = lenBase * (0.85 + 0.15 * flick) * Math.min(1, power);
    // 分档焰色：1 冰蓝白等离子（神羊星舰）/ 2 暖橙金 / 3 金橙 / 4-5 蓝 / 6-8 青蓝 / 9 金白蓝
    var stops;
    if (tv >= 9) stops = ["rgba(255,255,255,0.96)", "rgba(255,243,168,0.92)", "rgba(159,230,255,0.72)", "rgba(63,123,255,0)"];
    else if (tv >= 6) stops = ["rgba(255,255,255,0.96)", "rgba(191,239,255,0.92)", "rgba(63,168,255,0.62)", "rgba(42,107,255,0)"];
    else if (tv >= 4) stops = ["rgba(255,255,255,0.96)", "rgba(159,228,255,0.90)", "rgba(63,168,255,0.60)", "rgba(31,107,255,0)"];
    else if (tv === 3) stops = ["rgba(255,255,255,0.96)", "rgba(255,233,138,0.92)", "rgba(255,154,46,0.60)", "rgba(255,120,24,0)"];
    else if (tv === 1) stops = ["rgba(255,255,255,0.98)", "rgba(205,244,255,0.94)", "rgba(78,176,255,0.68)", "rgba(46,116,255,0)"];
    else stops = ["rgba(255,255,255,0.96)", "rgba(255,213,92,0.92)", "rgba(255,130,30,0.60)", "rgba(255,110,20,0)"];
    ctx.save();
    for (var ei = 0; ei < engines.length; ei++) {
      var ex = lx(engines[ei][0]), ey = ly(engines[ei][1]);
      var ew = halfW * (engines[ei][2] || 1);
      var elen = len * (ei === 0 ? 1 : 0.94 + Math.random() * 0.1);
      var fg = ctx.createLinearGradient(ex, ey, ex, ey + elen);
      fg.addColorStop(0, stops[0]); fg.addColorStop(0.26, stops[1]); fg.addColorStop(0.6, stops[2]); fg.addColorStop(1, stops[3]);
      // 外层柔焰
      ctx.fillStyle = tv >= 9 ? "rgba(255,233,138,0.24)" : "rgba(120,205,255,0.26)";
      ctx.beginPath();
      ctx.moveTo(ex - ew * 1.6, ey);
      ctx.quadraticCurveTo(ex - ew * 0.9, ey + elen * 0.75, ex, ey + elen * 1.18);
      ctx.quadraticCurveTo(ex + ew * 0.9, ey + elen * 0.75, ex + ew * 1.6, ey);
      ctx.closePath(); ctx.fill();
      // 内焰
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(ex - ew, ey);
      ctx.quadraticCurveTo(ex - ew * 0.55, ey + elen * 0.6, ex, ey + elen);
      ctx.quadraticCurveTo(ex + ew * 0.55, ey + elen * 0.6, ex + ew, ey);
      ctx.closePath(); ctx.fill();
      // 白芯
      ctx.fillStyle = "rgba(255,255,255,0.86)";
      ctx.beginPath();
      ctx.moveTo(ex - ew * 0.42, ey);
      ctx.quadraticCurveTo(ex - ew * 0.18, ey + elen * 0.35, ex, ey + elen * 0.6);
      ctx.quadraticCurveTo(ex + ew * 0.18, ey + elen * 0.35, ex + ew * 0.42, ey);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  };

  // 推进火焰（v2.4.7：按船坞 flameGradient 分档配色 + 贴合精灵喷口位置；Lv.4+ 双喷口）
  Renderer.prototype._drawShipThrust = function (ctx, tier, thrustPower, t, g) {
    if (thrustPower <= 0) return;
    // 内联精灵级：走分级实时尾焰（焰长 / 焰宽随等级递增）
    var SAt = root.Lunar && root.Lunar.ShipArt;
    if (SAt && SAt.isRasterTier && SAt.isRasterTier(tier)) { this._drawRasterThrust(ctx, tier, thrustPower, t, g); return; }
    var baseY = g ? g.ly(236) : 42;
    var cxList = g ? (tier >= 4 ? [g.lx(95), g.lx(125)] : [0]) : [0];
    var halfW = g ? (tier >= 4 ? 5.6 : 12) : 17;
    var fl = ((g ? 54 : 52) + 9 * Math.sin(t * 46) + Math.random() * (g ? 14 : 16)) * thrustPower;
    // 喷口辉光（Lv.4+ 蓝白 / 低阶暖橙，与船坞喷口内焰同色系）
    var engCol = tier >= 4 ? "120,205,255" : "255,176,72";
    var engW = (g ? 34 : 46) + 5 * Math.sin(t * 34);
    var engR = g ? 48 : 64;
    var eng = ctx.createRadialGradient(0, baseY + 2, 2, 0, baseY + 2, engR);
    eng.addColorStop(0, "rgba(255,255,255,0.72)");
    eng.addColorStop(0.32, "rgba(" + engCol + ",0.36)");
    eng.addColorStop(1, "rgba(" + engCol + ",0)");
    ctx.fillStyle = eng;
    ctx.beginPath();
    ctx.ellipse(0, baseY + 2, engW * (0.85 + 0.15 * thrustPower), engR * 0.55 * (0.8 + 0.2 * thrustPower), 0, 0, Math.PI * 2);
    ctx.fill();

    for (var ci = 0; ci < cxList.length; ci++) {
      var cx = cxList[ci];
      var lfl = fl * (ci === 0 ? 1 : 0.94 + Math.random() * 0.1);
      var fg = ctx.createLinearGradient(cx, baseY, cx, baseY + lfl);
      if (tier >= 9) {
        fg.addColorStop(0, "rgba(255,255,255,0.96)");
        fg.addColorStop(0.24, "rgba(255,243,168,0.92)");
        fg.addColorStop(0.55, "rgba(159,230,255,0.72)");
        fg.addColorStop(1, "rgba(63,123,255,0)");
      } else if (tier >= 6) {
        fg.addColorStop(0, "rgba(255,255,255,0.96)");
        fg.addColorStop(0.26, "rgba(191,239,255,0.92)");
        fg.addColorStop(0.64, "rgba(63,168,255,0.62)");
        fg.addColorStop(1, "rgba(42,107,255,0)");
      } else if (tier >= 4) {
        fg.addColorStop(0, "rgba(255,255,255,0.96)");
        fg.addColorStop(0.28, "rgba(159,228,255,0.9)");
        fg.addColorStop(0.66, "rgba(63,168,255,0.6)");
        fg.addColorStop(1, "rgba(31,107,255,0)");
      } else {
        fg.addColorStop(0, "rgba(255,255,255,0.96)");
        fg.addColorStop(0.26, "rgba(255,213,92,0.92)");
        fg.addColorStop(0.66, "rgba(255,130,30,0.6)");
        fg.addColorStop(1, "rgba(255,110,20,0)");
      }
      // 外层柔焰（Lv.6 蓝 / Lv.9 金，呼应船坞 flame() 的附加火焰层）
      if (tier >= 6) {
        ctx.fillStyle = tier >= 9 ? "rgba(255,233,138,0.26)" : "rgba(95,208,255,0.3)";
        ctx.beginPath();
        ctx.moveTo(cx - halfW * 1.5, baseY);
        ctx.quadraticCurveTo(cx - halfW * 0.9, baseY + lfl * 0.75, cx, baseY + lfl * 1.18);
        ctx.quadraticCurveTo(cx + halfW * 0.9, baseY + lfl * 0.75, cx + halfW * 1.5, baseY);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, baseY);
      ctx.quadraticCurveTo(cx - halfW * 0.55, baseY + lfl * 0.6, cx, baseY + lfl);
      ctx.quadraticCurveTo(cx + halfW * 0.55, baseY + lfl * 0.6, cx + halfW, baseY);
      ctx.closePath();
      ctx.fill();
      // 白芯
      ctx.fillStyle = "rgba(255,255,255,0.86)";
      ctx.beginPath();
      ctx.moveTo(cx - halfW * 0.42, baseY);
      ctx.quadraticCurveTo(cx - halfW * 0.18, baseY + lfl * 0.35, cx, baseY + lfl * 0.6);
      ctx.quadraticCurveTo(cx + halfW * 0.18, baseY + lfl * 0.35, cx + halfW * 0.42, baseY);
      ctx.closePath();
      ctx.fill();
    }
  };

  Renderer.prototype._drawShip = function (game) {
    var ctx = this.ctx, p = game.physics, f = p.flags, t = this.time;
    this._shipPos = { x: p.x, y: p.y };
    var tier = (game.progress && game.progress.shipTier) ? game.progress.shipTier() : ((game.result && game.result.shipTier) || 1);

    // v2.4.5：飞船整体视觉放大 SHIP_SCALE（2×）。缩放锚点落在底部触地面（p.y + shipHalfHeight）：
    // 脚垫放大后仍贴着着陆面不陷进地形；护盾圈 / 自动稳姿环 / 环绕机器人 / 光晕 / 火焰 / 皮肤精灵随同一矩阵放大。
    // v3.0.1：从 Lv.2 起每级加高 30%（hF：Lv.1=1.0 → Lv.9=3.4）。在 2× 矩阵里以脚垫线（本地 y=anchorY）为锚再纵向拉伸 hF：
    // 船身 / 火焰 / 喷口 / 灯带 / 护盾环 / 光晕全部随船拉高并保持对位；宽度、脚垫触地面与物理判定（footHalfWidth / shipHalfHeight）不变。
    var anchorY = (p.params && p.params.shipHalfHeight) || 44;
    var hF = shipHeightScale(tier);
    var topOff = shipTopOffAt(tier, anchorY); // 船顶墨线相对 p.y 的上移量：Lv.1=172、Lv.2=236.8 … Lv.9=690.4
    this._shipTopOff = topOff;
    this._shipHeightScale = hF;
    // 内联精灵：身高比例已烘焙进图，不再叠 hF 纵向拉伸（避免二级拉长变瘦长）
    var SAst = root.Lunar && root.Lunar.ShipArt;
    var rasterTier = !!(SAst && SAst.isRasterTier && SAst.isRasterTier(tier));
    ctx.save();
    ctx.translate(p.x, p.y + anchorY); // 锚点：底部触地面
    ctx.rotate(p.tilt || 0);           // 仅视觉倾斜（±5°），物理姿态恒垂直
    ctx.scale(SHIP_SCALE, SHIP_SCALE);
    ctx.translate(0, -anchorY);        // 之后沿用原 1× 本地坐标书写，自动 2× 放大
    if (hF !== 1 && !rasterTier) {
      ctx.translate(0, anchorY);       // 以脚垫线为锚纵向拉伸：脚垫不动，船顶向上长高
      ctx.scale(1, hF);
      ctx.translate(0, -anchorY);
    }

    // 护盾光圈
    if (game.shield > 0) {
      var sh = ctx.createRadialGradient(0, 0, 30, 0, 0, 96);
      sh.addColorStop(0, "rgba(127,211,255,0.05)");
      sh.addColorStop(0.7, "rgba(127,211,255,0.16)");
      sh.addColorStop(1, "rgba(127,211,255,0.38)");
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(127,211,255,0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.stroke();
    }
    // 自动稳姿光环
    if (f.autoSteady) {
      ctx.save();
      ctx.strokeStyle = "rgba(127,211,255," + (0.45 + 0.3 * Math.sin(t * 8)) + ")";
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.arc(0, 0, 78, t * 2, t * 2 + Math.PI * 2); ctx.stroke();
      ctx.restore();
      // 环绕飞船的两只小机器人（自动稳姿期间可见）
      for (var ri = 0; ri < 2; ri++) {
        var ra = t * 2.4 + ri * Math.PI;
        var rx = Math.cos(ra) * 104, ry = Math.sin(ra) * 104;
        ctx.fillStyle = "rgba(127,211,255,0.22)";
        ctx.beginPath(); ctx.arc(rx, ry, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#dfe7f5";
        roundRect(ctx, rx - 11, ry - 10, 22, 20, 6); ctx.fill();
        ctx.fillStyle = "#13294f";
        roundRect(ctx, rx - 7, ry - 5, 14, 7, 3); ctx.fill();
        ctx.fillStyle = "#7fd3ff";
        ctx.beginPath(); ctx.arc(rx - 3, ry - 1.5, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(rx + 3, ry - 1.5, 2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#cfd6e4"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(rx, ry - 10); ctx.lineTo(rx, ry - 16); ctx.stroke();
      }
    }

    // v2.3：高级外观光晕（Lv.6 青光 / Lv.9 金白光环）；v2.4.7 半径调到 96，罩住新皮肤（v3.0.1 随纵向拉伸自动变成罩住高船身的椭圆光晕）
    if (tier >= 6 && !this.reducedMotion) {
      var auraCol = tier >= 9 ? "255,233,160" : "127,230,255";
      var aura = ctx.createRadialGradient(0, -8, 18, 0, -8, 96);
      aura.addColorStop(0, "rgba(" + auraCol + ",0.18)");
      aura.addColorStop(1, "rgba(" + auraCol + ",0)");
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(0, -8, 96, 0, Math.PI * 2); ctx.fill();
    }

    // v2.4.7：船坞同款 9 级皮肤精灵（船坞大图 / 首航礼 / 分享卡 / 飞行画面同一套 SVG）
    var sp = this._shipSprite(tier);
    var useSprite = !!(sp && sp.state === "ready" && sp.canvas);
    var sg = useSprite ? this._shipSpriteGeometry(anchorY) : null;

    // 反推火焰（下方大喷）
    var thrustPower = (f.thrusting ? 1 : 0) + (f.burst ? 0.9 : 0);
    this._drawShipThrust(ctx, tier, thrustPower, t, sg);

    // 平移喷口（左移时右侧喷口喷气 → 反作用力向左；右移反之）
    if (useSprite) {
      if (f.strafeLeft) this._rcsJet(ctx, 24, -8, -1, t);
      if (f.strafeRight) this._rcsJet(ctx, -24, -8, 1, t);
    } else {
      if (f.strafeLeft) this._rcsJet(ctx, 34, 4, -1, t);
      if (f.strafeRight) this._rcsJet(ctx, -34, 4, 1, t);
    }

    if (useSprite) {
      ctx.drawImage(sp.canvas, sg.dx, sg.dy, sg.dw, sg.dh);
      this._drawShipLiveFx(ctx, tier, t, sg, thrustPower);
      // 供测试 / 自检读取：本次绘制的皮肤模式、档位与高度倍率（hF：1× 本地几何在 2× 基础上再纵向 ×hF）
      this._shipDrawInfo = { tier: tier, mode: "sprite", dx: sg.dx, dy: sg.dy, dw: sg.dw, dh: sg.dh, w: sp.canvas.width, h: sp.canvas.height, hF: hF, topOff: topOff, anchorY: anchorY, scale: SHIP_SCALE };
    } else {
      this._drawShipLegacyBody(ctx, tier);
      this._shipDrawInfo = { tier: tier, mode: "legacy", dx: 0, dy: 0, dw: 0, dh: 0, w: 0, h: 0, hF: hF, topOff: topOff, anchorY: anchorY, scale: SHIP_SCALE };
    }

    // 稳定器自动阻尼环（松开方向键后自动刹停横向漂移）
    if (f.damping) {
      ctx.strokeStyle = "rgba(127,211,255,0.65)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore(); // 结束飞船 2× × 分级加高矩阵（v2.4.5 / v3.0.1）

    // 高度指示线（着陆区上方小标记）：从放大后的船底（精灵脚垫底边 p.y+44）下方 12px 起画，避免线头穿过起落架
    if (game.phase === "FLYING") {
      var tele = p.telemetry(game.terrain);
      ctx.strokeStyle = "rgba(232,238,255,0.22)";
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y + 56); ctx.lineTo(p.x, game.terrain.groundY(p.x)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(232,238,255,0.8)";
      ctx.font = "600 22px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "left";
      // 高度读数放到喷焰外侧（p.x+40）
      ctx.fillText(Math.round(tele.height) + " px", p.x + 40, p.y + 96);
    }
  };

  // 旧版矢量飞船（精灵未就绪 / 加载失败时的回退画法，保持 v2.4.5 外观不变）
  Renderer.prototype._drawShipLegacyBody = function (ctx, tier) {
    // Lv.7+ 金色太阳能翼板 / Lv.9 能量光翼
    if (tier >= 7) {
      var wingW = tier >= 9 ? 34 : 26, wingH = tier >= 9 ? 26 : 18;
      ctx.fillStyle = tier >= 9 ? "rgba(159,230,255,0.55)" : "rgba(255,207,74,0.9)";
      ctx.strokeStyle = tier >= 9 ? "rgba(255,246,201,0.9)" : "#fff3c4";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-22, -14); ctx.lineTo(-22 - wingW, -14 - 8); ctx.lineTo(-22 - wingW + 4, 10); ctx.lineTo(-22, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(22, -14); ctx.lineTo(22 + wingW, -14 - 8); ctx.lineTo(22 + wingW - 4, 10); ctx.lineTo(22, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (tier >= 9) {
        ctx.strokeStyle = "rgba(255,212,92,0.85)";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, -8, 52, 12, -0.25, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // 起落架
    ctx.strokeStyle = "#cfd6e4";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-22, 8); ctx.lineTo(-34, 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, 8); ctx.lineTo(34, 38); ctx.stroke();
    ctx.fillStyle = "#aab3c6";
    roundRect(ctx, -46, 37, 24, 8, 4); ctx.fill();
    roundRect(ctx, 22, 37, 24, 8, 4); ctx.fill();

    // 引擎喷口
    ctx.fillStyle = "#565d70";
    ctx.beginPath();
    ctx.moveTo(-11, 30); ctx.lineTo(11, 30); ctx.lineTo(16, 42); ctx.lineTo(-16, 42); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2c3140";
    ctx.fillRect(-16, 40, 32, 4);

    // 下降级（金色舱体）
    var dg = ctx.createLinearGradient(-28, 4, 28, 30);
    dg.addColorStop(0, "#e8c45a");
    dg.addColorStop(0.5, "#c79a2e");
    dg.addColorStop(1, "#8a6a1a");
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.moveTo(-26, 6); ctx.lineTo(26, 6); ctx.lineTo(20, 30); ctx.lineTo(-20, 30); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(60,45,10,0.65)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,235,170,0.5)";
    ctx.beginPath(); ctx.moveTo(-18, 18); ctx.lineTo(18, 18); ctx.stroke();

    // 上升级（银色舱体）
    var ug = ctx.createLinearGradient(-22, -42, 22, 8);
    ug.addColorStop(0, "#f2f5fa");
    ug.addColorStop(0.55, "#c3c9d6");
    ug.addColorStop(1, "#8d95a8");
    ctx.fillStyle = ug;
    ctx.beginPath();
    ctx.moveTo(-22, 6);
    ctx.lineTo(-22, -18);
    ctx.quadraticCurveTo(-22, -42, 0, -42);
    ctx.quadraticCurveTo(22, -42, 22, -18);
    ctx.lineTo(22, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(50,60,85,0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 舷窗
    ctx.fillStyle = "#13294f";
    ctx.beginPath(); ctx.arc(-9, -16, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#9fc4ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(160,210,255,0.75)";
    ctx.beginPath(); ctx.arc(-11.5, -18.5, 2.4, 0, Math.PI * 2); ctx.fill();

    // Lv.5+ 深蓝装甲护板 + 金色纹饰
    if (tier >= 5) {
      ctx.fillStyle = "#1c2f66";
      ctx.strokeStyle = "#ffd45c";
      ctx.lineWidth = 2;
      roundRect(ctx, -27, -22, 11, 26, 4); ctx.fill(); ctx.stroke();
      roundRect(ctx, 16, -22, 11, 26, 4); ctx.fill(); ctx.stroke();
    }
    // Lv.6+ 青色 LED 灯带
    if (tier >= 6) {
      ctx.strokeStyle = "#5ff3ff";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-19, -14); ctx.lineTo(-17, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(19, -14); ctx.lineTo(17, 3); ctx.stroke();
      ctx.strokeStyle = "rgba(95,243,255,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 30, 22, 5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // 顶部天线
    ctx.strokeStyle = "#cfd6e4";
    ctx.lineWidth = 3;
    if (tier >= 8) {
      // Lv.8+ 雷达碟
      ctx.beginPath(); ctx.moveTo(12, -36); ctx.lineTo(18, -58); ctx.stroke();
      ctx.fillStyle = "#c3c9d6";
      ctx.beginPath(); ctx.ellipse(19, -62, 13, 5, -0.25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#9fe6ff"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#ff5f5f";
      ctx.beginPath(); ctx.arc(31, -64, 3.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(12, -36); ctx.lineTo(22, -60); ctx.stroke();
      ctx.fillStyle = "#ff5f5f";
      ctx.beginPath(); ctx.arc(22, -61, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  };

  Renderer.prototype._rcsJet = function (ctx, x, y, dir, t) {
    var len = 26 + Math.random() * 14;
    var g = ctx.createLinearGradient(x, y, x + dir * len, y);
    g.addColorStop(0, "rgba(190,230,255,0.95)");
    g.addColorStop(1, "rgba(127,211,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x + dir * len, y);
    ctx.lineTo(x, y + 7);
    ctx.closePath();
    ctx.fill();
  };

  // ---------- 绘制：光柱/能量柱（礼物大特效，画在飞船下方一层） ----------
  Renderer.prototype._drawBeams = function () {
    var ctx = this.ctx, i;
    for (i = 0; i < this.beams.length; i++) {
      var bm = this.beams[i];
      var bf = Math.max(0, Math.min(1, bm.life / bm.maxLife));
      var ba = Math.max(0, 1 - bf);
      if (bm.kind === "pillar") {
        var bw = bm.w * (0.55 + 0.45 * Math.sin(bf * Math.PI));
        var bg = ctx.createLinearGradient(bm.x - bw / 2, 0, bm.x + bw / 2, 0);
        bg.addColorStop(0, "rgba(255,212,92,0)");
        bg.addColorStop(0.35, "rgba(255,224,130," + (0.34 * ba).toFixed(3) + ")");
        bg.addColorStop(0.5, "rgba(255,244,200," + (0.62 * ba).toFixed(3) + ")");
        bg.addColorStop(0.65, "rgba(255,224,130," + (0.34 * ba).toFixed(3) + ")");
        bg.addColorStop(1, "rgba(255,212,92,0)");
        ctx.fillStyle = bg;
        ctx.fillRect(bm.x - bw / 2, 0, bw, bm.y + 30);
        ctx.fillStyle = "rgba(255,250,230," + (0.35 * ba).toFixed(3) + ")";
        ctx.fillRect(bm.x - 4, 0, 8, bm.y + 30);
      } else if (bm.kind === "column") {
        var cw = bm.w * (0.5 + 0.5 * ba);
        var g2 = ctx.createLinearGradient(0, bm.y - 20, 0, bm.y + 300);
        g2.addColorStop(0, "rgba(210,255,225," + (0.85 * ba).toFixed(3) + ")");
        g2.addColorStop(0.4, "rgba(88,224,138," + (0.55 * ba).toFixed(3) + ")");
        g2.addColorStop(1, "rgba(88,224,138,0)");
        ctx.fillStyle = g2;
        ctx.fillRect(bm.x - cw / 2, bm.y - 20, cw, 320);
      }
    }
    ctx.globalAlpha = 1;
  };

  // ---------- 绘制：粒子 / 环 / 浮字 ----------
  Renderer.prototype._drawFx = function () {
    var ctx = this.ctx, i;
    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var a = Math.max(0, 1 - p.life / p.maxLife);
      if (p.shape === "smoke") {
        ctx.globalAlpha = a * 0.32;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.7 + (1 - a) * 1.1), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === "debris" || p.shape === "wreckFrag") {
        var big = p.shape === "wreckFrag";
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        if (big) {
          ctx.shadowColor = "rgba(255,140,50,0.9)";
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.moveTo(-p.size / 2, -p.size * 0.36);
          ctx.lineTo(p.size * 0.42, -p.size * 0.46);
          ctx.lineTo(p.size / 2, p.size * 0.3);
          ctx.lineTo(-p.size * 0.1, p.size * 0.48);
          ctx.lineTo(-p.size * 0.44, p.size * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(255,180,90,0.55)";
          ctx.fillRect(-p.size * 0.2, -p.size * 0.16, p.size * 0.36, p.size * 0.22);
        } else {
          if (p.life < 0.18) { ctx.beginPath(); ctx.moveTo(-p.size / 2, -p.size / 2); ctx.lineTo(0, -p.size * 0.62); ctx.lineTo(p.size / 2, -p.size / 2); ctx.closePath(); ctx.fill(); }
          ctx.fillRect(-p.size / 2, -p.size / 2 + (p.life < 0.18 ? p.size * 0.12 : 0), p.size, p.size * 0.72);
        }
        ctx.restore();
      } else if (p.shape === "ember") {
        ctx.globalAlpha = a * 0.9;
        ctx.shadowColor = "rgba(255,120,40,0.95)";
        ctx.shadowBlur = 12;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.5, p.size * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (p.shape === "meteorChunk") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.beginPath();
        ctx.moveTo(-p.size, -p.size * 0.3);
        ctx.lineTo(-p.size * 0.1, -p.size);
        ctx.lineTo(p.size * 0.9, -p.size * 0.4);
        ctx.lineTo(p.size * 0.7, p.size * 0.7);
        ctx.lineTo(-p.size * 0.5, p.size * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.shape === "streak") {
        var spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        var sl = 2 + Math.min(26, spd * 0.04);
        var ang = Math.atan2(p.vy, p.vx);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, p.size * 0.45);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(ang) * sl, p.y - Math.sin(ang) * sl);
        ctx.stroke();
      } else if (p.shape === "star") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot || 0) + p.life * 3);
        ctx.beginPath();
        for (var q = 0; q < 8; q++) {
          var rr = q % 2 === 0 ? p.size * (0.5 + a * 0.5) : p.size * 0.28;
          var aa = q * Math.PI / 4;
          if (q === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
          else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.shape === "confetti") {
        // v2.2 彩纸：旋转 + 翻飞闪烁
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot || 0) + p.life * (p.rotSpeed || 7));
        var flip = 0.35 + Math.abs(Math.cos(p.life * 7 + (p.rot || 0))) * 0.65;
        ctx.fillRect(-p.size / 2, -p.size * 0.3 * flip, p.size, p.size * 0.6 * flip);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      var f = r.life / r.maxLife;
      var rr = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - f, 2));
      ctx.globalAlpha = Math.max(0, 1 - f);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - f * 0.6);
      ctx.beginPath(); ctx.arc(r.x, r.y, rr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < this.texts.length; i++) {
      var tx = this.texts[i];
      var ta = Math.max(0, Math.min(1, tx.life / 0.5));
      ctx.globalAlpha = ta;
      ctx.fillStyle = tx.color;
      ctx.font = "900 " + tx.size + "px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = "alphabetic";
  };

  // ---------- v2.3 绘制：陨石、预警、火球、焦痕、裂痕、暗角 ----------
  Renderer.prototype._drawScorches = function () {
    var ctx = this.ctx;
    for (var i = 0; i < this.scorches.length; i++) {
      var s = this.scorches[i];
      var a = Math.max(0, 1 - s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = 0.55 * a;
      var g = ctx.createRadialGradient(s.x, s.y + 4, 2, s.x, s.y + 4, s.r);
      g.addColorStop(0, "rgba(14,12,14,0.95)");
      g.addColorStop(0.6, "rgba(22,18,18,0.75)");
      g.addColorStop(1, "rgba(20,18,18,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 4, s.r, s.r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  Renderer.prototype._drawFireballs = function () {
    var ctx = this.ctx;
    for (var i = 0; i < this.fireballs.length; i++) {
      var f = this.fireballs[i];
      var p = Math.max(0, Math.min(1, f.life / f.maxLife));
      var grow = p < 0.18 ? p / 0.18 : 1;
      var fade = p < 0.18 ? 1 : Math.max(0, 1 - (p - 0.18) / 0.82);
      var rr = f.r * (0.25 + 0.75 * grow);
      ctx.save();
      ctx.globalAlpha = fade;
      var g = ctx.createRadialGradient(f.x - rr * 0.15, f.y - rr * 0.15, rr * 0.05, f.x, f.y, rr);
      g.addColorStop(0, "rgba(255,255,245,1)");
      g.addColorStop(0.28, "rgba(255,225,140,0.95)");
      g.addColorStop(0.6, "rgba(255,130,40,0.8)");
      g.addColorStop(0.85, "rgba(170,40,20,0.5)");
      g.addColorStop(1, "rgba(90,20,10,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  };

  Renderer.prototype._drawCracks = function () {
    var ctx = this.ctx;
    for (var i = 0; i < this.cracks.length; i++) {
      var c = this.cracks[i];
      var p = Math.max(0, Math.min(1, c.life / c.maxLife));
      var rgba = p < 0.4 ? "255,245,225" : "255,110,60";
      var a = Math.max(0, 1 - p);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = "rgba(" + rgba + ",0.95)";
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (var j = 0; j < c.lines.length; j++) {
        var ln = c.lines[j];
        ctx.lineWidth = ln.width * (1 - p * 0.4);
        ctx.beginPath();
        for (var k = 0; k < ln.pts.length; k++) {
          if (k === 0) ctx.moveTo(ln.pts[k].x, ln.pts[k].y); else ctx.lineTo(ln.pts[k].x, ln.pts[k].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  Renderer.prototype._drawMeteors = function (game) {
    var field = game.meteorField;
    if (!field || game.phase !== "FLYING") return;
    var ctx = this.ctx, t = this.time, i, k;
    // 顶部预警：闪烁箭头 + 「陨石」+ 细虚线
    var warns = field.warnings();
    for (i = 0; i < warns.length; i++) {
      var w = warns[i];
      var blink = 0.55 + 0.45 * Math.sin(t * 24 + w.id * 1.7);
      ctx.save();
      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = "rgba(255,80,70," + (0.3 + 0.35 * blink).toFixed(3) + ")";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(w.x, 120); ctx.lineTo(w.x, 300); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.55 + 0.45 * blink;
      ctx.fillStyle = "#ff5f5f";
      ctx.beginPath();
      ctx.moveTo(w.x, 388); ctx.lineTo(w.x - 30, 336); ctx.lineTo(w.x - 11, 336); ctx.lineTo(w.x - 11, 300); ctx.lineTo(w.x + 11, 300); ctx.lineTo(w.x + 11, 336); ctx.lineTo(w.x + 30, 336); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(8,12,28,0.82)";
      roundRect(ctx, w.x - 58, 392, 116, 42, 21); ctx.fill();
      ctx.strokeStyle = "#ff5f5f"; ctx.lineWidth = 2.5;
      roundRect(ctx, w.x - 58, 392, 116, 42, 21); ctx.stroke();
      ctx.fillStyle = "#ffd0c0";
      ctx.font = "900 26px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("陨石", w.x, 414);
      var wp = 1 - Math.max(0, Math.min(1, w.warnLeft / Math.max(0.01, w.warnMax)));
      ctx.fillStyle = "rgba(255,95,95,0.25)";
      roundRect(ctx, w.x - 40, 442, 80, 6, 3); ctx.fill();
      ctx.fillStyle = "#ff6b6b";
      roundRect(ctx, w.x - 40, 442, 80 * wp, 6, 3); ctx.fill();
      ctx.restore();
    }
    // 下落中的陨石：不规则多边形岩体 + 暗红裂纹 + 迎风面炽热渐变 + 旋转
    var list = field.list();
    for (i = 0; i < list.length; i++) {
      var m = list[i];
      ctx.save();
      ctx.translate(m.x, m.y);
      // 拖尾光晕（沿速度反方向拉长）
      var halo = ctx.createRadialGradient(0, 0, m.r * 0.3, 0, 0, m.r * 2.0);
      halo.addColorStop(0, "rgba(255,150,60,0.6)");
      halo.addColorStop(0.5, "rgba(255,90,30,0.25)");
      halo.addColorStop(1, "rgba(255,60,20,0)");
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, m.r * 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(m.rot || 0);
      ctx.beginPath();
      for (k = 0; k < m.poly.length; k++) {
        var v = m.poly[k];
        var px = Math.cos(v.a) * v.rad, py = Math.sin(v.a) * v.rad;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      var rg = ctx.createLinearGradient(0, -m.r, 0, m.r);
      rg.addColorStop(0, "#ffb347");
      rg.addColorStop(0.32, "#b85a2a");
      rg.addColorStop(0.62, "#56545e");
      rg.addColorStop(1, "#23242c");
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = "rgba(30,30,38,0.9)";
      ctx.lineWidth = 3;
      ctx.stroke();
      // 暗红裂纹
      ctx.strokeStyle = "rgba(255,90,50,0.9)";
      ctx.lineWidth = 2.6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-m.r * 0.45, -m.r * 0.1); ctx.lineTo(-m.r * 0.05, m.r * 0.16); ctx.lineTo(m.r * 0.38, -m.r * 0.18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-m.r * 0.05, m.r * 0.16); ctx.lineTo(m.r * 0.16, m.r * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-m.r * 0.45, -m.r * 0.1); ctx.lineTo(-m.r * 0.55, m.r * 0.3); ctx.stroke();
      ctx.restore();
    }
  };

  Renderer.prototype._drawVignette = function () {
    var v = this.vignette;
    if (!v) return;
    var ctx = this.ctx;
    var p = Math.max(0, Math.min(1, v.life / v.maxLife));
    var a = v.strength * (1 - p);
    if (a <= 0) return;
    var g = ctx.createRadialGradient(W / 2, H / 2, 420, W / 2, H / 2, 1180);
    g.addColorStop(0, "rgba(" + v.color + ",0)");
    g.addColorStop(0.62, "rgba(" + v.color + "," + (a * 0.35).toFixed(3) + ")");
    g.addColorStop(1, "rgba(" + v.color + "," + a.toFixed(3) + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };

  // ---------- HUD ----------
  Renderer.prototype._drawHud = function (game) {
    var ctx = this.ctx, t = this.time, p = game.physics, tele = game.telemetry();
    var zone = game.zone() || {};
    var cfg = game.cfg.physics;
    var lim = (game.timeLimit ? game.timeLimit() : cfg.timeLimit) || cfg.timeLimit;

    // 顶部栏
    var tg = ctx.createLinearGradient(0, 0, 0, 156);
    tg.addColorStop(0, "rgba(5,8,22,0.94)");
    tg.addColorStop(1, "rgba(5,8,22,0)");
    ctx.fillStyle = tg;
    ctx.fillRect(0, 0, W, 156);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = C.ink;
    ctx.font = "900 52px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("登陆月球", 40, 74);
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 18px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("LUNAR LANDING · 月面采矿养成", 42, 106);

    ctx.textAlign = "right";
    ctx.fillStyle = C.ink;
    ctx.font = "800 34px 'PingFang SC','Microsoft YaHei',sans-serif";
    var shownTime = game.result ? game.result.elapsed : (game.phase === "FLYING" || game.phase === "COUNTDOWN" ? game.elapsed : 0);
    var limit = (game.timeLimit ? game.timeLimit() : cfg.timeLimit) || cfg.timeLimit;
    var remain = Math.max(0, limit - shownTime);
    ctx.fillStyle = remain <= 10 ? C.red : C.ink;
    ctx.fillText("剩余 " + remain.toFixed(1) + "s", 1040, 68);
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 21px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText((zone.name || "矿区") + " · " + (zone.tier || 1) + " 级矿区", 1040, 104);
    ctx.fillStyle = "rgba(120,160,255,0.18)";
    roundRect(ctx, 760, 118, 280, 8, 4); ctx.fill();
    ctx.fillStyle = remain <= 10 ? C.red : C.gold;
    roundRect(ctx, 760, 118, 280 * Math.max(0.02, remain / limit), 8, 4); ctx.fill();

    // 事件提示流
    ctx.textAlign = "left";
    for (var i = 0; i < this.feed.length && i < 5; i++) {
      var m = this.feed[i];
      var fa = Math.max(0, Math.min(1, m.life / 0.6));
      ctx.globalAlpha = fa;
      ctx.fillStyle = m.color;
      ctx.font = "600 22px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(ellipsisText(ctx, m.text, 660), 40, 186 + i * 34);
    }
    ctx.globalAlpha = 1;

    // 当前操控横幅（并行双通道：左/右平移 + 主推进 可同时生效）
    if (game.phase === "FLYING") {
      var inp = game.input || { thrust: false, strafe: 0 };
      var parts = [];
      if (inp.strafe < 0) parts.push({ glyph: "◀", label: "左移", color: C.cyan });
      if (inp.strafe > 0) parts.push({ glyph: "▶", label: "右移", color: C.cyan });
      if (inp.thrust) parts.push({ glyph: "▲", label: "主推进", color: C.amber });
      var label = parts.length ? parts.map(function (x) { return x.glyph + " " + x.label; }).join(" + ") : "松开 · 自由下落";
      var accent = parts.length ? parts[0].color : "rgba(160,180,220,0.4)";
      var bw = 400, bh = 64, bx = 540 - bw / 2, by = 170;
      ctx.fillStyle = "rgba(9,14,32,0.78)";
      roundRect(ctx, bx, by, bw, bh, 32); ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      roundRect(ctx, bx, by, bw, bh, 32); ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = parts.length ? C.ink : C.inkDim;
      ctx.font = "800 32px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(label, 540, by + bh / 2 + 1);
      ctx.textBaseline = "alphabetic";
    }

    // 右侧矿区目标面板（v2.4 五星）
    var vx = 746, vy = 250, vw = 300, vh = 312;
    ctx.fillStyle = C.panel;
    roundRect(ctx, vx, vy, vw, vh, 18); ctx.fill();
    ctx.strokeStyle = C.panelBorder;
    ctx.lineWidth = 2;
    roundRect(ctx, vx, vy, vw, vh, 18); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = C.inkDim;
    ctx.font = "700 22px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("本局目标", vx + 20, vy + 36);
    ctx.textAlign = "right";
    ctx.fillStyle = C.cyan;
    ctx.font = "700 20px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("五星 ×2.2", vx + vw - 20, vy + 36);
    var rows = [
      ["着陆区宽", (zone.safeWidth || 190) + " px", C.ink],
      ["矿区重力", Math.round(p.params.gravity != null ? p.params.gravity : (zone.gravity || cfg.gravity || 130)) + " px/s²", C.ink],
      ["基础矿石", "★" + (zone.baseOre || 0) + " · 5★ ×2.2", C.gold],
      ["月核零件", (zone.baseParts || 0) > 0 ? "★" + zone.baseParts + " · 4★+1 / 5★+2" : "4★ / 5★ 掉落 +1/+2", C.cyan],
      ["五星", "垂≤28 横≤18 余油≥15L", C.gold],
      ["躲过陨石", (game.meteorField ? game.meteorField.dodged : 0) + " 颗", C.cyan]
    ];
    for (var r = 0; r < rows.length; r++) {
      var ry = vy + 76 + r * 38;
      ctx.textAlign = "left";
      ctx.fillStyle = C.inkDim;
      ctx.font = "600 20px 'PingFang SC','Microsoft YaHei',sans-serif";
      var lw = ctx.measureText(rows[r][0]).width;
      // v2.4.9 自适应字号：数值较长时逐步缩小数值字号，保证与左侧标签至少留 14px 间隙（修复「月核零件 / 五星门槛」两行文字相撞看不清）
      var vfont = 20;
      ctx.font = "700 " + vfont + "px 'PingFang SC','Microsoft YaHei',sans-serif";
      var vwTxt = ctx.measureText(rows[r][1]).width;
      while (vfont > 14 && lw + 14 + vwTxt > vw - 40) {
        vfont -= 1;
        ctx.font = "700 " + vfont + "px 'PingFang SC','Microsoft YaHei',sans-serif";
        vwTxt = ctx.measureText(rows[r][1]).width;
      }
      ctx.fillText(rows[r][0], vx + 20, ry);
      ctx.textAlign = "right";
      ctx.fillStyle = rows[r][2];
      ctx.fillText(rows[r][1], vx + vw - 20, ry);
    }

    // 底部仪表盘
    var py0 = 1704;
    var pg = ctx.createLinearGradient(0, py0, 0, H);
    pg.addColorStop(0, "rgba(8,12,26,0.94)");
    pg.addColorStop(1, "rgba(4,6,16,0.98)");
    ctx.fillStyle = pg;
    roundRect(ctx, 0, py0, W, H - py0 + 30, 26); ctx.fill();
    ctx.strokeStyle = C.panelBorder;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(24, py0); ctx.lineTo(W - 24, py0); ctx.stroke();

    // 燃料面板（v2.4：x.x / xx L + 300×18 圆角刻度条 25% 刻度 + 阈值变色）
    var fuelRatio = Math.max(0, Math.min(1, tele.fuel / tele.fuelMax));
    var fuelColor = fuelRatio > 0.35 ? C.green : (fuelRatio > 0.15 ? C.yellow : C.red);
    var blink = fuelRatio < 0.15 ? (0.55 + 0.45 * Math.sin(t * 12)) : 1;
    ctx.textAlign = "left";
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 21px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("燃料", 34, py0 + 44);
    ctx.globalAlpha = blink;
    ctx.fillStyle = fuelColor;
    ctx.font = "800 38px 'PingFang SC','Microsoft YaHei',sans-serif";
    var fuelTxt = tele.fuel.toFixed(1);
    ctx.fillText(fuelTxt, 34, py0 + 94);
    var fuelNumW = ctx.measureText(fuelTxt).width;
    ctx.fillStyle = C.inkFaint;
    ctx.font = "600 22px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("/ " + Math.round(tele.fuelMax) + " L", 34 + fuelNumW + 12, py0 + 94);
    ctx.globalAlpha = 1;
    // 燃料条 300×18 圆角 + 25% 刻度
    var fbX = 34, fbY = py0 + 108, fbW = 300, fbH = 18;
    ctx.fillStyle = "rgba(120,150,220,0.20)";
    roundRect(ctx, fbX, fbY, fbW, fbH, 9); ctx.fill();
    ctx.globalAlpha = blink;
    ctx.fillStyle = fuelColor;
    roundRect(ctx, fbX, fbY, Math.max(6, fbW * fuelRatio), fbH, 9); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(6,10,24,0.75)";
    ctx.lineWidth = 2;
    for (var q = 1; q <= 3; q++) {
      var qx = fbX + fbW * (q * 0.25);
      ctx.beginPath(); ctx.moveTo(qx, fbY + 2); ctx.lineTo(qx, fbY + fbH - 2); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(160,190,255,0.28)"; ctx.lineWidth = 1.5;
    roundRect(ctx, fbX, fbY, fbW, fbH, 9); ctx.stroke();
    // <15%：闪烁 + 「⛽ 燃料不足」标签
    if (fuelRatio < 0.15) {
      ctx.globalAlpha = blink;
      var tagW = 196, tagH = 40, tagX = 346, tagY = fbY - 12;
      ctx.fillStyle = "rgba(120,10,20,0.88)";
      roundRect(ctx, tagX, tagY, tagW, tagH, 12); ctx.fill();
      ctx.strokeStyle = C.red; ctx.lineWidth = 2;
      roundRect(ctx, tagX, tagY, tagW, tagH, 12); ctx.stroke();
      ctx.fillStyle = "#ffd7d7";
      ctx.font = "900 24px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("⛽ 燃料不足", tagX + tagW / 2, tagY + tagH / 2 + 1);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.globalAlpha = 1;
    }
    // 近月精控提示（Lv.1 不显示）
    if (game.nearGroundActive && p.params.nearGroundPrecision > 0) {
      ctx.textAlign = "left";
      ctx.fillStyle = C.cyan;
      ctx.font = "800 22px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText("🎯 近月精控 −" + Math.round(p.params.nearGroundPrecision * 100) + "% 输出 · 更好控了", 34, py0 + 158);
    }

    function cell(x, label, value, unit, ok, colorOverride) {
      var col = colorOverride || (ok ? C.green : C.red);
      ctx.textAlign = "left";
      ctx.fillStyle = C.inkDim;
      ctx.font = "600 21px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(label, x, py0 + 44);
      ctx.fillStyle = col;
      ctx.font = "800 38px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(value, x, py0 + 94);
      ctx.fillStyle = C.inkFaint;
      ctx.font = "600 20px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(unit, x, py0 + 132);
    }
    var vyColor = Math.abs(tele.vy) <= tele.safeMaxVy ? C.green : (Math.abs(tele.vy) > tele.safeMaxVy * 1.8 ? C.red : C.yellow);
    var vxColor = Math.abs(tele.vx) <= tele.safeMaxVx ? C.green : (Math.abs(tele.vx) > tele.safeMaxVx * 1.8 ? C.red : C.yellow);
    // 落点偏差格：带方向箭头（← 偏左 / → 偏右），在着陆区内为绿色
    var off = tele.offset || 0;
    var offArrow = off < -1 ? "← " : (off > 1 ? "→ " : "· ");
    var offColor = tele.okPos ? C.green : (Math.abs(off) > (tele.safeHalf || 0) * 1.8 ? C.red : C.yellow);
    var offUnit = "px · " + (tele.okPos ? "区内" : (off < 0 ? "偏左" : "偏右"));
    cell(286, "垂直速度", Math.round(tele.vy) + "", "px/s（≤" + Math.round(tele.safeMaxVy) + "）", null, vyColor);
    cell(486, "水平速度", Math.round(tele.vx) + "", "px/s（≤" + Math.round(tele.safeMaxVx) + "）", null, vxColor);
    cell(686, "落点偏差", offArrow + Math.abs(Math.round(off)), offUnit, null, offColor);
    cell(876, "高度", Math.round(tele.height) + "", "px", null, C.ink);

    // 安全状态灯
    var lc = tele.level === "green" ? C.green : (tele.level === "yellow" ? C.yellow : C.red);
    ctx.fillStyle = lc;
    ctx.beginPath(); ctx.arc(1040, py0 + 60, 12, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.arc(1040, py0 + 60, 22, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.fillStyle = lc;
    ctx.font = "800 20px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText(tele.level === "green" ? "可着陆" : (tele.level === "yellow" ? "需调整" : "危险"), 1040, py0 + 108);
    ctx.fillStyle = C.inkFaint;
    ctx.font = "500 16px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("状态灯", 1040, py0 + 134);

    // ---------- v2.4 进入飞行 1.5s 任务简报条 ----------
    if (game.phase === "FLYING" && game.elapsed < 1.5) {
      var ba = game.elapsed < 1.15 ? 1 : Math.max(0, (1.5 - game.elapsed) / 0.35);
      var tierNow = (game.progress && game.progress.shipTier) ? game.progress.shipTier() : 1;
      var shipNm = (game.progress && game.progress.displayShipName) ? game.progress.displayShipName() : "";
      var strLv = Math.min(5, Math.max(1, Math.floor((tierNow - 1) / 2) + 1));
      var strTxt = ["弱", "中", "强", "极强", "地狱"][strLv - 1] || "中";
      var briefTxt = "Lv." + tierNow + " " + shipNm + " · " + (zone.name || "矿区") + " · 限时 " + limit + "s · 陨石强度 " + strTxt;
      ctx.save();
      ctx.globalAlpha = ba;
      var bw2 = 706, bh2 = 76, bx2 = 20, by2 = 158;
      ctx.fillStyle = "rgba(8,14,36,0.90)";
      ctx.font = "800 28px 'PingFang SC','Microsoft YaHei',sans-serif";
      // v2.4 收尾：按实际文字宽度收窄简报条，右端不钻到目标面板下面
      bw2 = Math.min(706, Math.max(420, Math.ceil(ctx.measureText(briefTxt).width) + 56));
      roundRect(ctx, bx2, by2, bw2, bh2, 24); ctx.fill();
      ctx.strokeStyle = "rgba(255,212,92,0.65)"; ctx.lineWidth = 2.5;
      roundRect(ctx, bx2, by2, bw2, bh2, 24); ctx.stroke();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = C.ink;
      ctx.fillText(briefTxt, bx2 + bw2 / 2, by2 + bh2 / 2 + 1);
      ctx.textBaseline = "alphabetic";
      ctx.restore();
    }

    // ---------- v2.4 最后 10 秒大号倒计时 + 最后 3 秒红脉冲 ----------
    if (game.phase === "FLYING" && remain <= 10 && remain > 0) {
      var sec = Math.max(1, Math.ceil(remain));
      var u = 1 - (remain - (sec - 1)); // 本秒内进度 0→1
      // 最后 3 秒：屏幕边缘红脉冲
      if (remain <= 3) {
        var pulseA = 0.22 + 0.16 * Math.sin(t * 11);
        var eg = ctx.createRadialGradient(540, 960, 380, 540, 960, 1160);
        eg.addColorStop(0, "rgba(255,40,40,0)");
        eg.addColorStop(1, "rgba(255,40,40," + pulseA.toFixed(3) + ")");
        ctx.fillStyle = eg;
        ctx.fillRect(0, 0, W, H);
      }
      var pop = Math.max(0, 1 - u * 4.5);
      var sc = 1 + 0.30 * pop;
      var cx = 460, cy = 560;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      // "倒计时" 标签
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,220,200,0.92)";
      ctx.font = "900 34px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText("倒计时", 0, -118);
      // 大数字
      ctx.font = "900 160px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(30,0,0,0.92)";
      ctx.lineWidth = 20;
      ctx.strokeText(String(sec), 0, 6);
      ctx.strokeStyle = "rgba(255,80,60,0.95)";
      ctx.lineWidth = 10;
      ctx.strokeText(String(sec), 0, 6);
      var dg = ctx.createLinearGradient(0, -100, 0, 100);
      dg.addColorStop(0, "#fff2b0"); dg.addColorStop(0.45, "#ff8a5a"); dg.addColorStop(1, "#ff2d3c");
      ctx.fillStyle = dg;
      ctx.fillText(String(sec), 0, 6);
      if (remain <= 3) {
        ctx.fillStyle = "rgba(255,230,180,0.95)";
        ctx.font = "900 30px 'PingFang SC','Microsoft YaHei',sans-serif";
        ctx.fillText("紧急！快降落", 0, 150);
      }
      ctx.restore();
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    }
  };

  // 客户端坐标（鼠标 / 触摸）→ 1080×1920 逻辑坐标
  Renderer.prototype.toLogical = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / Math.max(1, rect.width) * W,
      y: (clientY - rect.top) / Math.max(1, rect.height) * H
    };
  };

  // ---------- 危险预警与实时提示（v2.1：无倾角，提示左右平移与主推进） ----------
  Renderer.prototype._dangerHint = function (game) {
    if (game.phase !== "FLYING") return null;
    var p = game.physics, tele = game.telemetry(), params = p.params;
    var vy = Math.abs(p.vy), vx = Math.abs(p.vx);
    var h = tele.height;
    var inSafeCol = Math.abs(p.x - game.terrain.safe.center) <= game.terrain.safe.width * 0.5;
    if (vy > params.safeMaxVy && h < 560) return { text: "下坠过快！按住「推」拉起", color: C.red, level: "red" };
    if (vx > params.safeMaxVx && h < 460) return { text: "横移过快！松开方向键 / 反向点按", color: C.yellow, level: "yellow" };
    if (!inSafeCol && h < 700) return { text: "还没对准着陆区！按「左 / 右」", color: C.cyan, level: "yellow" };
    if (inSafeCol && h < 460 && vy <= params.safeMaxVy) return { text: "对准着陆区！慢落拿五星", color: C.safe, level: "green" };
    return null;
  };

  Renderer.prototype._drawDanger = function (game) {
    if (game.phase !== "FLYING") return;
    var ctx = this.ctx, t = this.time, p = game.physics, tele = game.telemetry(), cfg = p.params;
    // 高速下坠：红色边缘渐暗警示 + 速度线
    var vy = p.vy;
    if (vy > cfg.safeMaxVy * 0.9 && tele.height < 900) {
      var k = Math.max(0, Math.min(1, (vy - cfg.safeMaxVy * 0.9) / 160));
      var pulse = 0.55 + 0.45 * Math.sin(t * 10);
      var vg = ctx.createRadialGradient(540, 960, 420, 540, 960, 1150);
      vg.addColorStop(0, "rgba(255,60,60,0)");
      vg.addColorStop(1, "rgba(255,50,50," + (0.30 * k * pulse).toFixed(3) + ")");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      // 速度线（自上而下掠过飞船两侧）
      ctx.strokeStyle = "rgba(255,200,190,0.35)";
      ctx.lineWidth = 3;
      var step = Math.floor(t * 40);
      ctx.globalAlpha = 0.55 * k;
      for (var i = 0; i < 12; i++) {
        var sx = (i * 137 + step * 53) % 1080;
        var sy = p.y - ((this._shipTopOff != null ? this._shipTopOff : SHIP_TOP_OFF) + 8) - ((i * 91 + step * 47) % 520);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + 36 + k * 50); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // 实时指令提示条
    var hint = this._dangerHint(game);
    if (hint) {
      var bw = 400, bh = 58, bx = 540 - bw / 2, by = 446;
      var hp = hint.level === "red" ? (0.7 + 0.3 * Math.sin(t * 12)) : 1;
      ctx.globalAlpha = hp;
      ctx.fillStyle = "rgba(8,12,28,0.88)";
      roundRect(ctx, bx, by, bw, bh, 29); ctx.fill();
      ctx.strokeStyle = hint.color; ctx.lineWidth = 3;
      roundRect(ctx, bx, by, bw, bh, 29); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = hint.color;
      ctx.font = "800 26px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hint.text, 540, by + bh / 2 + 1);
      ctx.textBaseline = "alphabetic";
    }
  };

  // ---------- v2.2 解压反馈：全屏贴纸闪字 ----------
  Renderer.prototype._drawSticker = function () {
    var st = this.sticker;
    if (!st) return;
    var ctx = this.ctx, fb = this._fb(), tx = fb.text || DEFAULT_FB.text;
    var life = st.life || 1.0, age = st.age || 0;
    if (age >= life) { this.sticker = null; return; }
    var maxW = tx.maxWidth || 940;
    var text = st.text || "";
    var chars = text.split("");
    var len = chars.length;
    var base = tx.fontBase || 112;
    var size = len <= 6 ? Math.round(base * 1.05) : (len <= 8 ? Math.round(base * 0.93) : (len <= 10 ? Math.round(base * 0.82) : Math.round(base * 0.74)));
    var fontOf = function (s) { return "900 " + s + "px 'PingFang SC','Microsoft YaHei',sans-serif"; };
    ctx.font = fontOf(size);
    var w = ctx.measureText(text).width;
    if (w > maxW) {
      size = Math.max(40, Math.floor(size * maxW / w));
      ctx.font = fontOf(size);
      // v2.4.4 修复：缩字后必须重新量宽！旧代码沿用缩字前的 w，后面逐字填充按旧宽度铺开，而描边按新宽度居中 → 两遍错位重叠，4★/5★ 长句（12–20 字）必触发，看起来字叠在一起看不清
      w = ctx.measureText(text).width;
    }
    // 逐字宽度只量一次（混排英文/空格时也精确）：描边按整串居中，填充按同一组宽度排布，保证两遍完全重合
    var charW = [], totalW = 0;
    for (var ci = 0; ci < len; ci++) {
      var cw0 = ctx.measureText(chars[ci]).width;
      charW.push(cw0);
      totalW += cw0;
    }
    // v2.3 2 秒贴纸时间轴：0–0.12s 弹性砸入；0.12–0.55s 呼吸 ±1.5% + 逐字摇摆 ±2.2px；
    // 0.55–1.55s 停留（呼吸收窄到 ±0.8%、摇摆衰减到 0）；1.55–2.0s 上移 40px 淡出
    var scale = 1, alpha = 1, dy = 0, wobAmp = 0;
    var fadeDur = Math.min(0.45, life * 0.3);
    var fadeStart = Math.max(0.55, life - fadeDur);
    if (age < 0.12) {
      var p = Math.max(0, age / 0.12);
      var c1 = 1.70158, c3 = c1 + 1;
      var ease = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      scale = 1.55 - 0.55 * ease;
      alpha = Math.min(1, 0.25 + p * 1.6);
    } else if (age < 0.55) {
      scale = 1 + Math.sin((age - 0.12) * 12) * 0.015;
      wobAmp = 2.2;
    } else if (age < fadeStart) {
      var hp = (age - 0.55) / Math.max(0.01, fadeStart - 0.55);
      scale = 1 + Math.sin((age - 0.55) * 8) * 0.008 * (1 - hp * 0.35);
      wobAmp = 2.2 * Math.max(0, 1 - hp * 2.2);
    } else {
      var p2 = Math.min(1, (age - fadeStart) / Math.max(0.01, fadeDur));
      dy = -40 * p2;
      alpha = 1 - p2;
      wobAmp = 0;
    }
    var mainCol = st.success ? "#ffd45c" : "#ff6b6b";
    var glowCol = st.success ? "rgba(255,200,80,0.9)" : "rgba(255,90,90,0.85)";
    var gradStops = st.success ? ["#fff7d6", "#ffd45c", "#ffb347"] : ["#ffe0e0", "#ff7a7a", "#ff4040"];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(W / 2, (st.y || 560) + dy);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // 上方胶囊小标签
    if (st.label) {
      var lfont = "800 30px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.font = lfont;
      var lw = ctx.measureText(st.label).width;
      var pw = lw + 52, ph = 52, py = -(size * 0.5 + 86);
      ctx.fillStyle = "rgba(6,10,26,0.82)";
      roundRect(ctx, -pw / 2, py, pw, ph, 26); ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = mainCol;
      roundRect(ctx, -pw / 2, py, pw, ph, 26); ctx.stroke();
      ctx.fillStyle = mainCol;
      ctx.fillText(st.label, 0, py + ph / 2 + 1);
    }
    // 大号金句
    ctx.save();
    ctx.rotate(-0.055);
    ctx.scale(scale, scale);
    ctx.font = fontOf(size);
    ctx.textBaseline = "middle";
    ctx.shadowColor = glowCol;
    ctx.shadowBlur = 28;
    ctx.lineJoin = "round";
    // v2.4.4：外描边随字号收敛（长句缩到 47–78px 时 0.2×size 仍偏粗，会糊住笔画内白）
    ctx.lineWidth = Math.max(8, size * 0.18);
    ctx.strokeStyle = "rgba(6,9,24,0.92)";
    ctx.strokeText(text, 0, 0);
    var grad = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
    grad.addColorStop(0, gradStops[0]); grad.addColorStop(0.55, gradStops[1]); grad.addColorStop(1, gradStops[2]);
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(2.5, size * 0.04);
    ctx.strokeStyle = mainCol;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = grad;
    // 逐字绘制：加一点点错落摇摆，让文字更"跳"；起点按逐字实际宽度之和居中，与描边整串严格对齐
    var cx0 = -totalW / 2;
    for (var i = 0; i < len; i++) {
      var ch = chars[i];
      var cw = charW[i];
      var wobble = Math.sin((this.time * 9 + i * 0.9)) * wobAmp;
      ctx.fillText(ch, cx0 + cw / 2, wobble);
      cx0 += cw;
    }
    ctx.restore();
    // 首通追加句
    if (st.sub) {
      ctx.font = "800 38px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.lineWidth = 8; ctx.strokeStyle = "rgba(6,9,24,0.9)";
      var sy = size * 0.55 + 70;
      ctx.strokeText(st.sub, 0, sy);
      ctx.fillStyle = "#ffe9a8";
      ctx.fillText(st.sub, 0, sy);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.textBaseline = "alphabetic";
  };

  // ---------- 覆盖层（倒计时；船坞、矿区、结算为 DOM 界面） ----------
  Renderer.prototype._drawOverlay = function (game) {
    var ctx = this.ctx;
    if (game.phase !== "COUNTDOWN") return;
    ctx.fillStyle = "rgba(3,6,16,0.35)";
    ctx.fillRect(0, 0, W, H);
    var n = Math.max(1, Math.ceil(game.countdownRemaining));
    drawTextShadow(ctx, String(n), W / 2, 760, "900 240px 'PingFang SC','Microsoft YaHei',sans-serif", C.gold);
    ctx.textAlign = "center";
    ctx.fillStyle = C.ink;
    ctx.font = "700 44px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("准备着陆 · 目标：绿色着陆区", W / 2, 880);
    var zone = game.zone() || {};
    var gNow = (game.physics && game.physics.params && game.physics.params.gravity != null) ? game.physics.params.gravity : (zone.gravity || 130);
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 28px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("← → 平移飞船 · ↑ / 空格 主推进（手机：左下左移/右移 + 右下推）", W / 2, 950);
    ctx.fillText("矿区：" + (zone.name || "") + " · 重力 " + Math.round(gNow) + " px/s² · 陨石 Lv." + ((game.progress && game.progress.shipTier) ? game.progress.shipTier() : 1) + " 档", W / 2, 1000);
    ctx.fillStyle = "rgba(255,150,130,0.9)";
    ctx.font = "700 28px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("注意头顶陨石：盯紧红色预警箭头，左右平移躲避！", W / 2, 1050);
  };

  function drawTextShadow(ctx, text, x, y, font, color) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillText(text, x + 6, y + 8);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.textBaseline = "alphabetic";
  }

  // ---------- 主入口 ----------
  Renderer.prototype.draw = function (game, dt) {
    var ctx = this.ctx;
    var realDt = Math.min(0.05, dt || 0.016);
    this.time += realDt;
    this._terrain = game.terrain;

    // v2.3 慢动作（真实时间计时，不影响物理与 resultDelay）：
    // 成功：0.2s 内特效时间 ×0.05 顿帧 → 末端回弹 1.3；失败：320ms = 60ms 定格（0 倍）→ 40ms 回弹 1.25 → 线性回 1.0
    var fb = this._fb();
    var fxDt = realDt;
    if (this.slowmoLeft > 0 && !this.reducedMotion) {
      var total = this.slowmoTotal || ((fb.slowmoMs != null ? fb.slowmoMs : 200) / 1000);
      var elapsed = total - this.slowmoLeft;
      this.slowmoLeft = Math.max(0, this.slowmoLeft - realDt);
      if (this.slowmoLeft <= 0) { this.fxTimeScale = 1; }
      else if (this.slowmoMode === "fail") {
        var fr = this.slowmoFreeze || 0.06, scF = this.slowmoScale, rbF = this.slowmoRebound, riseMs = 0.04;
        if (elapsed < fr) this.fxTimeScale = 0;
        else if (elapsed < fr + riseMs) this.fxTimeScale = scF + (rbF - scF) * ((elapsed - fr) / riseMs);
        else {
          var fallStart = fr + riseMs, span = Math.max(0.01, total - fallStart);
          var k2 = Math.min(1, (elapsed - fallStart) / span);
          this.fxTimeScale = rbF + (1 - rbF) * k2;
        }
      } else {
        var scS = this.slowmoScale != null ? this.slowmoScale : 0.05;
        var rbS = this.slowmoRebound != null ? this.slowmoRebound : 1.3;
        var holdEnd = total * 0.6;
        if (elapsed < holdEnd) this.fxTimeScale = scS;
        else this.fxTimeScale = scS + (rbS - scS) * Math.min(1, (elapsed - holdEnd) / Math.max(0.01, total - holdEnd));
      }
      if (this.slowmoLeft <= 0) this.fxTimeScale = 1;
      fxDt = realDt * this.fxTimeScale;
    } else {
      this.slowmoLeft = 0;
      this.fxTimeScale = 1;
    }
    dt = fxDt;

    // 更新粒子 / 环 / 文本 / 消息 / v2.3 失败特效
    var i;
    for (i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) { this.particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.vx *= (1 - Math.min(0.95, p.drag * dt * 2));
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life += dt;
      if (this.rings[i].life >= this.rings[i].maxLife) this.rings.splice(i, 1);
    }
    for (i = this.texts.length - 1; i >= 0; i--) {
      var tx = this.texts[i];
      tx.life -= dt; tx.y -= 36 * dt;
      if (tx.life <= 0) this.texts.splice(i, 1);
    }
    for (i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
    }
    for (i = this.fireballs.length - 1; i >= 0; i--) {
      this.fireballs[i].life += dt;
      if (this.fireballs[i].life >= this.fireballs[i].maxLife) this.fireballs.splice(i, 1);
    }
    for (i = this.cracks.length - 1; i >= 0; i--) {
      this.cracks[i].life += dt;
      if (this.cracks[i].life >= this.cracks[i].maxLife) this.cracks.splice(i, 1);
    }
    for (i = this.scorches.length - 1; i >= 0; i--) {
      this.scorches[i].life += dt;
      if (this.scorches[i].life >= this.scorches[i].maxLife) this.scorches.splice(i, 1);
    }
    for (i = this.wreckFalls.length - 1; i >= 0; i--) {
      var wf = this.wreckFalls[i];
      wf.delay -= realDt;
      if (wf.delay <= 0) {
        // 陨石命中后残骸约 0.6s 落地：二次尘爆（6 团尘 + 小尘环）+ 焦痕
        var wgy = wf.groundY != null ? wf.groundY : wf.y;
        if (!this.reducedMotion) this.scorches.push({ x: wf.x, y: wgy, life: 0, maxLife: 2.5, r: 64 });
        this.ring(wf.x, wgy, { color: "rgba(220,200,170,0.85)", r0: 10, r1: 190, life: 0.55, width: 6 });
        for (var wj = 0; wj < 6; wj++) {
          this.spawn(wf.x + (Math.random() - 0.5) * 90, wgy - 6, { color: "#8a867c", shape: "smoke", speed: 110, life: 1.0, gravity: -40, size: 22, drag: 1.6, angle: -Math.PI / 2 + (Math.random() - 0.5) * 1.8 });
        }
        this.wreckFalls.splice(i, 1);
      }
    }
    if (this.giftBanner) {
      this.giftBanner.life += realDt;
      if (this.giftBanner.life >= this.giftBanner.maxLife) this.giftBanner = null;
    }
    if (this.resultDelay > 0) this.resultDelay = Math.max(0, this.resultDelay - realDt);
    if (this.sticker) {
      this.sticker.age += realDt;
      if (this.sticker.age >= this.sticker.life) this.sticker = null;
    }
    for (i = this.feed.length - 1; i >= 0; i--) {
      this.feed[i].life -= realDt;
      if (this.feed[i].life <= 0) this.feed.splice(i, 1);
    }
    // 白 → 橙红双帧闪
    if (this.flashSwitch) {
      this.flashSwitch.left -= realDt;
      if (this.flashSwitch.left <= 0) {
        this.flashColor = this.flashSwitch.color;
        this.flashSwitch = null;
      }
    }
    this.flash = Math.max(0, this.flash - dt * (this.flashDecay || 1.8));
    // 余震：0.30s 后 0.25s 的 0.5 强度
    if (this.aftershock) {
      this.aftershock.delay -= realDt;
      if (this.aftershock.delay <= 0) {
        this.shake = Math.max(this.shake, this.aftershock.strength);
        this.shakeDecay = this.aftershock.strength / Math.max(0.05, this.aftershock.dur);
        this.aftershock = null;
      }
    }
    this.shake = Math.max(0, this.shake - dt * (this.shakeDecay || 1.6));
    if (this.vignette) {
      this.vignette.life += realDt;
      if (this.vignette.life >= this.vignette.maxLife) this.vignette = null;
    }

    // 推进粒子
    if (game.phase === "FLYING") {
      var f = game.physics.flags, sp = game.physics;
      var shipTier = (game.progress && game.progress.shipTier) ? game.progress.shipTier() : 1;
      if (f.thrusting || f.burst) {
        this.thrustAcc += dt;
        while (this.thrustAcc > 0.03) {
          this.thrustAcc -= 0.03;
          var thCols = (shipTier === 1 || shipTier >= 6) ? ["#bfefff", "#5fd0ff", "#ffffff"] : ["#ffd15c", "#ff8a3a"];
          // v2.4.5：喷口/侧推/稳姿粒子跟随 2× 飞船的新位置（喷口底 p.y+40、侧推口 p.x±68 / p.y-36、稳姿环半径 144）
          this.spawn(sp.x + (Math.random() - 0.5) * 56, sp.y + 40, { color: thCols[Math.floor(Math.random() * thCols.length)], speed: 170, life: 0.5, gravity: 60, angle: Math.PI / 2 + (Math.random() - 0.5) * 0.7, size: 8 });
        }
        if (f.thrusting) {
          var gy = game.terrain.groundY(sp.x);
          if (gy - sp.y < 300 && Math.random() < 0.5) {
            this.spawn(sp.x + (Math.random() - 0.5) * 180, gy - 4, { color: "#c9c6bd", speed: 130, life: 0.7, gravity: -10, angle: Math.PI + (Math.random() - 0.5) * 1.4, size: 8 });
          }
        }
      } else this.thrustAcc = 0;
      if (f.strafeLeft || f.strafeRight) {
        var side = f.strafeLeft ? 1 : -1;
        this.spawn(sp.x + side * 68, sp.y - 36, { color: "#bfe6ff", speed: 120, life: 0.35, gravity: 0, angle: side > 0 ? 0 : Math.PI, size: 7 });
      }
      if (f.autoSteady) {
        this.steadyAcc += dt;
        while (this.steadyAcc > 0.08) {
          this.steadyAcc -= 0.08;
          var ang = Math.random() * Math.PI * 2;
          this.spawn(sp.x + Math.cos(ang) * 144, sp.y + Math.sin(ang) * 144, { color: "#7fd3ff", speed: 30, life: 0.6, gravity: -20, angle: ang + Math.PI, size: 6 });
        }
      } else this.steadyAcc = 0;
      // v2.3 陨石拖尾粒子（橙红）
      if (game.meteorField) {
        var mlist = game.meteorField.list();
        for (var mi = 0; mi < mlist.length; mi++) {
          var mm = mlist[mi];
          if (Math.random() < 0.75) {
            this.spawn(mm.x - mm.vx * 0.03 + (Math.random() - 0.5) * mm.r, mm.y - mm.vy * 0.03 + (Math.random() - 0.5) * mm.r, { color: Math.random() < 0.5 ? "#ffb347" : "#ff6a1a", shape: "ember", speed: 40, life: 0.55, gravity: -30, size: 5, drag: 1.4 });
          }
        }
      }
    }

    ctx.save();
    if (this.shake > 0) {
      var shX = (Math.random() - 0.5) * 22 * this.shake, shY = (Math.random() - 0.5) * 22 * this.shake;
      if (this.shakeRotActive) {
        ctx.translate(W / 2 + shX, H / 2 + shY);
        var fxr = this._failFx();
        ctx.rotate((Math.random() - 0.5) * 0.042 * (fxr.rotShake || 0.6) * Math.min(1, this.shake));
        ctx.translate(-W / 2, -H / 2);
      } else {
        ctx.translate(shX, shY);
      }
    }
    this._drawBackground(game);
    this._drawTerrain(game);
    this._drawScorches();
    this._drawMeteors(game);
    this._drawBeams();
    this._drawShip(game);
    this._drawFx();
    this._drawFireballs();
    ctx.restore();

    this._drawVignette();
    this._drawCracks();
    if (this.flash > 0) {
      ctx.fillStyle = "rgba(" + (this.flashColor || "255,220,180") + "," + Math.min(1, this.flash).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    this._drawDanger(game);
    this._drawHud(game);
    this._drawSticker();
    this._drawOverlay(game);
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Renderer = Renderer;
})(typeof window !== "undefined" ? window : globalThis);