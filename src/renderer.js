// 登陆月球 v2.2 解压反馈版 · Canvas 渲染层：深空背景、月球地形、着陆区、飞船、粒子特效、HUD 仪表、全屏金句贴纸闪字（Canvas 绘制，不遮挡 DOM 结算卡）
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
  // v2.2 解压反馈默认参数（cfg.feedback 缺失时兜底；实际以 root.LUNAR_CONFIG.feedback 为准）
  var DEFAULT_FB = {
    enabled: true, slowmoMs: 200, slowmoScale: 0.05, slowmoRebound: 1.3,
    resultDelay: { success: 0.9, fail: 1.5, timeout: 1.2 },
    shake: { three: 0.32, two: 0.22, one: 0.16, crash: 1.35, timeout: 0.15 },
    flash: { three: 0.26, two: 0.20, one: 0.14, crash: 1.0, timeout: 0.15 },
    confetti: { three: 26, two: 14, one: 8 },
    text: { y: 560, maxWidth: 940, fontBase: 112, life: 0.85 }
  };
  var CONFETTI_COLORS = ["#ffd45c", "#fff6d6", "#58e08a", "#7fd3ff", "#ffb347", "#ffffff"];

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

  function Renderer(canvas, cfg) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cfg = cfg || root.LUNAR_CONFIG || {};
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
    this.sticker = null;
    this.flashColor = "255,220,180";
    this.reducedMotion = (typeof root.matchMedia === "function") ? !!root.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
    this.resize();
  }

  // v2.2：读取解压反馈配置（浅合并兜底）
  Renderer.prototype._fb = function () {
    var c = (this.cfg && this.cfg.feedback) || (root.LUNAR_CONFIG && root.LUNAR_CONFIG.feedback) || {};
    if (!c.enabled && c.enabled !== undefined) return c;
    return c.slowmoMs != null ? c : DEFAULT_FB;
  };

  // 启动 0.2 秒慢动作顿帧（仅特效时间；reducedMotion 或未启用时不生效）
  Renderer.prototype._startSlowmo = function () {
    var fb = this._fb();
    if (!fb.enabled || this.reducedMotion) { this.slowmoLeft = 0; this.fxTimeScale = 1; return; }
    var total = (fb.slowmoMs != null ? fb.slowmoMs : 200) / 1000;
    this.slowmoLeft = Math.max(total, 0);
    this.fxTimeScale = fb.slowmoScale != null ? fb.slowmoScale : 0.05;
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
      this.floatText(x, gy - 120, d.stars >= 3 ? "完美着陆！" : (d.stars === 2 ? "漂亮着陆！" : "着陆成功"), C.gold, 44);
      if (d.rewards) this.floatText(x, gy - 178, "矿石 +" + d.rewards.totalOre + (d.rewards.parts ? " · 月核零件 +" + d.rewards.parts : ""), C.green, 30);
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
            success: true, age: 0, life: tx.life || 0.85, y: tx.y || 560
          };
        }
        this.resultDelay = (fb.resultDelay || DEFAULT_FB.resultDelay).success;
      } else {
        this.resultDelay = 0.45;
      }
    } else if (ev.type === "crash") {
      var cx = Math.max(160, Math.min(920, d.x)), cy = Math.min((d.collisionGroundY != null ? d.collisionGroundY : d.y + 20) - 14, 1628);
      var fbc = this._fb();
      var funC = d.fun || {};
      var isTimeout = !!d.timeout || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; }));
      if (!isTimeout) {
        // 三层冲击波
        this.ring(cx, cy, { color: "#ffd15c", r0: 20, r1: 460, life: 0.75, width: 14 });
        this.ring(cx, cy, { color: "#ff7a3a", r0: 12, r1: 330, life: 0.6, width: 9 });
        this.ring(cx, cy, { color: "#fff1c9", r0: 6, r1: 220, life: 0.45, width: 6 });
        // 拉丝火花
        for (var k = 0; k < 56; k++) {
          this.spawn(cx, cy, { color: ["#ff7a1a", "#ffd15c", "#ff5f5f", "#fff1c9"][k % 4], shape: "streak", speed: 520, life: 1.2, gravity: 260, size: 8, drag: 0.4 });
        }
        // 船体碎片（旋转方块）
        var debrisCols = ["#e8c45a", "#c3c9d6", "#8d95a8", "#565d70", "#ff7a1a", "#c79a2e"];
        for (var dbi = 0; dbi < 30; dbi++) {
          this.spawn(cx, cy, { color: debrisCols[dbi % debrisCols.length], shape: "debris", speed: 420, life: 2.4, gravity: 560, size: 16, drag: 0.15, rotSpeed: (Math.random() - 0.5) * 22 });
        }
        // 烟尘
        for (var si = 0; si < 18; si++) this.spawn(cx + (Math.random() - 0.5) * 70, cy + (Math.random() - 0.5) * 30, { color: "#7b7f8c", shape: "smoke", speed: 140, life: 2.0, gravity: -70, size: 34, drag: 1.6 });
        this.flash = 0.8;
        this.flashColor = "255,170,120";
        this.shake = 1.0;
        this.floatText(cx, cy - 140, "坠毁！", C.red, 56);
        this.floatText(cx, cy - 84, "重摔落地 · 飞船解体", "#ffb3b3", 26);
        if (d.rewards) this.floatText(cx, cy - 190, "维修费 -" + d.rewards.repairPaid + " 矿石", "#ffb3b3", 26);
      }
      // ---------- v2.2 解压反馈（失败 / 超时） ----------
      if (fbc.enabled) {
        if (isTimeout) {
          // 超时：不炸，只轻微晃动 + 灰白闪光 + 灰烟（泄气感）
          this.flash = 0.3;
          this.flashColor = "220,225,235";
          this.shake = 0.15;
          this._spawnPuffs(8, cx, Math.min(cy, 1500) - 30, "#aab2c4", false);
          this.floatText(cx, Math.min(cy, 1500) - 100, "任务超时", C.inkDim, 44);
        } else {
          this._spawnPuffs(6, cx, cy - 30, "#e3e7ef", true); // 气球放气意象：上升白烟
          this.flash = Math.max(this.flash, (fbc.flash || DEFAULT_FB.flash).crash);
          this.flashColor = "255,170,120";
          this.shake = Math.max(this.shake, (fbc.shake || DEFAULT_FB.shake).crash);
        }
        if (!this.reducedMotion) this._startSlowmo();
        else { this.shake = 0; this.flash = 0; }
        var txC = fbc.text || DEFAULT_FB.text;
        if (funC.line) {
          this.sticker = {
            text: funC.line, label: funC.label || (isTimeout ? "超时打卡" : "轰！飞船下线"), sub: "",
            success: false, age: 0, life: txC.life || 0.85, y: txC.y || 560
          };
        }
        this.resultDelay = isTimeout ? (fbc.resultDelay || DEFAULT_FB.resultDelay).timeout : (fbc.resultDelay || DEFAULT_FB.resultDelay).fail;
      } else {
        this.resultDelay = 1.0;
      }
    } else if (ev.type === "like_fuel") {
      this.floatText((this._shipPos ? this._shipPos.x : 540), (this._shipPos ? this._shipPos.y : 600) - 60, "点赞助力 燃料+" + (d.fuelDelta || ""), C.green, 28);
    } else if (ev.type === "window") {
      var sp2 = this._shipPos || { x: 540, y: 600 };
      if (d.comboReward > 0) {
        this.floatText(sp2.x, sp2.y - 122, "全房合力 ×" + d.combo + " · 燃料 +" + d.comboReward, C.gold, 34);
        this.ring(sp2.x, sp2.y, { color: C.gold, r0: 24, r1: 210, life: 0.7, width: 5 });
      } else if (d.combo >= 3) {
        this.floatText(sp2.x, sp2.y - 110, "全房合力 ×" + d.combo, C.gold, 28);
      }
    }
  };

  // 逐档礼物差异化视觉：小星星 / 能量棒 / 护盾 / 机器人 / 超级反推 / 月球祝福
  Renderer.prototype._giftFx = function (g, col, ship, d) {
    var x = ship.x, y = ship.y, i, id = g.id || "";
    var cnt = d.count || 1;
    if (id === "star") {
      this.floatText(x, y - 96, "小星星 · 燃料 +" + (g.amount || 6) * cnt, C.gold, 34);
      for (i = 0; i < 14; i++) this.spawn(x + (Math.random() - 0.5) * 110, y + (Math.random() - 0.5) * 110, { color: i % 2 ? "#fff1c9" : C.gold, shape: "star", speed: 150, life: 1.0, gravity: -30, size: 12, drag: 1.6 });
      this.ring(x, y, { color: C.gold, r0: 20, r1: 130, life: 0.55, width: 4 });
    } else if (id === "energy") {
      this.floatText(x, y - 96, "能量棒 · 燃料 +" + (g.amount || 15) * cnt, C.green, 38);
      this.beams.push({ kind: "column", x: x, y: y, color: C.green, life: 0, maxLife: 0.75, w: 30 });
      for (i = 0; i < 26; i++) this.spawn(x + (Math.random() - 0.5) * 120, y + 30 + Math.random() * 60, { color: i % 3 === 0 ? "#eaffef" : C.green, speed: 260, life: 0.9, gravity: -420, angle: -Math.PI / 2 + (Math.random() - 0.5) * 0.5, size: 6 });
      this.ring(x, y, { color: C.green, r0: 24, r1: 170, life: 0.6, width: 5 });
    } else if (id === "shield") {
      this.floatText(x, y - 100, "能量护盾 +" + cnt, C.cyan, 38);
      this.ring(x, y, { color: C.cyan, r0: 30, r1: 300, life: 1.0, width: 8 });
      this.ring(x, y, { color: "#bfe9ff", r0: 20, r1: 200, life: 0.7, width: 5 });
      for (i = 0; i < 26; i++) {
        var a = Math.random() * Math.PI * 2;
        this.spawn(x + Math.cos(a) * 70, y + Math.sin(a) * 70, { color: C.cyan, speed: 120, life: 0.9, gravity: 0, angle: a, size: 5 });
      }
    } else if (id === "robot") {
      this.floatText(x, y - 100, "月球机器人 · 自动稳姿 " + (g.seconds || 6) * cnt + "s", C.cyan, 36);
      this.ring(x, y, { color: C.cyan, r0: 30, r1: 240, life: 0.8, width: 6 });
      for (i = 0; i < 20; i++) {
        var a2 = Math.random() * Math.PI * 2;
        this.spawn(x + Math.cos(a2) * 80, y + Math.sin(a2) * 80, { color: "#9fe8ff", shape: "streak", speed: 200, life: 0.8, gravity: 0, angle: a2, size: 5 });
      }
    } else if (id === "reverse") {
      this.floatText(x, y - 110, "超级反推!!", C.amber, 48);
      this.ring(x, y, { color: C.amber, r0: 20, r1: 420, life: 0.75, width: 12 });
      this.ring(x, y, { color: "#fff1c9", r0: 10, r1: 300, life: 0.55, width: 7 });
      for (i = 0; i < 46; i++) this.spawn(x + (Math.random() - 0.5) * 60, y + 40, { color: ["#ffd15c", "#ff7a1a", "#fff1c9"][i % 3], speed: 420, life: 1.0, gravity: 240, angle: Math.PI / 2 + (Math.random() - 0.5) * 1.0, size: 8 });
      this.flash = Math.max(this.flash, 0.28);
      this.shake = Math.max(this.shake, 0.45);
    } else if (id === "blessing") {
      this.floatText(x, y - 120, "月球祝福!!", C.gold, 52);
      this.ring(x, y, { color: C.gold, r0: 30, r1: 460, life: 1.1, width: 12 });
      this.ring(x, y, { color: "#fff1c9", r0: 20, r1: 330, life: 0.85, width: 8 });
      this.ring(x, y, { color: C.safe, r0: 10, r1: 220, life: 0.6, width: 5 });
      this.beams.push({ kind: "pillar", x: x, y: y, color: C.gold, life: 0, maxLife: 1.3, w: 150 });
      for (i = 0; i < 64; i++) this.spawn(x + (Math.random() - 0.5) * 180, y + (Math.random() - 0.5) * 120, { color: ["#ffd45c", "#fff1c9", "#ffb347", "#58e08a"][i % 4], shape: i % 3 === 0 ? "star" : "circle", speed: 300, life: 1.6, gravity: -70, size: 7, drag: 1.4 });
      this.flash = Math.max(this.flash, 0.32);
      this.shake = Math.max(this.shake, 0.28);
    } else {
      this.floatText(x, y - 96, g.name + " ×" + cnt, col, 36);
      for (i = 0; i < 22; i++) this.spawn(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 40, { color: col, speed: 260, life: 1.1, gravity: -40, size: 6 });
      this.ring(x, y, { color: col, r0: 30, r1: 260, life: 0.9, width: 7 });
    }
  };

  // ---------- 绘制：背景 ----------
  Renderer.prototype._drawBackground = function (game) {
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

    // 安全着陆区
    var safe = terrain.safe, t = this.time;
    var pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    var sy = safe.y;
    // 光柱
    var beam = ctx.createLinearGradient(0, sy - 170, 0, sy);
    beam.addColorStop(0, "rgba(89,240,160,0)");
    beam.addColorStop(1, "rgba(89,240,160," + (0.16 + 0.10 * pulse) + ")");
    ctx.fillStyle = beam;
    ctx.fillRect(safe.x0, sy - 170, safe.width, 170);
    // 平台底座
    ctx.fillStyle = "rgba(89,240,160,0.30)";
    roundRect(ctx, safe.x0, sy - 4, safe.width, 16, 8);
    ctx.fill();
    ctx.strokeStyle = C.safe;
    ctx.lineWidth = 3;
    roundRect(ctx, safe.x0, sy - 4, safe.width, 16, 8);
    ctx.stroke();
    // 中心脉冲环
    var pr = 26 + pulse * 26;
    ctx.strokeStyle = "rgba(89,240,160," + (0.9 - pulse * 0.6) + ")";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(safe.center, sy + 4, pr * 1.5, pr * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    // 信标杆
    for (var b = 0; b < 2; b++) {
      var bx = b === 0 ? safe.x0 + 6 : safe.x1 - 6;
      ctx.strokeStyle = "rgba(89,240,160,0.9)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(bx, sy); ctx.lineTo(bx, sy - 48); ctx.stroke();
      ctx.fillStyle = C.safe;
      ctx.globalAlpha = 0.5 + 0.5 * pulse;
      ctx.beginPath(); ctx.arc(bx, sy - 52, 8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = C.safe;
    ctx.font = "800 30px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("着 陆 区", safe.center, sy - 110);
    ctx.font = "600 18px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillStyle = "rgba(89,240,160,0.8)";
    ctx.fillText("垂速≤" + Math.round(game.physics.params.safeMaxVy) + " · 横速≤" + Math.round(game.physics.params.safeMaxVx), safe.center, sy - 74);
  };

  // ---------- 绘制：飞船 ----------
  Renderer.prototype._drawShip = function (game) {
    var ctx = this.ctx, p = game.physics, f = p.flags, t = this.time;
    this._shipPos = { x: p.x, y: p.y };

    // 护盾光圈
    if (game.shield > 0) {
      var sh = ctx.createRadialGradient(p.x, p.y, 30, p.x, p.y, 96);
      sh.addColorStop(0, "rgba(127,211,255,0.05)");
      sh.addColorStop(0.7, "rgba(127,211,255,0.16)");
      sh.addColorStop(1, "rgba(127,211,255,0.38)");
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.arc(p.x, p.y, 96, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(127,211,255,0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, 96, 0, Math.PI * 2); ctx.stroke();
    }
    // 自动稳姿光环
    if (f.autoSteady) {
      ctx.save();
      ctx.strokeStyle = "rgba(127,211,255," + (0.45 + 0.3 * Math.sin(t * 8)) + ")";
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.arc(p.x, p.y, 78, t * 2, t * 2 + Math.PI * 2); ctx.stroke();
      ctx.restore();
      // 环绕飞船的两只小机器人（自动稳姿期间可见）
      for (var ri = 0; ri < 2; ri++) {
        var ra = t * 2.4 + ri * Math.PI;
        var rx = p.x + Math.cos(ra) * 104, ry = p.y + Math.sin(ra) * 104;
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

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt || 0); // 仅视觉倾斜（±5°），物理姿态恒垂直

    // 反推火焰（下方大喷）
    var thrustPower = (f.thrusting ? 1 : 0) + (f.burst ? 0.9 : 0);
    if (thrustPower > 0) {
      var fl = (52 + 10 * Math.sin(t * 46) + Math.random() * 16) * thrustPower;
      var fx0 = 0, fy0 = 42;
      var fg = ctx.createLinearGradient(fx0, fy0, fx0, fy0 + fl);
      fg.addColorStop(0, "rgba(255,255,255,0.95)");
      fg.addColorStop(0.25, "rgba(255,213,92,0.9)");
      fg.addColorStop(0.65, "rgba(255,130,30,0.55)");
      fg.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-17, fy0);
      ctx.quadraticCurveTo(-9, fy0 + fl * 0.6, 0, fy0 + fl);
      ctx.quadraticCurveTo(9, fy0 + fl * 0.6, 17, fy0);
      ctx.closePath();
      ctx.fill();
      // 白芯
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(-7, fy0);
      ctx.quadraticCurveTo(-3, fy0 + fl * 0.35, 0, fy0 + fl * 0.62);
      ctx.quadraticCurveTo(3, fy0 + fl * 0.35, 7, fy0);
      ctx.closePath();
      ctx.fill();
    }
    // 平移喷口（左移时右侧喷口向右喷气 → 反作用力向左；右移反之）
    if (f.strafeLeft) this._rcsJet(ctx, 34, 4, -1, t);
    if (f.strafeRight) this._rcsJet(ctx, -34, 4, 1, t);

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

    // 顶部天线
    ctx.strokeStyle = "#cfd6e4";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, -36); ctx.lineTo(22, -60); ctx.stroke();
    ctx.fillStyle = "#ff5f5f";
    ctx.beginPath(); ctx.arc(22, -61, 4.5, 0, Math.PI * 2); ctx.fill();

    // 稳定器自动阻尼环（松开方向键后自动刹停横向漂移）
    if (f.damping) {
      ctx.strokeStyle = "rgba(127,211,255,0.65)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 高度指示线（着陆区上方小标记）
    if (game.phase === "FLYING") {
      var tele = p.telemetry(game.terrain);
      ctx.strokeStyle = "rgba(232,238,255,0.22)";
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y + 50); ctx.lineTo(p.x, game.terrain.groundY(p.x)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(232,238,255,0.8)";
      ctx.font = "600 22px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(Math.round(tele.height) + " px", p.x + 16, p.y + 90);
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
      if (p.shape === "debris") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.72);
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

  // ---------- HUD ----------
  Renderer.prototype._drawHud = function (game) {
    var ctx = this.ctx, t = this.time, p = game.physics, tele = game.telemetry();
    var zone = game.zone() || {};
    var cfg = game.cfg.physics;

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
    var remain = Math.max(0, cfg.timeLimit - shownTime);
    ctx.fillStyle = remain < 10 ? C.red : C.ink;
    ctx.fillText("剩余 " + remain.toFixed(1) + "s", 1040, 68);
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 21px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText((zone.name || "矿区") + " · " + (zone.tier || 1) + " 级矿区", 1040, 104);
    ctx.fillStyle = "rgba(120,160,255,0.18)";
    roundRect(ctx, 760, 118, 280, 8, 4); ctx.fill();
    ctx.fillStyle = remain < 10 ? C.red : C.gold;
    roundRect(ctx, 760, 118, 280 * Math.max(0.02, remain / cfg.timeLimit), 8, 4); ctx.fill();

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

    // 右侧矿区目标面板
    var vx = 746, vy = 250, vw = 300, vh = 232;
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
    ctx.fillText("3 星拿满收益", vx + vw - 20, vy + 36);
    var rows = [
      ["着陆区宽", (zone.safeWidth || 140) + " px", C.ink],
      ["矿区重力", (zone.gravity || cfg.gravity) + " px/s²", C.ink],
      ["基础矿石", "★" + (zone.baseOre || 0) + " · ★★★ ×1.6", C.gold],
      ["月核零件", (zone.baseParts || 0) > 0 ? "★" + zone.baseParts + " · ★★★ +1" : "★★★ 才掉落", (zone.baseParts || 0) > 0 ? C.cyan : C.inkDim]
    ];
    for (var r = 0; r < rows.length; r++) {
      var ry = vy + 76 + r * 38;
      ctx.textAlign = "left";
      ctx.fillStyle = C.inkDim;
      ctx.font = "600 20px 'PingFang SC','Microsoft YaHei',sans-serif";
      ctx.fillText(rows[r][0], vx + 20, ry);
      ctx.textAlign = "right";
      ctx.fillStyle = rows[r][2];
      ctx.font = "700 20px 'PingFang SC','Microsoft YaHei',sans-serif";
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

    var fuelRatio = Math.max(0, Math.min(1, tele.fuel / tele.fuelMax));
    var fuelColor = fuelRatio > 0.35 ? C.green : (fuelRatio > 0.15 ? C.yellow : C.red);
    ctx.textAlign = "left";
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 21px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("燃料", 34, py0 + 44);
    ctx.fillStyle = fuelColor;
    ctx.font = "800 38px 'PingFang SC','Microsoft YaHei',sans-serif";
    var fuelTxt = Math.round(tele.fuel) + "";
    ctx.fillText(fuelTxt, 34, py0 + 94);
    ctx.fillStyle = C.inkFaint;
    ctx.font = "600 20px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("/ " + Math.round(tele.fuelMax), 34 + ctx.measureText(fuelTxt).width + 22, py0 + 94);
    ctx.fillStyle = "rgba(120,150,220,0.2)";
    roundRect(ctx, 34, py0 + 110, 220, 14, 7); ctx.fill();
    ctx.fillStyle = fuelColor;
    roundRect(ctx, 34, py0 + 110, Math.max(4, 220 * fuelRatio), 14, 7); ctx.fill();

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
    if (inSafeCol && h < 460 && vy <= params.safeMaxVy) return { text: "对准着陆区！慢落拿三星", color: C.safe, level: "green" };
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
        var sy = p.y - 60 - ((i * 91 + step * 47) % 520);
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
    var life = st.life || 0.85, age = st.age || 0;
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
    if (w > maxW) { size = Math.max(40, Math.floor(size * maxW / w)); ctx.font = fontOf(size); }
    // 弹性砸入 → 轻微呼吸 → 上移淡出
    var scale = 1, alpha = 1, dy = 0;
    if (age < 0.12) {
      var p = Math.max(0, age / 0.12);
      var c1 = 1.70158, c3 = c1 + 1;
      var ease = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      scale = 1.55 - 0.55 * ease;
      alpha = Math.min(1, 0.25 + p * 1.6);
    } else if (age < 0.55) {
      scale = 1 + Math.sin((age - 0.12) * 12) * 0.015;
    } else {
      var p2 = Math.min(1, (age - 0.55) / Math.max(0.01, life - 0.55));
      dy = -40 * p2;
      alpha = 1 - p2;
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
    ctx.lineWidth = Math.max(8, size * 0.2);
    ctx.strokeStyle = "rgba(6,9,24,0.92)";
    ctx.strokeText(text, 0, 0);
    var grad = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
    grad.addColorStop(0, gradStops[0]); grad.addColorStop(0.55, gradStops[1]); grad.addColorStop(1, gradStops[2]);
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(3, size * 0.045);
    ctx.strokeStyle = mainCol;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = grad;
    // 逐字绘制：加一点点错落摇摆，让文字更"跳"
    var total = w, cx0 = -total / 2;
    for (var i = 0; i < len; i++) {
      var ch = chars[i];
      var cw = ctx.measureText(ch).width;
      var wobble = Math.sin((this.time * 9 + i * 0.9)) * (age < 0.6 ? 2.2 : 0);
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
    ctx.fillStyle = C.inkDim;
    ctx.font = "600 28px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("← → 平移飞船 · ↑ / 空格 主推进（手机：左下左移/右移 + 右下推）", W / 2, 950);
    ctx.fillText("矿区：" + (zone.name || "") + " · 重力 " + (zone.gravity || 130) + " px/s²", W / 2, 1000);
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

    // v2.2 慢动作：触发后 0.2s 内特效时间先 ×0.05 顿帧，再 1.3 倍回弹（真实时间计时，不影响物理与 resultDelay）
    var fb = this._fb();
    var fxDt = realDt;
    if (this.slowmoLeft > 0 && !this.reducedMotion) {
      var total = (fb.slowmoMs != null ? fb.slowmoMs : 200) / 1000;
      var sc = fb.slowmoScale != null ? fb.slowmoScale : 0.05;
      var rb = fb.slowmoRebound != null ? fb.slowmoRebound : 1.3;
      this.slowmoLeft = Math.max(0, this.slowmoLeft - realDt);
      var elapsed = total - this.slowmoLeft;
      if (this.slowmoLeft <= 0 || elapsed >= total) { this.slowmoLeft = 0; this.fxTimeScale = 1; }
      else {
        var holdEnd = total * 0.6;
        if (elapsed < holdEnd) this.fxTimeScale = sc;
        else this.fxTimeScale = sc + (rb - sc) * ((elapsed - holdEnd) / (total - holdEnd));
      }
      fxDt = realDt * this.fxTimeScale;
    } else {
      this.slowmoLeft = 0;
      this.fxTimeScale = 1;
    }
    dt = fxDt;

    // 更新粒子 / 环 / 文本 / 消息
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
    this.flash = Math.max(0, this.flash - dt * 1.8);
    this.shake = Math.max(0, this.shake - dt * 1.6);

    // 推进粒子
    if (game.phase === "FLYING") {
      var f = game.physics.flags, sp = game.physics;
      if (f.thrusting || f.burst) {
        this.thrustAcc += dt;
        while (this.thrustAcc > 0.03) {
          this.thrustAcc -= 0.03;
          this.spawn(sp.x + (Math.random() - 0.5) * 10, sp.y + 36, { color: Math.random() < 0.5 ? "#ffd15c" : "#ff8a3a", speed: 150, life: 0.5, gravity: 60, angle: Math.PI / 2 + (Math.random() - 0.5) * 0.7, size: 5 });
        }
        if (f.thrusting) {
          var gy = game.terrain.groundY(sp.x);
          if (gy - sp.y < 260 && Math.random() < 0.5) {
            this.spawn(sp.x + (Math.random() - 0.5) * 120, gy - 4, { color: "#c9c6bd", speed: 120, life: 0.7, gravity: -10, angle: Math.PI + (Math.random() - 0.5) * 1.4, size: 6 });
          }
        }
      } else this.thrustAcc = 0;
      if (f.strafeLeft || f.strafeRight) {
        var side = f.strafeLeft ? 1 : -1;
        this.spawn(sp.x + side * 30, sp.y + 4, { color: "#bfe6ff", speed: 120, life: 0.35, gravity: 0, angle: side > 0 ? 0 : Math.PI, size: 4 });
      }
      if (f.autoSteady) {
        this.steadyAcc += dt;
        while (this.steadyAcc > 0.08) {
          this.steadyAcc -= 0.08;
          var ang = Math.random() * Math.PI * 2;
          this.spawn(sp.x + Math.cos(ang) * 72, sp.y + Math.sin(ang) * 72, { color: "#7fd3ff", speed: 30, life: 0.6, gravity: -20, angle: ang + Math.PI, size: 4 });
        }
      } else this.steadyAcc = 0;
    }

    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 22 * this.shake, (Math.random() - 0.5) * 22 * this.shake);
    }
    this._drawBackground(game);
    this._drawTerrain(game);
    this._drawBeams();
    this._drawShip(game);
    this._drawFx();
    ctx.restore();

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