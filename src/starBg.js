// 登陆月球 v2.4.9 · 动态太空背景「深空星海」（主题：deep-starfield）
// 纯 Canvas 2D 程序化渲染，不依赖任何视频 / 网络图片：紫青双色星云 + 斜穿天际的银河带 + 三层带拖尾的视差星流 + 周期流星
// + 缓缓旋转的螺旋星系 + 悬浮的环状行星 + 周期横穿天空的彗星 + 近景星尘拖痕。
// 性能：静态底图（深空渐变 / 星云 / 银河 / 暗尘 / 烘焙微星 / 暗角）只烘焙一次；动态层统一 0.5 倍内部合成（540×760）+ 12fps 整帧缓存；
// 星系 / 行星 / 彗星 / 亮星 / 星云团全部预渲染为离屏精灵，合成时只有贴图与 fillRect，无逐像素循环、无逐帧大范围径向渐变。
(function (root) {
  "use strict";

  var TAU = Math.PI * 2;
  var THEME = "deep-starfield";
  var CANVAS_W = 1080, CANVAS_H = 1920;
  var SKY_H = 1520; // 星空 / 星云 / 星系的有效高度（更下方由月面地形覆盖）

  // 背景内部合成缩放 0.5（540×760 合成画布，坐标仍用 1080×1520 逻辑坐标）；整帧缓存 12fps
  var BG_SCALE = 0.5;
  var COMPOSE_FPS = 12;

  // 深空星海参数
  var FIELD = {
    seed: 20261222,
    // 螺旋星系：右下远景（避开右上「本局目标」HUD 面板与银河带），缓慢自转（0.05 rad/s ≈ 126s 一圈），tilt 为视倾角、squash 为压扁比例
    galaxy: { x: 806, y: 966, size: 400, tilt: -0.42, squash: 0.58, spin: 0.05 },
    // 环状行星：左上远景，轻微悬浮（x 摆动 + y 上下浮动 + 缓慢摇摆）
    planet: { x: 178, y: 368, size: 224, r: 56, bob: 7, period: 11 },
    // 彗星：每 96s 一趟，46s 从左下向右上横穿天空，中间略呈弧线
    comet: { cycle: 96, dur: 46, x0: -200, y0: 1130, x1: 1290, y1: 400, w: 560, h: 168, arc: 46 }
  };

  // 星云柔光团配色（0 品红紫 / 1 青蓝 / 2 琥珀 / 3 靛紫 / 4 玫瑰 / 5 青绿 / 6 淡紫白）
  var BLOB_PALETTE = [
    [150, 52, 178],
    [36, 142, 196],
    [224, 138, 62],
    [108, 76, 228],
    [255, 122, 170],
    [64, 208, 206],
    [236, 214, 255]
  ];

  // 动态漂移星云（3 团）：叠加在静态底图上，缓慢漂移 + 呼吸
  var NEBULA_DRIFT = [
    { pi: 0, x: 250, y: 330, w: 560, ax: 22, ay: 12, sx: 0.021, sy: 0.017, a0: 0.08, a1: 0.17, ph: 0.0 },
    { pi: 1, x: 770, y: 650, w: 520, ax: 18, ay: 14, sx: 0.018, sy: 0.023, a0: 0.06, a1: 0.14, ph: 1.7 },
    { pi: 2, x: 170, y: 910, w: 380, ax: 12, ay: 10, sx: 0.024, sy: 0.019, a0: 0.04, a1: 0.09, ph: 3.1 }
  ];

  // 三层视差星流：向左下方漂移（星际巡航感），越近越快、越亮、拖尾越长
  var STAR_LAYERS = [
    { name: "far", count: 250, rMin: 0.5, rMax: 0.95, vx: 11, vy: 2.2, streak: 0, twMin: 0.5, twMax: 1.6, alphaMin: 0.30, alphaMax: 0.80 },
    { name: "mid", count: 96, rMin: 1.0, rMax: 1.7, vx: 28, vy: 5.4, streak: 0.16, twMin: 0.7, twMax: 2.0, alphaMin: 0.46, alphaMax: 0.92 },
    { name: "near", count: 38, rMin: 1.6, rMax: 2.45, vx: 62, vy: 11.5, streak: 0.26, twMin: 0.9, twMax: 2.2, alphaMin: 0.62, alphaMax: 1.0, bright: true }
  ];

  var STAR_COLORS = [
    { css: "#e6efff", rgb: [230, 239, 255] },
    { css: "#ffffff", rgb: [255, 255, 255] },
    { css: "#ffe2ad", rgb: [255, 226, 173] },
    { css: "#a6dbff", rgb: [166, 219, 255] },
    { css: "#ffc4ee", rgb: [255, 196, 238] },
    { css: "#c8b6ff", rgb: [200, 182, 255] }
  ];

  // 流星色系：0 冰蓝 / 1 玫紫 / 2 暖金（[尾色, 晕色]）
  var SHOOT_TONES = [
    ["170,215,255", "196,232,255"],
    ["255,170,230", "255,208,242"],
    ["255,220,160", "255,240,204"]
  ];

  // ---------- 小工具 ----------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mod(v, m) { return ((v % m) + m) % m; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smooth(e0, e1, x) { var k = clamp((x - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); }

  function mulberry32(seed) {
    if (root.Lunar && typeof root.Lunar.mulberry32 === "function") return root.Lunar.mulberry32(seed);
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    if (!root.document || typeof root.document.createElement !== "function") return null;
    try {
      var c = root.document.createElement("canvas");
      c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
      return c;
    } catch (e) { return null; }
  }

  function gauss(rnd) {
    var u = Math.max(1e-6, rnd()), v = Math.max(1e-6, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  // 柔光圆团精灵（128×128，中心亮边缘透明）
  function makeSoftBlob(rgb) {
    var size = 128, c = makeCanvas(size, size);
    if (!c) return null;
    var g = c.getContext("2d"), m = size / 2;
    var rg = g.createRadialGradient(m, m, 0, m, m, m);
    rg.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.62)");
    rg.addColorStop(0.42, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.22)");
    rg.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
    g.fillStyle = rg; g.fillRect(0, 0, size, size);
    return c;
  }

  // ---------- 纯函数（可无头测试） ----------
  // 银河带中心线：从左下 (x=0 → y≈1256) 斜向上穿过画面到右上 (x=1080 → y≈378)
  function bandY(x) {
    return 1215 - 0.70 * x + 85 * Math.sin((x / CANVAS_W) * Math.PI * 1.25 + 0.5);
  }

  // 螺旋星系自转角（弧度，单调递增后回绕到 [0, 2π)）
  function galaxyAngleAt(t) {
    return mod((t || 0) * FIELD.galaxy.spin, TAU);
  }

  // 环状行星位置（缓慢悬浮）
  function planetAt(t) {
    t = t || 0;
    var P = FIELD.planet;
    return {
      x: P.x + Math.sin(t * 0.07) * 8,
      y: P.y + Math.sin((t / P.period) * TAU) * P.bob,
      rot: Math.sin(t * 0.05) * 0.045
    };
  }

  // 彗星位置：p∈[0,1] 为本次横穿进度，visible=false 表示本周期已飞过
  function cometAt(t) {
    var K = FIELD.comet, lt = mod(t || 0, K.cycle);
    if (lt > K.dur) return { visible: false, p: 1, x: K.x1, y: K.y1, fade: 0, angle: Math.atan2(K.y1 - K.y0, K.x1 - K.x0) };
    var p = lt / K.dur;
    return {
      visible: true, p: p,
      x: lerp(K.x0, K.x1, p),
      y: lerp(K.y0, K.y1, p) + Math.sin(p * Math.PI) * K.arc,
      fade: smooth(0, 0.10, p) * (1 - smooth(0.82, 1, p)),
      angle: Math.atan2(K.y1 - K.y0, K.x1 - K.x0)
    };
  }

  // ---------- 构造函数 ----------
  function StarBg(opts) {
    opts = opts || {};
    this.width = opts.width || CANVAS_W;
    this.height = opts.height || CANVAS_H;
    this.scale = (opts.scale > 0.2 && opts.scale <= 1) ? opts.scale : BG_SCALE;
    this.seed = opts.seed || FIELD.seed;
    this.theme = THEME;
    this._ready = false;
    this._failed = false;
    this._compFrames = 0;
    this._frameLastT = null;
    this._drawCount = 0;
    this._lastT = 0;
    this._base = null;
    this._frame = null;
    this._frameCtx = null;
    this._blobSprites = null;   // 烘焙底图用柔光团（7 色）
    this._nebSprites = null;    // 动态漂移星云团（按 NEBULA_DRIFT 取色）
    this._darkBlob = null;
    this._starSprites = null;
    this._galaxySprite = null;
    this._planetSprite = null;
    this._cometSprite = null;
    // 星空 / 流星 / 星尘数据（纯数据，无 DOM 也可构造）
    var rnd = mulberry32(this.seed);
    this.starLayers = [];
    for (var li = 0; li < STAR_LAYERS.length; li++) {
      var def = STAR_LAYERS[li], arr = [];
      for (var i = 0; i < def.count; i++) {
        arr.push({
          x: rnd() * CANVAS_W, y: rnd() * SKY_H,
          r: def.rMin + rnd() * (def.rMax - def.rMin),
          phase: rnd() * TAU, tw: def.twMin + rnd() * (def.twMax - def.twMin),
          alpha: def.alphaMin + rnd() * (def.alphaMax - def.alphaMin),
          color: Math.floor(rnd() * STAR_COLORS.length),
          sprite: def.bright ? 24 + rnd() * 18 : 0
        });
      }
      this.starLayers.push({ name: def.name, vx: def.vx, vy: def.vy, streak: def.streak, stars: arr });
    }
    this.shooting = this._buildShooting(rnd);
    this.dust = [];
    for (var d = 0; d < 22; d++) {
      this.dust.push({
        x: rnd() * CANVAS_W, y: rnd() * SKY_H,
        len: 12 + rnd() * 26, r: 0.8 + rnd() * 1.4,
        vx: 90 + rnd() * 130, vy: 15 + rnd() * 26,
        phase: rnd() * TAU, tw: 0.6 + rnd() * 1.6, a: 0.14 + rnd() * 0.26
      });
    }
    try { this._ensure(); } catch (e) { this._failed = true; this._ready = false; }
  }

  StarBg.THEME = THEME;
  StarBg.field = FIELD;
  StarBg.starLayers = STAR_LAYERS;
  StarBg.skyH = SKY_H;
  StarBg.width = CANVAS_W;
  StarBg.height = CANVAS_H;
  StarBg.BG_SCALE = BG_SCALE;
  StarBg.COMPOSE_FPS = COMPOSE_FPS;
  StarBg.bandY = bandY;
  StarBg.galaxyAngleAt = galaxyAngleAt;
  StarBg.planetAt = planetAt;
  StarBg.cometAt = cometAt;
  StarBg.mulberry32 = mulberry32;

  StarBg.prototype._buildShooting = function (rnd) {
    // 流星雨：约每 2.1~4.6s 一颗（30 颗 / 周期 ~100s），72% 从右上向左下、28% 从左上向右下
    var list = [], t = 1.6;
    for (var i = 0; i < 30; i++) {
      var leftward = rnd() < 0.72;
      var ang = leftward ? (2.48 + rnd() * 0.30) : (0.32 + rnd() * 0.30);
      var sx = leftward ? (300 + rnd() * 720) : (60 + rnd() * 520);
      var sy = 60 + rnd() * 520;
      list.push({
        start: t, x: sx, y: sy, angle: ang,
        dist: 380 + rnd() * 340,
        life: 0.55 + rnd() * 0.40,
        width: 1.9 + rnd() * 1.7,
        tone: Math.floor(rnd() * SHOOT_TONES.length)
      });
      t += 2.1 + rnd() * 2.5;
    }
    list.cycle = Math.ceil(t + 1);
    return list;
  };

  // ---------- 纹理生成（首次使用一次） ----------
  StarBg.prototype._ensure = function () {
    if (this._ready || this._failed) return;
    var sc = this.scale || BG_SCALE;
    var bw = Math.round(this.width * sc), bh = Math.round(SKY_H * sc);
    var base = makeCanvas(bw, bh), frame = makeCanvas(bw, bh);
    var gal = makeCanvas(FIELD.galaxy.size * sc, FIELD.galaxy.size * sc);
    var pl = makeCanvas(FIELD.planet.size * sc, FIELD.planet.size * sc);
    var cm = makeCanvas(FIELD.comet.w * sc, FIELD.comet.h * sc);
    if (!base || !frame || !gal || !pl || !cm) { this._failed = true; return; }
    this._base = base; this._frame = frame; this._frameCtx = frame.getContext("2d");
    this._galaxySprite = gal; this._planetSprite = pl; this._cometSprite = cm;
    this._buildSprites();
    var bc = base.getContext("2d"); if (bc) bc.setTransform(sc, 0, 0, sc, 0, 0);
    this._buildBase(bc);
    this._buildGalaxy(gal.getContext("2d"), sc);
    this._buildPlanet(pl.getContext("2d"), sc);
    this._buildComet(cm.getContext("2d"), sc);
    this._ready = true;
  };

  StarBg.prototype._makeStarSprite = function (rgb) {
    var size = 96, c = makeCanvas(size, size), g = c.getContext("2d"), m = size / 2;
    var r = rgb[0] + "," + rgb[1] + "," + rgb[2];
    var rg = g.createRadialGradient(m, m, 0, m, m, m);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.08, "rgba(" + r + ",0.95)");
    rg.addColorStop(0.24, "rgba(" + r + ",0.35)");
    rg.addColorStop(0.55, "rgba(" + r + ",0.08)");
    rg.addColorStop(1, "rgba(" + r + ",0)");
    g.fillStyle = rg; g.fillRect(0, 0, size, size);
    // 十字星芒（横向 / 纵向 / 短斜向）
    g.globalCompositeOperation = "lighter";
    function ray(angle, len, thick, alpha) {
      g.save(); g.translate(m, m); g.rotate(angle);
      var lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, "rgba(" + r + ",0)");
      lg.addColorStop(0.5, "rgba(255,255,255," + alpha + ")");
      lg.addColorStop(1, "rgba(" + r + ",0)");
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -thick); g.lineTo(len, 0); g.lineTo(0, thick); g.closePath(); g.fill();
      g.restore();
    }
    ray(0, m * 0.95, 1.7, 0.85);
    ray(Math.PI / 2, m * 0.95, 1.7, 0.85);
    ray(Math.PI / 4, m * 0.42, 1.0, 0.5);
    ray(-Math.PI / 4, m * 0.42, 1.0, 0.5);
    return c;
  };

  StarBg.prototype._buildSprites = function () {
    this._blobSprites = BLOB_PALETTE.map(function (rgb) { return makeSoftBlob(rgb); });
    this._nebSprites = NEBULA_DRIFT.map(function (b) { return makeSoftBlob(BLOB_PALETTE[b.pi]); });
    this._darkBlob = makeSoftBlob([3, 4, 14]);
    this._starSprites = STAR_COLORS.map(function (c) { return this._makeStarSprite(c.rgb); }, this);
  };

  // 静态底图（1080×1520 逻辑 → 540×760 画布，不透明，一次烘焙）：
  // 深空渐变 + 紫青双色星云 + 银河带（柔光 + 暗尘裂隙 + 密集带星 + 全天空微星 + 远星系暗斑）+ 顶部底部与四角压暗
  StarBg.prototype._buildBase = function (g) {
    if (!g) return;
    var W = this.width, H = SKY_H, F = FIELD;
    var rnd = mulberry32(this.seed ^ 0x51ed270b);
    // 0) 深空底色（顶部近黑深蓝 → 中部靛紫 → 底部略暖的深紫黑）
    var base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, "#02030b");
    base.addColorStop(0.42, "#070819");
    base.addColorStop(0.76, "#0c0b23");
    base.addColorStop(1, "#05060f");
    g.fillStyle = base; g.fillRect(0, 0, W, H);

    // 1) 大块星云（additive 柔光团）：左上品红紫主团 / 右中青蓝主团 / 左下琥珀小团 / 少量紫与玫瑰过渡
    g.globalCompositeOperation = "lighter";
    var clouds = [
      [300, 320, 470, 0, 0.25], [470, 430, 330, 4, 0.16], [150, 480, 300, 4, 0.14], [560, 240, 300, 3, 0.17], [90, 180, 260, 3, 0.11],
      [820, 620, 420, 1, 0.25], [940, 720, 320, 5, 0.18], [700, 780, 280, 3, 0.12], [980, 500, 260, 1, 0.12], [770, 560, 250, 5, 0.13],
      [190, 1010, 260, 2, 0.11], [340, 1120, 200, 4, 0.07], [920, 140, 300, 3, 0.12]
    ];
    for (var c = 0; c < clouds.length; c++) {
      var cl = clouds[c], sp = this._blobSprites[cl[3]];
      if (!sp) continue;
      g.globalAlpha = cl[4];
      g.drawImage(sp, cl[0] - cl[2], cl[1] - cl[2], cl[2] * 2, cl[2] * 2);
    }

    // 2) 银河带柔光（沿 bandY 的一串柔光团，冷色为主、中段偏暖）
    for (var i = 0; i < 66; i++) {
      var x = -60 + (i / 65) * (W + 120) + (rnd() - 0.5) * 26;
      var y = bandY(x) + gauss(rnd) * 24;
      var rr = 95 + rnd() * 120;
      var pick = rnd();
      var ci = pick < 0.34 ? 2 : (pick < 0.60 ? 4 : (pick < 0.80 ? 0 : (pick < 0.92 ? 1 : 3)));
      var spb = this._blobSprites[ci];
      if (!spb) continue;
      g.globalAlpha = 0.045 + rnd() * 0.070;
      g.drawImage(spb, x - rr, y - rr, rr * 2, rr * 2);
    }
    // 银河核心亮段（中左偏暖）
    var corePts = [[250, bandY(250), 210, 2, 0.12], [520, bandY(520), 160, 2, 0.10], [40, bandY(40), 200, 4, 0.10]];
    for (var k = 0; k < corePts.length; k++) {
      var cp = corePts[k], csp = this._blobSprites[cp[3]];
      if (!csp) continue;
      g.globalAlpha = cp[4];
      g.drawImage(csp, cp[0] - cp[2], cp[1] - cp[2], cp[2] * 2, cp[2] * 2);
    }

    // 3) 暗尘带（source-over 压暗，制造银河暗纹 / 星云层次）
    g.globalCompositeOperation = "source-over";
    for (var d = 0; d < 88; d++) {
      var dx = rnd() * (W + 100) - 50;
      var dy = bandY(dx) + gauss(rnd) * 38 + 14;
      var dr = 20 + rnd() * 62;
      g.globalAlpha = 0.10 + rnd() * 0.15;
      g.drawImage(this._darkBlob, dx - dr, dy - dr, dr * 2, dr * 2);
    }

    // 4) 银河带内密集带星（additive 细点）
    g.globalCompositeOperation = "lighter";
    var bandCss = ["#e6efff", "#ffffff", "#ffe2ad", "#a6dbff", "#ffc4ee", "#c8b6ff"];
    for (var s = 0; s < 3400; s++) {
      var sx = rnd() * W;
      var sigma = 82 + 70 * Math.abs(Math.sin(sx * 0.004 + 0.8));
      var sy = bandY(sx) + gauss(rnd) * sigma * 0.70;
      if (sy < -10 || sy > H + 10) continue;
      var sr = 0.40 + Math.pow(rnd(), 2.6) * 0.85;
      var pickC = rnd();
      var css = pickC < 0.36 ? bandCss[0] : (pickC < 0.62 ? bandCss[1] : (pickC < 0.78 ? bandCss[2] : (pickC < 0.90 ? bandCss[3] : bandCss[4])));
      g.globalAlpha = 0.22 + rnd() * 0.60;
      g.fillStyle = css;
      g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    }
    // 银河带内的柔光星团（大一点的发光团，让密集带星不显得是硬点）
    for (var gc0 = 0; gc0 < 120; gc0++) {
      var qx = rnd() * W, qy = bandY(qx) + gauss(rnd) * 66;
      var qr = 5 + rnd() * 11;
      var qsp = this._blobSprites[rnd() < 0.5 ? 6 : (rnd() < 0.5 ? 2 : 4)];
      if (!qsp) continue;
      g.globalAlpha = 0.16 + rnd() * 0.24;
      g.drawImage(qsp, qx - qr, qy - qr, qr * 2, qr * 2);
    }
    // 5) 全天空微星（稀疏底星，让星云区之间也有层次）
    for (var m = 0; m < 1600; m++) {
      var mx = rnd() * W, my = rnd() * H, mr = 0.35 + Math.pow(rnd(), 2) * 0.75;
      g.globalAlpha = 0.16 + rnd() * 0.40;
      g.fillStyle = rnd() < 0.5 ? "#dbe7ff" : (rnd() < 0.6 ? "#ffffff" : "#ffe9c0");
      g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
    // 6) 远处小星系暗斑（几团倾斜的淡紫白椭圆光斑）
    for (var sm = 0; sm < 4; sm++) {
      var gx = 90 + rnd() * (W - 180), gy = 90 + rnd() * 760, gr = 16 + rnd() * 15;
      g.save(); g.translate(gx, gy); g.rotate(rnd() * Math.PI); g.scale(1, 0.36 + rnd() * 0.22);
      g.globalAlpha = 0.16 + rnd() * 0.10;
      g.drawImage(this._blobSprites[6], -gr, -gr, gr * 2, gr * 2);
      g.restore();
    }

    // 7) 暗角 + 顶部 / 底部压暗（保证 HUD 白字与倒计时在亮星云上也清晰）
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    var vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, "rgba(2,3,10,0.60)"); vg.addColorStop(0.15, "rgba(2,3,10,0)");
    vg.addColorStop(0.80, "rgba(2,3,10,0)"); vg.addColorStop(1, "rgba(2,3,10,0.66)");
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(W / 2, H * 0.48, 260, W / 2, H * 0.48, 980);
    rg.addColorStop(0, "rgba(0,0,0,0)"); rg.addColorStop(0.70, "rgba(0,0,0,0)"); rg.addColorStop(1, "rgba(0,0,0,0.52)");
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
  };

  // 螺旋星系精灵（正面双臂旋涡，绘制时再按 tilt/squash 压扁倾斜并旋转）
  StarBg.prototype._buildGalaxy = function (gc, sc) {
    if (!gc) return;
    var G = FIELD.galaxy, S = G.size, C = S / 2;
    var rnd = mulberry32(this.seed ^ 0x2f1b3c4d);
    gc.setTransform(sc, 0, 0, sc, 0, 0);
    gc.clearRect(0, 0, S, S);
    gc.save();
    gc.translate(C, C);
    gc.globalCompositeOperation = "lighter";
    // 1) 星系晕（暖白核心 → 紫蓝外晕）
    var halo = gc.createRadialGradient(0, 0, 0, 0, 0, C * 0.95);
    halo.addColorStop(0, "rgba(255,236,205,0.30)");
    halo.addColorStop(0.30, "rgba(168,138,255,0.15)");
    halo.addColorStop(0.62, "rgba(90,96,210,0.06)");
    halo.addColorStop(1, "rgba(70,80,190,0)");
    gc.fillStyle = halo; gc.beginPath(); gc.arc(0, 0, C * 0.95, 0, TAU); gc.fill();
    // 2) 两条旋臂（对数旋线粒子：越靠外越蓝，夹少量玫紫 HII 区与暖色星团）
    var armColors = ["rgb(208,224,255)", "rgb(255,255,255)", "rgb(170,198,255)", "rgb(255,170,222)", "rgb(255,224,170)", "rgb(150,158,255)"];
    var Rmax = C - 10;
    for (var arm = 0; arm < 2; arm++) {
      var a0 = arm * Math.PI;
      for (var i = 0; i < 1500; i++) {
        var u = rnd();
        var rr = 9 + 152 * Math.pow(u, 0.88);
        var th = a0 + u * 3.5 * Math.PI + gauss(rnd) * 0.16;
        var sp = gauss(rnd) * (4 + 9 * u);
        var px = Math.cos(th) * (rr + sp), py = Math.sin(th) * (rr + sp);
        if (px * px + py * py > Rmax * Rmax) continue;
        var sz = (0.55 + Math.pow(rnd(), 3) * 1.7) * (1.05 - 0.35 * u);
        var ci;
        var q = rnd();
        if (q < 0.36) ci = 0; else if (q < 0.58) ci = 1; else if (q < 0.78) ci = 2;
        else if (q < 0.87) ci = 3; else if (q < 0.95) ci = 4; else ci = 5;
        gc.globalAlpha = (0.22 + rnd() * 0.68) * (1 - 0.32 * u);
        gc.fillStyle = armColors[ci];
        gc.fillRect(px - sz, py - sz, sz * 2, sz * 2);
      }
    }
    // 3) 核球星群（暖白密集）
    for (var b = 0; b < 340; b++) {
      var br = Math.abs(gauss(rnd)) * 24;
      var ba = rnd() * TAU;
      var bx = Math.cos(ba) * br, by = Math.sin(ba) * br * 0.82;
      var bs = 0.7 + rnd() * 1.3;
      gc.globalAlpha = 0.35 + rnd() * 0.55;
      gc.fillStyle = rnd() < 0.55 ? "#fff3d6" : (rnd() < 0.5 ? "#ffffff" : "#ffd9a6");
      gc.fillRect(bx - bs, by - bs, bs * 2, bs * 2);
    }
    // 4) 核心亮核
    var cg = gc.createRadialGradient(0, 0, 0, 0, 0, 56);
    cg.addColorStop(0, "rgba(255,250,235,0.95)");
    cg.addColorStop(0.28, "rgba(255,224,170,0.62)");
    cg.addColorStop(0.62, "rgba(255,190,120,0.16)");
    cg.addColorStop(1, "rgba(255,180,110,0)");
    gc.globalAlpha = 1; gc.fillStyle = cg; gc.beginPath(); gc.arc(0, 0, 56, 0, TAU); gc.fill();
    gc.restore();
  };

  // 环状行星精灵（琥珀色气态行星 + 倾斜光环：后半环 → 行星 → 前半环）
  StarBg.prototype._buildPlanet = function (gc, sc) {
    if (!gc) return;
    var P = FIELD.planet, S = P.size, C = S / 2, R = P.r;
    gc.setTransform(sc, 0, 0, sc, 0, 0);
    gc.clearRect(0, 0, S, S);
    var tilt = -0.34, rx = R * 1.92, ry = R * 0.62;
    function ringHalf(a0, a1) {
      var conf = [[rx, 3.2, "rgba(232,208,164,0.42)"], [rx * 0.87, 6.6, "rgba(248,230,192,0.80)"], [rx * 0.72, 3.4, "rgba(198,166,118,0.56)"]];
      for (var k = 0; k < conf.length; k++) {
        var kr = conf[k][0] / rx;
        gc.beginPath(); gc.ellipse(0, 0, conf[k][0], ry * kr, 0, a0, a1);
        gc.lineWidth = conf[k][1]; gc.strokeStyle = conf[k][2]; gc.lineCap = "butt"; gc.stroke();
      }
    }
    // 1) 后半环（先画，被行星挡住中间）
    gc.save(); gc.translate(C, C); gc.rotate(tilt); ringHalf(Math.PI, TAU); gc.restore();
    // 2) 行星本体
    gc.save();
    gc.beginPath(); gc.arc(C, C, R, 0, TAU); gc.clip();
    var lit = gc.createRadialGradient(C - R * 0.42, C - R * 0.46, R * 0.08, C, C, R * 1.15);
    lit.addColorStop(0, "#fff3cf"); lit.addColorStop(0.28, "#f6ce84"); lit.addColorStop(0.56, "#d99a4a"); lit.addColorStop(0.80, "#8f5424"); lit.addColorStop(1, "#3a1f0c");
    gc.fillStyle = lit; gc.fillRect(C - R, C - R, R * 2, R * 2);
    // 横向云带（椭圆色带，低透明度叠出气态行星条纹）
    var bands = [
      [-0.62, 0.13, "#fff0c8", 0.30], [-0.34, 0.10, "#c9823c", 0.36], [-0.06, 0.12, "#ffe2ac", 0.26],
      [0.24, 0.11, "#b56e2e", 0.36], [0.54, 0.11, "#ffdca0", 0.24], [0.78, 0.09, "#8a4c20", 0.32]
    ];
    for (var bi = 0; bi < bands.length; bi++) {
      var b = bands[bi];
      gc.globalAlpha = b[3]; gc.fillStyle = b[2];
      gc.beginPath(); gc.ellipse(C, C + b[0] * R, R * 1.25, R * b[1], 0, 0, TAU); gc.fill();
    }
    gc.globalAlpha = 1;
    // 晨昏线阴影（右下方压暗）
    var sh = gc.createLinearGradient(C - R * 0.6, C - R * 0.6, C + R * 0.9, C + R * 0.9);
    sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(0.55, "rgba(8,4,14,0.10)"); sh.addColorStop(1, "rgba(4,2,10,0.72)");
    gc.fillStyle = sh; gc.fillRect(C - R, C - R, R * 2, R * 2);
    gc.restore();
    // 3) 受光侧边缘亮弧
    gc.save(); gc.globalCompositeOperation = "lighter";
    gc.beginPath(); gc.arc(C, C, R - 0.8, Math.PI * 0.86, Math.PI * 1.62);
    gc.strokeStyle = "rgba(255,238,205,0.55)"; gc.lineWidth = 2.2; gc.lineCap = "round"; gc.stroke();
    gc.restore();
    // 4) 前半环（压在行星前面）
    gc.save(); gc.translate(C, C); gc.rotate(tilt); ringHalf(0, Math.PI); gc.restore();
  };

  // 彗星精灵（头在右侧 (w-46, h/2)，两条尾巴拖向左侧：蓝白离子尾 + 暖白尘埃尾）
  StarBg.prototype._buildComet = function (gc, sc) {
    if (!gc) return;
    var K = FIELD.comet, W = K.w, H = K.h, cy = H / 2, hx = W - 46;
    gc.setTransform(sc, 0, 0, sc, 0, 0);
    gc.clearRect(0, 0, W, H);
    gc.globalCompositeOperation = "lighter";
    function tailRel(len, w0, w1, c0, c1, boost) {
      var lg = gc.createLinearGradient(-len, 0, 0, 0);
      lg.addColorStop(0, "rgba(" + c0 + ",0)");
      lg.addColorStop(0.45, "rgba(" + c0 + "," + (0.14 * boost).toFixed(3) + ")");
      lg.addColorStop(0.80, "rgba(" + c1 + "," + (0.42 * boost).toFixed(3) + ")");
      lg.addColorStop(1, "rgba(255,255,255," + (0.85 * boost).toFixed(3) + ")");
      gc.fillStyle = lg;
      gc.beginPath();
      gc.moveTo(0, -w1);
      gc.quadraticCurveTo(-len * 0.42, -w0 * 0.86, -len, -w0 * 0.42);
      gc.lineTo(-len, w0 * 0.10);
      gc.quadraticCurveTo(-len * 0.42, w0 * 0.72, 0, w1);
      gc.closePath(); gc.fill();
    }
    // 先画一层高斯模糊的柔光尾（发尾自然散开，无硬边）
    gc.save();
    try { gc.filter = "blur(6px)"; } catch (e) { /* 旧环境不支持 filter 时无妨 */ }
    gc.save(); gc.translate(hx, cy); gc.rotate(0.055); tailRel(W * 0.74, 30, 4.0, "120,190,255", "182,232,255", 1.0); gc.restore();
    gc.save(); gc.translate(hx, cy); gc.rotate(-0.075); tailRel(W * 0.56, 40, 5.5, "255,205,160", "255,238,205", 0.95); gc.restore();
    gc.restore();
    // 再叠一条清晰的细亮芯（贴近彗头的一段）
    gc.save(); gc.translate(hx, cy); gc.rotate(0.055); tailRel(W * 0.34, 11, 2.6, "150,205,255", "210,240,255", 1.0); gc.restore();
    gc.save(); gc.translate(hx, cy); gc.rotate(-0.075); tailRel(W * 0.26, 15, 3.4, "255,215,175", "255,242,215", 0.9); gc.restore();
    var cg = gc.createRadialGradient(hx, cy, 0, hx, cy, 30);
    cg.addColorStop(0, "rgba(255,255,255,1)");
    cg.addColorStop(0.18, "rgba(214,242,255,0.92)");
    cg.addColorStop(0.45, "rgba(150,210,255,0.30)");
    cg.addColorStop(1, "rgba(120,180,255,0)");
    gc.fillStyle = cg; gc.beginPath(); gc.arc(hx, cy, 30, 0, TAU); gc.fill();
  };

  // 流星（周期排程：每颗从起点沿 angle 划出 dist 像素，带渐变拖尾 + 亮点晕）
  StarBg.prototype._drawShooting = function (ctx, t) {
    var list = this.shooting, cyc = list.cycle;
    var lt = mod(t, cyc);
    for (var i = 0; i < list.length; i++) {
      var s = list[i], age = lt - s.start;
      if (age < 0 || age > s.life) continue;
      var p = age / s.life;
      var ease = 1 - (1 - p) * (1 - p) * (1 - p);
      var hx = s.x + Math.cos(s.angle) * s.dist * ease;
      var hy = s.y + Math.sin(s.angle) * s.dist * ease;
      var tail = (80 + 150 * p) * (1 - p * 0.55);
      var tx = hx - Math.cos(s.angle) * tail, ty = hy - Math.sin(s.angle) * tail;
      var fade = Math.sin(Math.min(1, p * 6) * Math.PI / 2) * (1 - smooth(0.62, 1, p));
      var tone = SHOOT_TONES[s.tone];
      var lg = ctx.createLinearGradient(tx, ty, hx, hy);
      lg.addColorStop(0, "rgba(" + tone[0] + ",0)");
      lg.addColorStop(0.62, "rgba(" + tone[0] + "," + (0.55 * fade).toFixed(3) + ")");
      lg.addColorStop(1, "rgba(255,255,255," + (0.95 * fade).toFixed(3) + ")");
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = lg; ctx.lineWidth = s.width; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      var hr = s.width * 2.3;
      var hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr * 2.4);
      hg.addColorStop(0, "rgba(255,255,255," + (0.92 * fade).toFixed(3) + ")");
      hg.addColorStop(0.4, "rgba(" + tone[1] + "," + (0.50 * fade).toFixed(3) + ")");
      hg.addColorStop(1, "rgba(" + tone[0] + ",0)");
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, hr * 2.4, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
  };

  // ---------- 缓存帧合成（12fps）：静态底图 + 漂移星云 + 旋转星系 + 三层星流 + 流星 + 环状行星 + 彗星 + 近景星尘 ----------
  StarBg.prototype._compose = function (t) {
    var sc = this.scale || BG_SCALE;
    var fc = this._frameCtx, W = this.width, F = FIELD;
    if (!fc) return;
    fc.setTransform(sc, 0, 0, sc, 0, 0);
    fc.globalAlpha = 1;
    fc.globalCompositeOperation = "source-over";
    // 1) 静态底图（深空渐变 + 星云 + 银河 + 暗尘 + 烘焙微星 + 暗角）
    fc.drawImage(this._base, 0, 0, W, SKY_H);

    // 2) 漂移星云（3 团柔光：缓慢漂移 + 呼吸）
    fc.save();
    fc.globalCompositeOperation = "lighter";
    for (var nb = 0; nb < NEBULA_DRIFT.length; nb++) {
      var B = NEBULA_DRIFT[nb], nsp = this._nebSprites && this._nebSprites[nb];
      if (!nsp) continue;
      var br = 0.5 + 0.5 * Math.sin(t * 0.27 + B.ph);
      fc.globalAlpha = B.a0 + (B.a1 - B.a0) * br;
      var bx = B.x + Math.sin(t * B.sx + B.ph) * B.ax, by = B.y + Math.cos(t * B.sy + B.ph * 1.3) * B.ay;
      fc.drawImage(nsp, bx - B.w / 2, by - B.w / 2, B.w, B.w);
    }
    // 3) 旋转星系（右下远景：先转倾角、再压扁、再绕中心缓慢自转）
    var G = F.galaxy;
    fc.save();
    fc.translate(G.x, G.y);
    fc.rotate(G.tilt);
    fc.scale(1, G.squash);
    fc.rotate(t * G.spin);
    fc.globalAlpha = 0.96;
    fc.drawImage(this._galaxySprite, -G.size / 2, -G.size / 2, G.size, G.size);
    fc.restore();
    fc.restore();

    // 4) 三层视差星流（向左下漂移；中 / 近层带拖尾，亮星用预渲染十字星芒精灵）
    fc.save();
    fc.globalCompositeOperation = "lighter";
    for (var li = 0; li < this.starLayers.length; li++) {
      var layer = this.starLayers[li];
      for (var i = 0; i < layer.stars.length; i++) {
        var s = layer.stars[i];
        var x = mod(s.x - layer.vx * t, W + 80) - 40;
        var y = mod(s.y - layer.vy * t, SKY_H + 80) - 40;
        var tw = 0.62 + 0.38 * Math.sin(t * s.tw + s.phase);
        var a = s.alpha * tw;
        fc.globalAlpha = clamp(a, 0, 1);
        if (layer.streak > 0) {
          var sl = layer.vx * layer.streak;
          fc.fillStyle = STAR_COLORS[s.color].css;
          fc.globalAlpha = clamp(a * 0.30, 0, 1);
          fc.fillRect(x + s.r, y - s.r * 0.25 - (layer.vy * layer.streak) * 0.5, sl, s.r * 1.5);
          fc.globalAlpha = clamp(a, 0, 1);
        }
        if (s.sprite > 0) {
          var sz = s.sprite * (0.82 + 0.18 * tw);
          fc.drawImage(this._starSprites[s.color], x - sz / 2, y - sz / 2, sz, sz);
        } else {
          fc.fillStyle = STAR_COLORS[s.color].css;
          fc.fillRect(x - s.r, y - s.r, s.r * 2, s.r * 2);
        }
      }
    }
    fc.restore();

    // 5) 流星（在行星 / 彗星之前，飞过会被遮挡）
    this._drawShooting(fc, t);

    // 6) 环状行星（左上远景：轻微悬浮 + 摇摆）
    var P = F.planet;
    var ppos = planetAt(t);
    fc.save();
    fc.translate(ppos.x, ppos.y);
    fc.rotate(ppos.rot);
    fc.drawImage(this._planetSprite, -P.size / 2, -P.size / 2, P.size, P.size);
    fc.restore();

    // 7) 彗星（每 96s 一趟，46s 从左下向右上横穿天空）
    var C = F.comet;
    var cm = cometAt(t);
    if (cm.visible && cm.fade > 0.01) {
      fc.save();
      fc.translate(cm.x, cm.y);
      fc.rotate(cm.angle);
      fc.globalCompositeOperation = "lighter";
      fc.globalAlpha = cm.fade * 0.92;
      var hxOff = C.w - 46, hyOff = C.h / 2;
      fc.drawImage(this._cometSprite, -hxOff, -hyOff, C.w, C.h);
      fc.restore();
    }

    // 8) 近景星尘拖痕（快速向左漂移，强化巡航纵深感）
    fc.save();
    fc.globalCompositeOperation = "lighter";
    for (var d = 0; d < this.dust.length; d++) {
      var dp = this.dust[d];
      var dx = mod(dp.x - dp.vx * t, W + 160) - 80;
      var dy = mod(dp.y - dp.vy * t, SKY_H + 40) - 20;
      var da = dp.a * (0.55 + 0.45 * Math.sin(t * dp.tw + dp.phase));
      if (da <= 0.01) continue;
      fc.globalAlpha = clamp(da, 0, 1);
      fc.fillStyle = "#cfe2ff";
      fc.fillRect(dx, dy - dp.r * 0.5, dp.len, dp.r);
    }
    fc.restore();
    this._compFrames++;
  };

  // ---------- 主绘制：每帧只贴一次 540×760 缓存帧并放大到 1080×1520（12fps 更新），下方月面区填深色底 ----------
  StarBg.prototype.draw = function (ctx, t) {
    if (!this._ready) return false;
    t = t || 0;
    this._lastT = t;
    this._drawCount++;
    var interval = 1 / COMPOSE_FPS;
    if (this._frameLastT == null || t < this._frameLastT || (t - this._frameLastT) >= interval - 0.004) {
      this._compose(t);
      this._frameLastT = t;
    }
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this._frame, 0, 0, this.width, SKY_H);
    ctx.fillStyle = "#03060f";
    ctx.fillRect(0, SKY_H, this.width, this.height - SKY_H);
    ctx.restore();
    return true;
  };

  StarBg.prototype.isReady = function () { return !!this._ready; };
  StarBg.prototype.getState = function () {
    var stars = 0;
    for (var i = 0; i < this.starLayers.length; i++) stars += this.starLayers[i].stars.length;
    return {
      theme: this.theme,
      ready: !!this._ready,
      failed: !!this._failed,
      time: this._lastT,
      drawCount: this._drawCount,
      frames: this._compFrames,
      galaxyAngle: galaxyAngleAt(this._lastT),
      galaxyDeg: galaxyAngleAt(this._lastT) * 180 / Math.PI,
      comet: cometAt(this._lastT),
      starTotal: stars,
      shooting: this.shooting.length,
      cycle: this.shooting.cycle
    };
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.StarBg = StarBg;
  if (typeof module !== "undefined" && module.exports) module.exports = StarBg;
})(typeof window !== "undefined" ? window : globalThis);