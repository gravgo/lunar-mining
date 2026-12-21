// 登陆月球 v2.4.8 · 动态太空背景「空间站看地球」（主题：station-earth）
// 纯 Canvas 2D 程序化渲染，不依赖任何视频 / 网络图片：银河带 + 三层视差星空 + 流星 + 缓慢自转的地球（海陆 / 云层 / 极冠 / 晨昏线 / 夜面城市灯 / 大气光环）+ 空间站前景（桁架 / 太阳翼 / 天线 / 闪烁信标）。
// 性能：纹理只在首次使用时生成一次；地球用 720×720 离屏帧按 24fps 重绘（按经度切片投影，无逐像素循环）；绘制成本与画面分辨率解耦。
(function (root) {
  "use strict";

  var TAU = Math.PI * 2;
  var THEME = "station-earth";
  var CANVAS_W = 1080, CANVAS_H = 1920;
  var SKY_H = 1520; // 星空 / 银河 / 空间站前景的有效高度（更下方由月面地形覆盖）

  // 地球：大而完整地悬在月面上方（上缘 y=522 在飞船出生点 y≈480 下方，下缘 y=1342 落在月面地平线 ~1400 之上）
  // rotateSec = 自转一圈秒数（慢），cloudRatio = 云层相对地表角速度（稍快，产生流动感），frameFps = 离屏帧刷新率
  // sunX / sunY = 太阳方向（屏幕空间，左上），决定受光面与晨昏线
  var EARTH = {
    cx: 574, cy: 932, r: 410,
    rotateSec: 220, cloudRatio: 1.16, frameFps: 12,
    // 精灵按屏幕显示尺寸 1:1 生成：半径 410 + 四周 170 大气留白 = 1160（外层辉光 1.38R=566 < 580 刚好容纳）
    spriteSize: 1160, earthPad: 170, mapW: 1024, mapH: 512, strips: 64,
    sunX: -0.52, sunY: -0.46,
    landRatio: 0.32, cloudCover: 0.39,
    seed: 20261221
  };
  // 背景内部合成缩放：所有动态层在 540×760 画布上合成（坐标仍用 1080×1520 逻辑坐标），主循环每帧只做一次整屏放大贴图。
  // 540 宽已覆盖桌面端实际显示宽度，软件渲染下比全分辨率快约 4 倍，且避免拖慢低配 / 离屏环境的游戏主循环。
  var BG_SCALE = 0.5;
  // 背景整帧合成缓存帧率（12fps）：合成帧缓存到 _frame，地球缓慢自转在 12fps 下每帧仅 0.5°，肉眼依旧顺滑
  var COMPOSE_FPS = 12;
  // 空间站纹理中需要逐帧贴图的两块区域（左侧桁架 / 右下桁架），避免整张 1080×1520 透明叠层
  var STATION_SPANS = [
    { sx: 0, sy: 400, sw: 290, sh: 930 },
    { sx: 940, sy: 990, sw: 140, sh: 250 }
  ];

  // 三层视差星空：越近越快（px/s，左下漂移，模拟空间站轨道缓慢掠过）
  var STAR_LAYERS = [
    { name: "far", count: 230, rMin: 0.5, rMax: 1.05, vx: 2.2, vy: 0.9, twMin: 0.5, twMax: 1.7, alphaMin: 0.32, alphaMax: 0.85 },
    { name: "mid", count: 86, rMin: 1.05, rMax: 1.85, vx: 4.6, vy: 1.8, twMin: 0.7, twMax: 2.0, alphaMin: 0.48, alphaMax: 0.95 },
    { name: "near", count: 34, rMin: 1.5, rMax: 2.4, vx: 8.5, vy: 3.4, twMin: 0.9, twMax: 2.2, alphaMin: 0.6, alphaMax: 1.0, bright: true }
  ];

  var STAR_COLORS = [
    { css: "#dbe7ff", rgb: [219, 231, 255] },
    { css: "#ffffff", rgb: [255, 255, 255] },
    { css: "#ffe9b8", rgb: [255, 233, 184] },
    { css: "#9fd4ff", rgb: [159, 212, 255] }
  ];

  // 空间站前景信标（闪烁灯）：坐标基于 1080×1520 纹理
  var BEACONS = [
    { x: 39, y: 438, rgb: [255, 86, 72], period: 1.8, phase: 0.2, size: 5 },
    { x: 39, y: 904, rgb: [224, 236, 255], period: 3.4, phase: 1.1, size: 3.4 },
    { x: 252, y: 633, rgb: [96, 240, 156], period: 2.4, phase: 0.6, size: 4 },
    { x: 197, y: 1024, rgb: [124, 220, 255], period: 2.0, phase: 1.4, size: 3.4 },
    { x: 1002, y: 1044, rgb: [255, 92, 74], period: 1.9, phase: 0.9, size: 4.5 }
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
      c.width = w; c.height = h;
      return c;
    } catch (e) { return null; }
  }

  function gauss(rnd) {
    // Box-Muller（单次）
    var u = Math.max(1e-6, rnd()), v = Math.max(1e-6, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  // ---------- 纯函数（可无头测试） ----------
  // 地球自转角度（弧度，单调递增）：rotateSec 秒转一圈
  function rotateAngle(t) {
    return (TAU * t) / EARTH.rotateSec;
  }
  // 屏幕横向归一化坐标 nx∈[-1,1] → 经度偏移（弧度，正交投影 asin）
  function longitudeAt(nx) {
    return Math.asin(clamp(nx, -1, 1));
  }

  // ---------- 3D 值噪声（球面采样，经度方向天然无缝） ----------
  function ihash(ix, iy, iz, seed) {
    var h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177) + seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function noise3(x, y, z, seed) {
    var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    var fx = x - ix, fy = y - iy, fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    var n000 = ihash(ix, iy, iz, seed), n100 = ihash(ix + 1, iy, iz, seed);
    var n010 = ihash(ix, iy + 1, iz, seed), n110 = ihash(ix + 1, iy + 1, iz, seed);
    var n001 = ihash(ix, iy, iz + 1, seed), n101 = ihash(ix + 1, iy, iz + 1, seed);
    var n011 = ihash(ix, iy + 1, iz + 1, seed), n111 = ihash(ix + 1, iy + 1, iz + 1, seed);
    var x00 = n000 + (n100 - n000) * ux, x10 = n010 + (n110 - n010) * ux;
    var x01 = n001 + (n101 - n001) * ux, x11 = n011 + (n111 - n011) * ux;
    var y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
    return y0 + (y1 - y0) * uz;
  }
  function fbm3(x, y, z, seed, oct) {
    var amp = 0.5, sum = 0, norm = 0;
    for (var o = 0; o < oct; o++) {
      sum += amp * noise3(x, y, z, seed + o * 101);
      norm += amp;
      x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 8.1;
      amp *= 0.5;
    }
    return sum / norm;
  }

  // ---------- 构造函数 ----------
  function SpaceBg(opts) {
    opts = opts || {};
    this.width = opts.width || CANVAS_W;
    this.height = opts.height || CANVAS_H;
    this.scale = (opts.scale > 0.2 && opts.scale <= 1) ? opts.scale : BG_SCALE;
    this.seed = opts.seed || EARTH.seed;
    this.theme = THEME;
    this._ready = false;
    this._failed = false;
    this._earthFrames = 0;
    this._earthLastT = null;
    this._frameLastT = null;
    this._drawCount = 0;
    this._lastT = 0;
    this._earthCanvas = null;
    this._earthCtx = null;
    this._earthWide = null;
    this._cloudsWide = null;
    this._lightsWide = null;
    this._earthShade = null; // 预烘焙：海面反光 + 晨昏线阴影（圆盘内）
    this._earthOuter = null; // 预烘焙：外圈大气辉光 + 受光亮边 + 夜面压暗 + 边缘暗化 + 大气内缘
    this._galaxy = null; // 指向烘焙好的静态底图（含深空渐变 / 银河 / 星云 / 暗角）
    this._base = null;
    this._frame = null;
    this._frameCtx = null;
    this._station = null;
    this._starSprites = null;
    this._blobSprites = null;
    // 星空 / 流星 / 尘埃数据（纯数据，无 DOM 也可构造）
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
          sprite: def.bright ? 22 + rnd() * 20 : 0
        });
      }
      this.starLayers.push({ name: def.name, vx: def.vx, vy: def.vy, stars: arr });
    }
    this.shooting = this._buildShooting(rnd);
    this.dust = [];
    for (var d = 0; d < 26; d++) {
      this.dust.push({ x: rnd() * CANVAS_W, y: rnd() * SKY_H, r: 0.8 + rnd() * 1.5, vx: 10 + rnd() * 18, vy: 4 + rnd() * 8, phase: rnd() * TAU, tw: 0.6 + rnd() * 1.6, a: 0.18 + rnd() * 0.34 });
    }
    try { this._ensure(); } catch (e) { this._failed = true; this._ready = false; }
  }

  SpaceBg.THEME = THEME;
  SpaceBg.earth = EARTH;
  SpaceBg.starLayers = STAR_LAYERS;
  SpaceBg.beacons = BEACONS;
  SpaceBg.skyH = SKY_H;
  SpaceBg.width = CANVAS_W;
  SpaceBg.height = CANVAS_H;
  SpaceBg.rotateAngle = rotateAngle;
  SpaceBg.longitudeAt = longitudeAt;
  SpaceBg.noise3 = noise3;
  SpaceBg.fbm3 = fbm3;
  SpaceBg.mulberry32 = mulberry32;

  SpaceBg.prototype._buildShooting = function (rnd) {
    // 周期性流星：每 3.2~6.2s 一颗，从右上向左下划过上半天空，生命周期 0.6~0.95s
    var list = [], t = 2.4;
    for (var i = 0; i < 16; i++) {
      var ang = 2.52 + rnd() * 0.42; // 约 144°~168°：向左下
      list.push({
        start: t,
        x: 360 + rnd() * 660, y: 70 + rnd() * 360,
        angle: ang,
        dist: 420 + rnd() * 340,
        life: 0.6 + rnd() * 0.35,
        width: 2.0 + rnd() * 1.4
      });
      t += 3.2 + rnd() * 3.0;
    }
    list.cycle = Math.ceil(t + 1) ;
    return list;
  };

  // ---------- 纹理生成（首次使用一次） ----------
  SpaceBg.prototype._ensure = function () {
    if (this._ready || this._failed) return;
    var sc = this.scale || BG_SCALE;
    var base = makeCanvas(Math.round(this.width * sc), Math.round(SKY_H * sc));
    var frame = makeCanvas(Math.round(this.width * sc), Math.round(SKY_H * sc));
    var st = makeCanvas(Math.round(this.width * sc), Math.round(SKY_H * sc));
    var es = makeCanvas(Math.round(EARTH.spriteSize * sc), Math.round(EARTH.spriteSize * sc));
    var ew = makeCanvas(EARTH.mapW * 2, EARTH.mapH);
    var cw = makeCanvas(EARTH.mapW * 2, EARTH.mapH);
    var lw = makeCanvas(EARTH.mapW * 2, EARTH.mapH);
    if (!base || !frame || !st || !es || !ew || !cw || !lw) { this._failed = true; return; }
    this._base = base; this._galaxy = base;
    this._frame = frame; this._frameCtx = frame.getContext("2d");
    this._earthCanvas = es; this._earthCtx = es.getContext("2d");
    this._earthWide = ew; this._cloudsWide = cw; this._lightsWide = lw;
    this._buildBlobSprites();
    this._buildStarSprites();
    var bc = base.getContext("2d"); if (bc) bc.setTransform(sc, 0, 0, sc, 0, 0);
    var stc = st.getContext("2d"); if (stc) stc.setTransform(sc, 0, 0, sc, 0, 0);
    this._buildBase(bc);
    this._buildStation(stc);
    this._buildEarthMaps(ew.getContext("2d"), cw.getContext("2d"), lw.getContext("2d"));
    if (!this._buildEarthLayers()) { this._failed = true; return; }
    this._ready = true;
  };

  // 预烘焙地球的两张静态光照层（1000×1000，只生成一次，每帧不再创建径向渐变）
  SpaceBg.prototype._buildEarthLayers = function () {
    var sc = this.scale || BG_SCALE;
    var S = EARTH.spriteSize, R = (S - 2 * EARTH.earthPad) / 2, C = S / 2;
    var scv = makeCanvas(Math.round(S * sc), Math.round(S * sc)), ocv = makeCanvas(Math.round(S * sc), Math.round(S * sc));
    if (!scv || !ocv) return false;
    var sx = C + EARTH.sunX * R * 0.95, sy = C + EARTH.sunY * R * 0.95;
    // ---- shade：海面反光（左上）+ 晨昏线阴影（右下夜面）----
    var a = scv.getContext("2d");
    a.setTransform(sc, 0, 0, sc, 0, 0);
    a.save();
    a.beginPath(); a.arc(C, C, R, 0, TAU); a.clip();
    a.globalCompositeOperation = "lighter";
    var gx = C + EARTH.sunX * R * 0.60, gy = C + EARTH.sunY * R * 0.60;
    var gl = a.createRadialGradient(gx, gy, 2, gx, gy, R * 0.46);
    gl.addColorStop(0, "rgba(160,215,255,0.26)");
    gl.addColorStop(0.32, "rgba(130,195,255,0.13)");
    gl.addColorStop(1, "rgba(100,170,255,0)");
    a.fillStyle = gl; a.fillRect(0, 0, S, S);
    a.globalCompositeOperation = "source-over";
    var sh = a.createRadialGradient(sx, sy, R * 0.46, sx, sy, R * 1.68);
    sh.addColorStop(0, "rgba(2,6,22,0)");
    sh.addColorStop(0.26, "rgba(2,6,22,0.08)");
    sh.addColorStop(0.50, "rgba(2,5,18,0.48)");
    sh.addColorStop(0.76, "rgba(2,5,18,0.80)");
    sh.addColorStop(1, "rgba(1,3,12,0.94)");
    a.fillStyle = sh; a.fillRect(0, 0, S, S);
    a.restore();
    this._earthShade = scv;
    // ---- outer：外圈大气辉光 + 受光侧弯月亮边（圆盘外）+ 夜面轻压暗 / 边缘暗化 / 大气内缘（圆盘内）+ 描边 ----
    var b = ocv.getContext("2d");
    b.setTransform(sc, 0, 0, sc, 0, 0);
    b.save();
    b.beginPath(); b.rect(0, 0, S, S); b.arc(C, C, R, 0, TAU, true); b.clip();
    var halo = b.createRadialGradient(C, C, R * 0.92, C, C, R * 1.36);
    halo.addColorStop(0, "rgba(86,156,255,0.36)");
    halo.addColorStop(0.32, "rgba(60,120,240,0.16)");
    halo.addColorStop(1, "rgba(40,90,210,0)");
    b.fillStyle = halo; b.beginPath(); b.arc(C, C, R * 1.38, 0, TAU); b.fill();
    var hx2 = C + EARTH.sunX * R * 0.46, hy2 = C + EARTH.sunY * R * 0.46;
    var cres = b.createRadialGradient(hx2, hy2, R * 0.84, hx2, hy2, R * 1.30);
    cres.addColorStop(0, "rgba(150,210,255,0)");
    cres.addColorStop(0.58, "rgba(140,205,255,0.14)");
    cres.addColorStop(0.80, "rgba(170,225,255,0.30)");
    cres.addColorStop(1, "rgba(140,205,255,0)");
    b.fillStyle = cres; b.beginPath(); b.arc(C, C, R * 1.32, 0, TAU); b.fill();
    b.restore();
    b.save();
    b.beginPath(); b.arc(C, C, R, 0, TAU); b.clip();
    var sh2 = b.createRadialGradient(sx, sy, R * 0.86, sx, sy, R * 1.68);
    sh2.addColorStop(0, "rgba(1,3,12,0)"); sh2.addColorStop(1, "rgba(1,3,12,0.34)");
    b.fillStyle = sh2; b.fillRect(0, 0, S, S);
    var limb = b.createRadialGradient(C, C, R * 0.80, C, C, R);
    limb.addColorStop(0, "rgba(0,3,14,0)");
    limb.addColorStop(0.82, "rgba(0,3,14,0.12)");
    limb.addColorStop(0.965, "rgba(0,4,18,0.46)");
    limb.addColorStop(1, "rgba(0,4,18,0.62)");
    b.fillStyle = limb; b.fillRect(0, 0, S, S);
    var rim = b.createRadialGradient(C, C, R * 0.86, C, C, R);
    rim.addColorStop(0, "rgba(96,168,255,0)");
    rim.addColorStop(0.72, "rgba(96,168,255,0.05)");
    rim.addColorStop(0.96, "rgba(120,194,255,0.34)");
    rim.addColorStop(1, "rgba(176,224,255,0.50)");
    b.fillStyle = rim; b.fillRect(0, 0, S, S);
    b.restore();
    b.strokeStyle = "rgba(150,212,255,0.34)"; b.lineWidth = 2.2;
    b.beginPath(); b.arc(C, C, R - 0.8, 0, TAU); b.stroke();
    this._earthOuter = ocv;
    return true;
  };

  SpaceBg.prototype._makeBlob = function (rgb) {
    var size = 128, c = makeCanvas(size, size);
    var g = c.getContext("2d"), m = size / 2;
    var rg = g.createRadialGradient(m, m, 0, m, m, m);
    rg.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.55)");
    rg.addColorStop(0.42, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.20)");
    rg.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
    g.fillStyle = rg; g.fillRect(0, 0, size, size);
    return c;
  };

  SpaceBg.prototype._buildBlobSprites = function () {
    var palette = [
      [128, 106, 255], // 紫
      [82, 138, 255],  // 蓝
      [92, 214, 255],  // 青
      [206, 126, 255], // 品红
      [255, 214, 168]  // 暖白
    ];
    this._blobSprites = palette.map(function (c) { return this._makeBlob(c); }, this);
    this._darkBlob = this._makeBlob([3, 5, 16]);
  };

  SpaceBg.prototype._makeStarSprite = function (rgb) {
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

  SpaceBg.prototype._buildStarSprites = function () {
    this._starSprites = STAR_COLORS.map(function (c) { return this._makeStarSprite(c.rgb); }, this);
  };

  // 银河带：斜贯上半天空（从左上天际到右中天际，正好悬在地球上缘之上），预渲染到 1080×1520 透明纹理
  function bandY(x) {
    // 二次曲线：x=0 → 64，x=540 → ~292，x=1080 → ~520
    return 64 + 0.42 * x + 0.00012 * (x - 540) * (x - 540);
  }
  SpaceBg.bandY = bandY;

  // 静态底图（1080×1520，不透明，一次烘焙）：深空渐变 + 地球方向散射光 + 银河带与星云 + 舷窗玻璃反光 + 暗角 / 顶部底部压暗
  // 这些内容每帧不变，烘焙后每帧只需一次不透明贴图；流动感交给星空 / 流星 / 地球 / 空间站信标 / 呼吸星云
  SpaceBg.prototype._buildBase = function (g) {
    var W = this.width, H = SKY_H;
    var rnd = mulberry32(this.seed ^ 0x9e3779b9);
    var E = EARTH;
    // 0) 深空底色 + 地球方向大气散射微光
    var base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, "#02030c");
    base.addColorStop(0.38, "#050a1e");
    base.addColorStop(0.72, "#061029");
    base.addColorStop(1, "#03060f");
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    var scatter = g.createRadialGradient(E.cx, E.cy, E.r * 0.9, E.cx, E.cy, E.r * 1.9);
    scatter.addColorStop(0, "rgba(34,74,170,0.34)");
    scatter.addColorStop(0.55, "rgba(24,54,130,0.14)");
    scatter.addColorStop(1, "rgba(12,30,90,0)");
    g.fillStyle = scatter; g.fillRect(0, 0, W, H);
    // 1) 大块星云底色（紫 / 蓝 / 青 / 品红）
    g.globalCompositeOperation = "lighter";
    var clouds = [
      [120, 150, 360, 0, 0.085], [430, 250, 300, 1, 0.10], [760, 330, 380, 1, 0.085],
      [980, 500, 300, 3, 0.075], [170, 360, 270, 2, 0.06], [620, 150, 260, 0, 0.06],
      [250, 1180, 340, 2, 0.05], [880, 1000, 320, 1, 0.055], [70, 820, 240, 3, 0.045]
    ];
    for (var c = 0; c < clouds.length; c++) {
      var cl = clouds[c], sp = this._blobSprites[cl[3]];
      g.globalAlpha = cl[4];
      g.drawImage(sp, cl[0] - cl[2], cl[1] - cl[2], cl[2] * 2, cl[2] * 2);
    }
    // 2) 银河带发光粒子（沿 bandY 高斯分布）
    var N = 1500;
    for (var i = 0; i < N; i++) {
      var x = -90 + rnd() * (W + 180);
      var sigma = 78 + 120 * Math.abs(Math.sin(x * 0.0031 + 0.6));
      var y = bandY(x) + gauss(rnd) * sigma * 0.62;
      var r = 16 + rnd() * 78;
      var colorIdx = Math.floor(rnd() * 5);
      g.globalAlpha = 0.028 + rnd() * 0.062;
      g.drawImage(this._blobSprites[colorIdx], x - r, y - r, r * 2, r * 2);
    }
    // 3) 暗尘带（source-over 压暗，制造银河暗纹）
    g.globalCompositeOperation = "source-over";
    for (var d = 0; d < 150; d++) {
      var dx = rnd() * (W + 120) - 60;
      var dy = bandY(dx) + gauss(rnd) * 46 + 18;
      var dr = 22 + rnd() * 70;
      g.globalAlpha = 0.10 + rnd() * 0.16;
      g.drawImage(this._darkBlob, dx - dr, dy - dr, dr * 2, dr * 2);
    }
    // 4) 银河带内的微星（密集细点，additive）
    g.globalCompositeOperation = "lighter";
    for (var s = 0; s < 2400; s++) {
      var sx = rnd() * W;
      var sy = bandY(sx) + gauss(rnd) * 96;
      if (sy < -10 || sy > SKY_H + 10) continue;
      var sr = 0.5 + rnd() * 1.15;
      var col = STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)].rgb;
      g.globalAlpha = 0.25 + rnd() * 0.6;
      g.fillStyle = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
      g.fillRect(sx, sy, sr, sr);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    // 2) 舷窗玻璃反光斜带（很淡）
    g.save();
    g.globalCompositeOperation = "lighter";
    g.translate(250, 470); g.rotate(-0.68);
    var glass = g.createLinearGradient(0, -60, 0, 60);
    glass.addColorStop(0, "rgba(160,200,255,0)"); glass.addColorStop(0.5, "rgba(170,210,255,0.045)"); glass.addColorStop(1, "rgba(160,200,255,0)");
    g.fillStyle = glass; g.fillRect(-420, -60, 840, 120);
    g.restore();
    // 3) 整体暗角 + 顶部 / 底部压暗（保证 HUD 可读）
    g.save();
    var vg = g.createRadialGradient(540, 830, 430, 540, 830, 1180);
    vg.addColorStop(0, "rgba(1,3,10,0)"); vg.addColorStop(0.62, "rgba(1,3,10,0.22)"); vg.addColorStop(1, "rgba(1,3,10,0.62)");
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    var topG = g.createLinearGradient(0, 0, 0, 240);
    topG.addColorStop(0, "rgba(1,3,10,0.50)"); topG.addColorStop(1, "rgba(1,3,10,0)");
    g.fillStyle = topG; g.fillRect(0, 0, W, 240);
    var botG = g.createLinearGradient(0, 1240, 0, H);
    botG.addColorStop(0, "rgba(1,3,10,0)"); botG.addColorStop(1, "rgba(1,3,10,0.55)");
    g.fillStyle = botG; g.fillRect(0, 1240, W, H - 1240);
    g.restore();
    this._base = g.canvas;
    this._galaxy = g.canvas;
  };

  // 空间站前景（透明底，只画站体构件；玻璃反光 / 暗角已烘焙进静态底图）：左侧桁架 + 金色舱段 + 两片太阳翼 + 天线；右下桁架 + 天线 + 太阳翼
  SpaceBg.prototype._buildStation = function (g) {
    function rr(x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    }
    // ---- 金色舱段（贴着左边缘，部分被桁架挡住）----
    g.save();
    var mg = g.createLinearGradient(0, 748, 0, 894);
    mg.addColorStop(0, "#5e4618"); mg.addColorStop(0.22, "#c9a24e"); mg.addColorStop(0.5, "#ecd28a"); mg.addColorStop(0.72, "#a37f36"); mg.addColorStop(1, "#392a10");
    g.fillStyle = mg;
    rr(-52, 748, 82, 146, 18); g.fill();
    g.strokeStyle = "rgba(40,28,8,0.55)"; g.lineWidth = 3;
    for (var my = 772; my < 890; my += 26) { g.beginPath(); g.moveTo(-50, my); g.lineTo(30, my); g.stroke(); }
    g.strokeStyle = "rgba(255,238,180,0.35)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-46, 758); g.lineTo(22, 758); g.stroke();
    g.restore();

    // ---- 左侧主桁架 ----
    g.save();
    var tg = g.createLinearGradient(18, 0, 60, 0);
    tg.addColorStop(0, "#04070e"); tg.addColorStop(0.35, "#1b2740"); tg.addColorStop(0.62, "#101a2d"); tg.addColorStop(1, "#03050b");
    g.fillStyle = tg;
    rr(20, 430, 38, 872, 6); g.fill();
    g.strokeStyle = "rgba(120,160,220,0.30)"; g.lineWidth = 2.2; g.lineJoin = "round";
    for (var ty = 438; ty < 1298; ty += 86) {
      g.beginPath();
      g.moveTo(24, ty); g.lineTo(54, ty + 86); g.moveTo(54, ty); g.lineTo(24, ty + 86);
      g.stroke();
    }
    for (var cy2 = 436; cy2 <= 1298; cy2 += 86) {
      g.fillStyle = "#0d1728"; rr(13, cy2 - 4, 52, 9, 2); g.fill();
      g.fillStyle = "rgba(150,190,255,0.28)"; g.fillRect(15, cy2 - 4, 48, 1.4);
    }
    g.fillStyle = "rgba(150,200,255,0.22)"; g.fillRect(56, 432, 2, 868);
    g.restore();

    // ---- 太阳翼 1（上，向右上微倾）----
    g.save();
    g.translate(58, 660); g.rotate(-0.13);
    g.fillStyle = "#16223a"; g.fillRect(0, -6, 20, 12);
    // 支架
    g.fillStyle = "#0b1424"; rr(10, -34, 194, 68, 5); g.fill();
    var pg = g.createLinearGradient(14, -30, 198, 30);
    pg.addColorStop(0, "#1c56b8"); pg.addColorStop(0.35, "#0f3787"); pg.addColorStop(0.65, "#0b2a6c"); pg.addColorStop(1, "#14489e");
    g.fillStyle = pg; g.fillRect(15, -29, 180, 58);
    g.strokeStyle = "rgba(130,185,255,0.34)"; g.lineWidth = 1;
    for (var c1 = 1; c1 < 9; c1++) { g.beginPath(); g.moveTo(15 + c1 * 20, -29); g.lineTo(15 + c1 * 20, 29); g.stroke(); }
    for (var r1 = 1; r1 < 4; r1++) { g.beginPath(); g.moveTo(15, -29 + r1 * 14.5); g.lineTo(195, -29 + r1 * 14.5); g.stroke(); }
    // 玻璃反光斜带
    var sg = g.createLinearGradient(40, -30, 104, 30);
    sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(0.5, "rgba(190,225,255,0.20)"); sg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = sg; g.fillRect(15, -29, 180, 58);
    g.strokeStyle = "rgba(160,200,255,0.42)"; g.lineWidth = 1.6; g.strokeRect(14.5, -30.5, 193, 61);
    g.fillStyle = "rgba(255,224,150,0.5)"; g.fillRect(15, -30, 180, 2);
    g.restore();

    // ---- 太阳翼 2（下，较短）----
    g.save();
    g.translate(58, 1012); g.rotate(0.10);
    g.fillStyle = "#16223a"; g.fillRect(0, -5, 18, 10);
    g.fillStyle = "#0b1424"; rr(8, -28, 142, 56, 5); g.fill();
    var pg2 = g.createLinearGradient(12, -26, 148, 26);
    pg2.addColorStop(0, "#1a4fae"); pg2.addColorStop(0.55, "#0c2f78"); pg2.addColorStop(1, "#123f8f");
    g.fillStyle = pg2; g.fillRect(12, -24, 134, 48);
    g.strokeStyle = "rgba(130,185,255,0.30)"; g.lineWidth = 1;
    for (var c2 = 1; c2 < 7; c2++) { g.beginPath(); g.moveTo(12 + c2 * 19.2, -24); g.lineTo(12 + c2 * 19.2, 24); g.stroke(); }
    for (var r2 = 1; r2 < 3; r2++) { g.beginPath(); g.moveTo(12, -24 + r2 * 16); g.lineTo(146, -24 + r2 * 16); g.stroke(); }
    g.strokeStyle = "rgba(160,200,255,0.38)"; g.lineWidth = 1.5; g.strokeRect(11.5, -25.5, 141, 51);
    g.restore();

    // ---- 左侧小天线碟 ----
    g.save();
    g.translate(90, 1156); g.rotate(-0.4);
    var dg = g.createLinearGradient(-46, 0, 46, 0);
    dg.addColorStop(0, "#050812"); dg.addColorStop(0.5, "#1c2a46"); dg.addColorStop(1, "#0a1220");
    g.fillStyle = dg; g.beginPath(); g.ellipse(0, 0, 46, 26, 0, 0, TAU); g.fill();
    g.strokeStyle = "rgba(150,195,255,0.42)"; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 46, 26, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
    g.strokeStyle = "#22314e"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -34); g.stroke();
    g.fillStyle = "#7c9bd0"; g.beginPath(); g.arc(0, -36, 4.5, 0, TAU); g.fill();
    g.restore();

    // ---- 右下空间站桁架 + 天线 + 小太阳翼 ----
    g.save();
    g.fillStyle = "#0b1322";
    g.beginPath(); g.moveTo(1080, 1004); g.lineTo(1046, 1016); g.lineTo(978, 1196); g.lineTo(1002, 1208); g.lineTo(1068, 1032); g.lineTo(1080, 1028); g.closePath(); g.fill();
    g.strokeStyle = "rgba(120,160,220,0.32)"; g.lineWidth = 2;
    for (var k = 0; k < 6; k++) {
      var t0 = k / 6, t1 = (k + 1) / 6;
      var ax = lerp(1046, 984, t0), ay = lerp(1018, 1192, t0), bx = lerp(1046, 984, t1), by = lerp(1018, 1192, t1);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx + 16, by); g.moveTo(ax + 16, ay); g.lineTo(bx, by); g.stroke();
    }
    g.fillStyle = "rgba(150,200,255,0.25)"; g.fillRect(1040, 1016, 2, 182);
    // 右下天线碟
    g.translate(1012, 1074); g.rotate(0.5);
    var dg2 = g.createLinearGradient(-44, 0, 44, 0);
    dg2.addColorStop(0, "#04070f"); dg2.addColorStop(0.55, "#1b2944"); dg2.addColorStop(1, "#0a1220");
    g.fillStyle = dg2; g.beginPath(); g.ellipse(0, 0, 44, 25, 0, 0, TAU); g.fill();
    g.strokeStyle = "rgba(150,195,255,0.38)"; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 44, 25, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
    g.restore();
    // 右下小太阳翼
    g.save();
    g.translate(1032, 1168); g.rotate(0.22);
    g.fillStyle = "#0b1424"; rr(-10, -26, 124, 52, 5); g.fill();
    var pg3 = g.createLinearGradient(-6, -22, 110, 22);
    pg3.addColorStop(0, "#123f8f"); pg3.addColorStop(0.5, "#1a52b0"); pg3.addColorStop(1, "#0a2a6a");
    g.fillStyle = pg3; g.fillRect(-6, -22, 112, 44);
    g.strokeStyle = "rgba(130,185,255,0.30)"; g.lineWidth = 1;
    for (var c3 = 1; c3 < 6; c3++) { g.beginPath(); g.moveTo(-6 + c3 * 18.6, -22); g.lineTo(-6 + c3 * 18.6, 22); g.stroke(); }
    g.strokeStyle = "rgba(160,200,255,0.38)"; g.lineWidth = 1.5; g.strokeRect(-6.5, -22.5, 113, 45);
    g.restore();

    this._station = g.canvas;
  };

  // 生成地球三张 2× 宽（横向无缝平铺）纹理：地表 albedo、云层 alpha、夜面城市灯光
  SpaceBg.prototype._buildEarthMaps = function (dayCtx, cloudCtx, lightCtx) {
    var MW = EARTH.mapW, MH = EARTH.mapH, N = MW * MH;
    var seed = this.seed & 0x7fffffff;
    var elev = new Float32Array(N);
    var moist = new Float32Array(N);
    var cloud = new Float32Array(N);
    var i, v, u, lat, lon, cl, sl, px, py, pz;
    // 逐像素：按正交球面反投影采样（v 线性 → lat = asin(2v-1)，pole 处自动加密），经度周期闭合
    for (v = 0; v < MH; v++) {
      lat = Math.asin(clamp((2 * (v + 0.5) / MH) - 1, -1, 1));
      cl = Math.cos(lat); sl = Math.sin(lat);
      for (u = 0; u < MW; u++) {
        lon = ((u + 0.5) / MW) * TAU;
        px = cl * Math.cos(lon); py = sl; pz = cl * Math.sin(lon);
        var idx = v * MW + u;
        // 域扭曲：让大陆海岸线更自然
        var wx = fbm3(px * 1.15 + 3.1, py * 1.15 + 7.7, pz * 1.15 + 1.3, seed + 11, 2) - 0.5;
        var wy = fbm3(px * 1.15 + 9.4, py * 1.15 + 2.2, pz * 1.15 + 6.5, seed + 29, 2) - 0.5;
        elev[idx] = fbm3(px * 1.55 + wx * 0.95, py * 1.55 + wy * 0.95, pz * 1.55 + wx * 0.7, seed + 3, 4);
        moist[idx] = fbm3(px * 1.9 + 21.3, py * 1.9 + 3.9, pz * 1.9 + 14.2, seed + 41, 3);
        // 云层：纬向环流带 + 涡旋扭曲
        var cwx = fbm3(px * 1.4 + 5.5, py * 1.4 + 1.1, pz * 1.4 + 8.8, seed + 71, 2) - 0.5;
        var cwy = fbm3(px * 1.4 + 2.7, py * 1.4 + 9.3, pz * 1.4 + 4.4, seed + 83, 2) - 0.5;
        cloud[idx] = fbm3(px * 2.05 + cwx * 1.55, py * 2.25 + cwy * 1.55, pz * 2.05 + cwx * 1.25, seed + 53, 5);
      }
    }
    // 分位数阈值：保证陆地占比 ≈ landRatio、云量 ≈ cloudCover
    function quantile(arr, q) {
      var hist = new Uint32Array(512), min = 1e9, max = -1e9, k;
      for (k = 0; k < N; k++) { var a = arr[k]; if (a < min) min = a; if (a > max) max = a; }
      var span = (max - min) || 1;
      for (k = 0; k < N; k++) hist[Math.min(511, Math.floor((arr[k] - min) / span * 511))]++;
      var target = N * q, acc = 0;
      for (k = 0; k < 512; k++) { acc += hist[k]; if (acc >= target) break; }
      return min + ((k + 0.5) / 512) * span;
    }
    var thresh = quantile(elev, 1 - EARTH.landRatio);
    var cloudThresh = quantile(cloud, 1 - EARTH.cloudCover);

    var dayImg = dayCtx.createImageData(MW, MH);
    var cloudImg = cloudCtx.createImageData(MW, MH);
    var day = dayImg.data, cld = cloudImg.data;
    var landMask = new Uint8Array(N);
    for (v = 0; v < MH; v++) {
      lat = Math.asin(clamp((2 * (v + 0.5) / MH) - 1, -1, 1));
      var absLat = Math.abs(lat);
      for (u = 0; u < MW; u++) {
        var id = v * MW + u, p = id * 4;
        var e = elev[id], m = moist[id];
        var r, gg, b;
        if (e > thresh) {
          landMask[id] = 1;
          var rel = clamp((e - thresh) / (0.42), 0, 1); // 0 沿海 → 1 高山
          // 干旱带：南北纬 ~24° 副热带沙漠；赤道与中高纬偏湿
          var desert = Math.exp(-Math.pow((absLat - 0.42) / 0.20, 2));
          var wet = clamp((m - 0.5) * 2.3 + 0.58 - desert * 0.95, 0, 1);
          // 干（沙黄）→ 中（草绿）→ 湿（深绿）
          var dr = 198, dg = 176, db = 118, mr = 108, mg = 138, mb = 72, wr = 40, wg = 104, wb = 58;
          var r1, g1, b1;
          if (wet < 0.5) { var k1 = wet * 2; r1 = lerp(dr, mr, k1); g1 = lerp(dg, mg, k1); b1 = lerp(db, mb, k1); }
          else { var k2 = (wet - 0.5) * 2; r1 = lerp(mr, wr, k2); g1 = lerp(mg, wg, k2); b1 = lerp(mb, wb, k2); }
          // 沿海沙岸
          if (rel < 0.035) { r1 = lerp(208, r1, rel / 0.035); g1 = lerp(196, g1, rel / 0.035); b1 = lerp(140, b1, rel / 0.035); }
          // 高山岩石 / 雪线
          if (rel > 0.34) {
            var km = smooth(0.34, 0.72, rel);
            r1 = lerp(r1, 156, km); g1 = lerp(g1, 146, km); b1 = lerp(b1, 132, km);
          }
          if (rel > 0.66) {
            var ks = smooth(0.66, 0.92, rel);
            r1 = lerp(r1, 238, ks); g1 = lerp(g1, 242, ks); b1 = lerp(b1, 248, ks);
          }
          // 高纬冻土 / 雪
          if (absLat > 0.98) {
            var kc = smooth(0.98, 1.3, absLat) * (0.55 + 0.45 * m);
            r1 = lerp(r1, 226, kc); g1 = lerp(g1, 238, kc); b1 = lerp(b1, 250, kc);
          }
          // 极冠（南北极冰盖，边缘按噪声参差）
          if (absLat > 1.17 + (m - 0.5) * 0.10) {
            r1 = 232; g1 = 242; b1 = 252;
          }
          r = r1; gg = g1; b = b1;
        } else {
          var depth = clamp((thresh - e) / 0.24, 0, 1);
          // 浅海碧蓝 → 中海钴蓝 → 深海藏青
          var sr = 48, sg2 = 138, sb = 204, mr2 = 15, mg2 = 76, mb2 = 156, dr2 = 6, dg2 = 32, db2 = 88;
          var q1, q2, q3;
          if (depth < 0.45) { var kd = depth / 0.45; q1 = lerp(sr, mr2, kd); q2 = lerp(sg2, mg2, kd); q3 = lerp(sb, mb2, kd); }
          else { var kd2 = (depth - 0.45) / 0.55; q1 = lerp(mr2, dr2, kd2); q2 = lerp(mg2, dg2, kd2); q3 = lerp(mb2, db2, kd2); }
          var varn = (m - 0.5) * 14;
          r = q1 + varn * 0.5; gg = q2 + varn * 0.75; b = q3 + varn;
        }
        day[p] = clamp(Math.round(r), 0, 255);
        day[p + 1] = clamp(Math.round(gg), 0, 255);
        day[p + 2] = clamp(Math.round(b), 0, 255);
        day[p + 3] = 255;
        // 云层：带纬向权重（赤道辐合带 + 中纬风暴带）+ 高频细丝扰动，边缘更蓬松
        var band = 0.10 + 0.22 * Math.cos(lat * 6.2) + 0.26 * Math.exp(-Math.pow(lat / 0.24, 2)) + 0.16 * Math.exp(-Math.pow((absLat - 0.82) / 0.28, 2));
        var cv = cloud[id] + band * 0.26 - 0.09;
        var ca = smooth(cloudThresh - 0.02, cloudThresh + 0.20, cv);
        var micro = Math.abs(fbm3(px * 7.1, py * 7.1, pz * 7.1, seed + 97, 2) - 0.5) * 2.0;
        ca *= clamp(0.64 + 0.46 * micro, 0, 1);
        cld[p] = 244; cld[p + 1] = 249; cld[p + 2] = 255;
        cld[p + 3] = clamp(Math.round(ca * 226), 0, 232);
      }
    }
    dayCtx.putImageData(dayImg, 0, 0);
    dayCtx.putImageData(dayImg, MW, 0);
    cloudCtx.putImageData(cloudImg, 0, 0);
    cloudCtx.putImageData(cloudImg, MW, 0);
    // 云层纹理柔化 1.2px（左右各补一份平铺实现环绕模糊）：云本身是软的，同时把切片边缘的采样跳变压到不可见
    var cb = makeCanvas(MW * 2, MH);
    if (cb) {
      var cc = cb.getContext("2d");
      if (cc) {
        cc.filter = "blur(1.2px)";
        for (var bq = -1; bq <= 1; bq++) cc.drawImage(cloudCtx.canvas, bq * MW * 2, 0);
        cc.filter = "none";
        cloudCtx.setTransform(1, 0, 0, 1, 0, 0);
        cloudCtx.globalCompositeOperation = "copy";
        cloudCtx.drawImage(cb, 0, 0);
        cloudCtx.globalCompositeOperation = "source-over";
      }
    }

    // ---- 夜面城市灯光（透明底，暖色点 + 光晕，横向平铺两遍）----
    var rnd = mulberry32(this.seed ^ 0x51f15e);
    var lands = [];
    for (i = 0; i < N; i++) if (landMask[i]) lands.push(i);
    lightCtx.globalCompositeOperation = "lighter";
    function plot(x, y, rad, color, alpha) {
      for (var rep = 0; rep < 2; rep++) {
        var ox = x + rep * MW;
        var rg = lightCtx.createRadialGradient(ox, y, 0, ox, y, rad);
        rg.addColorStop(0, "rgba(" + color + "," + alpha + ")");
        rg.addColorStop(1, "rgba(" + color + ",0)");
        lightCtx.fillStyle = rg;
        lightCtx.beginPath(); lightCtx.arc(ox, y, rad, 0, TAU); lightCtx.fill();
      }
    }
    // 城市群：在陆地上挑种子点，周围聚集 6~17 个细小光点（更像真实夜面灯网，不呈大团块）
    var warm = ["255,214,132", "255,232,176", "255,184,96", "255,244,214"];
    var K = MW / 640; // 灯光几何按纹理宽度等比缩放（640 基准 → 1024）
    for (var c = 0; c < 170; c++) {
      var seedIdx = lands[Math.floor(rnd() * lands.length)];
      var cx0 = seedIdx % MW, cy0 = Math.floor(seedIdx / MW);
      var latc = Math.asin(clamp((2 * (cy0 + 0.5) / MH) - 1, -1, 1));
      if (Math.abs(latc) > 1.12) continue;
      var dots = 6 + Math.floor(rnd() * 12);
      var col = warm[Math.floor(rnd() * warm.length)];
      // 城市群整体柔光（很淡）
      plot(cx0, cy0, (3 + rnd() * 3.5) * K, col, 0.05 + rnd() * 0.055);
      for (var d = 0; d < dots; d++) {
        var ox2 = Math.round(cx0 + gauss(rnd) * 3.8 * K), oy2 = Math.round(cy0 + gauss(rnd) * 2.6 * K);
        ox2 = ((ox2 % MW) + MW) % MW; oy2 = clamp(oy2, 0, MH - 1);
        if (!landMask[oy2 * MW + ox2]) continue;
        var rad = (0.45 + rnd() * 0.85) * K;
        plot(ox2, oy2, rad * 2.1, col, 0.22 + rnd() * 0.2);
        plot(ox2, oy2, rad * 0.9, "255,244,214", 0.86);
      }
    }
    // 零散小城镇微光
    var microCount = Math.round(3400 * K * K), dotSz = 1.05 * K;
    for (var s = 0; s < microCount; s++) {
      var pidx = lands[Math.floor(rnd() * lands.length)];
      if (rnd() < 0.30) continue;
      var lx = pidx % MW, ly = Math.floor(pidx / MW);
      var lcol = warm[Math.floor(rnd() * warm.length)];
      lightCtx.fillStyle = "rgba(" + lcol + "," + (0.20 + rnd() * 0.42).toFixed(2) + ")";
      lightCtx.fillRect(lx, ly, dotSz, dotSz);
      lightCtx.fillRect(lx + MW, ly, dotSz, dotSz);
    }
    lightCtx.globalCompositeOperation = "source-over";
    this._landRatioActual = lands.length / N;
  };

  // 经度切片投影：把 2× 宽的等距柱状纹理按正交球面映射到圆盘（横向按 asin 压缩，纵向纹理已按 asin 预拉伸）
  SpaceBg.prototype._projectLayer = function (ctx, wideMap, rot, cx, cy, R, padX) {
    if (padX == null) padX = 0.35;
    var N = EARTH.strips, MW = EARTH.mapW, MH = EARTH.mapH;
    var base = mod(rot / TAU, 1);
    for (var i = 0; i < N; i++) {
      var n0 = -1 + (2 * i) / N, n1 = -1 + (2 * (i + 1)) / N;
      var a0 = Math.asin(n0), a1 = Math.asin(n1);
      var u0 = base + 0.5 + a0 / TAU;
      var sx = u0 * MW;
      var sw = Math.max(0.05, ((a1 - a0) / TAU) * MW);
      var dx = cx + n0 * R, dw = (n1 - n0) * R;
      // 纹理按 1024 宽（极 163 px/弧度）生成：0.5 倍合成画布上每个切片仅约 1.25 倍放大，云层与地表不再出现竖向条带
      // 源/目标矩形各外扩 padX 逻辑像素消除切片边缘双线性采样接缝（半透明云层传 0，避免重叠区双次混合出亮线）
      var padU = padX > 0 ? Math.min(sw * 0.5, padX * sw / dw) : 0;
      ctx.drawImage(wideMap, sx - padU, 0, sw + padU * 2, MH, dx - padX, cy - R, dw + padX * 2, 2 * R);
    }
  };

  // 重绘地球离屏帧（1000×1000，含 140px 大气留白；只用贴图 + 切片投影，不创建新渐变）
  SpaceBg.prototype._redrawEarth = function (t) {
    var sc = this.scale || BG_SCALE;
    var c = this._earthCtx, S = EARTH.spriteSize, R = (S - 2 * EARTH.earthPad) / 2, C = S / 2;
    var rot = rotateAngle(t);
    var crot = rot * EARTH.cloudRatio;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.setTransform(sc, 0, 0, sc, 0, 0);
    c.save();
    c.beginPath(); c.arc(C, C, R, 0, TAU); c.clip();
    // 1) 地表（自东向西转：特征从左缘进入向右移动）
    this._projectLayer(c, this._earthWide, -rot, C, C, R);
    // 2) 云层（角速度快 16%，同一方向）
    c.globalAlpha = 0.94;
    this._projectLayer(c, this._cloudsWide, -crot, C, C, R, 0);
    c.globalAlpha = 1;
    // 3) 预烘焙光照：海面反光 + 晨昏线阴影（按逻辑尺寸 S 贴满整张精灵，540×760 缩放后 1:1）
    c.drawImage(this._earthShade, 0, 0, S, S);
    // 4) 夜面城市灯光：裁剪到夜半区（相对太阳方向 x' < -0.05R）+ "lighter"
    c.save();
    c.translate(C, C);
    var sa = Math.atan2(EARTH.sunY, EARTH.sunX);
    c.rotate(sa);
    c.beginPath(); c.rect(-2 * R, -2 * R, 2 * R - 0.05 * R, 4 * R); c.clip();
    c.rotate(-sa);
    c.translate(-C, -C);
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.95;
    this._projectLayer(c, this._lightsWide, -rot, C, C, R);
    c.restore();
    c.restore();
    this._earthLastT = t;
    this._earthFrames++;
  };

  // 确保地球帧与当前时间同步（20fps）
  SpaceBg.prototype._updateEarth = function (t) {
    if (!this._earthCanvas) return;
    if (this._earthLastT == null || t < this._earthLastT || (t - this._earthLastT) >= 1 / EARTH.frameFps - 0.004) {
      this._redrawEarth(t);
    }
  };

  SpaceBg.prototype._drawShooting = function (ctx, t) {
    var list = this.shooting, cyc = list.cycle;
    var lt = mod(t, cyc);
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var age = lt - s.start;
      if (age < 0 || age > s.life) continue;
      var p = age / s.life;
      var ease = 1 - (1 - p) * (1 - p) * (1 - p);
      var hx = s.x + Math.cos(s.angle) * s.dist * ease;
      var hy = s.y + Math.sin(s.angle) * s.dist * ease;
      var tail = (70 + 130 * p) * (1 - p * 0.55);
      var tx = hx - Math.cos(s.angle) * tail, ty = hy - Math.sin(s.angle) * tail;
      var fade = Math.sin(Math.min(1, p * 6) * Math.PI / 2) * (1 - smooth(0.62, 1, p));
      var lg = ctx.createLinearGradient(tx, ty, hx, hy);
      lg.addColorStop(0, "rgba(160,210,255,0)");
      lg.addColorStop(0.65, "rgba(190,225,255," + (0.55 * fade).toFixed(3) + ")");
      lg.addColorStop(1, "rgba(255,255,255," + (0.95 * fade).toFixed(3) + ")");
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = lg; ctx.lineWidth = s.width; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      // 头部亮核
      var hr = s.width * 2.4;
      var hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr * 2.2);
      hg.addColorStop(0, "rgba(255,255,255," + (0.9 * fade).toFixed(3) + ")");
      hg.addColorStop(0.4, "rgba(170,215,255," + (0.45 * fade).toFixed(3) + ")");
      hg.addColorStop(1, "rgba(120,180,255,0)");
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, hr * 2.2, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
  };

  // ---------- 缓存帧合成（20fps）：静态底图 + 呼吸星云 + 视差星空 + 流星 + 地球帧 + 空间站两侧 + 信标 / 微尘 ----------
  SpaceBg.prototype._compose = function (t) {
    var sc = this.scale || BG_SCALE;
    var fc = this._frameCtx, W = this.width, E = EARTH;
    this._updateEarth(t);
    fc.setTransform(sc, 0, 0, sc, 0, 0);
    fc.globalAlpha = 1;
    fc.globalCompositeOperation = "source-over";
    // 1) 静态底图（深空 + 散射光 + 银河 + 星云 + 玻璃反光 + 暗角）
    fc.drawImage(this._base, 0, 0, W, SKY_H);

    // 2) 呼吸星云：两张小 blob 叠加 + 缓慢漂移（替代每帧大范围径向渐变）
    var breathe = 0.5 + 0.5 * Math.sin(t * 0.32);
    fc.save();
    fc.globalCompositeOperation = "lighter";
    fc.globalAlpha = 0.10 + 0.16 * breathe;
    fc.drawImage(this._blobSprites[0], 30 + Math.sin(t * 0.021) * 16, 20 + Math.cos(t * 0.017) * 10, 560, 560);
    fc.globalAlpha = 0.08 + 0.14 * (1 - breathe);
    fc.drawImage(this._blobSprites[1], 520 + Math.cos(t * 0.016) * 12, 180 + Math.sin(t * 0.023) * 9, 520, 520);
    fc.restore();

    // 3) 三层视差星空（微星用 fillRect，省去数百次路径描边；亮星用预渲染星芒精灵）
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

    // 4) 流星（在地球之前绘制，飞过地球会被遮住，符合景深）
    this._drawShooting(fc, t);

    // 5) 地球：本体帧 + 预烘焙外层辉光 / 亮边 / 大气层（各一次贴图）
    var R = (E.spriteSize - 2 * E.earthPad) / 2;
    var k = E.r / R;
    var span = E.spriteSize * k;
    var ox = E.cx - span / 2, oy = E.cy - span / 2;
    fc.drawImage(this._earthCanvas, ox, oy, span, span);
    fc.drawImage(this._earthOuter, ox, oy, span, span);

    // 6) 空间站前景：只贴左右两块站体区域（避免整张 1080×1520 透明叠层），加缓慢漂浮 + 信标闪烁
    var stx = Math.sin(t * 0.085) * 4.5, sty = Math.cos(t * 0.062) * 3.2;
    for (var sp = 0; sp < STATION_SPANS.length; sp++) {
      var rg = STATION_SPANS[sp];
      fc.drawImage(this._station, rg.sx, rg.sy, rg.sw, rg.sh, rg.sx + stx, rg.sy + sty, rg.sw, rg.sh);
    }
    fc.save();
    fc.globalCompositeOperation = "lighter";
    for (var b = 0; b < BEACONS.length; b++) {
      var bc = BEACONS[b];
      var blink = 0.16 + 0.84 * Math.pow(Math.max(0, Math.sin((t * TAU) / bc.period + bc.phase)), 6);
      var bx = bc.x + stx, by = bc.y + sty;
      var br = bc.size * (3.2 + 2.4 * blink);
      var bg = fc.createRadialGradient(bx, by, 0, bx, by, br);
      bg.addColorStop(0, "rgba(255,255,255," + (0.85 * blink).toFixed(3) + ")");
      bg.addColorStop(0.3, "rgba(" + bc.rgb[0] + "," + bc.rgb[1] + "," + bc.rgb[2] + "," + (0.62 * blink).toFixed(3) + ")");
      bg.addColorStop(1, "rgba(" + bc.rgb[0] + "," + bc.rgb[1] + "," + bc.rgb[2] + ",0)");
      fc.fillStyle = bg; fc.beginPath(); fc.arc(bx, by, br, 0, TAU); fc.fill();
    }
    fc.restore();
    // 前景漂浮微尘（比星空更快，强化近景视差）
    for (var d = 0; d < this.dust.length; d++) {
      var dp = this.dust[d];
      var dx = mod(dp.x - dp.vx * t, W + 40) - 20;
      var dy = mod(dp.y - dp.vy * t, SKY_H + 40) - 20;
      var da = dp.a * (0.55 + 0.45 * Math.sin(t * dp.tw + dp.phase));
      fc.fillStyle = "rgba(190,220,255," + Math.max(0, da).toFixed(3) + ")";
      fc.fillRect(dx - dp.r, dy - dp.r, dp.r * 2, dp.r * 2);
    }
  };

  // ---------- 主绘制：每帧只贴一次 540×760 缓存帧并放大到 1080×1520（12fps 更新），下方月面区填深色底 ----------
  SpaceBg.prototype.draw = function (ctx, t) {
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

  SpaceBg.prototype.isReady = function () { return !!this._ready; };
  SpaceBg.prototype.earthRotationAt = function (t) {
    return mod(rotateAngle(t), TAU);
  };
  SpaceBg.prototype.getState = function () {
    return {
      theme: this.theme,
      ready: !!this._ready,
      failed: !!this._failed,
      time: this._lastT,
      rotation: this.earthRotationAt(this._lastT),
      rotationDeg: (this.earthRotationAt(this._lastT) * 180 / Math.PI),
      cloudDeg: this.earthRotationAt(this._lastT) * EARTH.cloudRatio * 180 / Math.PI,
      earthFrames: this._earthFrames,
      drawCount: this._drawCount,
      landRatio: this._landRatioActual || 0
    };
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.SpaceBg = SpaceBg;
  if (typeof module !== "undefined" && module.exports) module.exports = SpaceBg;
})(typeof window !== "undefined" ? window : globalThis);