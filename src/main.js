// 登陆月球 v2.4.0 星际货运版 · 应用主控
// 船坞（9 档大飞船 + 极简 AI 大开关 + 手动部件折叠 + 月面补给站）/ 五星结算 / 新舰首航礼 / 分享卡与系统分享 / 补给舱投送与开箱 / 自动矿区 / 本机排行榜 / 调试台
(function () {
  "use strict";
  var cfg = window.LUNAR_CONFIG;
  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var progress = new window.Lunar.Progress(cfg, storage);
  var game = new window.Lunar.Game(cfg, progress);
  var leaderboard = new window.Lunar.Leaderboard(cfg, storage);
  // v3.1 Track B：IAA 适配层（离线 stub 不可用；抖音构建换 tt provider）
  var ads = window.Lunar.Ads ? window.Lunar.Ads.createAds(cfg, { root: window }) : null;
  var canvas = document.getElementById("game");
  // v2.4.9 太空背景主题（station-earth 空间站看地球 / deep-starfield 深空星海）：先读偏好，让渲染层启动时只创建所选主题（不浪费一份初始化时间）
  var BG_THEME_KEY = "lunar_mining_bg_theme_v1";
  var savedBgTheme = null;
  try { savedBgTheme = storage ? storage.getItem(BG_THEME_KEY) : null; } catch (e) { savedBgTheme = null; }
  var renderer = new window.Lunar.Renderer(canvas, cfg, { bgTheme: savedBgTheme });

  var $ = function (id) { return document.getElementById(id); };

  var ui = {
    screen: null, resultShown: false, statusAcc: 1, lastRank: null, lastResult: null,
    partsOpen: false, rankTab: "top", rankFrom: "hangar", clearArmed: false, clearTimer: null,
    consoleOpen: null, lastFun: null,
    aiLastReport: null, aiRunning: false, // v3.0.1：AI 检测（不再有自动升级开关；aiLastReport 存最近一次「AI检测」结果）
    pendingCeremony: false, lastCeremony: null, seenTier: 1, ceremonyActive: false, ceremonyTimers: [],
    supplyOpen: false, supply: null, confetti: null, share: null,
    lastTickSec: 999, fuelWarned: false, dailyMode: false
  };

  // ---------- 本地偏好 ----------
  var PARTS_PREF_KEY = "lunar_mining_parts_pref_v1";
  var SEEN_TIER_KEY = "lunar_mining_seen_tier_v1";
  // v3.0.1：「AI升级」大开关已改为「AI检测」（按失误对症加强，不再自动升级），旧的自动开关键顺手清掉
  var AI_AUTO_LEGACY_KEY = (cfg.aiUpgrade && cfg.aiUpgrade.autoKey) || "lunar_mining_ai_auto_v1";
  (function loadPrefs() {
    // 手动升级部件：每次进入都默认收起（不再从本地偏好恢复“展开”，避免老用户一进来就是展开态）
    try { if (storage) storage.removeItem(PARTS_PREF_KEY); } catch (e) { /* ignore */ }
    ui.partsOpen = false;
    try { if (storage) storage.removeItem(AI_AUTO_LEGACY_KEY); } catch (e) { /* ignore */ }
    try {
      var rawSeen = storage ? parseInt(storage.getItem(SEEN_TIER_KEY), 10) : NaN;
      ui.seenTier = (rawSeen >= 1 && rawSeen <= 9) ? rawSeen : progress.shipTier();
    } catch (e) { ui.seenTier = 1; }
  })();
  function savePartsPref() { try { if (storage) storage.setItem(PARTS_PREF_KEY, JSON.stringify({ open: !!ui.partsOpen })); } catch (e) { /* ignore */ } }
  function markSeenTier(t) { ui.seenTier = Math.max(ui.seenTier, t | 0); try { if (storage) storage.setItem(SEEN_TIER_KEY, String(ui.seenTier)); } catch (e) { /* ignore */ } }

  // ---------- v2.4.9 太空背景主题：记住选择（启动恢复已在创建 renderer 时通过 opts.bgTheme 完成；无效 / 加载失败的旧偏好顺手清掉） ----------
  ui.bgTheme = renderer.bgTheme || "station-earth";
  if (savedBgTheme && savedBgTheme !== renderer.bgTheme) { try { if (storage) storage.removeItem(BG_THEME_KEY); } catch (e) { /* ignore */ } }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; });
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function nowStr() { var d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()); }
  function fmtDay() { var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }

  function log(text) {
    var el = $("log");
    if (!el) return;
    var d = document.createElement("div");
    d.className = "entry";
    d.innerHTML = '<span class="t">' + nowStr() + "</span>" + esc(text);
    el.appendChild(d);
    while (el.children.length > 90) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }

  function toast(text, kind) {
    var layer = $("toast-layer");
    if (!layer) return;
    var d = document.createElement("div");
    d.className = "toast" + (kind ? " " + kind : "");
    d.textContent = text;
    layer.appendChild(d);
    while (layer.children.length > 3) layer.removeChild(layer.firstChild);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1800);
  }

  function copyText(text) {
    text = String(text || "");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px"; ta.style.top = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  // =====================================================================
  // 合成音效（WebAudio，无外部资源）
  // =====================================================================
  var sound = {
    ctx: null, master: null, engineGain: null, enabled: true,
    resultGain: null, _resultNodes: [],
    ensure: function () {
      if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume().catch(function () {}); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
        var len = this.ctx.sampleRate * 2;
        var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
        var src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        var filt = this.ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 260;
        this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
        src.connect(filt); filt.connect(this.engineGain); this.engineGain.connect(this.master);
        src.start();
      } catch (e) { this.ctx = null; }
    },
    setThrust: function (level) {
      if (!this.ctx || !this.engineGain) return;
      var v = this.enabled ? Math.min(0.5, level * 0.26) : 0;
      this.engineGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.06);
    },
    tone: function (freq, dur, type, vol, when) {
      if (!this.ctx || !this.enabled) return;
      var t0 = this.ctx.currentTime + (when || 0);
      var o = this.ctx.createOscillator(); var g = this.ctx.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.03);
    },
    noise: function (dur, vol) {
      if (!this.ctx || !this.enabled) return;
      var n = Math.floor(this.ctx.sampleRate * dur);
      var buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var s = this.ctx.createBufferSource(); s.buffer = buf;
      var f = this.ctx.createBiquadFilter(); f.type = "lowpass";
      f.frequency.setValueAtTime(1100, this.ctx.currentTime);
      f.frequency.exponentialRampToValueAtTime(110, this.ctx.currentTime + dur);
      var g = this.ctx.createGain(); g.gain.value = vol || 0.4;
      s.connect(f); f.connect(g); g.connect(this.master); s.start();
    },
    tick: function () { this.tone(640, 0.06, "square", 0.05, 0); },
    blip: function () { this.tone(480, 0.12, "sine", 0.12, 0); },
    upgrade: function () { this.tone(523, 0.16, "triangle", 0.18, 0); this.tone(659, 0.16, "triangle", 0.18, 0.08); this.tone(784, 0.3, "triangle", 0.2, 0.16); },
    land: function () { this.tone(523, 0.3, "triangle", 0.2, 0); this.tone(659, 0.3, "triangle", 0.2, 0.12); this.tone(784, 0.5, "triangle", 0.22, 0.24); },
    crash: function () { this.noise(1.3, 0.62); this.tone(110, 0.8, "sawtooth", 0.3, 0); this.tone(55, 1.0, "sine", 0.34, 0.02); this.tone(40, 0.5, "square", 0.12, 0.16); this.tone(28, 0.6, "sine", 0.22, 0.3); },
    // v2.4 倒计时滴答（最后 3 秒音调更高）、燃料不足提醒
    countdownTick: function (sec) {
      if (!this.enabled) return;
      this.ensure();
      if (sec <= 3) { this.tone(1180, 0.09, "square", 0.10, 0); this.tone(1760, 0.06, "triangle", 0.07, 0.05); }
      else this.tone(880, 0.06, "triangle", 0.08, 0);
    },
    fuelLow: function () {
      if (!this.enabled) return;
      this.ensure();
      this.tone(700, 0.10, "square", 0.08, 0); this.tone(700, 0.10, "square", 0.08, 0.16);
      this.tone(520, 0.16, "square", 0.07, 0.32);
    },
    supplyLand: function () {
      if (!this.enabled) return; this.ensure();
      this.tone(160, 0.22, "sine", 0.28, 0, 0); this.noise(0.35, 0.28);
      this.tone(523, 0.14, "triangle", 0.12, 0.12); this.tone(784, 0.2, "triangle", 0.12, 0.22);
    },
    supplyOpen: function () {
      if (!this.enabled) return; this.ensure();
      var ns = [523, 659, 784, 1047, 1319];
      for (var i = 0; i < ns.length; i++) this.tone(ns[i], 0.2, "triangle", 0.16, i * 0.07);
      this.tone(1568, 0.3, "sine", 0.10, 0.38);
    },
    rewardPop: function () { if (this.enabled) this.tone(880, 0.08, "triangle", 0.10, 0); },
    // v3.1 Juice：擦肩连击（音调随连击递增）/ 对准轻提示
    dodge: function (combo) {
      if (!this.enabled) return; this.ensure();
      var n = Math.max(1, combo || 1);
      var f = 520 + 90 * Math.min(n - 1, 6);
      this.tone(f, 0.08, "square", 0.07, 0);
      if (n >= 3) this.tone(f * 1.25, 0.07, "triangle", 0.06, 0.05);
    },
    targetPing: function () { if (this.enabled) { this.ensure(); this.tone(880, 0.06, "sine", 0.06, 0); } },

    // ---------- v2.2 解压反馈：结算音（独立 resultGain，切屏可停） ----------
    _resultBus: function () {
      if (!this.ctx || !this.enabled) return null;
      if (!this.resultGain) {
        this.resultGain = this.ctx.createGain();
        this.resultGain.gain.value = 1;
        this.resultGain.connect(this.master);
        this._resultNodes = [];
      }
      return this.resultGain;
    },
    stopResult: function () {
      var now = 0;
      try { now = this.ctx ? this.ctx.currentTime : 0; } catch (e) {}
      var nodes = this._resultNodes || [];
      for (var i = 0; i < nodes.length; i++) { try { nodes[i].stop(now); } catch (e) {} }
      this._resultNodes = [];
      if (this.resultGain) {
        try { this.resultGain.gain.cancelScheduledValues(now); this.resultGain.gain.setValueAtTime(0.0001, now); } catch (e) {}
        var g = this.resultGain; this.resultGain = null;
        setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 80);
      }
    },
    rTone: function (freq, dur, type, vol, when, opt) {
      var bus = this._resultBus();
      if (!bus) return;
      opt = opt || {};
      var ctx = this.ctx, t0 = ctx.currentTime + (when || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, t0);
      if (opt.freqEnd != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.freqEnd), t0 + dur);
      var last = o;
      if (opt.lowpassFrom != null) {
        var f = ctx.createBiquadFilter(); f.type = "lowpass";
        f.frequency.setValueAtTime(opt.lowpassFrom, t0);
        f.frequency.exponentialRampToValueAtTime(Math.max(60, opt.lowpassTo || 300), t0 + dur);
        last.connect(f); last = f;
      }
      if (opt.pan != null && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner(); p.pan.value = opt.pan; last.connect(p); last = p;
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      last.connect(g); g.connect(bus);
      o.start(t0); o.stop(t0 + dur + 0.05);
      this._resultNodes.push(o);
      if (opt.vibrato) {
        var lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = opt.vibrato.rate || 10;
        lg.gain.value = opt.vibrato.depth || 10;
        lfo.connect(lg); lg.connect(o.frequency);
        lfo.start(t0); lfo.stop(t0 + dur + 0.05);
        this._resultNodes.push(lfo);
      }
    },
    rNoise: function (dur, vol, when, f0, f1, filterType) {
      var bus = this._resultBus();
      if (!bus) return;
      var ctx = this.ctx, t0 = ctx.currentTime + (when || 0);
      var n = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, Math.max(1, n), ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var s = ctx.createBufferSource(); s.buffer = buf;
      var f = ctx.createBiquadFilter(); f.type = filterType || "lowpass";
      f.frequency.setValueAtTime(f0 || 1100, t0);
      if (f1 != null) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
      var g = ctx.createGain(); g.gain.value = vol || 0.4;
      s.connect(f); f.connect(g); g.connect(bus);
      s.start(t0);
      this._resultNodes.push(s);
    },
    _bells: function (notes, count, startAt, step, panSpread) {
      for (var i = 0; i < count; i++) {
        var f = notes[(i * 3 + Math.floor(Math.random() * 2)) % notes.length];
        this.rTone(f, 0.22, "sine", 0.09, startAt + i * step + Math.random() * 0.03, { pan: panSpread ? (i % 2 ? 0.45 : -0.45) : 0 });
      }
    },
    resultSuccess: function (stars, firstClear, combo) {
      if (!this.enabled) return;
      this.stopResult();
      var s = stars >= 5 ? 5 : (stars === 4 ? 4 : (stars === 3 ? 3 : (stars === 2 ? 2 : 1)));
      // ① 落地闷响
      this.rTone(98, 0.28, "sine", 0.30, 0, { freqEnd: 48 });
      // ② 上行音（1★ 两音 / 2–3★ 三音 / 4–5★ 四音）
      var up = s === 1 ? [523, 659] : (s >= 4 ? [523, 659, 784, 1047] : [523, 659, 784]);
      for (var i = 0; i < up.length; i++) this.rTone(up[i], 0.18, "triangle", 0.20, 0.02 + i * 0.11);
      // ③ 3★+ 琶音
      if (s >= 3) {
        var arp = [523, 659, 784, 1047];
        for (var j = 0; j < arp.length; j++) {
          this.rTone(arp[j], 0.16, "triangle", 0.15, 0.30 + j * 0.09);
          this.rTone(arp[j], 0.14, "square", 0.05, 0.30 + j * 0.09);
        }
      }
      // ④ 4★/5★ 号角 + 高频铃音 + 月神金钟
      if (s >= 4) {
        var horn = [[392, 0.46], [523, 0.60], [659, 0.74], [784, 0.88]];
        for (var h = 0; h < horn.length; h++) this.rTone(horn[h][0], 0.42, "sawtooth", 0.07, horn[h][1], { lowpassFrom: 1500, lowpassTo: 900 });
        this.rTone(1047, 0.9, "sine", 0.14, 0.90);
        this.rTone(1319, 0.9, "sine", 0.10, 0.96);
      }
      if (s >= 5) {
        // 月神认证：钟声三连 + 彩带琶音
        var bell = [1319, 1568, 1976, 2637, 3136];
        for (var b = 0; b < bell.length; b++) this.rTone(bell[b], 1.1, "sine", 0.10, 1.05 + b * 0.10);
        this._bells(bell, 10, 1.25, 0.05, true);
      }
      var bells = [1319, 1568, 1760, 2093, 2349, 2637];
      this._bells(bells, s >= 4 ? 8 : (s === 3 ? 6 : (s === 2 ? 3 : 1)), 0.42, 0.055, true);
      if (firstClear) {
        this.rTone(2093, 0.25, "sine", 0.10, 0.55);
        this.rTone(2637, 0.20, "sine", 0.08, 0.67);
      }
      if (combo) {
        var chords = [[523, 659], [587, 784], [659, 880]];
        for (var c = 0; c < chords.length; c++) {
          for (var q = 0; q < 2; q++) {
            this.rTone(chords[c][q], 0.13, "square", 0.06, 0.62 + c * 0.14);
            this.rTone(chords[c][q], 0.13, "triangle", 0.09, 0.62 + c * 0.14);
          }
        }
      }
    },
    resultFail: function (kind, repairPaid) {
      if (!this.enabled) return;
      this.stopResult();
      var timeout = kind === "timeout";
      var fb = cfg.feedback || {};
      var fx = fb.failFx || {};
      var useFx = fx.enabled !== false && fb.enabled !== false;
      if (!timeout) {
        if (useFx) {
          this.rTone(60, 0.9, "sine", 0.55, 0, { freqEnd: 35 });
          this.rNoise(0.5, 0.5, 0, 900, 200, "bandpass");
          this.rNoise(0.08, 0.22, 0.02, 1800, 1200, "bandpass");
          this.rNoise(0.08, 0.2, 0.12, 2600, 1800, "bandpass");
          this.rNoise(0.10, 0.2, 0.22, 3400, 2400, "bandpass");
          this.rTone(420, 0.35, "triangle", 0.16, 0.04, { freqEnd: 220 });
          this.rTone(90, 0.16, "sine", 0.26, 0.35, { freqEnd: 50 });
          this.rNoise(0.10, 0.2, 0.35, 700, 300, "bandpass");
          this.rTone(70, 0.2, "sine", 0.22, 0.60, { freqEnd: 40 });
          this.rNoise(0.13, 0.18, 0.60, 600, 240, "bandpass");
          this.rTone(392, 0.30, "triangle", 0.16, 0.50, { lowpassFrom: 1400, lowpassTo: 900 });
          this.rTone(311, 0.30, "triangle", 0.16, 0.78, { lowpassFrom: 1300, lowpassTo: 850 });
          this.rTone(233, 0.34, "triangle", 0.17, 1.06, { lowpassFrom: 1200, lowpassTo: 760 });
          this.rTone(520, 0.55, "triangle", 0.14, 0.35, { freqEnd: 90, vibrato: { rate: 11, depth: 14 }, lowpassFrom: 1400, lowpassTo: 300 });
          this.rTone(196, 0.12, "sine", 0.18, 1.50, { freqEnd: 150 });
          this.rNoise(0.05, 0.14, 1.50, 900, 900, "bandpass");
        } else {
          this.rNoise(1.3, 0.62, 0, 1100, 110);
          this.rTone(110, 0.8, "sawtooth", 0.30, 0, { freqEnd: 60 });
          this.rTone(55, 1.0, "sine", 0.34, 0.02, { freqEnd: 28 });
          this.rTone(40, 0.5, "square", 0.12, 0.16);
          this.rTone(28, 0.6, "sine", 0.22, 0.30);
          this.rTone(520, 0.55, "triangle", 0.18, 0.35, { freqEnd: 90, vibrato: { rate: 11, depth: 14 }, lowpassFrom: 1400, lowpassTo: 300 });
          this.rTone(196, 0.12, "sine", 0.20, 1.0, { freqEnd: 150 });
          this.rNoise(0.05, 0.16, 1.0, 900, 900, "bandpass");
        }
      } else {
        this.rTone(420, 0.45, "triangle", 0.12, 0, { freqEnd: 110, vibrato: { rate: 9, depth: 10 }, lowpassFrom: 1200, lowpassTo: 320 });
        if (useFx) {
          this.rTone(800, 0.04, "square", 0.06, 0.55);
          this.rTone(800, 0.04, "square", 0.06, 0.75);
        }
        this.rTone(1047, 0.20, "triangle", 0.14, 1.20);
        this.rTone(784, 0.35, "triangle", 0.14, 1.40);
      }
    }
  };

  // =====================================================================
  // 舞台缩放
  // =====================================================================
  var TOUCH_RESERVE = 152;
  var NARROW_MQ = "(max-width: 820px)";
  function isNarrow() { return !!(window.matchMedia && window.matchMedia(NARROW_MQ).matches); }
  function fitStage() {
    var wrap = $("stage-wrap");
    if (!wrap) return;
    var w = wrap.clientWidth, h = wrap.clientHeight;
    var narrow = isNarrow();
    var reserve = narrow ? TOUCH_RESERVE : 0;
    var s = Math.min((w - 24) / 1080, (h - 24 - reserve) / 1920);
    if (!(s > 0)) s = 1;
    $("stage-box").style.transform = "translateY(" + (-reserve / 2).toFixed(1) + "px) scale(" + s.toFixed(4) + ")";
  }

  // =====================================================================
  // 界面切换
  // =====================================================================
  var SCREENS = ["hangar", "result", "rank"];
  function hideScreens() {
    SCREENS.forEach(function (n) { var el = $("screen-" + n); if (el) el.classList.add("hidden"); });
    ui.screen = null;
    ui.clearArmed = false;
  }
  function showScreen(name) {
    SCREENS.forEach(function (n) { var el = $("screen-" + n); if (el) el.classList.toggle("hidden", n !== name); });
    ui.screen = name;
    if (name === "hangar") { ui.partsOpen = false; renderHangar(); }
    else if (name === "result") { if (game.result) renderResult(game.result); }
    else if (name === "rank") renderRank();
  }
  function maxScore() { return progress.maxScore(); }

  // =====================================================================
  // 属性与文案
  // =====================================================================
  function effectLine(id, lv) {
    var p = cfg.physics, m = cfg.modifiers, e = lv - 1;
    if (id === "engine") {
      return "推力 " + Math.round(p.thrust * Math.pow(m.engineThrustMultPerLevel, e)) + " px/s² · 耗油 " + (p.fuelPushPerSec * Math.pow(m.engineFuelMultPerLevel, e)).toFixed(2) + " L/s";
    }
    if (id === "tank") return "燃料上限 " + Math.round(m.tankFuelBase * Math.pow(m.tankFuelMultPerLevel, e)) + " L";
    if (id === "gear") {
      return "垂速≤" + Math.round(p.safeMaxVy + m.gearVyPerLevel * e) + " · 横速≤" + Math.round(p.safeMaxVx + m.gearVxPerLevel * e) + " · 近月精控 −" + Math.round(m.nearGroundPrecisionPerLevel * e * 100) + "%";
    }
    if (id === "stabilizer") {
      return "自动刹停 " + (p.strafeDamp + m.stabilizerDampPerLevel * e).toFixed(2) + " /s · 近月再 +" + (m.nearGroundDampPerLevel * e).toFixed(2);
    }
    if (id === "rcs") {
      return "平移加速 " + Math.round(p.strafeAccel * Math.pow(m.rcsAccelMultPerLevel, e)) + " · 耗油 " + (p.fuelStrafePerSec * Math.pow(m.rcsFuelMultPerLevel, e)).toFixed(2) + " L/s";
    }
    if (id === "drill") {
      return "矿石 +" + Math.round(m.drillOrePerLevel * e * 100) + "% · 月核零件 +" + progress.drillPartsBonus(lv);
    }
    return "";
  }

  function fillResBar(prefix) {
    var s = progress.state;
    if ($(prefix + "-ore")) $(prefix + "-ore").textContent = s.ore;
    if ($(prefix + "-parts")) $(prefix + "-parts").textContent = s.parts;
    if ($(prefix + "-score")) $(prefix + "-score").textContent = progress.score() + "/" + maxScore();
  }

  function synthLevelsForTier(tier) {
    var th = (cfg.shipLevels && cfg.shipLevels.thresholds) || [6, 12, 18, 24, 30, 36, 42, 48, 54];
    var target = th[Math.max(0, Math.min(th.length - 1, tier - 1))];
    var order = cfg.partOrder || [];
    var levels = {};
    order.forEach(function (id) { levels[id] = 1; });
    var remaining = Math.max(0, target - order.length);
    var i = 0;
    while (remaining > 0) {
      var id = order[i % order.length];
      if (levels[id] < (cfg.partMaxLevel || 9)) { levels[id] += 1; remaining -= 1; }
      i++;
      if (i > 500) break;
    }
    return levels;
  }
  function statsForLevels(levels, drillLv) {
    var base = window.Lunar.AiAdvisor && window.Lunar.AiAdvisor._statsFor ? window.Lunar.AiAdvisor._statsFor(cfg, levels) : progress.shipStats();
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    out.drillParts = progress.drillPartsBonus(drillLv || levels.drill || 1);
    out.nearGroundHeight = cfg.modifiers.nearGroundHeight;
    return out;
  }

  // 性能对比条（旧 → 新）
  function cmpItems(before, after) {
    if (!before || !after) return [];
    function item(label, from, to, better) {
      var changed = String(from) !== String(to);
      var good = changed && (better === "down" ? to < from : to > from);
      return { label: label, from: from, to: to, changed: changed, good: good };
    }
    var items = [
      item("引擎推力", Math.round(before.thrust), Math.round(after.thrust), "up"),
      item("燃料上限", Math.round(before.fuelMax) + " L", Math.round(after.fuelMax) + " L", "up"),
      item("主推油耗", before.fuelPushPerSec.toFixed(2) + " L/s", after.fuelPushPerSec.toFixed(2) + " L/s", "down"),
      item("安全垂速", "≤" + Math.round(before.safeMaxVy), "≤" + Math.round(after.safeMaxVy), "up"),
      item("安全横速", "≤" + Math.round(before.safeMaxVx), "≤" + Math.round(after.safeMaxVx), "up"),
      item("近月精控", "−" + Math.round((before.nearGroundPrecision || 0) * 100) + "%", "−" + Math.round((after.nearGroundPrecision || 0) * 100) + "%", "up"),
      item("平移加速", Math.round(before.strafeAccel), Math.round(after.strafeAccel), "up"),
      item("自动刹停", before.strafeDamp.toFixed(2) + "/s", after.strafeDamp.toFixed(2) + "/s", "up"),
      item("钻探加成", "+" + Math.round((before.drillOrePct || 0) * 100) + "%", "+" + Math.round((after.drillOrePct || 0) * 100) + "%", "up")
    ];
    return items;
  }

  // =====================================================================
  // 船坞界面
  // =====================================================================
  var TIER_FLOAT_TAGS = {
    5: ["✦ 流动金纹", "⚠ 舷侧警示灯"],
    6: ["💡 青色 LED 灯带", "◎ 环形能量光环"],
    7: ["☀ 金太阳翼", "✦ 翼尖粒子"],
    8: ["📡 旋转雷达碟", "◭ 扫描扇面 · 双信标"],
    9: ["🪽 能量光翼", "🌙 旋转金月环 · 星尘"]
  };
  function renderHangar() {
    fillResBar("hangar");
    var score = progress.score();
    var ti = progress.shipTierInfo();
    var canName = progress.canNameShip();
    var shipName = progress.displayShipName();
    if ($("ship-level")) {
      $("ship-level").innerHTML = "登月舱 Lv." + ti.tier + " " + esc(ti.name) + (canName && progress.state.shipName ? ' <span class="sn-custom">✦ ' + esc(progress.state.shipName) + "</span>" : "") + " · 评分 " + score + "/" + maxScore();
    }
    var renameBtn = $("btn-rename");
    if (renameBtn) renameBtn.classList.toggle("hidden", !canName);
    var svgWrap = $("ship-visual");
    if (svgWrap && window.Lunar.ShipArt) {
      if (svgWrap.getAttribute("data-tier") !== String(ti.tier) || svgWrap.innerHTML.length < 50) {
        svgWrap.innerHTML = window.Lunar.ShipArt.svg(ti.tier, { detail: true, animate: true });
        svgWrap.setAttribute("data-tier", String(ti.tier));
      }
    }
    var badge = $("ship-lv-badge");
    if (badge) badge.textContent = "Lv." + ti.tier;
    var tags = $("ship-float-tags");
    if (tags) {
      var arr = TIER_FLOAT_TAGS[ti.tier] || [];
      var th = '<button id="btn-cer-replay" class="ship-tag-btn" type="button" title="回看新舰首航礼">🎬 回看首航礼</button>';
      for (var i = 0; i < arr.length; i++) th += '<span class="ship-tag">' + esc(arr[i]) + "</span>";
      // v3.1 N3：职业倾向标签 + 洗点入口
      if (progress.careerEnabled()) {
        var cs = progress.careerSummary();
        var cIcon = cs.hybrid ? "⚖" : (cs.line === "steady" ? "🛰" : cs.line === "rich" ? "⛏" : "🚀");
        th += '<span class="ship-tag career-tag" title="改装方向倾向">' + cIcon + " " + esc(cs.label) + "</span>";
        var resetCost = (cfg.career.reset && cfg.career.reset.oreCost) || 30;
        var resetDisabled = progress.state.ore < resetCost ? " disabled" : "";
        th += '<button id="btn-career-reset" class="ship-tag-btn" type="button" title="清空改装方向倾向（部件等级保留）">🔄 洗点（' + resetCost + " 矿）</button>";
      }
      tags.innerHTML = th;
    }
    var tierNext = $("ship-tier-next");
    if (tierNext) {
      tierNext.textContent = ti.maxed ? "已达最高外观 Lv.9 月神号 · 全部部件满级！" : ("下一级外观：评分 " + ti.nextScore + " 解锁 Lv." + ti.nextTier + " " + ti.nextName + "（还差 " + ti.toNext + " 评分）");
    }
    var np = $("ship-next-preview");
    if (np) {
      if (ti.maxed) {
        np.innerHTML = '<div class="np-txt"><b>🌕 月神号已完工</b>　Lv.9 终极形态 · 全维度拉满</div>';
      } else {
        var curTh = (cfg.shipLevels && cfg.shipLevels.thresholds) || [6, 12, 18, 24, 30, 36, 42, 48, 54];
        var fromScore = curTh[ti.tier - 1] || 6, toScore = ti.nextScore;
        var pct = Math.max(4, Math.min(100, Math.round((score - fromScore) / Math.max(1, toScore - fromScore) * 100)));
        var nextSvg = window.Lunar.ShipArt ? window.Lunar.ShipArt.svg(ti.nextTier, { detail: false, animate: false, width: 74, height: 100 }) : "";
        np.innerHTML = '<div class="np-svg">' + nextSvg + '</div><div class="np-txt">下一档剪影 · <b>Lv.' + ti.nextTier + " " + esc(ti.nextName) + '</b>（还差 ' + ti.toNext + ' 评分）<div class="np-bar"><i style="width:' + pct + '%"></i></div></div>';
      }
    }
    var st = progress.shipStats();
    if ($("ship-stats")) {
      $("ship-stats").innerHTML =
        '<span class="stat-chip">引擎推力<b>' + Math.round(st.thrust) + '</b></span>' +
        '<span class="stat-chip">燃料上限<b>' + Math.round(st.fuelMax) + ' L</b></span>' +
        '<span class="stat-chip">主推油耗<b>' + st.fuelPushPerSec.toFixed(2) + ' L/s</b></span>' +
        '<span class="stat-chip">安全垂速<b>≤' + Math.round(st.safeMaxVy) + '</b></span>' +
        '<span class="stat-chip">安全横速<b>≤' + Math.round(st.safeMaxVx) + '</b></span>' +
        '<span class="stat-chip">近月精控<b>−' + Math.round(st.nearGroundPrecision * 100) + '%</b></span>' +
        '<span class="stat-chip">平移加速<b>' + Math.round(st.strafeAccel) + '</b></span>' +
        '<span class="stat-chip">自动刹停<b>' + st.strafeDamp.toFixed(2) + '/s</b></span>' +
        '<span class="stat-chip">钻探加成<b>+' + Math.round(st.drillOrePct * 100) + '%</b></span>';
    }

    renderParts();
    renderAiCard();
    renderSupplyCard();
    updateZoneLine();
  }

  function getPartsSummary() {
    var total = (cfg.partOrder || []).length, aff = 0, maxed = 0;
    (cfg.partOrder || []).forEach(function (id) {
      var info = progress.upgradeInfo(id);
      if (!info) return;
      if (info.canAfford) aff++;
      if (info.maxed) maxed++;
    });
    return { total: total, aff: aff, maxed: maxed };
  }

  function renderParts() {
    var html = "";
    (cfg.partOrder || []).forEach(function (id) {
      var info = progress.upgradeInfo(id);
      if (!info) return;
      var cur = effectLine(id, info.level);
      var nx = info.maxed ? "已达到最高等级" : "下一级：" + effectLine(id, info.level + 1);
      var costTxt = info.maxed ? "已满级" : (info.next.ore + " 矿石" + (info.next.parts ? " + " + info.next.parts + " 月核零件" : ""));
      var btnTxt = info.maxed ? "已满级" : (info.canAfford ? "升级 →" : (info.reason === "not_enough_parts" ? "缺零件" : "矿石不足"));
      html += '<div class="part-card' + (info.maxed ? " maxed" : "") + '">' +
        '<div class="part-head"><span class="part-name">' + esc(info.name) + '</span><span class="part-lv">Lv.' + info.level + '</span></div>' +
        '<div class="part-desc">' + esc(info.desc) + '</div>' +
        '<div class="part-effect"><small>当前</small>' + esc(cur) + '</div>' +
        '<div class="part-next">' + esc(nx) + '</div>' +
        '<div class="part-foot"><span class="part-cost' + (info.maxed ? " max" : (info.canAfford ? "" : " poor")) + '">' + esc(costTxt) + '</span>' +
        '<button class="btn small' + (info.canAfford ? " primary" : "") + '" data-upgrade="' + id + '"' + (info.maxed ? " disabled" : "") + '>' + esc(btnTxt) + '</button></div>' +
        '</div>';
    });
    if ($("parts-grid")) $("parts-grid").innerHTML = html;
    syncPartsPanel();
  }

  function openPartsModal() {
    var m = $("modal-parts");
    if (!m) return;
    renderParts();
    renderAiCard();
    m.classList.remove("hidden");
  }
  function closePartsModal() {
    if ($("modal-parts")) $("modal-parts").classList.add("hidden");
  }

  // =====================================================================
  // v2.4.9 太空背景主题选择（船坞「🌌 太空背景」弹窗：两张实时预览卡片，点卡片立即切换并记住）
  // =====================================================================
  var BG_THEMES = [
    { id: "station-earth", ico: "🌍", name: "空间站看地球", badge: "默认",
      desc: "像从空间站舷窗望向蔚蓝地球：银河斜贯夜空，三层视差星空缓缓漂移，地球 220 秒自转一圈，夜面城市灯光点点亮起。",
      feats: ["220s 自转地球", "晨昏线 · 城市灯光", "空间站桁架与信标"] },
    { id: "deep-starfield", ico: "🌌", name: "深空星海", badge: "新增",
      desc: "星际巡航视角：紫青双色星云之间，银河带斜穿天际，远处螺旋星系缓缓旋转，环状行星悬浮，彗星拖着长尾掠过星海。",
      feats: ["螺旋星系旋转", "三层星流拖尾", "环状行星 · 彗星"] }
  ];
  function bgThemeMeta(id) {
    for (var i = 0; i < BG_THEMES.length; i++) if (BG_THEMES[i].id === id) return BG_THEMES[i];
    return BG_THEMES[0];
  }
  // 只绘制「卡片缩略图」：拿到主题实例后直接 draw() 到 360×640 的预览画布（走同一套背景渲染，所见即所得）
  function paintBgPreviews() {
    BG_THEMES.forEach(function (t) {
      var cv = document.querySelector('.bgtheme-canvas[data-bg-canvas="' + t.id + '"]');
      if (!cv || !cv.getContext) return;
      var c = cv.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      var inst = null;
      try { inst = renderer._ensureBgTheme ? renderer._ensureBgTheme(t.id) : null; } catch (e) { inst = null; }
      if (!inst) { c.fillStyle = "#050816"; c.fillRect(0, 0, cv.width, cv.height); return; }
      var pvT = t.id === "station-earth" ? 8.5 : 24.0; // 预览定格时刻：地球转到美洲+夜面城市灯；深空星海的彗星正好飞到天空中部
      c.save();
      c.setTransform(cv.width / 1080, 0, 0, cv.height / 1920, 0, 0);
      try { inst.draw(c, pvT); } catch (e) { /* ignore */ }
      c.restore();
    });
  }
  function renderBgThemeList() {
    var host = $("bgtheme-list");
    if (!host) return;
    var cur = renderer.bgTheme || "station-earth";
    var html = "";
    BG_THEMES.forEach(function (t) {
      var active = t.id === cur;
      html += '<button type="button" class="bgtheme-card' + (active ? " active" : "") + '" data-bg-theme="' + esc(t.id) + '" aria-pressed="' + (active ? "true" : "false") + '">' +
        '<span class="bgtheme-preview"><canvas class="bgtheme-canvas" width="360" height="640" data-bg-canvas="' + esc(t.id) + '"></canvas>' +
        '<span class="bgtheme-using">✓ 使用中</span></span>' +
        '<span class="bgtheme-card-head"><span class="bgtheme-ico" aria-hidden="true">' + t.ico + '</span><b class="bgtheme-name">' + esc(t.name) + '</b><em class="bgtheme-badge">' + esc(t.badge) + '</em></span>' +
        '<span class="bgtheme-desc">' + esc(t.desc) + '</span>' +
        '<span class="bgtheme-feats">' + t.feats.map(function (f) { return '<i>' + esc(f) + '</i>'; }).join("") + '</span>' +
        '</button>';
    });
    host.innerHTML = html;
    paintBgPreviews();
  }
  function openBgThemeModal() {
    var m = $("modal-bgtheme");
    if (!m) return;
    renderBgThemeList();
    m.classList.remove("hidden");
  }
  function closeBgThemeModal() {
    if ($("modal-bgtheme")) $("modal-bgtheme").classList.add("hidden");
  }
  function syncBgThemeCards() {
    var cur = renderer.bgTheme || "station-earth";
    var cards = document.querySelectorAll("#bgtheme-list .bgtheme-card");
    for (var i = 0; i < cards.length; i++) {
      var on = cards[i].getAttribute("data-bg-theme") === cur;
      cards[i].classList.toggle("active", on);
      cards[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    var btn = $("btn-bg-theme");
    if (btn) btn.title = "当前太空背景：" + bgThemeMeta(cur).name;
  }
  // 应用太空背景主题：切换背景渲染 + 记住选择 + 刷新卡片高亮；失败保持原主题并提示
  function applyBgTheme(id) {
    var meta = null;
    for (var i = 0; i < BG_THEMES.length; i++) if (BG_THEMES[i].id === id) meta = BG_THEMES[i];
    if (!meta) return false;
    if (renderer.bgTheme === id && renderer.spaceBg && renderer.spaceBg.isReady && renderer.spaceBg.isReady()) {
      syncBgThemeCards();
      return true;
    }
    var ok = false;
    try { ok = renderer.setBgTheme(id); } catch (e) { ok = false; }
    if (!ok) {
      toast("该太空背景暂时无法加载，已保留当前背景", "bad");
      log("切换太空背景失败：" + meta.name);
      return false;
    }
    ui.bgTheme = renderer.bgTheme;
    try { if (storage) storage.setItem(BG_THEME_KEY, ui.bgTheme); } catch (e) { /* ignore */ }
    syncBgThemeCards();
    toast("太空背景已切换：" + meta.name, "good");
    log("太空背景切换为「" + meta.name + "」（主题 " + ui.bgTheme + "，已记住选择）");
    return true;
  }

  function updateZoneLine() {
    var zl = $("zone-line");
    if (!zl) return;
    var zid = progress.autoZoneId();
    var z = cfg.zones[zid] || {};
    var tier = progress.shipTier();
    // v2.4.6：着陆区统一 190px，难度看两行——本档重力（随等级递增）与限时；目标行同时给出本档重力
    zl.textContent = "当前目标：Lv." + tier + " " + (z.name || "") + " · 重力 " + progress.gravityForTier(tier) + " px/s² · 限时 " + progress.timeLimit() + "s";
    updateChapterLine();
    updateDailyCard();
  }

  // v3.1 N1/N2：船坞章节目标行（章节名 + 委托人诉求 + 委托 + 词条 + 风险）
  function updateChapterLine() {
    var el = $("chapter-line");
    if (!el) return;
    if (!progress.storyEnabled()) { el.classList.add("hidden"); el.innerHTML = ""; return; }
    var ch = progress.currentChapter();
    if (!ch) { el.classList.add("hidden"); el.innerHTML = ""; return; }
    var goalTxt = goalText(ch.goal);
    var missions = (ch.missions || []).map(function (m) { return m.name; }).filter(Boolean);
    var tagPool = (ch.tags || []).filter(Boolean);
    el.classList.remove("hidden");
    var html = "第" + ch.order + "章 · " + esc(ch.name) + "｜" + esc(ch.client) + "：" + esc(ch.brief) +
      "　本章目标：" + esc(goalTxt);
    if (missions.length) html += "　委托：" + esc(missions.join(" / "));
    if (tagPool.length) html += "　词条：" + esc(tagPool.join("、"));
    html += "　风险：" + esc(ch.risk);
    el.innerHTML = html;
  }

  // v3.1 P7：每日挑战卡（船坞当前目标区下方）
  function updateDailyCard() {
    var card = $("daily-card");
    if (!card) return;
    var dc = progress.dailyCfg();
    if (!dc.enabled) { card.classList.add("hidden"); card.innerHTML = ""; return; }
    var d = progress.dailyChallenge();
    var copy = dc.copy || {};
    var zone = (cfg.zones && cfg.zones[d.zoneId]) || {};
    var platLabel = { main: "标准台", rich: "高产台", buffer: "缓冲台" }[d.platform] || "标准台";
    var goal = (copy.goal || "当日目标：成功着陆并达到 {stars} ★").replace("{stars}", dc.targetStars);
    var head = '<div class="daily-head"><span class="daily-ico">📅</span><div class="daily-main">' +
      '<div class="daily-title">' + esc(copy.title || "📅 每日挑战") + "</div>" +
      '<div class="daily-sub">' + esc(copy.sub || "固定种子 · 同一天人人同图") + "</div></div>" +
      '<button id="btn-daily" class="btn small primary" type="button">' + esc(copy.open || "进入今日挑战") + "</button></div>";
    var goalLine = '<div class="daily-goal">' + esc(goal);
    goalLine += " · " + esc(zone.name || d.zoneId) + " · " + esc(platLabel) + (d.tag ? " · " + esc(d.tag) : "");
    if (d.done) goalLine += '<span class="daily-done">✅ ' + esc((copy.done || "今日已完成 · 最佳 {stars} ★").replace("{stars}", d.bestStars)) + "</span>";
    goalLine += "</div>";
    card.classList.remove("hidden");
    card.innerHTML = head + goalLine;
    var btn = $("btn-daily");
    if (btn) btn.addEventListener("click", function () { sound.ensure(); sound.blip(); startDailyRound(); });
  }

  function goalText(goal) {
    var star = "≥" + (goal.stars || 3) + "★";
    switch (goal.type) {
      case "richPlatform": return "落高产台 " + star;
      case "flawless": return "无伤落地 " + star;
      case "fuelSaver": return "省油落地 " + star;
      case "fuelLeft": return "余油 ≥" + (goal.fuelMin || 12) + "L " + star;
      case "fast": return "快落 " + star;
      case "final": return "试炼 " + star + " + 高光";
      default: return star + " 着陆";
    }
  }

  function syncPartsPanel() {
    var sum = getPartsSummary();
    var w = $("parts-wallet");
    if (w) w.innerHTML = "持有 <b>◆ " + Math.round(progress.state.ore) + "</b> 矿石 · <b>✦ " + Math.round(progress.state.parts || 0) + "</b> 月核零件";
    var sub = $("parts-modal-sub");
    if (sub) {
      if (sum.total > 0 && sum.maxed === sum.total) sub.textContent = "6 个部件全部满级 · 月神号就绪";
      else if (sum.aff > 0) sub.textContent = "当前有 " + sum.aff + " 个部件可立即升级 · 想升哪件点哪件";
      else sub.textContent = "资源还不够 · 先去采矿，或回船坞点「AI检测」对症加强";
    }
  }

  // =====================================================================
  // AI 检测助手（v3.0.1：读取最近失误原因 → 对症加强对应部件；不再有自动升级开关）
  // =====================================================================
  function summarizeSteps(res) {
    var map = {};
    (res.steps || []).forEach(function (s) {
      if (!map[s.id]) map[s.id] = { name: s.name, from: s.from, to: s.to, n: 0 };
      map[s.id].to = s.to; map[s.id].n += 1;
    });
    return Object.keys(map).map(function (k) { return map[k].name + " Lv." + map[k].from + "→" + map[k].to; }).join("、");
  }
  function aiDiag() {
    var ai = window.Lunar.AiAdvisor;
    if (!ai || !ai.diagnose) return null;
    return ai.diagnose(cfg, progress);
  }
  function renderAiCard() {
    var card = $("ai-card");
    if (!card) return;
    var aiCfg = cfg.aiUpgrade;
    if (!aiCfg || aiCfg.enabled === false || !window.Lunar.AiAdvisor) { card.style.display = "none"; return; }
    card.style.display = "";
    var btn = $("btn-ai-auto");
    if (btn) { btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false"); }
    var mBtn = $("btn-manual-upgrade"), mSub = $("btn-manual-sub");
    if (mSub) {
      var s = getPartsSummary();
      if (s.total > 0 && s.maxed === s.total) mSub.textContent = "6 个部件已全满级";
      else if (s.aff > 0) mSub.textContent = "✨ 可立即升 " + s.aff + " 项";
      else mSub.textContent = "6 个部件自己升";
      mSub.classList.toggle("can", s.aff > 0);
    }
    if (mBtn) mBtn.classList.toggle("can", !!(getPartsSummary().aff > 0));
    var st = $("ai-status");
    if (st) st.textContent = window.Lunar.AiAdvisor.statusLine(cfg, progress, ui.aiLastReport);
    var rep = $("ai-report");
    if (rep) {
      var r = ui.aiLastReport;
      if (r && r.count > 0 && r.name) {
        rep.classList.remove("hidden");
        var detail = summarizeSteps(r);
        rep.innerHTML = "🧠 " + (r.cause ? "近" + r.sample + "次 <b>" + r.cause.count + "</b> 次「" + esc(r.cause.label) + "」→ " : "") +
          esc(r.name) + " <b>Lv." + r.from + "→Lv." + r.to + "</b> · 花 <b>" + r.totalOre + "</b> 矿石" + (r.totalParts ? " + <b>" + r.totalParts + "</b> 零件" : "");
        rep.title = detail + (r.cause ? "\n原因：" + r.cause.why : "");
      } else {
        rep.classList.add("hidden"); rep.innerHTML = "";
      }
    }
  }
  // 点「AI检测」：诊断最近失误 → 对症加强（没失误记录时按性价比兜底）；资源不足只给建议、不扣资源
  function aiDetect() {
    var ai = window.Lunar.AiAdvisor;
    if (!ai || !ai.detectAndUpgrade) return { ok: false, code: "no_advisor" };
    if (game.isRunning && game.isRunning()) return { ok: false, code: "running" };
    if (ui.aiRunning) return { ok: false, code: "busy" };
    sound.ensure();
    ui.aiRunning = true;
    try {
      var beforeTier = progress.shipTier();
      var beforeStats = progress.shipStats();
      var res = ai.detectAndUpgrade(cfg, progress, 8);
      ui.aiLastReport = res;
      if (res && res.ok && res.count > 0) {
        sound.upgrade();
        var whyTxt = res.cause ? ("近" + res.sample + "次失败中 " + res.cause.count + " 次「" + res.cause.label + "」→ 对症加强 " + res.name) : "暂无失误记录 → 按性价比加强 " + res.name;
        log("AI 检测：" + whyTxt + " Lv." + res.from + " → Lv." + res.to + "（共升 " + res.count + " 级，-" + res.totalOre + " 矿石" + (res.totalParts ? "、" + res.totalParts + " 月核零件" : "") + "）");
        if (res.tierAfter > beforeTier) announceTierChange(beforeTier, beforeStats);
        toast("AI 检测：" + res.name + " 升到 Lv." + res.to + "！", "good");
        renderHangar();
        flushPendingCeremony();
      } else if (res && res.code === "max_level") {
        toast("全部部件已满级", "good");
        renderHangar();
      } else if (res && res.pick) {
        var g = [];
        if (res.gap && res.gap.ore > 0) g.push(res.gap.ore + " 矿石");
        if (res.gap && res.gap.parts > 0) g.push(res.gap.parts + " 零件");
        var head = res.cause ? ("AI 检测：近" + res.sample + "次失败 " + res.cause.count + " 次「" + res.cause.label + "」") : "AI 检测：暂无失误记录";
        toast(head + " → 建议加强 " + res.pick.name + "，还差 " + (g.join(" + ") || "资源"), "bad");
        log(head + " → 建议加强 " + res.pick.name + " Lv." + res.pick.level + " → Lv." + res.pick.nextLevel + "（还差 " + (g.join(" + ") || "资源") + "）");
        renderHangar();
      } else {
        renderHangar();
      }
      updateConsoleStatus();
      return res;
    } finally { ui.aiRunning = false; }
  }
  function aiApplyBatch(maxN) {
    // 兼容旧测试/调试：临时按“立即执行一次自动批量”走
    var ai = window.Lunar.AiAdvisor;
    if (!ai) return { ok: false, code: "no_advisor" };
    if (game.isRunning && game.isRunning()) return { ok: false, code: "running" };
    var beforeTier = progress.shipTier();
    var beforeStats = progress.shipStats();
    var res = ai.applyBatch(cfg, progress, 0, maxN || ai.MAX_AUTO_STEPS || 48);
    if (res && res.count > 0) {
      ui.aiLastReport = res;
      sound.ensure(); sound.upgrade();
      log("AI 连升 " + res.count + " 次（-" + res.totalOre + " 矿石" + (res.totalParts ? "、" + res.totalParts + " 月核零件" : "") + "）：" + summarizeSteps(res));
      if (res.tierAfter > beforeTier) announceTierChange(beforeTier, beforeStats);
    }
    renderHangar();
    flushPendingCeremony();
    updateConsoleStatus();
    return res;
  }
  function aiApplyOne() {
    var ai = window.Lunar.AiAdvisor;
    if (!ai) return { ok: false, code: "no_advisor" };
    if (game.isRunning && game.isRunning()) return { ok: false, code: "running" };
    sound.ensure();
    var beforeTier = progress.shipTier();
    var beforeStats = progress.shipStats();
    var res = ai.applyOne(cfg, progress, 0, 0);
    if (res && res.ok) {
      ui.aiLastReport = null;
      sound.upgrade();
      toast("AI 助手：" + res.name + " 升到 Lv." + res.to + "！", "good");
      log("AI 助手 " + res.name + " Lv." + res.from + " → Lv." + res.to + "（-" + res.cost.ore + " 矿石" + (res.cost.parts ? "、" + res.cost.parts + " 月核零件" : "") + "）");
      announceTierChange(beforeTier, beforeStats);
      renderHangar();
      flushPendingCeremony();
    } else if (res && res.code === "max_level") {
      toast("全部部件已满级", "good");
      renderHangar();
    } else if (res) {
      toast("资源不足，先采矿再来", "bad");
    }
    updateConsoleStatus();
    return res;
  }

  // =====================================================================
  // 新舰首航礼
  // =====================================================================
  function announceTierChange(beforeTier, beforeStats) {
    var ti = progress.shipTierInfo();
    if (ti.tier > beforeTier) {
      var afterStats = progress.shipStats();
      var desc = "";
      try { desc = window.Lunar.ShipArt.info(progress.score(), cfg).desc || ""; } catch (e) { /* ignore */ }
      toast("外观升级！Lv." + ti.tier + " " + ti.name + " 已解锁", "good");
      log("外观升级：Lv." + ti.tier + " " + ti.name + (desc ? " —— " + desc : ""));
      var wrap = $("ship-visual");
      if (wrap) { wrap.classList.remove("ship-tier-up"); void wrap.offsetWidth; wrap.classList.add("ship-tier-up"); }
      ui.lastCeremony = {
        tier: ti.tier, prevTier: beforeTier, beforeStats: beforeStats, afterStats: afterStats,
        compare: cmpItems(beforeStats, afterStats)
      };
      ui.pendingCeremony = true;
    }
  }
  function flushPendingCeremony() {
    if (!ui.pendingCeremony) return;
    ui.pendingCeremony = false;
    var c = ui.lastCeremony;
    if (!c) return;
    if (c.tier > ui.seenTier) {
      markSeenTier(c.tier);
      showCeremony(c, { auto: true });
    }
  }
  function clearCeremonyTimers() {
    (ui.ceremonyTimers || []).forEach(function (t) { clearTimeout(t); });
    ui.ceremonyTimers = [];
  }
  function showCeremony(c, opts) {
    if (!c) return;
    opts = opts || {};
    clearCeremonyTimers();
    var m = $("modal-ceremony");
    if (!m) return;
    closePartsModal();
    m.classList.remove("hidden");
    ui.ceremonyActive = true;
    ui.ceremony = c;
    var tier = c.tier;
    var info = window.Lunar.ShipArt && window.Lunar.ShipArt.levels ? window.Lunar.ShipArt.levels[tier - 1] : null;
    var names = cfg.shipLevels.names || [];
    var defaultName = names[tier - 1] || ("Lv." + tier);
    var canName = tier >= progress.nameUnlockTier();
    var custom = canName && progress.state.shipName ? progress.state.shipName : "";
    var desc = (info && info.desc) || "";
    var shipWrap = $("cer-ship-wrap");
    shipWrap.className = "cer-ship-wrap stage-ignite" + (tier >= 9 ? " t9" : "");
    $("cer-step").textContent = "① 点火 · 升空";
    $("cer-ship").innerHTML = window.Lunar.ShipArt ? window.Lunar.ShipArt.svg(tier, { detail: true, animate: true, big: true, width: 760, height: 600 }) : "";
    $("cer-title").textContent = opts.replay ? "新舰回看 · 首航礼" : "新舰首航礼！";
    $("cer-sub").textContent = "Lv." + tier + " " + (custom || defaultName);
    $("cer-desc").textContent = desc;
    var nameRow = $("cer-name-row");
    if (nameRow) nameRow.classList.toggle("hidden", !canName);
    if (canName && $("cer-name-input")) $("cer-name-input").value = progress.state.shipName || "";
    // 性能对比条
    var cmpEl = $("cer-compare");
    if (cmpEl) {
      var cmp = c.compare || [];
      cmpEl.innerHTML = cmp.map(function (it) {
        return '<div class="cer-cmp-item"><span>' + esc(it.label) + '</span><b>' + esc(it.from) + '<span class="arrow">→</span><span class="' + (it.good ? "up" : "") + '">' + esc(it.to) + "</span></b></div>";
      }).join("");
    }
    $("cer-info").classList.remove("show");
    $("btn-cer-skip").style.display = "";
    stopConfetti();
    sound.ensure(); sound.blip();
    ui.ceremonyTimers.push(setTimeout(function () {
      if (!ui.ceremonyActive) return;
      shipWrap.classList.remove("stage-ignite");
      shipWrap.classList.add("stage-reveal", "lit");
      $("cer-step").textContent = "② 新舰亮相";
      sound.upgrade();
      if (tier >= 9) startConfetti();
    }, 700));
    ui.ceremonyTimers.push(setTimeout(function () {
      if (!ui.ceremonyActive) return;
      $("cer-info").classList.add("show");
      $("cer-step").textContent = "③ 性能全面升级";
    }, 1900));
  }
  function finishCeremonyUI() {
    clearCeremonyTimers();
    var shipWrap = $("cer-ship-wrap");
    if (shipWrap) {
      shipWrap.classList.remove("stage-ignite");
      shipWrap.classList.add("stage-reveal", "lit");
    }
    $("cer-info").classList.add("show");
    $("cer-step").textContent = "③ 性能全面升级";
    if (ui.ceremony && ui.ceremony.tier >= 9 && !ui.confetti) startConfetti();
  }
  function closeCeremony() {
    clearCeremonyTimers();
    ui.ceremonyActive = false;
    stopConfetti();
    if ($("modal-ceremony")) $("modal-ceremony").classList.add("hidden");
    ui.ceremony = null;
    renderHangar();
    updateConsoleStatus();
  }

  // 首航礼彩带（Lv.9）
  function startConfetti() {
    var cv = $("cer-confetti");
    if (!cv || !cv.getContext) return;
    var parts = [];
    var colors = ["#ffd45c", "#ffe98a", "#7fd3ff", "#8df7bd", "#ff8fc7", "#fff6d6"];
    for (var i = 0; i < 200; i++) {
      parts.push({
        x: Math.random() * 1080, y: -Math.random() * 1920,
        vx: (Math.random() - 0.5) * 160, vy: 180 + Math.random() * 300,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 8,
        w: 10 + Math.random() * 16, h: 16 + Math.random() * 22,
        color: colors[Math.floor(Math.random() * colors.length)], sway: Math.random() * Math.PI * 2
      });
    }
    ui.confetti = { parts: parts, t: 0 };
  }
  function stopConfetti() {
    ui.confetti = null;
    var cv = $("cer-confetti");
    if (cv && cv.getContext) { var c = cv.getContext("2d"); c.clearRect(0, 0, 1080, 1920); }
  }
  function tickConfetti(dt) {
    var cf = ui.confetti;
    var cv = $("cer-confetti");
    if (!cf || !cv || !cv.getContext) return;
    cf.t += dt;
    var c = cv.getContext("2d");
    c.clearRect(0, 0, 1080, 1920);
    for (var i = 0; i < cf.parts.length; i++) {
      var p = cf.parts[i];
      p.x += (p.vx + Math.sin(cf.t * 3 + p.sway) * 60) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > 1940) { p.y = -40; p.x = Math.random() * 1080; }
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
      c.fillStyle = p.color; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
  }

  // =====================================================================
  // 舰名（Lv.5 起，1–8 字，基础敏感词过滤）
  // =====================================================================
  var BAD_WORDS = ["傻逼", "煞笔", "操你", "草泥马", "婊子", "贱人", "妈的", "滚蛋", "去死", "约炮", "色情", "赌博", "毒品", "法轮功", "去你妈", "狗日"];
  function validateShipName(raw) {
    var maxN = (cfg.shipLevels && cfg.shipLevels.nameMax) || 8;
    var arr = Array.from(String(raw == null ? "" : raw).trim());
    var v = arr.slice(0, maxN).join("");
    for (var i = 0; i < BAD_WORDS.length; i++) if (v.indexOf(BAD_WORDS[i]) >= 0) return { ok: false, code: "bad_word", name: v };
    return { ok: true, name: v };
  }
  function applyShipName(raw, fromCeremony) {
    if (!progress.canNameShip()) { toast("外观 Lv.5 起解锁自定义舰名", "bad"); return { ok: false, code: "locked" }; }
    var v = validateShipName(raw);
    if (!v.ok) { toast("舰名里有不合适的词，换一个吧", "bad"); return v; }
    var saved = progress.setShipName(v.name);
    if (saved) { toast("新舰名「" + saved + "」已生效", "good"); log("自定义舰名：" + saved); }
    else { toast("已恢复默认档名", "good"); log("自定义舰名已清除，恢复默认档名"); }
    if (fromCeremony) {
      var tier = progress.shipTier();
      var names = cfg.shipLevels.names || [];
      $("cer-sub").textContent = "Lv." + tier + " " + (saved || names[tier - 1] || "");
      if ($("cer-name-input")) $("cer-name-input").value = saved || "";
    }
    renderHangar();
    return { ok: true, name: saved };
  }
  function randomShipName() {
    var presets = (cfg.shipLevels && cfg.shipLevels.namePresets) || ["广寒号", "月神之锤"];
    var cur = progress.state.shipName || "";
    var pool = presets.filter(function (n) { return n !== cur; });
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : presets[0];
  }
  function openRename() {
    if (!progress.canNameShip()) { toast("外观 Lv.5 起解锁自定义舰名", "bad"); return; }
    var m = $("modal-rename");
    if (!m) return;
    var presets = (cfg.shipLevels && cfg.shipLevels.namePresets) || [];
    $("rename-input").value = progress.state.shipName || "";
    var q = $("rename-quick");
    if (q) {
      q.innerHTML = presets.map(function (n) { return '<button type="button" data-preset="' + esc(n) + '">' + esc(n) + "</button>"; }).join("");
    }
    m.classList.remove("hidden");
    sound.ensure(); sound.blip();
    setTimeout(function () { try { $("rename-input").focus(); } catch (e) {} }, 60);
  }
  function closeRename() { if ($("modal-rename")) $("modal-rename").classList.add("hidden"); }

  // =====================================================================
  // 分享（本地 Canvas 分享卡 + 系统分享 / 保存图片 / 复制文案）
  // =====================================================================
  function shareEnv() {
    var ua = navigator.userAgent || "";
    var env = "web";
    if (/MicroMessenger/i.test(ua)) env = "wechat";
    else if (/aweme|douyin/i.test(ua)) env = "douyin";
    else if (/Weibo/i.test(ua)) env = "weibo";
    else if (/\bQQ\//.test(ua)) env = "qq";
    var desktop = !!(window.LunarDesktop && window.LunarDesktop.isDesktop) || /Electron/i.test(ua);
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    return { env: env, desktop: desktop, mobile: mobile, inApp: env === "wechat" || env === "douyin" || env === "weibo" || env === "qq" };
  }
  function buildShareCtx(template, extra) {
    var st = progress.shipStats();
    var ti = progress.shipTierInfo();
    var s = progress.state;
    var lv = progress.supplyLevelInfo();
    var bp = progress.supplyBadgeProgress();
    var flags = (bp.badges || []).map(function (_, i) { return !!s.supply.badges[progress.supplyBadgeKey(bp.themeIndex, i)]; });
    var zoneName = (game.zone() && game.zone().name) || "";
    var base = {
      template: template, pilot: leaderboard.state.name || "月面机长", date: fmtDay(),
      tier: ti.tier, shipName: progress.displayShipName(), score: progress.score(),
      thrust: st.thrust, fuelMax: st.fuelMax, fuelPushPerSec: st.fuelPushPerSec,
      safeMaxVy: st.safeMaxVy, safeMaxVx: st.safeMaxVx, nearGroundPrecision: st.nearGroundPrecision, strafeAccel: st.strafeAccel, drillOrePct: st.drillOrePct,
      stationLevel: lv.level, stationName: lv.name, miles: s.supply.miles || 0, opened: s.supply.opened || 0,
      badgeGot: bp.got, badges: bp.got, badgeNames: bp.badges || [], badgeFlags: flags, themeName: bp.themeName,
      zoneName: zoneName, zoneId: progress.autoZoneId(), elapsed: 0, offset: 0, fuelLeft: Math.round(st.fuelMax), vy: 0, vx: 0, stars: 5
    };
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] !== undefined) base[k] = extra[k]; });
    return base;
  }
  function setShareHint(t) { var h = $("share-hint"); if (h) h.textContent = t || ""; }
  function paintCopy() {
    var s = ui.share; if (!s) return;
    var el = $("share-copy"); if (el) el.textContent = s.text || "";
    var note = $("share-copy-note");
    if (note) note.textContent = s.source === "ai" ? "✨ AI 生成文案（当前为预设引擎，后期接入真 AI）" : "预设文案（AI 接入后自动升级）";
  }
  function openShare(opts) {
    opts = opts || {};
    var template = opts.template || "ship";
    var ctx = buildShareCtx(template, opts.ctx);
    ui.share = { template: template, ctx: ctx, size: "3x4", text: "", source: "preset", avoid: "", title: opts.title || "📤 分享", canvas: null };
    if ($("share-title")) $("share-title").textContent = ui.share.title;
    if ($("modal-share")) $("modal-share").classList.remove("hidden");
    setShareSizeUI();
    applyShareEnvUI();
    paintCopy();
    sound.ensure(); sound.blip();
    renderShare(true).catch(function () { setShareHint("分享卡生成失败，请重试"); });
  }
  function closeShareModal() {
    if ($("modal-share")) $("modal-share").classList.add("hidden");
    ui.share = null;
  }
  function setShareSizeUI() {
    var s = ui.share; if (!s) return;
    var b3 = $("share-size-3x4"), b9 = $("share-size-9x16");
    if (b3) b3.classList.toggle("active", s.size === "3x4");
    if (b9) b9.classList.toggle("active", s.size === "9x16");
  }
  function applyShareEnvUI() {
    var e = shareEnv();
    var sysBtn = $("btn-share-system"), saveBtn = $("btn-share-save"), hint = $("share-hint");
    if (!sysBtn || !saveBtn) return;
    if (e.desktop) {
      sysBtn.style.display = ""; sysBtn.textContent = "💾 保存图片并复制文案（电脑端）";
      saveBtn.style.display = "none";
      if (hint) hint.textContent = "电脑端：点上方按钮保存 PNG 到「图片/登陆月球分享」并自动复制文案，再发到微信 / 朋友圈 / 抖音 / 微博。";
    } else if (e.inApp) {
      sysBtn.style.display = ""; sysBtn.textContent = "💾 保存图片（长按保存到相册）";
      saveBtn.style.display = "none";
      if (hint) hint.textContent = e.env === "wechat"
        ? "微信内置浏览器无法一键跳转发朋友圈：点「保存图片」后长按保存到相册，再复制文案去发朋友圈；想一键分享请点右上角「…」→ 在浏览器打开。"
        : (e.env === "douyin" ? "抖音内置浏览器：点「保存图片」长按存相册 + 复制文案，再打开抖音发布作品。" : (e.env === "weibo" ? "微博内置浏览器：点「保存图片」保存到相册 + 复制文案，再发微博。" : "QQ 内置浏览器：点「保存图片」保存到相册 + 复制文案，再发 QQ / 空间。"));
    } else if (e.mobile && navigator.share) {
      sysBtn.style.display = ""; sysBtn.textContent = "📤 一键分享到微信 / 朋友圈 / QQ";
      saveBtn.style.display = "";
      if (hint) hint.textContent = "将呼出系统分享面板，选择微信 / 朋友圈 / QQ；也可保存图片 + 复制文案。";
    } else {
      sysBtn.style.display = "none";
      saveBtn.style.display = "";
      if (hint) hint.textContent = "当前环境不支持系统分享：点「保存图片」+「复制文案」后手动发布。";
    }
  }
  function renderShare(keepCopy) {
    var s = ui.share; if (!s) return Promise.resolve();
    var copyP;
    if (keepCopy && s.text) copyP = Promise.resolve({ text: s.text, source: s.source });
    else {
      var genCtx = {}; Object.keys(s.ctx).forEach(function (k) { genCtx[k] = s.ctx[k]; });
      genCtx.avoid = s.avoid || "";
      copyP = window.Lunar.ShareCopy ? window.Lunar.ShareCopy.generate(genCtx) : Promise.resolve({ text: "", source: "preset" });
    }
    return copyP.then(function (res) {
      if (ui.share !== s) return null;
      s.text = (res && res.text) || ""; s.source = (res && res.source) || "preset"; s.avoid = s.text;
      paintCopy();
      return window.Lunar.ShareCard ? window.Lunar.ShareCard.render(s.template, s.ctx, s.size) : null;
    }).then(function (cv) {
      if (!cv || ui.share !== s) return;
      s.canvas = cv;
      var box = $("share-preview");
      if (box) { box.innerHTML = ""; box.appendChild(cv); box.classList.toggle("tall", s.size === "9x16"); }
    });
  }
  function swapCopy(asAi) {
    var s = ui.share; if (!s) return;
    sound.ensure(); sound.blip();
    if (asAi) setShareHint("AI 正在写一句…");
    setTimeout(function () {
      if (ui.share !== s) return;
      var genCtx = {}; Object.keys(s.ctx).forEach(function (k) { genCtx[k] = s.ctx[k]; });
      genCtx.avoid = s.avoid || "";
      var p = window.Lunar.ShareCopy ? window.Lunar.ShareCopy.generate(genCtx) : Promise.resolve({ text: "", source: "preset" });
      Promise.resolve(p).then(function (res) {
        if (ui.share !== s) return;
        s.text = (res && res.text) || ""; s.avoid = s.text; s.source = asAi ? "ai" : ((res && res.source) || "preset");
        paintCopy(); sound.blip();
        if (asAi) setShareHint("已生成一句新文案（预设引擎，后期接入真 AI）");
      });
    }, asAi ? 420 : 0);
  }
  function shareFileOf(s) {
    if (!s || !s.canvas) return Promise.resolve(null);
    return window.Lunar.ShareCard.blobOf(s.canvas).then(function (blob) {
      if (!blob) return null;
      try { return new File([blob], "lunar-share.png", { type: "image/png" }); } catch (e) { return null; }
    });
  }
  function doSystemShare() {
    var s = ui.share; if (!s) return;
    shareFileOf(s).then(function (file) {
      if (!file || !navigator.share) { setShareHint("系统分享不可用，已改为保存图片"); doSaveImage(); return; }
      var data = { files: [file], title: "登陆月球 · " + (s.ctx.shipName || "我的飞船"), text: s.text || "" };
      try {
        if (navigator.canShare && !navigator.canShare({ files: [file] })) { setShareHint("当前浏览器不支持带图分享，已改为保存图片"); doSaveImage(); return; }
      } catch (e) { /* 忽略，继续尝试 */ }
      navigator.share(data).then(function () {
        onShareSuccess("system");
      }).catch(function (err) {
        if (err && (err.name === "AbortError" || /abort|cancel/i.test(String(err.message || err)))) {
          setShareHint("已取消分享，未发放补给");
        } else {
          setShareHint("系统分享失败，已改为保存图片");
          doSaveImage();
        }
      });
    });
  }
  function showImagePreviewOverlay(url) {
    var layer = $("ui-layer") || document.body;
    var ov = document.createElement("div");
    ov.className = "img-preview-overlay";
    ov.innerHTML = '<div class="ipo-tip">长按图片保存到相册</div><img alt="分享图" src="' + url + '" /><div class="ipo-actions"><button class="btn primary" type="button" data-ipo-ok>✅ 我保存好了 · 收下补给</button><button class="btn" type="button" data-ipo-cancel>↩ 返回游戏</button></div><div class="ipo-sub">长按保存图片后，点「我保存好了」领补给；不想保存了点「返回游戏」即可关闭</div>';
    layer.appendChild(ov);
    ov.addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.closest && t.closest("[data-ipo-ok]")) {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        var s = ui.share; if (s) copyText(s.text).catch(function () {});
        onShareSuccess("save");
      } else if (t && t.closest && t.closest("[data-ipo-cancel]")) {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        setShareHint("已取消保存，未发放补给");
      }
    });
  }
  function doSaveImage() {
    var s = ui.share; if (!s) return;
    if (!s.canvas) { setShareHint("分享卡还在生成，请稍候…"); return; }
    var e = shareEnv();
    var cv = s.canvas;
    var fname = "登陆月球_" + (s.ctx.shipName || "飞船") + "_Lv" + s.ctx.tier + "_" + s.size.replace("x", "-") + ".png";
    if (e.desktop && window.LunarDesktop && window.LunarDesktop.saveShareImage) {
      var dataUrl;
      try { dataUrl = cv.toDataURL("image/png"); } catch (err) { setShareHint("图片导出失败，请重试"); return; }
      window.LunarDesktop.saveShareImage(dataUrl, fname).then(function (res) {
        if (res && res.ok) {
          copyText(s.text).catch(function () {});
          toast("已保存到 图片/登陆月球分享，并复制文案", "good");
          onShareSuccess("desktop");
        } else setShareHint("保存失败，请重试");
      }).catch(function () { setShareHint("保存失败，请重试"); });
      return;
    }
    try { cv.toBlob ? null : null; } catch (err2) { /* ignore */ }
    window.Lunar.ShareCard.blobOf(cv).then(function (blob) {
      if (!blob) { setShareHint("图片生成失败"); return; }
      if (e.inApp) {
        // 微信/抖音/微博/QQ 内置浏览器：转成 dataURL 再给长按保存（blob 链接在部分内置浏览器里长按无法保存）
        try {
          var fr = new FileReader();
          fr.onload = function () { showImagePreviewOverlay(String(fr.result || "")); };
          fr.onerror = function () { showImagePreviewOverlay(URL.createObjectURL(blob)); };
          fr.readAsDataURL(blob);
        } catch (err3) { showImagePreviewOverlay(URL.createObjectURL(blob)); }
        return;
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = fname;
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { document.body.removeChild(a); } catch (x) {} URL.revokeObjectURL(url); }, 1500);
      copyText(s.text).catch(function () {});
      toast("图片已保存，文案已复制", "good");
      onShareSuccess("save");
    });
  }
  function onShareSuccess(via) {
    if (!ui.share) {
      // 无分享上下文时也允许测试/恢复直接发奖
    }
    closeShareModal();
    var st = progress.state;
    if (!st.shareStats) st.shareStats = { shares: 0, boxes: 0 };
    st.shareStats.shares = (st.shareStats.shares || 0) + 1;
    progress.save();
    toast("分享成功，老主顾捎来补给箱！点击开启", "good");
    log("分享成功（" + (via || "share") + "）：人情补给箱已送到月面补给站");
    openSupplyFlow();
    return true;
  }

  // =====================================================================
  // 月面补给站卡片 + 补给舱投送 / 开箱动画
  // =====================================================================
  function renderSupplyCard() {
    var card = $("supply-card");
    if (!card) return;
    var sc = progress.supplyCfg();
    if (sc.enabled === false) { card.style.display = "none"; return; }
    card.style.display = "";
    var lv = progress.supplyLevelInfo();
    var bp = progress.supplyBadgeProgress();
    var s = progress.state.supply;
    var ss = progress.state.shareStats || {};
    if ($("supply-lv")) $("supply-lv").textContent = "Lv." + lv.level;
    if ($("supply-name")) $("supply-name").textContent = lv.name;
    var copy = sc.copy || {};
    if ($("supply-sub")) $("supply-sub").textContent = (copy.sub || "航线 {miles} 趟 · 老主顾补给 {opened} 箱 · 纪念章 {got}/{total}")
      .replace("{miles}", s.miles || 0).replace("{opened}", s.opened || 0)
      .replace("{got}", bp.got).replace("{total}", bp.total);
    var panel = $("supply-panel"), tog = $("btn-supply-toggle");
    if (panel) panel.classList.toggle("hidden", !ui.supplyOpen);
    if (tog) tog.textContent = ui.supplyOpen ? "收起 ▴" : "展开 ▾";
    if (!ui.supplyOpen) return;
    var nextEl = $("supply-next");
    if (nextEl) {
      if (lv.next) {
        var levels = sc.levels || [];
        var curMiles = 0;
        for (var i = 0; i < levels.length; i++) if (lv.miles >= levels[i].miles) curMiles = levels[i].miles;
        var span = Math.max(1, lv.next.miles - curMiles);
        var pct = Math.max(4, Math.min(100, Math.round((lv.miles - curMiles) / span * 100)));
        nextEl.innerHTML = "距下一级 <b>Lv." + lv.next.level + " " + esc(lv.next.name) + "</b> 还差 <b>" + (lv.next.miles - lv.miles) + "</b> 航线（分享 1 次 = 1 趟）<div class=\"sup-bar\"><i style=\"width:" + pct + '%"></i></div>';
      } else {
        nextEl.innerHTML = "已达最高补给站等级 <b>Lv.5 月神补给基地</b> · 继续跑航线集纪念章";
      }
    }
    var badgesEl = $("supply-badges");
    if (badgesEl) {
      var html = "";
      (bp.badges || []).forEach(function (nm, idx) {
        var got = !!s.badges[progress.supplyBadgeKey(bp.themeIndex, idx)];
        html += '<div class="sup-badge' + (got ? " got" : "") + '" title="' + esc(nm) + '"><span class="sb-ico">' + (got ? esc(String(nm).slice(0, 1)) : "?") + "</span><small>" + esc(nm) + "</small></div>";
      });
      badgesEl.innerHTML = html;
    }
    var statsEl = $("supply-stats");
    if (statsEl) {
      statsEl.textContent = (copy.stats || "航线 {miles} 趟 · 人情补给累计 {ore} 矿 · 留箱 {opened} 次 · 免修券 {coupons} 张 · 集齐礼包 {gifts} 次 · 当前主题「{theme}」")
        .replace("{miles}", s.miles || 0).replace("{ore}", s.totalOre || 0).replace("{opened}", s.opened || 0)
        .replace("{coupons}", s.coupons || 0).replace("{gifts}", s.gifts || 0).replace("{theme}", bp.themeName);
    }
    renderSupplyAd();
  }

  var SUPPLY_W = 1080, SUPPLY_H = 1180, SUPPLY_GROUND = 936, SUPPLY_CX = 540;
  function openSupplyFlow() {
    var m = $("modal-supply");
    if (!m) return;
    m.classList.remove("hidden");
    ui.supply = { stage: "fly", t: 0, openT: 0, opened: false, sparks: [], dust: [], result: null, frameAcc: 0 };
    if ($("supply-modal-title")) $("supply-modal-title").textContent = (cfg.supply && cfg.supply.copy && cfg.supply.copy.flyTitle) || "🚚 货运站捎来补给…";
    if ($("supply-tip")) $("supply-tip").textContent = "货运无人机正拖着尾焰飞来…";
    var skip = $("btn-supply-skip");
    if (skip) { skip.style.display = ""; skip.textContent = "跳过 ›"; }
    if ($("supply-rewards")) { $("supply-rewards").classList.add("hidden"); $("supply-rewards").innerHTML = ""; }
    if ($("supply-open-actions")) $("supply-open-actions").classList.add("hidden");
    sound.ensure(); sound.blip();
  }
  function supplyReadyUI() {
    if ($("supply-modal-title")) $("supply-modal-title").textContent = "📦 补给舱已送达！";
    if ($("supply-tip")) $("supply-tip").textContent = "👆 点击补给舱开启！";
    var skip = $("btn-supply-skip");
    if (skip) { skip.style.display = ""; skip.textContent = "✕ 关闭"; }
    sound.supplyLand();
  }
  function supplySkip() {
    var su = ui.supply; if (!su) return;
    if (su.stage === "fly" || su.stage === "land") {
      su.stage = "ready"; su.t = 0;
      spawnSupplyDust(su, 26);
      supplyReadyUI();
    }
  }
  function spawnSupplyDust(su, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.PI + (Math.random() - 0.5) * 2.4;
      var sp = 120 + Math.random() * 320;
      su.dust.push({ x: SUPPLY_CX + (Math.random() - 0.5) * 90, y: SUPPLY_GROUND - 6, vx: Math.cos(a) * sp * (Math.random() < 0.5 ? 1 : -1) * 0.9, vy: -Math.abs(Math.sin(a)) * sp * 0.55 - 30, life: 0, max: 0.8 + Math.random() * 0.6, r: 8 + Math.random() * 16 });
    }
  }
  function spawnGoldSparks(su, n) {
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 3.4;
      var sp = 220 + Math.random() * 520;
      su.sparks.push({ x: SUPPLY_CX + (Math.random() - 0.5) * 120, y: SUPPLY_GROUND - 170, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.7 + Math.random() * 0.8, size: 4 + Math.random() * 7, col: Math.random() < 0.5 ? "#ffd45c" : (Math.random() < 0.6 ? "#fff2b0" : "#8df7bd") });
    }
  }
  function doSupplyOpen() {
    var su = ui.supply;
    if (!su || su.opened || su.stage !== "ready") return;
    su.opened = true; su.stage = "open"; su.openT = 0; su.t = 0;
    var res = progress.supplyOpen();
    su.result = res;
    spawnGoldSparks(su, 46);
    sound.supplyOpen();
    if ($("supply-modal-title")) $("supply-modal-title").textContent = (cfg.supply && cfg.supply.copy && cfg.supply.copy.openTitle) || "🎉 补给箱开启！";
    if ($("supply-tip")) $("supply-tip").textContent = (cfg.supply && cfg.supply.copy && cfg.supply.copy.readyTip) || "奖励入账：";
    var skip = $("btn-supply-skip"); if (skip) { skip.style.display = ""; skip.textContent = "✕ 关闭"; }
    var lines = [];
    lines.push({ ico: "◆", cls: "", html: "矿石 +" + res.ore });
    if (res.part) lines.push({ ico: "✦", cls: "", html: "月核零件 +1" });
    if (res.coupon) lines.push({ ico: "🧾", cls: "gold", html: "免修券 +1" });
    if (res.badge) {
      if (res.badge.dup) lines.push({ ico: "🎖️", cls: "", html: "重复纪念章 · 折算 +" + ((cfg.supply && cfg.supply.badgeDupOre) || 3) + " 矿石（已计入）" });
      else lines.push({ ico: "🎖️", cls: "gold", html: "纪念章「" + esc(res.badge.name) + "」 <small>" + esc(res.badge.theme || "") + " " + res.progress.got + "/" + res.progress.total + "</small>" });
    }
    if (res.gift && res.giftInfo) {
      var g = res.giftInfo;
      lines.push({ ico: "🎁", cls: "gift", html: "集齐「" + esc(g.theme) + "」纪念章！月神礼包：+" + g.ore + " 矿石 + " + g.parts + " 零件 + " + g.coupons + " 免修券<br><small>下一主题：「" + esc(g.nextTheme) + "」</small>" });
    }
    if (res.levelUp) lines.push({ ico: "📡", cls: "gold", html: "月面补给站升级！Lv." + res.levelUp.to + " " + esc(res.levelUp.name) });
    var box = $("supply-rewards");
    if (box) {
      box.innerHTML = ""; box.classList.remove("hidden");
      lines.forEach(function (ln, i) {
        var d = document.createElement("div");
        d.className = "sup-reward-line " + (ln.cls || "");
        d.innerHTML = '<span class="rl-ico">' + ln.ico + "</span><span>" + ln.html + "</span>";
        box.appendChild(d);
        setTimeout(function () { d.classList.add("show"); sound.rewardPop(); }, 160 + i * 180);
      });
    }
    log("补给舱开启：矿石 +" + res.ore + (res.part ? " · 零件 +1" : "") + (res.coupon ? " · 免修券 +1" : "") +
      (res.badge ? (res.badge.dup ? " · 重复纪念章折矿" : " · 纪念章「" + res.badge.name + "」") : "") +
      (res.gift ? " · 集齐月神礼包！" : "") + (res.levelUp ? " · 补给站升到 Lv." + res.levelUp.to + " " + res.levelUp.name : ""));
    if (res.levelUp) toast("补给站升级！Lv." + res.levelUp.to + " " + res.levelUp.name, "good");
    var totalDelay = 160 + lines.length * 180 + 320;
    setTimeout(function () {
      if (ui.supply !== su) return;
      if ($("supply-open-actions")) $("supply-open-actions").classList.remove("hidden");
      if ($("supply-tip")) $("supply-tip").textContent = "奖励已入账 · 分享不限次数，可继续留箱";
      fillResBar("hangar"); renderSupplyCard();
    }, totalDelay);
  }
  function closeSupplyModal() {
    if ($("modal-supply")) $("modal-supply").classList.add("hidden");
    ui.supply = null;
    if (!game.isRunning()) {
      fillResBar("hangar");
      if (ui.screen === "hangar") { renderHangar(); }
    }
  }
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function makeRR(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function drawSupplyScene(c, su) {
    var W = SUPPLY_W, H = SUPPLY_H, GY = SUPPLY_GROUND;
    // 天空
    var bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0a1230"); bg.addColorStop(0.55, "#101c44"); bg.addColorStop(1, "#050814");
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // 星星
    for (var i = 0; i < 70; i++) {
      var sx = (i * 197 + 37) % W, sy = (i * 331 + 53) % (GY - 120), sr = 1 + (i % 3) * 0.8;
      c.fillStyle = i % 5 === 0 ? "rgba(255,225,150," + (0.45 + 0.4 * Math.sin((su.t * 2 + i) * 1.3)) + ")" : "rgba(210,225,255,0.55)";
      c.beginPath(); c.arc(sx, sy, sr, 0, Math.PI * 2); c.fill();
    }
    // 月面
    var gr = c.createLinearGradient(0, GY - 40, 0, H);
    gr.addColorStop(0, "#3a4266"); gr.addColorStop(0.25, "#262d4d"); gr.addColorStop(1, "#0b1024");
    c.fillStyle = gr;
    c.beginPath(); c.moveTo(0, GY);
    c.lineTo(120, GY - 26); c.lineTo(300, GY - 8); c.lineTo(500, GY - 18); c.lineTo(700, GY - 6); c.lineTo(900, GY - 22); c.lineTo(W, GY - 4);
    c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
    // 陨石坑
    c.fillStyle = "rgba(10,14,32,0.45)";
    var craters = [[180, GY + 90, 70, 18], [860, GY + 120, 90, 22], [420, GY + 170, 60, 14], [700, GY + 60, 46, 12]];
    for (var k = 0; k < craters.length; k++) { c.beginPath(); c.ellipse(craters[k][0], craters[k][1], craters[k][2], craters[k][3], 0, 0, Math.PI * 2); c.fill(); }
    // 着陆引导圆环
    c.save();
    c.strokeStyle = "rgba(127,211,255,0.55)"; c.lineWidth = 5;
    c.beginPath(); c.ellipse(SUPPLY_CX, GY + 8, 190, 46, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "rgba(127,211,255,0.25)"; c.lineWidth = 3;
    c.beginPath(); c.ellipse(SUPPLY_CX, GY + 8, 120, 28, 0, 0, Math.PI * 2); c.stroke();
    c.restore();
    // 粒子和扬尘
    var touchY = GY - 62;
    var capsuleY, lidOpen = su.stage === "open" || su.opened;
    var dronePos = null;
    if (su.stage === "fly") {
      var t = smooth(su.t / 1.2);
      // 二次贝塞尔：右上 → 中上 → 落点
      var p0 = { x: 1010, y: -80 }, p1 = { x: 860, y: 240 }, p2 = { x: SUPPLY_CX, y: GY - 180 };
      var u = 1 - t;
      dronePos = { x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y };
      capsuleY = dronePos.y + 86;
      // 尾焰粒子
      for (var sp = 0; sp < 2; sp++) su.sparks.push({ x: dronePos.x + (Math.random() - 0.5) * 26, y: dronePos.y + 12, vx: (Math.random() - 0.5) * 90, vy: 160 + Math.random() * 160, life: 0, max: 0.35 + Math.random() * 0.25, size: 5 + Math.random() * 6, col: Math.random() < 0.5 ? "#ffb347" : "#ffe98a" });
    } else if (su.stage === "land") {
      var lt = smooth(su.t / 0.55);
      dronePos = { x: SUPPLY_CX + (1 - lt) * 30, y: 260 + (1 - lt) * 80 };
      capsuleY = (GY - 180 + 86) + (touchY - (GY - 180 + 86)) * lt;
      for (var sp2 = 0; sp2 < 3; sp2++) su.sparks.push({ x: SUPPLY_CX + (Math.random() - 0.5) * 40, y: capsuleY + 58, vx: (Math.random() - 0.5) * 120, vy: 120 + Math.random() * 160, life: 0, max: 0.3 + Math.random() * 0.25, size: 5 + Math.random() * 6, col: Math.random() < 0.5 ? "#ffb347" : "#ffe98a" });
    } else {
      capsuleY = touchY;
      dronePos = { x: SUPPLY_CX + 260, y: 180 };
    }
    // 更新粒子
    function upd(list, grav) {
      for (var q = list.length - 1; q >= 0; q--) {
        var it = list[q];
        it.life += 0.016; it.x += it.vx * 0.016; it.y += it.vy * 0.016; it.vy += grav * 0.016;
        if (it.life >= it.max) list.splice(q, 1);
      }
    }
    upd(su.sparks, 260); upd(su.dust, 40);
    // 扬尘
    for (var d = 0; d < su.dust.length; d++) {
      var du = su.dust[d], a = 1 - du.life / du.max;
      c.fillStyle = "rgba(170,180,210," + (0.30 * a) + ")";
      c.beginPath(); c.arc(du.x, du.y, du.r * (0.6 + du.life * 1.6), 0, Math.PI * 2); c.fill();
    }
    // 火花
    for (var s2 = 0; s2 < su.sparks.length; s2++) {
      var sk = su.sparks[s2], al = 1 - sk.life / sk.max;
      if (al <= 0) continue;
      c.globalAlpha = Math.max(0, al); c.fillStyle = sk.col;
      c.beginPath(); c.arc(sk.x, sk.y, sk.size * (0.5 + al * 0.7), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;

    // 飞船（货运无人机）拖着补给舱
    function drawDrone(dx, dy) {
      c.save(); c.translate(dx, dy);
      // 机臂 + 旋翼
      c.strokeStyle = "#6f86c4"; c.lineWidth = 8;
      c.beginPath(); c.moveTo(-64, 0); c.lineTo(64, 0); c.stroke();
      c.fillStyle = "#2a3a6e";
      for (var r = -1; r <= 1; r += 2) { c.beginPath(); c.ellipse(r * 70, -12, 46, 9, 0, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = "rgba(160,220,255,0.65)"; c.lineWidth = 3;
      for (var r2 = -1; r2 <= 1; r2 += 2) { c.beginPath(); c.ellipse(r2 * 70, -14, 52 + 8 * Math.sin(su.t * 40 + r2), 5, 0, 0, Math.PI * 2); c.stroke(); }
      // 机身
      var bodyG = c.createLinearGradient(0, -26, 0, 30);
      bodyG.addColorStop(0, "#f2f7ff"); bodyG.addColorStop(0.5, "#9fb6e6"); bodyG.addColorStop(1, "#3d548f");
      c.fillStyle = bodyG; makeRR(c, -74, -24, 148, 52, 20); c.fill();
      c.strokeStyle = "#ffd45c"; c.lineWidth = 4; makeRR(c, -74, -24, 148, 52, 20); c.stroke();
      c.fillStyle = "#0b1230"; makeRR(c, -30, -8, 60, 22, 9); c.fill();
      c.fillStyle = "#8df7bd"; c.beginPath(); c.arc(-16, 14, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ff7b7b"; c.beginPath(); c.arc(16, 14, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#fff"; c.font = "900 22px sans-serif"; c.textAlign = "center"; c.fillText("月面货运", 0, -36);
      c.restore();
    }
    // 补给舱
    function drawCapsule(cx, cy, openRatio) {
      var W2 = 150, H2 = 132;
      c.save(); c.translate(cx, cy);
      // 落地光晕
      if (su.stage === "ready" || su.stage === "open") {
        var pulse = 0.5 + 0.5 * Math.sin(su.t * 6);
        var gl = c.createRadialGradient(0, 0, 30, 0, 0, 230);
        gl.addColorStop(0, "rgba(255,212,92," + (0.36 + pulse * 0.22) + ")"); gl.addColorStop(1, "rgba(255,212,92,0)");
        c.fillStyle = gl; c.beginPath(); c.arc(0, 0, 230, 0, Math.PI * 2); c.fill();
      }
      // 舱体
      var cg = c.createLinearGradient(-W2 / 2, -H2, W2 / 2, H2);
      cg.addColorStop(0, "#f6fbff"); cg.addColorStop(0.45, "#9fb6e6"); cg.addColorStop(1, "#2d4078");
      c.fillStyle = cg; makeRR(c, -W2 / 2, -H2 / 2, W2, H2, 26); c.fill();
      c.strokeStyle = "#ffd45c"; c.lineWidth = 6; makeRR(c, -W2 / 2, -H2 / 2, W2, H2, 26); c.stroke();
      c.fillStyle = "rgba(255,212,92,0.92)"; c.fillRect(-W2 / 2 + 6, 6, W2 - 12, 20);
      // 舷窗
      c.fillStyle = "#0b1230"; c.beginPath(); c.arc(0, -22, 24, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#7fd3ff"; c.beginPath(); c.arc(-6, -28, 7, 0, Math.PI * 2); c.fill();
      // 舱底小脚架
      c.strokeStyle = "#6f86c4"; c.lineWidth = 7;
      c.beginPath(); c.moveTo(-42, H2 / 2); c.lineTo(-58, H2 / 2 + 18); c.moveTo(42, H2 / 2); c.lineTo(58, H2 / 2 + 18); c.stroke();
      // 舱盖（开启时向后翻起）
      c.save();
      c.translate(-W2 / 2, -H2 / 2);
      c.rotate(-openRatio * 1.05);
      var lg = c.createLinearGradient(0, -26, 0, 0);
      lg.addColorStop(0, "#ffe98a"); lg.addColorStop(1, "#d99a12");
      c.fillStyle = lg; makeRR(c, 0, -24, W2, 28, 14); c.fill();
      c.strokeStyle = "#fff6d6"; c.lineWidth = 4; makeRR(c, 0, -24, W2, 28, 14); c.stroke();
      c.restore();
      // 开启后内部金光
      if (openRatio > 0.05) {
        var ig = c.createRadialGradient(0, -H2 / 2 + 20, 4, 0, -H2 / 2 + 20, 90);
        ig.addColorStop(0, "rgba(255,240,180," + Math.min(1, openRatio * 1.2) + ")"); ig.addColorStop(1, "rgba(255,212,92,0)");
        c.fillStyle = ig; c.beginPath(); c.arc(0, -H2 / 2 + 20, 90, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
    // 拖缆 + 无人机（飞行 / 落地阶段）
    if (su.stage === "fly" || su.stage === "land") {
      c.strokeStyle = "rgba(180,200,240,0.8)"; c.lineWidth = 4;
      c.beginPath(); c.moveTo(dronePos.x, dronePos.y + 24); c.lineTo(SUPPLY_CX + (dronePos.x - SUPPLY_CX) * (su.stage === "fly" ? 0 : 0), capsuleY - 70); c.stroke();
      drawDrone(dronePos.x, dronePos.y);
    } else if (su.stage === "ready" || su.stage === "open") {
      // 无人机返航远去
      var back = Math.min(1, Math.max(0, (su.t) / 0.9));
      if (back < 1) drawDrone(SUPPLY_CX + 60 + back * 520, 200 - back * 320);
    }
    // 舱体
    var openRatio = 0;
    if (su.stage === "open" || su.opened) { openRatio = Math.min(1, su.openT / 0.45); }
    drawCapsule(su.stage === "fly" || su.stage === "land" ? SUPPLY_CX + (dronePos.x - SUPPLY_CX) * 0 : SUPPLY_CX, capsuleY, openRatio);
    // 提示箭头
    if (su.stage === "ready") {
      var bob = Math.sin(su.t * 5) * 14;
      c.fillStyle = "#ffe98a"; c.font = "900 54px sans-serif"; c.textAlign = "center";
      c.fillText("👇 点击补给舱开启", SUPPLY_CX, capsuleY - 120 + bob);
    }
  }
  function tickSupplyAnim(dt) {
    var su = ui.supply;
    var m = $("modal-supply");
    if (!su || !m || m.classList.contains("hidden")) return;
    var cv = $("supply-canvas");
    if (!cv || !cv.getContext) return;
    su.t += dt;
    if (su.stage === "fly") {
      if (su.t >= 1.2) { su.stage = "land"; su.t = 0; }
    } else if (su.stage === "land") {
      if (su.t >= 0.55) {
        su.stage = "ready"; su.t = 0;
        spawnSupplyDust(su, 34);
        supplyReadyUI();
      }
    } else if (su.stage === "open") {
      su.openT += dt;
    }
    drawSupplyScene(cv.getContext("2d"), su);
  }

  // =====================================================================
  // 结算界面（五星）
  // =====================================================================
  function renderResult(r) {
    if (!r) return;
    ui.lastResult = r;
    var rw = r.rewards || {};
    var zone = (cfg.zones && cfg.zones[r.zoneId]) || {};
    var card = $("result-card");
    if (card) {
      card.classList.toggle("fail", !r.success);
      card.classList.toggle("five", !!r.success && r.stars === 5);
    }
    var sr = cfg.starRules || {};
    var starKey = ["", "one", "two", "three", "four", "five"][r.stars] || "one";
    var title = r.success ? ((sr[starKey] && sr[starKey].title) || "着陆成功") : (r.timeout ? "任务超时 · 紧急回收" : "着陆失败");
    if ($("result-title")) $("result-title").textContent = title;
    var starsEl = $("result-stars");
    if (starsEl) {
      starsEl.className = "stars stars5" + (r.success ? (r.stars === 5 ? " five" : (r.stars === 4 ? " four" : "")) : "");
      if (r.success) {
        var sh = "";
        for (var i = 1; i <= 5; i++) {
          var on = i <= r.stars;
          var cls = on ? ("on " + (r.stars >= 5 ? "gold" : (r.stars === 4 ? "silver" : ""))) : "off";
          sh += '<span class="' + cls + '" style="animation-delay:' + ((on ? (i - 1) : 0) * 0.08).toFixed(2) + 's">★</span>';
        }
        starsEl.innerHTML = sh;
      } else starsEl.innerHTML = "";
    }
    var certEl = $("result-cert");
    if (certEl) certEl.classList.toggle("hidden", !(r.success && r.stars === 5));
    if ($("result-sub")) {
      $("result-sub").textContent = r.success
        ? ((r.zoneName || "") + " · 稳稳落在着陆区 · 用时 " + r.elapsed.toFixed(1) + "s（限时 " + (r.timeLimit || game.timeLimit ? (r.timeLimit || game.timeLimit()) : cfg.timeLimit) + "s）" + (r.shipName ? " · " + r.shipName : ""))
        : ((r.zoneName || "") + " · 失败原因：" + r.reasonText);
    }
    var gapEl = $("result-gap");
    if (gapEl) {
      if (r.success && r.stars < 5 && r.starGap) { gapEl.textContent = "🎯 " + r.starGap; gapEl.classList.remove("hidden"); }
      else if (r.success && r.stars >= 5) { gapEl.textContent = "👑 五星满贯：垂速 / 横速 / 落点 / 余油全部达标！"; gapEl.classList.remove("hidden"); }
      else { gapEl.classList.add("hidden"); gapEl.textContent = ""; }
    }

    var rh = "";
    if (r.success) {
      var starBonus = rw.starParts != null ? rw.starParts : ((r.stars >= 5) ? 2 : (r.stars >= 4 ? 1 : 0));
      var drillParts = rw.drillParts != null ? rw.drillParts : (rw.parts - (zone.baseParts || 0) - starBonus);
      if (drillParts < 0) drillParts = 0;
      rh = '<div class="reward-main">矿石 +' + rw.totalOre + '</div>' +
        '<div class="reward-line"><b>明细：</b>基础 ' + zone.baseOre + ' × 星级 ' + Number(rw.mult).toFixed(1) + ' × 钻探 ×' + (1 + rw.drillPct).toFixed(2) + ' = ' + rw.ore +
          (rw.firstClear ? ' ｜ 首通 +' + rw.firstClearBonus : '') + '</div>' +
        '<div class="reward-line cyan"><b>月核零件 +' + rw.parts + '</b> <small>（矿区基础 ' + (zone.baseParts || 0) + ' + 星级奖励 ' + starBonus + '（4★+1 / 5★+2）+ 钻探加成 ' + drillParts + '）</small></div>' +
        (rw.firstClear ? '<div class="reward-line"><b>首次通关「' + esc(r.zoneName) + '」</b> <small>额外 +50% 矿石奖励已计入</small></div>' : '');
    } else {
      var couponTxt = rw.couponUsed ? '<div class="reward-line"><b>🧾 免修券自动抵扣 -' + rw.repairCost + ' 矿石</b> <small>剩余免修券 ' + ((progress.state.supply && progress.state.supply.coupons) || 0) + ' 张 · 免修券来自月面补给站</small></div>' : '';
      rh = '<div class="reward-main red">' + (rw.couponUsed ? "维修费已用免修券抵扣" : "维修费 -" + rw.repairPaid + " 矿石") + '</div>' + couponTxt +
        '<div class="reward-line">本局没有采矿收益 · 当前矿石：<b>' + progress.state.ore + '</b> <small>回船坞升级飞船后再来挑战</small></div>';
    }
    if ($("result-rewards")) $("result-rewards").innerHTML = rh;
    var dmgEl = $("result-damage");
    if (dmgEl) {
      if (!r.success && r.damage) {
        dmgEl.classList.remove("hidden");
        var dmgR = '<b>🔧 ' + esc(r.damage.detail) + '</b>' + (rw.couponUsed ? '<br>已用免修券抵扣，本次未扣矿石。' : (rw.repairPaid < rw.repairCost ? '<br>矿石不足，仅扣到 0（应扣 ' + rw.repairCost + '）。' : ''));
        // v3.0.1：AI 检测提示 —— 本局失误主因 → 建议回船坞对症加强的部件
        var aiHint = (window.Lunar.AiAdvisor && window.Lunar.AiAdvisor.failHint) ? window.Lunar.AiAdvisor.failHint(cfg, progress) : "";
        if (aiHint) dmgR += '<div class="res-ai-hint">🧠 AI 检测：' + esc(aiHint) + '</div>';
        dmgEl.innerHTML = dmgR;
      } else { dmgEl.classList.add("hidden"); dmgEl.innerHTML = ""; }
    }

    var cells = [
      ["用时", r.elapsed.toFixed(1) + " s"],
      ["剩余燃料", r.fuelLeft.toFixed(1) + " / " + Math.round(r.fuelMax) + " L"],
      ["垂直速度", Math.abs(r.vy).toFixed(0) + " px/s"],
      ["水平速度", Math.abs(r.vx).toFixed(0) + " px/s"],
      ["接地速度", Math.round(r.impactSpeed != null ? r.impactSpeed : Math.sqrt(r.vy * r.vy + r.vx * r.vx)) + " px/s"],
      ["落点偏差", Math.round(r.offset) + " px"],
      ["躲过陨石", (r.dodged || 0) + " 颗"]
    ];
    if (r.targetPlatform && r.targetPlatform.label) cells.push(["着陆平台", r.targetPlatform.label + (r.targetPlatform.oreMult && r.targetPlatform.oreMult !== 1 ? " · 矿石 ×" + r.targetPlatform.oreMult : "")]);
    if ($("result-stats")) {
      $("result-stats").innerHTML = cells.map(function (c) {
        return '<div class="stat-cell"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>';
      }).join("");
    }

    // v3.0 P0 M3：本局高光行（擦肩 / 准星 / 省油 / 快落 / 无伤）
    var hlEl = $("result-highlights");
    if (hlEl) {
      var hl = r.highlights;
      var tags = [];
      if (hl) {
        if (hl.nearMiss > 0) tags.push("💨 擦肩 ×" + hl.nearMiss);
        if (hl.onTarget) tags.push("🎯 准星");
        if (hl.fuelSaver) tags.push("⛽ 省油");
        if (hl.fast) tags.push("⚡ 快落");
        if (hl.flawless && r.success) tags.push("✨ 无伤");
      }
      if (tags.length) {
        hlEl.classList.remove("hidden");
        hlEl.innerHTML = '<span class="hl-label">本局高光</span>' + tags.map(function (t) { return '<span class="hl-tag">' + esc(t) + "</span>"; }).join("");
      } else {
        hlEl.classList.add("hidden");
        hlEl.innerHTML = "";
      }
    }

    // v3.1 N1/N2：章节评语块（章节名 + 委托完成标记 + 评语 + 下一章解锁提示）
    var chEl = $("result-chapter");
    if (chEl) {
      var ch = r.chapter;
      if (ch && cfg.story && cfg.story.enabled !== false) {
        var tag = ch.goalDone ? "✅ 本章目标达成" : "◻ 本章目标未达成";
        var html = '<span class="ch-label">第' + ch.order + "章 · " + esc(ch.name) + "</span>";
        html += '<span class="ch-tag">' + esc(tag) + "</span>";
        if (ch.mission && ch.mission.name) {
          var mTag = ch.mission.done ? "✅ 任务完成" : "◻ 任务未完成";
          html += '<span class="ch-mission">' + esc(ch.mission.name) + " · " + esc(mTag) + "</span>";
          if (ch.mission.tag) html += '<span class="ch-tag">' + esc(ch.mission.tag) + "</span>";
          // v3.1 N4：委托完成固定小奖（成功且完成）
          if (ch.mission.done && ch.mission.bonus > 0) html += '<span class="ch-mission-bonus">✓ ' + esc(ch.mission.label || "委托完成") + " · 矿石 +" + ch.mission.bonus + "</span>";
        }
        if (ch.message) html += '<span class="ch-quip">「' + esc(ch.message) + "」</span>";
        // v3.1 N4：失败可执行改进提示（按主因，无匹配不显示）
        if (ch.hint) html += '<span class="ch-hint">💡 ' + esc(ch.hint) + "</span>";
        if (ch.unlockedNext) html += '<span class="ch-next">→ 下一章已解锁</span>';
        else if (ch.completed) html += '<span class="ch-next">本章已完成</span>';
        // v3.1 N3：终章结局分支（首通锁定，回看不改写）
        var ending = r.career && r.career.ending;
        if (!ending) { var cs0 = progress.careerSummary(); ending = cs0.ending; }
        if (ending && ending.text) {
          html += '<span class="ch-ending">🏁 ' + esc(ending.text) + "</span>";
        }
        chEl.classList.remove("hidden");
        chEl.innerHTML = html;
      } else {
        chEl.classList.add("hidden");
        chEl.innerHTML = "";
      }
    }

    // v3.1 P7：成就解锁行（首次解锁称号 + 一次性小额矿石）
    var achEl = $("result-achievement");
    if (achEl) {
      var ach = r.achievement;
      if (ach && ach.unlocked && ach.unlocked.length) {
        var ah = ach.unlocked.map(function (u) {
          return '<span class="ach-unlock">🏅 解锁成就「' + esc(u.title) + '」 · 矿石 +' + u.ore + "</span>";
        }).join("");
        var db = r.daily;
        if (db && db.done) ah += '<span class="ach-unlock daily">📅 每日挑战已完成 · 最佳 ' + db.bestStars + " ★</span>";
        achEl.classList.remove("hidden");
        achEl.innerHTML = ah;
      } else {
        achEl.classList.add("hidden");
        achEl.innerHTML = "";
      }
    }

    var rankEl = $("result-rank");
    if (rankEl) {
      var lr = ui.lastRank;
      if (r.success && lr && lr.detail) {
        var rankTxt = "本局得分 " + lr.score;
        if (lr.isRecord) rankTxt += " · 新纪录 🏆";
        else if (lr.rank) rankTxt += " · 总榜第 " + lr.rank + " 名";
        rankEl.textContent = rankTxt;
        rankEl.style.display = "";
      } else {
        rankEl.textContent = "";
        rankEl.style.display = "none";
      }
    }
    var rankLink = $("btn-result-rank");
    if (rankLink) rankLink.style.display = "";

    var shareBtn = $("btn-share-result");
    if (shareBtn) {
      var canShare = !!(r.success && r.stars >= 4);
      shareBtn.classList.toggle("hidden", !canShare);
      shareBtn.textContent = r.stars >= 5 ? "📣 分享五星战绩" : "📣 分享四星战绩";
    }

    // 今日金句
    var fun = r.fun || {};
    var jokeEl = $("result-joke"), jokeSub = $("result-joke-sub");
    if (jokeEl) {
      jokeEl.textContent = fun.line ? "「" + fun.line + "」" : "";
      jokeEl.style.display = fun.line ? "" : "none";
      jokeEl.setAttribute("data-tag", fun.tag || "");
      jokeEl.setAttribute("data-pool", fun.pool || "");
      jokeEl.setAttribute("data-label", fun.label || "");
    }
    if (jokeSub) {
      var sub = "";
      if (fun.firstLine) sub = "首通彩蛋 · " + fun.firstLine;
      else if (fun.extra) sub = fun.extra;
      if (fun.combo) sub = (sub ? sub + " · " : "") + "连击 · 手感正热！";
      jokeSub.textContent = sub;
      jokeSub.style.display = sub ? "" : "none";
    }
    ui.lastFun = fun ? JSON.parse(JSON.stringify(fun)) : null;
    renderResultAdSlots(r);
  }

  // ---------- v3.1 Track B：IAA 四档激励位（离线默认关闭，入口全隐藏） ----------
  function _adsCopy(key) { var a = (cfg.ads && cfg.ads.copy) || {}; return a[key] || ""; }

  function _bindAdSlot(btn, slot, onWatched) {
    if (!btn) return;
    if (!progress.adsEnabled() || !ads) { btn.classList.add("hidden"); btn.onclick = null; return; }
    var st = progress.adsSlotState(slot);
    if (!st.available) { btn.classList.add("hidden"); btn.onclick = null; return; }
    btn.textContent = st.label;
    btn.classList.remove("hidden");
    btn.disabled = false;
    btn.onclick = function () {
      if (!ads || typeof ads.showRewarded !== "function") { toast(_adsCopy("unavailable"), "bad"); return; }
      btn.disabled = true;
      ads.showRewarded(slot).then(function (res) {
        btn.disabled = false;
        if (res && res.watched) {
          progress.markAdWatched(slot);
          if (onWatched) onWatched(res);
          toast(_adsCopy("rewarded"), "good");
          renderResultAdSlots(ui.lastResult);
          renderSupplyAd();
        } else {
          toast(res && res.reason === "cancel" ? _adsCopy("canceled") : _adsCopy("unavailable"), "bad");
        }
      }).catch(function () { btn.disabled = false; toast(_adsCopy("unavailable"), "bad"); });
    };
  }

  function renderResultAdSlots(r) {
    if (!r) return;
    var rw = r.rewards || {};
    _bindAdSlot($("btn-ad-double"), "doubleOre", function () {
      var applied = progress.adRewardDoubleOre(rw.totalOre || 0);
      if (applied > 0) { fillResBar("result"); log("广告补发：矿石 +" + applied + "（双倍矿石）"); }
    });
    var waiverBtn = $("btn-ad-waiver");
    if (waiverBtn) {
      if (!r.success && (rw.repairCost || 0) > 0) {
        _bindAdSlot(waiverBtn, "repairWaiver", function () {
          var refund = progress.adRepairWaiver(rw.repairPaid || 0);
          fillResBar("result");
          if (refund > 0) log("广告免修：返还维修费 矿石 +" + refund);
        });
      } else { waiverBtn.classList.add("hidden"); waiverBtn.onclick = null; }
    }
    var reviveBtn = $("btn-ad-revive");
    if (reviveBtn) {
      if (!r.success) {
        _bindAdSlot(reviveBtn, "revive", function () {
          var seed = r.seed != null ? r.seed : null;
          progress.resetAdRun();
          log("广告续命：以同种子重开本局");
          game.startRound(seed);
        });
      } else { reviveBtn.classList.add("hidden"); reviveBtn.onclick = null; }
    }
  }

  function renderSupplyAd() {
    var btn = $("btn-supply-ad");
    if (!btn) return;
    _bindAdSlot(btn, "supplyExtra", function () { openSupplyFlow(); });
  }

  // =====================================================================
  // 排行榜界面
  // =====================================================================
  var ZONE_ICONS = { calm: "🌕", hills: "⛰️", storm: "🌀", rain: "☄️", south: "🧊" };
  function fmtRankDate(s) {
    s = String(s || "");
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(5, 10) + " " + s.slice(11, 16);
    return s.length > 16 ? s.slice(0, 16) : (s || "-");
  }
  function starsTxt(n) { var s = ""; for (var k = 0; k < Math.max(0, Math.min(5, n || 0)); k++) s += "★"; return s; }
  function renderRank() {
    var tab = ui.rankTab || "top";
    var tabs = document.querySelectorAll("#screen-rank [data-rank-tab]");
    for (var t = 0; t < tabs.length; t++) tabs[t].classList.toggle("active", tabs[t].getAttribute("data-rank-tab") === tab);
    var nameInput = $("rank-name-input");
    if (nameInput && document.activeElement !== nameInput) nameInput.value = leaderboard.state.name;
    var nameCur = $("rank-name-cur");
    if (nameCur) nameCur.textContent = leaderboard.state.name;
    var c = $("rank-content");
    if (!c) return;
    var html = "";
    var icon = function (zid) { return ZONE_ICONS[zid] || "🌙"; };
    if (tab === "top") {
      var top = leaderboard.top();
      if (!top.length) {
        html = '<div class="rank-empty">🏆 还没有上榜成绩<br><small>去矿区成功着陆一次，就能登上月面荣誉榜！</small></div>';
      } else {
        html = top.map(function (r, i) {
          return '<div class="rank-row' + (i < 3 ? " top3" : "") + '">' +
            '<span class="rank-medal ' + (i < 3 ? "m" + (i + 1) : "mn") + '">' + (i + 1) + '</span>' +
            '<span class="rank-main"><b>' + r.score + '</b> 分<small>' + icon(r.zoneId) + ' ' + esc(r.zoneName) + ' · ' + starsTxt(r.stars) + ' · Lv.' + r.shipTier + (r.shipName ? ' ✦' + esc(r.shipName) : '') + ' · ' + Number(r.elapsed).toFixed(1) + 's' + (r.dodged ? ' · 躲陨石 ' + r.dodged + ' 颗' : '') + '</small></span>' +
            '<span class="rank-date">' + esc(fmtRankDate(r.date)) + '</span>' +
            '</div>';
        }).join("");
      }
    } else if (tab === "zones") {
      var zr = leaderboard.zoneRecords();
      html = zr.map(function (z) {
        var b = z.best;
        if (!b) {
          return '<div class="rank-zone-card"><div class="rank-zone-name">' + icon(z.zoneId) + ' ' + esc(z.zoneName) + '</div><div class="rank-empty small">暂无纪录</div></div>';
        }
        return '<div class="rank-zone-card"><div class="rank-zone-name">' + icon(z.zoneId) + ' ' + esc(z.zoneName) + ' <b>' + b.score + '</b> 分</div>' +
          '<div class="rank-zone-sub">' + starsTxt(b.stars) + ' · Lv.' + b.shipTier + (b.shipName ? ' ✦' + esc(b.shipName) : '') + ' · ' + Number(b.elapsed).toFixed(1) + 's · 偏差 ' + b.offset + 'px · 余油 ' + b.fuelLeft + ' · 躲陨石 ' + b.dodged + ' 颗</div>' +
          '<div class="rank-zone-date">' + esc(fmtRankDate(b.date)) + '</div></div>';
      }).join("");
      if (!html) html = '<div class="rank-empty">暂无矿区纪录</div>';
    } else if (tab === "achievements") {
      var ac = cfg.achievements || {};
      var items = ac.items || [];
      var copy = ac.copy || {};
      var got = Object.keys(progress.state.ach.unlocked || {}).length;
      var head = '<div class="rank-grid"><div class="rank-cell"><span>' + esc(copy.title || "🏅 成就图鉴") + "</span><b>" + esc((copy.count || "已解锁 {got}/{total}").replace("{got}", got).replace("{total}", items.length)) + "</b></div></div>";
      var rows = items.map(function (it) {
        var un = progress.state.ach.unlocked[it.id];
        var cls = un ? "ach-row unlocked" : "ach-row locked";
        var status = un ? "🏅 " + esc(copy.unlocked || "已解锁") : "🔒 " + esc(copy.locked || "未解锁");
        var ore = it.ore != null ? " · 矿石 +" + it.ore : "";
        return '<div class="' + cls + '"><span class="ach-name">' + (un ? "🏅" : "🔒") + " " + esc(it.title) + "</span>" +
          '<span class="ach-desc">' + esc(it.desc || "") + "</span>" +
          '<span class="ach-status">' + status + esc(ore) + "</span></div>";
      }).join("");
      html = head + rows;
      if (!items.length) html = '<div class="rank-empty">暂无成就</div>';
    } else if (tab === "archive") {
      var arc = cfg.archive || {};
      var sum = progress.archiveSummary();
      var platTxt = { main: "标准台", rich: "高产台", buffer: "缓冲台" }[sum.favPlatform] || "—";
      var avg = sum.avgStars != null ? sum.avgStars.toFixed(1) : "—";
      var rate = Math.round((sum.successRate || 0) * 100) + "%";
      var cells = [
        [arc.copy && arc.copy.style || "驾驶风格", sum.style],
        [arc.copy && arc.copy.avgStars || "平均星级", avg + " ★"],
        [arc.copy && arc.copy.favPlatform || "最爱平台", platTxt],
        [arc.copy && arc.copy.highlights || "高光累计", "擦肩 " + (sum.highlights.nearMiss || 0) + " 次"],
        ["着陆次数", sum.runs + " 次"],
        ["成功 / 失败", sum.successes + " / " + sum.failures],
        ["成功率", rate],
        ["当前 / 最高连胜", sum.streak + " / " + sum.bestStreak + " 次"],
        ["累计矿石", sum.oreEarned + " 矿"]
      ];
      html = '<div class="rank-grid">' + cells.map(function (x) {
        return '<div class="rank-cell"><span>' + x[0] + "</span><b>" + x[1] + "</b></div>";
      }).join("") + "</div>";
      // v3.1 P2-A：档案页内图鉴分区（平台 + 词条见过集合，纯收集不发奖）
      if (progress.codexEnabled()) {
        var cx = cfg.codex || {}, cc = cx.copy || {}, cod = progress.codexSummary();
        var platRows = cod.platforms.map(function (p) {
          var cls = p.seen ? "codex-item seen" : "codex-item locked";
          var tag = p.seen ? "✓ " + esc(p.label) : "🔒 " + esc(p.label);
          return '<div class="' + cls + '"><span class="codex-name">' + tag + "</span>" +
            '<span class="codex-desc">' + esc(p.desc || "") + "</span></div>";
        }).join("");
        var tagChips = cod.tags.map(function (t) {
          var cls = t.seen ? "codex-chip seen" : "codex-chip locked";
          return '<span class="' + cls + '">' + (t.seen ? "✓ " : "🔒 ") + esc(t.text) + "</span>";
        }).join("");
        var platCount = (cc.count || "已收集 {got}/{total}").replace("{got}", cod.platGot).replace("{total}", cod.platTotal);
        var tagCount = (cc.count || "已收集 {got}/{total}").replace("{got}", cod.tagGot).replace("{total}", cod.tagTotal);
        html += '<div class="codex-block">' +
          '<div class="codex-head"><b>' + esc(cc.title || "📖 图鉴") + "</b></div>" +
          '<div class="codex-group"><div class="codex-group-title">' + esc(cc.platformSection || "着陆平台") + " · " + esc(platCount) + "</div><div class=\"codex-list\">" + platRows + "</div></div>" +
          '<div class="codex-group"><div class="codex-group-title">' + esc(cc.tagSection || "环境词条") + " · " + esc(tagCount) + "</div><div class=\"codex-chips\">" + tagChips + "</div></div>" +
        "</div>";
      }
    } else if (tab === "daily-board") {
      var dbCfg = cfg.daily && cfg.daily.board || {};
      var dbCopy = dbCfg.copy || {};
      var platLabel = { main: "标准台", rich: "高产台", buffer: "缓冲台" };
      if (!progress.dailyBoardEnabled()) {
        html = '<div class="rank-empty">每日挑战未开启</div>';
      } else {
        var db = progress.dailyBoardSummary();
        var zoneName = function (zid) { return (cfg.zones && cfg.zones[zid] && cfg.zones[zid].name) || zid || "—"; };
        var dayRows = db.history.map(function (h) {
          var line = (dbCopy.dayLine || "{date} · {stars} ★ · {score} 分 · {runs} 局")
            .replace("{date}", esc(h.date)).replace("{stars}", h.bestStars)
            .replace("{score}", h.bestScore).replace("{runs}", h.runs);
          var badge = h.done ? '<span class="db-badge done">' + esc(dbCopy.done || "已达标") + "</span>"
                             : '<span class="db-badge pending">' + esc(dbCopy.pending || "未达标") + "</span>";
          var combo = icon(h.zoneId) + " " + esc(zoneName(h.zoneId)) + " · " + esc(platLabel[h.platform] || h.platform) + (h.tag ? " · " + esc(h.tag) : "");
          return '<div class="rank-row db-row"><span class="rank-main"><b>' + line + "</b><small>" + combo + "</small></span>" + badge + "</div>";
        }).join("");
        var dbHist = '<div class="codex-group"><div class="codex-group-title">' + esc(dbCopy.title || "📅 每日挑战纪录") + " · " + db.days + " 天</div>";
        dbHist += dayRows ? '<div class="db-list">' + dayRows + "</div>" : '<div class="rank-empty small">' + esc(dbCopy.empty || "还没有每日挑战纪录") + "</div>";
        dbHist += "</div>";
        var five = leaderboard.fiveStarRecords();
        var fiveRows = five.map(function (r, i) {
          return '<div class="rank-row' + (i < 3 ? " top3" : "") + '">' +
            '<span class="rank-medal ' + (i < 3 ? "m" + (i + 1) : "mn") + '">' + (i + 1) + "</span>" +
            '<span class="rank-main"><b>' + r.score + '</b> 分<small>' + icon(r.zoneId) + ' ' + esc(r.zoneName) + ' · ' + starsTxt(r.stars) + ' · Lv.' + r.shipTier + (r.shipName ? ' ✦' + esc(r.shipName) : '') + ' · ' + Number(r.elapsed).toFixed(1) + 's · 偏差 ' + r.offset + 'px · 余油 ' + r.fuelLeft + '</small></span>' +
            '<span class="rank-date">' + esc(fmtRankDate(r.date)) + "</span></div>";
        }).join("");
        var fiveBlock = '<div class="codex-group"><div class="codex-group-title">' + esc(dbCopy.fiveTitle || "⭐ 最佳五星") + "</div>";
        fiveBlock += fiveRows ? '<div class="db-list">' + fiveRows + "</div>" : '<div class="rank-empty small">' + esc(dbCopy.fiveEmpty || "还没有 5★ 高光") + "</div>";
        fiveBlock += "</div>";
        html = '<div class="codex-block">' + dbHist + fiveBlock + "</div>";
      }
    } else {
      var car = leaderboard.career();
      var best = leaderboard.top(1)[0];
      var cells = [
        ["历史最高分", best ? best.score + " 分" : "—"],
        ["着陆次数", car.runs + " 次"],
        ["成功 / 失败", car.successes + " / " + car.failures],
        ["成功率", Math.round(car.successRate * 100) + "%"],
        ["当前连胜", car.streak + " 次"],
        ["最高连胜", car.bestStreak + " 次"],
        ["累计矿石", car.oreEarned + " 矿"],
        ["上榜纪录", leaderboard.state.records.length + " / " + leaderboard.keepRecords]
      ];
      html = '<div class="rank-grid">' + cells.map(function (x) {
        return '<div class="rank-cell"><span>' + x[0] + '</span><b>' + x[1] + '</b></div>';
      }).join("") + '</div>';
    }
    c.innerHTML = html;
  }
  function openRank(from) {
    ui.rankFrom = from || ui.screen || "hangar";
    ui.rankTab = "top";
    ui.clearArmed = false;
    var cb = $("btn-rank-clear");
    if (cb) { cb.textContent = "清空排行榜"; cb.classList.remove("armed"); }
    sound.ensure(); sound.blip();
    showScreen("rank");
  }
  function closeRank() {
    ui.clearArmed = false;
    sound.blip();
    if (ui.rankFrom === "result" && game.phase === "RESULT" && ui.resultShown) showScreen("result");
    else showScreen("hangar");
  }

  // =====================================================================
  // 事件桥
  // =====================================================================
  game.onEvent = function (ev) {
    if (renderer && renderer.pushEvent) renderer.pushEvent(ev);
    var d = ev.data || {};
    if (ev.type === "round_start") {
      hideScreens();
      ui.resultShown = false;
      ui.lastRank = null;
      ui.lastResult = null;
      ui.lastTickSec = 999;
      ui.fuelWarned = false;
      sound.stopResult();
      sound.tick();
      log("开始着陆：" + d.zoneName + "（种子 " + d.seed + "）" + (d.restart ? " · 重开（不计成绩）" : "") + " · ← → 平移 / ↑ 空格 推");
    } else if (ev.type === "flying") {
      log("进入飞行阶段 · 限时 " + game.timeLimit() + " 秒 · 燃料 " + Math.round(game.physics.fuelMax) + " L");
    } else if (ev.type === "zone_auto") {
      if (d.from !== d.to) log("自动匹配矿区：Lv." + d.tier + " → " + d.name);
    } else if (ev.type === "zone_select") {
      log("选择矿区：" + d.name);
    } else if (ev.type === "meteor_spawn" || ev.type === "meteor_land" || ev.type === "meteor_dodge" || ev.type === "meteor_hit") {
      if (ev.type === "meteor_dodge") {
        if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.dodge(d.combo || 1);
        log("躲过陨石！（本局累计 " + d.dodged + " 颗" + ((d.combo || 1) >= 2 ? " · 擦肩 ×" + d.combo : "") + "）");
      }
      else if (ev.type === "meteor_hit") log("被陨石击中！");
    } else if (ev.type === "on_target_ping") {
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.targetPing();
    } else if (ev.type === "land") {
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultSuccess(d.stars, !!(d.rewards && d.rewards.firstClear), !!(d.fun && d.fun.combo));
      else sound.land();
      var rw = d.rewards || {};
      log("着陆成功 " + d.stars + "★：" + d.zoneName + " · 矿石 +" + rw.totalOre + (rw.parts ? " · 月核零件 +" + rw.parts : "") + (rw.firstClear ? "（首通 +" + rw.firstClearBonus + "）" : "") + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
      try {
        ui.lastRank = leaderboard.addRun(d);
        if (ui.lastRank && ui.lastRank.detail) {
          log("排行榜：本局得分 " + ui.lastRank.score + (ui.lastRank.isRecord ? " · 新纪录！" : " · 总榜第 " + ui.lastRank.rank + " 名"));
        }
      } catch (e) { ui.lastRank = null; }
    } else if (ev.type === "crash") {
      var isTo = !!d.timeout || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; }));
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultFail(isTo ? "timeout" : "crash", (d.rewards && d.rewards.repairPaid) || 0);
      else sound.crash();
      var rw2 = d.rewards || {};
      log("着陆失败：" + d.reasonText + " · " + (d.damage ? d.damage.detail : ("维修费 -" + (rw2.repairPaid || 0) + " 矿石")) + (rw2.couponUsed ? "（免修券抵扣）" : "") + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
      try { ui.lastRank = leaderboard.addRun(d); } catch (e) { ui.lastRank = null; }
    } else if (ev.type === "screen") {
      sound.stopResult();
      if (d.screen === "hangar") showScreen("hangar");
    }
  };

  // =====================================================================
  // 开局 / 重开
  // =====================================================================
  function startRound() {
    sound.ensure();
    if (game.isRunning()) return { ok: false, code: "already_running" };
    clearAllInputs();
    progress.resetAdRun();
    // v3.1 P7：每日挑战模式用当日固定种子与矿区；普通出发走随机种子
    var seed = null;
    if (ui.dailyMode) {
      var d = progress.dailyChallenge();
      seed = d.seed;
      game.zoneId = d.zoneId;
    }
    var r = game.startRound(seed);
    ui.dailyMode = false;
    if (r.ok) log("出发采矿：" + (game.zone().name) + " · 第 " + r.round + " 次着陆");
    return r;
  }

  // v3.1 P7：以每日挑战模式开一局（倒计时/重开沿用同一种子）
  function startDailyRound() {
    sound.ensure();
    if (game.isRunning()) return { ok: false, code: "already_running" };
    ui.dailyMode = true;
    return startRound();
  }

  function refreshCurrentScreen() {
    if (ui.screen === "hangar") renderHangar();
  }
  function resetSave() {
    if (game.isRunning()) return;
    disarmReset();
    progress.reset();
    ui.lastRank = null; ui.lastResult = null; ui.lastFun = null; ui.aiLastReport = null;
    ui.lastCeremony = null; ui.pendingCeremony = false; ui.seenTier = 1; markSeenTier(1);
    closeAllModals();
    game.zoneId = cfg.startZone || progress.autoZoneId();
    game.goHangar();
    showScreen("hangar");
    toast("存档已重置", "bad");
    log("存档已重置：矿石 " + progress.state.ore + "、飞船评分 " + progress.score());
    updateConsoleStatus();
  }

  // =====================================================================
  // 弹窗辅助
  // =====================================================================
  var MODAL_IDS = ["modal-ceremony", "modal-share", "modal-supply", "modal-rename", "modal-parts", "modal-bgtheme"];
  function anyModalOpen() {
    for (var i = 0; i < MODAL_IDS.length; i++) { var el = $(MODAL_IDS[i]); if (el && !el.classList.contains("hidden")) return MODAL_IDS[i]; }
    return null;
  }
  function closeAllModals() {
    MODAL_IDS.forEach(function (id) { var el = $(id); if (el) el.classList.add("hidden"); });
    clearCeremonyTimers(); ui.ceremonyActive = false; stopConfetti();
    ui.share = null; ui.supply = null; ui.ceremony = null;
    var ovs = document.querySelectorAll(".img-preview-overlay");
    for (var i = 0; i < ovs.length; i++) if (ovs[i].parentNode) ovs[i].parentNode.removeChild(ovs[i]);
  }
  function closeTopModal() {
    var top = anyModalOpen();
    if (!top) return false;
    if (top === "modal-share") { closeShareModal(); return true; }
    if (top === "modal-rename") { closeRename(); return true; }
    if (top === "modal-parts") { closePartsModal(); return true; }
    if (top === "modal-bgtheme") { closeBgThemeModal(); return true; }
    if (top === "modal-supply") {
      var su = ui.supply;
      if (su && (su.opened || su.stage === "ready")) closeSupplyModal(); else supplySkip();
      return true;
    }
    if (top === "modal-ceremony") {
      if (!ui.ceremonyActive) return true;
      if (!($("cer-info").classList.contains("show"))) finishCeremonyUI();
      else closeCeremony();
      return true;
    }
    return false;
  }

  // =====================================================================
  // DOM 事件绑定
  // =====================================================================
  if ($("btn-go")) $("btn-go").addEventListener("click", function () { sound.ensure(); sound.blip(); startRound(); });
  if ($("btn-again")) $("btn-again").addEventListener("click", function () { sound.blip(); startRound(); });
  if ($("btn-result-hangar")) $("btn-result-hangar").addEventListener("click", function () { sound.blip(); game.goHangar(); });

  // 重置存档：二次确认
  var resetArmTimer = null;
  function disarmReset() {
    var rb = $("btn-reset");
    if (resetArmTimer) { clearTimeout(resetArmTimer); resetArmTimer = null; }
    if (rb) { rb.classList.remove("armed"); rb.textContent = "重置存档"; }
  }
  if ($("btn-reset")) $("btn-reset").addEventListener("click", function () {
    var rb = $("btn-reset");
    if (game.isRunning()) return;
    if (!rb.classList.contains("armed")) {
      rb.classList.add("armed");
      rb.textContent = "再点一次确认";
      toast("将清空全部矿石 / 部件 / 排行榜，再点一次确认", "bad");
      log("重置存档：等待二次确认（3.5 秒内再点一次生效）");
      if (resetArmTimer) clearTimeout(resetArmTimer);
      resetArmTimer = setTimeout(disarmReset, 3500);
      return;
    }
    disarmReset();
    resetSave();
  });

  if ($("parts-grid")) $("parts-grid").addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-upgrade]") : null;
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute("data-upgrade");
    var info = progress.upgradeInfo(id);
    if (!info) return;
    sound.ensure();
    var beforeTier = progress.shipTier();
    var beforeStats = progress.shipStats();
    var r = progress.upgrade(id);
    if (r.ok) {
      ui.aiLastReport = null;
      sound.upgrade();
      toast(info.name + " 升到 Lv." + r.level + "！", "good");
      log("升级 " + info.name + " → Lv." + r.level + "（-" + r.cost.ore + " 矿石" + (r.cost.parts ? "、" + r.cost.parts + " 月核零件" : "") + "）");
      announceTierChange(beforeTier, beforeStats);
      renderHangar();
      flushPendingCeremony();
    } else if (r.code === "not_enough_ore") {
      var lack = info.next.ore - progress.state.ore;
      toast("矿石不足：还差 " + lack + " 矿石", "bad");
      log("升级失败：" + info.name + " 矿石不足（还差 " + lack + "）");
    } else if (r.code === "not_enough_parts") {
      var lp = info.next.parts - progress.state.parts;
      toast("月核零件不足：还差 " + lp + " 个", "bad");
      log("升级失败：" + info.name + " 月核零件不足（还差 " + lp + "）");
    } else if (r.code === "max_level") {
      toast(info.name + " 已满级", "good");
    }
    updateConsoleStatus();
  });
  // 手动升级：弹窗打开 6 部件面板（关闭：✕ / 完成 / 点遮罩 / Esc / 开始新一局自动清）
  if ($("btn-manual-upgrade")) $("btn-manual-upgrade").addEventListener("click", function () { sound.ensure(); sound.blip(); openPartsModal(); });
  if ($("btn-parts-close")) $("btn-parts-close").addEventListener("click", function () { sound.blip(); closePartsModal(); });
  if ($("btn-parts-done")) $("btn-parts-done").addEventListener("click", function () { sound.blip(); closePartsModal(); });
  if ($("modal-parts")) $("modal-parts").addEventListener("click", function (e) { if (e.target === this) { sound.blip(); closePartsModal(); } });
  // 太空背景：船坞「🌌 太空背景」→ 弹窗点卡片即切换（关闭：✕ / 完成 / 点遮罩 / Esc）
  if ($("btn-bg-theme")) $("btn-bg-theme").addEventListener("click", function () { sound.ensure(); sound.blip(); openBgThemeModal(); });
  if ($("btn-bgtheme-close")) $("btn-bgtheme-close").addEventListener("click", function () { sound.blip(); closeBgThemeModal(); });
  if ($("btn-bgtheme-done")) $("btn-bgtheme-done").addEventListener("click", function () { sound.blip(); closeBgThemeModal(); });
  if ($("modal-bgtheme")) $("modal-bgtheme").addEventListener("click", function (e) { if (e.target === this) { sound.blip(); closeBgThemeModal(); } });
  if ($("bgtheme-list")) $("bgtheme-list").addEventListener("click", function (e) {
    var card = e.target && e.target.closest ? e.target.closest("[data-bg-theme]") : null;
    if (!card) return;
    sound.ensure(); sound.blip();
    applyBgTheme(card.getAttribute("data-bg-theme"));
  });
  if ($("modal-rename")) $("modal-rename").addEventListener("click", function (e) { if (e.target === this) closeRename(); });

  // AI 检测（v3.0.1：按最近失误原因对症加强；旧的「AI升级」自动开关与确认弹窗已移除）
  if ($("btn-ai-auto")) $("btn-ai-auto").addEventListener("click", function () { sound.ensure(); sound.blip(); aiDetect(); });

  // 船坞：改名 / 回看首航礼 / 分享飞船
  if ($("btn-rename")) $("btn-rename").addEventListener("click", function () { openRename(); });
  if ($("ship-float-tags")) $("ship-float-tags").addEventListener("click", function (e) {
    var resetBtn = e.target && e.target.closest ? e.target.closest("#btn-career-reset") : null;
    if (resetBtn) {
      if (game.isRunning()) return;
      if (resetBtn.disabled) return;
      var cost = (cfg.career.reset && cfg.career.reset.oreCost) || 30;
      if (progress.state.ore < cost) { toast("矿石不足，无法洗点", "bad"); return; }
      if (!resetBtn.classList.contains("armed")) {
        resetBtn.classList.add("armed");
        resetBtn.textContent = "再点一次确认洗点";
        toast("清空改装方向倾向，部件等级保留，再点一次确认", "bad");
        return;
      }
      var r = progress.resetCareer();
      if (r.ok) { toast("倾向已洗点，回到混合新手", "good"); renderHangar(); }
      else toast("洗点失败", "bad");
      return;
    }
    var b = e.target && e.target.closest ? e.target.closest("#btn-cer-replay") : null;
    if (!b) return;
    sound.ensure(); sound.blip();
    var tier = progress.shipTier();
    var c;
    if (ui.lastCeremony && ui.lastCeremony.tier === tier) c = ui.lastCeremony;
    else {
      var levels = synthLevelsForTier(tier);
      var after = progress.shipStats();
      var before = tier > 1 ? statsForLevels(synthLevelsForTier(tier - 1)) : after;
      c = { tier: tier, prevTier: Math.max(1, tier - 1), beforeStats: before, afterStats: after, compare: cmpItems(before, after) };
    }
    showCeremony(c, { replay: true });
  });
  if ($("btn-share-ship")) $("btn-share-ship").addEventListener("click", function () {
    openShare({ template: "ship", title: "📤 分享我的飞船" });
  });

  // 首航礼按钮
  if ($("btn-cer-skip")) $("btn-cer-skip").addEventListener("click", function () {
    if (!ui.ceremonyActive) return;
    finishCeremonyUI();
  });
  if ($("btn-cer-continue")) $("btn-cer-continue").addEventListener("click", function () { sound.blip(); closeCeremony(); });
  if ($("btn-cer-rename-save")) $("btn-cer-rename-save").addEventListener("click", function () {
    var inp = $("cer-name-input");
    sound.ensure(); sound.blip();
    applyShipName(inp ? inp.value : "", true);
  });
  if ($("btn-cer-rename-rand")) $("btn-cer-rename-rand").addEventListener("click", function () {
    sound.ensure(); sound.blip();
    applyShipName(randomShipName(), true);
  });
  if ($("cer-name-input")) $("cer-name-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); var b = $("btn-cer-rename-save"); if (b) b.click(); }
  });
  if ($("btn-cer-share")) $("btn-cer-share").addEventListener("click", function () {
    var c = ui.ceremony; if (!c) return;
    var cmp = (c.compare || []).filter(function (it) { return it.changed; }).map(function (it) { return { label: it.label, from: it.from, to: it.to }; });
    openShare({ template: "ceremony", title: "📤 分享新舰", ctx: { compare: cmp } });
  });

  // 结算分享战绩
  if ($("btn-share-result")) $("btn-share-result").addEventListener("click", function () {
    var r = ui.lastResult; if (!r || !r.success || r.stars < 4) return;
    var lr = ui.lastRank;
    openShare({
      template: "five", title: r.stars >= 5 ? "📣 分享五星战绩" : "📣 分享四星战绩",
      ctx: {
        stars: r.stars, quote: (r.fun && r.fun.line) || "稳稳落地，月面见我！",
        zoneName: r.zoneName, elapsed: r.elapsed, offset: r.offset, fuelLeft: r.fuelLeft, vy: r.vy, vx: r.vx,
        score: (lr && lr.score) || 0, tier: r.shipTier || progress.shipTier(), shipName: r.shipName || progress.displayShipName()
      }
    });
  });

  // 分享弹窗
  if ($("btn-share-close")) $("btn-share-close").addEventListener("click", function () { sound.blip(); closeShareModal(); });
  if ($("share-size-3x4")) $("share-size-3x4").addEventListener("click", function () {
    if (!ui.share || ui.share.size === "3x4") return;
    ui.share.size = "3x4"; setShareSizeUI(); sound.blip(); renderShare(true).catch(function () {});
  });
  if ($("share-size-9x16")) $("share-size-9x16").addEventListener("click", function () {
    if (!ui.share || ui.share.size === "9x16") return;
    ui.share.size = "9x16"; setShareSizeUI(); sound.blip(); renderShare(true).catch(function () {});
  });
  if ($("btn-copy-swap")) $("btn-copy-swap").addEventListener("click", function () { swapCopy(false); });
  if ($("btn-copy-ai")) $("btn-copy-ai").addEventListener("click", function () { swapCopy(true); });
  if ($("btn-share-copy")) $("btn-share-copy").addEventListener("click", function () {
    var s = ui.share; if (!s) return;
    sound.ensure(); sound.blip();
    copyText(s.text).then(function (ok) {
      if (!ok) { setShareHint("复制失败，请长按文案手动复制"); return; }
      toast("文案已复制", "good");
      onShareSuccess("copy");
    });
  });
  if ($("btn-share-system")) $("btn-share-system").addEventListener("click", function () {
    var s = ui.share; if (!s) return;
    sound.ensure(); sound.blip();
    var e = shareEnv();
    if (e.desktop || e.inApp) doSaveImage();
    else doSystemShare();
  });
  if ($("btn-share-save")) $("btn-share-save").addEventListener("click", function () { sound.ensure(); sound.blip(); doSaveImage(); });

  // 补给站
  if ($("btn-supply-toggle")) $("btn-supply-toggle").addEventListener("click", function () {
    ui.supplyOpen = !ui.supplyOpen; sound.ensure(); sound.blip(); renderSupplyCard();
  });
  if ($("btn-supply-share")) $("btn-supply-share").addEventListener("click", function () {
    openShare({ template: "base", title: "📤 请老主顾留箱并分享" });
  });
  if ($("supply-canvas")) $("supply-canvas").addEventListener("click", function () {
    var su = ui.supply; if (!su) return;
    if (su.stage === "ready") { sound.ensure(); doSupplyOpen(); }
    else if (su.stage === "fly" || su.stage === "land") supplySkip();
  });
  if ($("btn-supply-skip")) $("btn-supply-skip").addEventListener("click", function () {
    sound.blip();
    var su = ui.supply;
    if (su && (su.stage === "fly" || su.stage === "land")) supplySkip();
    else closeSupplyModal();
  });
  if ($("btn-supply-close")) $("btn-supply-close").addEventListener("click", function () { sound.blip(); closeSupplyModal(); });
  if ($("btn-supply-again")) $("btn-supply-again").addEventListener("click", function () {
    sound.blip(); closeSupplyModal();
    openShare({ template: "base", title: "📤 请老主顾留箱并分享" });
  });

  // 改名弹窗
  if ($("btn-rename-cancel")) $("btn-rename-cancel").addEventListener("click", function () { sound.blip(); closeRename(); });
  if ($("btn-rename-save")) $("btn-rename-save").addEventListener("click", function () {
    var inp = $("rename-input");
    sound.ensure(); sound.blip();
    var r = applyShipName(inp ? inp.value : "", false);
    if (r && r.ok) closeRename();
  });
  if ($("btn-rename-rand")) $("btn-rename-rand").addEventListener("click", function () {
    var inp = $("rename-input"); if (inp) inp.value = randomShipName();
    sound.ensure(); sound.blip();
  });
  if ($("rename-quick")) $("rename-quick").addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-preset]") : null;
    if (!b) return;
    var inp = $("rename-input"); if (inp) inp.value = b.getAttribute("data-preset") || "";
    sound.blip();
  });
  if ($("rename-input")) $("rename-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); var b = $("btn-rename-save"); if (b) b.click(); }
  });

  // 排行榜按钮
  if ($("btn-rank")) $("btn-rank").addEventListener("click", function () { openRank("hangar"); });
  if ($("btn-result-rank")) $("btn-result-rank").addEventListener("click", function () { openRank("result"); });
  if ($("btn-rank-back")) $("btn-rank-back").addEventListener("click", function () { closeRank(); });
  var rankTabsEl = document.querySelectorAll("#screen-rank [data-rank-tab]");
  for (var rt = 0; rt < rankTabsEl.length; rt++) {
    rankTabsEl[rt].addEventListener("click", function () {
      ui.rankTab = this.getAttribute("data-rank-tab") || "top";
      ui.clearArmed = false;
      var cb0 = $("btn-rank-clear"); if (cb0) { cb0.textContent = "清空排行榜"; cb0.classList.remove("armed"); }
      sound.blip(); renderRank();
    });
  }
  if ($("btn-rank-rename")) $("btn-rank-rename").addEventListener("click", function () {
    var box = $("rank-name-edit");
    if (box) { box.classList.toggle("hidden"); if (!box.classList.contains("hidden")) { var inp = $("rank-name-input"); if (inp) { inp.value = leaderboard.state.name; try { inp.focus(); inp.select(); } catch (e) {} } } }
  });
  if ($("btn-rank-name-save")) $("btn-rank-name-save").addEventListener("click", function () {
    var inp = $("rank-name-input");
    var nm = leaderboard.rename(inp ? inp.value : "");
    if (inp) inp.value = nm;
    var box = $("rank-name-edit"); if (box) box.classList.add("hidden");
    toast("机长代号已改为「" + nm + "」", "good");
    log("排行榜改名：" + nm);
    renderRank();
  });
  if ($("rank-name-input")) $("rank-name-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); if ($("btn-rank-name-save")) $("btn-rank-name-save").click(); }
  });
  if ($("btn-rank-clear")) $("btn-rank-clear").addEventListener("click", function () {
    var cb = $("btn-rank-clear");
    if (!ui.clearArmed) {
      ui.clearArmed = true;
      cb.textContent = "再点一次确认清空（不可恢复）";
      cb.classList.add("armed");
      if (ui.clearTimer) clearTimeout(ui.clearTimer);
      ui.clearTimer = setTimeout(function () { ui.clearArmed = false; cb.textContent = "清空排行榜"; cb.classList.remove("armed"); }, 3500);
    } else {
      ui.clearArmed = false;
      if (ui.clearTimer) clearTimeout(ui.clearTimer);
      leaderboard.clear();
      cb.textContent = "清空排行榜";
      cb.classList.remove("armed");
      toast("排行榜已清空（昵称保留）", "bad");
      log("排行榜已清空：记录与生涯统计归零，昵称保留");
      renderRank();
    }
  });

  // 调试台按钮
  if ($("dev-start")) $("dev-start").addEventListener("click", function () { startRound(); });
  if ($("dev-hangar")) $("dev-hangar").addEventListener("click", function () { game.goHangar(); });
  if ($("dev-ore")) $("dev-ore").addEventListener("click", function () {
    progress.state.ore += 100; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("矿石 +100（调试）", "good"); log("调试：矿石 +100");
  });
  if ($("dev-parts")) $("dev-parts").addEventListener("click", function () {
    progress.state.parts += 5; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("月核零件 +5（调试）", "good"); log("调试：月核零件 +5");
  });
  if ($("dev-coupon")) $("dev-coupon").addEventListener("click", function () {
    progress.state.supply.coupons = (progress.state.supply.coupons || 0) + 1; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("免修券 +1（调试）", "good"); log("调试：免修券 +1");
  });
  if ($("dev-miles")) $("dev-miles").addEventListener("click", function () {
    progress.state.supply.miles = (progress.state.supply.miles || 0) + 5; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("补给里程 +5（调试）", "good"); log("调试：补给里程 +5");
  });
  if ($("dev-reset")) $("dev-reset").addEventListener("click", resetSave);
  if ($("btn-sound")) $("btn-sound").addEventListener("click", function () {
    sound.enabled = !sound.enabled;
    if (sound.enabled) sound.ensure(); else sound.stopResult();
    this.textContent = "音效：" + (sound.enabled ? "开" : "关");
  });

  // 调试台显隐
  function syncConsole() {
    var c = $("console");
    if (!c) return;
    var fab = $("btn-show-console");
    var open = !!ui.consoleOpen;
    if (isNarrow()) {
      c.classList.remove("hidden-console");
      c.classList.toggle("mobile-open", open);
      if (fab) fab.classList.toggle("hidden", open);
    } else {
      c.classList.remove("mobile-open");
      c.classList.toggle("hidden-console", !open);
      if (fab) fab.classList.toggle("hidden", open);
    }
    fitStage();
  }
  function setConsoleVisible(v) { ui.consoleOpen = !!v; syncConsole(); }
  if ($("btn-hide-console")) $("btn-hide-console").addEventListener("click", function () { setConsoleVisible(false); });
  if ($("btn-show-console")) $("btn-show-console").addEventListener("click", function () { setConsoleVisible(true); });

  // =====================================================================
  // 操控输入
  // =====================================================================
  var PULSE_MS = 120;
  var keys = { left: false, right: false, thrust: false };
  var touchHold = { left: [], right: [], thrust: [] };
  var pulseUntil = { left: 0, right: 0, thrust: 0 };
  // v3.0 P0 节流两档：记录主推最近一次按下时间戳（键盘/触屏统一），用于点按脉冲 / 长按满推判定
  var thrustDownAt = 0;
  var touchBtns = { left: $("tc-left"), right: $("tc-right"), thrust: $("tc-thrust") };
  var uiTouch = { visible: null };

  // 节流档位配置（缺省兜底，与 config/game.json → graybox.throttle 对齐）
  function throttleCfg() {
    var gb = (cfg && cfg.graybox) || {}, th = gb.throttle || {};
    return {
      enabled: gb.enabled !== false && th.enabled !== false,
      holdMs: th.holdMs != null ? th.holdMs : 180,
      pulseThrustRatio: th.pulseThrustRatio != null ? th.pulseThrustRatio : 0.5
    };
  }

  function keyAction(e) {
    if (e.key === "ArrowUp" || e.key === " " || e.code === "Space" || e.key === "w" || e.key === "W") return "thrust";
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") return "left";
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") return "right";
    return null;
  }
  function clearAllInputs() {
    keys.left = keys.right = keys.thrust = false;
    touchHold.left = []; touchHold.right = []; touchHold.thrust = [];
    pulseUntil.left = pulseUntil.right = pulseUntil.thrust = 0;
    thrustDownAt = 0;
    ["left", "right", "thrust"].forEach(function (k) { if (touchBtns[k]) touchBtns[k].classList.remove("pressed"); });
    if (game) game.setInput(null);
  }
  function restartLanding() {
    if (game.phase !== "COUNTDOWN" && game.phase !== "FLYING") return { ok: false, code: "not_running" };
    clearAllInputs();
    sound.ensure();
    var r = game.restartRound();
    if (r.ok) { sound.blip(); toast("已重开本次着陆（不计成绩、不扣维修费）"); log("重开本次着陆：" + game.zone().name + "（新种子 " + r.seed + "，不计成绩）"); }
    return r;
  }

  window.addEventListener("keydown", function (e) {
    var key = e.key;
    var ae = document.activeElement;
    var typing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA");
    var modal = anyModalOpen();
    if (modal) {
      if (key === "Escape") { e.preventDefault(); closeTopModal(); return; }
      if (key === "Enter" && modal === "modal-share") { e.preventDefault(); return; }
      if (typing) return;
      return;
    }
    if (typing) return;
    if (ui.screen === "rank") {
      if (key === "Escape" || key === "Backspace") {
        if (document.activeElement && document.activeElement.id === "rank-name-input") return;
        closeRank(); e.preventDefault();
      }
      return;
    }
    if (key === "Enter") {
      if (e.repeat) return;
      e.preventDefault();
      if (game.phase === "HANGAR") { sound.ensure(); sound.blip(); startRound(); }
      else if (game.phase === "RESULT" && ui.resultShown) { sound.blip(); startRound(); }
      return;
    }
    if (key === "r" || key === "R") {
      if (e.repeat) return;
      if (game.phase === "COUNTDOWN" || game.phase === "FLYING") { restartLanding(); e.preventDefault(); }
      return;
    }
    if (key === "Escape") {
      if (game.phase === "RESULT" || game.phase === "HANGAR") game.goHangar();
      return;
    }
    var act = keyAction(e);
    if (!act) return;
    if (game.phase === "FLYING" || game.phase === "COUNTDOWN") {
      if (act === "thrust" && !keys.thrust && !e.repeat) thrustDownAt = performance.now();
      keys[act] = true;
      e.preventDefault();
      sound.ensure();
    }
  });
  window.addEventListener("keyup", function (e) {
    var act = keyAction(e);
    if (act) {
      keys[act] = false;
      if (act === "thrust" && !keys.thrust) thrustDownAt = 0;
    }
  });
  window.addEventListener("blur", clearAllInputs);
  document.addEventListener("visibilitychange", function () { if (document.hidden) clearAllInputs(); });

  function touchCount(ch) { return touchHold[ch].length; }
  function releaseTouch(ch, id) {
    var list = touchHold[ch], now = performance.now();
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i].id === id) {
        var h = list[i];
        list.splice(i, 1);
        if (now - h.t0 < PULSE_MS) pulseUntil[ch] = Math.max(pulseUntil[ch], h.t0 + PULSE_MS);
      }
    }
    if (ch === "thrust" && list.length === 0) thrustDownAt = 0;
    if (!list.length && touchBtns[ch]) touchBtns[ch].classList.remove("pressed");
  }
  function bindTouchButton(ch) {
    var btn = touchBtns[ch];
    if (!btn) return;
    btn.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      if (game.phase !== "FLYING") return;
      sound.ensure();
      if (ch === "left" || ch === "right") {
        var other = ch === "left" ? "right" : "left";
        touchHold[other].forEach(function (h) { if (touchBtns[other]) touchBtns[other].classList.remove("pressed"); });
        touchHold[other] = [];
        pulseUntil[other] = 0;
      }
      touchHold[ch] = touchHold[ch].filter(function (h) { return h.id !== e.pointerId; });
      touchHold[ch].push({ id: e.pointerId, t0: performance.now() });
      if (ch === "thrust" && thrustDownAt === 0) thrustDownAt = performance.now();
      pulseUntil[ch] = 0;
      btn.classList.add("pressed");
      if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) { /* ignore */ } }
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    function up(e) { releaseTouch(ch, e.pointerId); }
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("lostpointercapture", up);
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  bindTouchButton("left"); bindTouchButton("right"); bindTouchButton("thrust");

  function channelActive(ch, now) {
    if (keys[ch]) return true;
    if (touchCount(ch) > 0) return true;
    return now < pulseUntil[ch];
  }
  // v3.0 P0 节流两档：主推档位 1=脉冲（短按/脉冲窗口），2=满推（长按超过 holdMs）；开关关闭时一律满推
  function thrustLevel(now) {
    var tc = throttleCfg();
    if (!tc.enabled) return 2;
    if (!channelActive("thrust", now)) return 2;
    var downAt = thrustDownAt;
    // 触屏脉冲窗口（已松开的短按）按脉冲档处理；按住状态按已持续时长判定
    if (downAt === 0) return 1;
    return (now - downAt >= tc.holdMs) ? 2 : 1;
  }
  function applyInput(now) {
    if (game.phase === "FLYING") {
      var strafe = 0;
      if (channelActive("left", now)) strafe = -1;
      else if (channelActive("right", now)) strafe = 1;
      game.setInput({ thrust: channelActive("thrust", now), thrustLevel: thrustLevel(now), strafe: strafe });
    } else {
      game.setInput(null);
    }
  }
  function syncTouchBar() {
    var bar = $("touch-controls");
    if (!bar) return;
    var show = (game.phase === "COUNTDOWN" || game.phase === "FLYING") && !anyModalOpen();
    if (uiTouch.visible === show) return;
    uiTouch.visible = show;
    bar.classList.toggle("tc-off", !show);
  }

  // =====================================================================
  // 调试台状态
  // =====================================================================
  function updateConsoleStatus() {
    var el = $("status-line");
    if (!el) return;
    var ph = { HANGAR: "船坞", MAP: "船坞", COUNTDOWN: "倒计时", FLYING: "着陆中", RESULT: "结算" }[game.phase] || game.phase;
    var z = game.zone() || {};
    var s = progress.state;
    var txt = "阶段：" + ph + " · 矿区：" + (z.name || "-") + " · 限时 " + progress.timeLimit() + "s\n矿石 " + s.ore + " · 月核零件 " + s.parts + " · 飞船评分 " + progress.score() + "/" + maxScore() + "（Lv." + progress.shipTier() + " " + progress.displayShipName() + "）· 着陆次数 " + s.runs;
    var aiD = aiDiag();
    var aiTxt = !aiD ? "—" : (aiD.cause ? ("主因「" + aiD.cause.label + "」×" + aiD.cause.count + (aiD.target ? " → 建议加强 " + aiD.target.name + " Lv." + aiD.target.nextLevel : " → 对症部件已满级")) : (aiD.target ? "暂无失误记录 → 按性价比 " + aiD.target.name + " Lv." + aiD.target.nextLevel : "全部满级"));
    txt += "\nAI 检测（最近失败 " + ((s.failLog && s.failLog.length) || 0) + " 条）：" + aiTxt + " · 补给站 Lv." + progress.supplyLevelInfo().level + "（里程 " + s.supply.miles + " · 箱 " + s.supply.opened + " · 免修券 " + (s.supply.coupons || 0) + "）· 首航礼已看 Lv." + ui.seenTier;
    var bestTop = leaderboard.top(1)[0];
    txt += "\n本机最高分：" + (bestTop ? bestTop.score + " 分（" + bestTop.zoneName + "）" : "—") + " · 上榜 " + leaderboard.state.records.length + " 条";
    if (game.phase === "FLYING" && game.terrain) {
      var tele = game.telemetry();
      txt += "\n燃料 " + tele.fuel.toFixed(1) + "/" + Math.round(tele.fuelMax) + " L · 剩余时间 " + Math.max(0, game.timeLimit() - game.elapsed).toFixed(1) + "s · 高度 " + Math.round(tele.height) + "px · 垂速 " + Math.round(tele.vy) + " · 横速 " + Math.round(tele.vx) + " · 偏差 " + Math.round(tele.offset) + "px";
      if (game.nearGroundActive) txt += " · 近月精控生效";
      if (game.meteorField) txt += "\n陨石：躲过 " + game.meteorField.dodged + " 颗 · 擦肩 " + game.meteorField.nearMiss + " 次";
    }
    if (game.phase === "RESULT" && game.result) {
      var rr = game.result;
      txt += "\n本局：" + (rr.success ? "成功 " + rr.stars + " 星" : "失败（" + rr.reasonText + "）");
      if (rr.rewards) {
        txt += " · 矿石+" + rr.rewards.totalOre + " 零件+" + rr.rewards.parts;
        if (rr.rewards.repairPaid) txt += " 维修-" + rr.rewards.repairPaid;
        if (rr.rewards.couponUsed) txt += " 免修券抵扣";
      }
      if (rr.damage) txt += " · " + rr.damage.label;
    }
    el.textContent = txt;
  }

  // =====================================================================
  // 主循环
  // =====================================================================
  var last = performance.now();
  function frame(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    if (!(dt > 0)) dt = 0.016;
    var now = performance.now();
    // 弹窗动画
    if (ui.ceremonyActive && ui.confetti) tickConfetti(dt);
    tickSupplyAnim(dt);
    var modal = anyModalOpen();
    applyInput(now);
    syncTouchBar();
    if (modal) {
      // 弹窗打开时暂停游戏推进（避免误触倒计时），但保留渲染
      if (game.phase === "COUNTDOWN" || game.phase === "FLYING" || game.phase === "RESULT") renderer.draw(game, dt);
      sound.setThrust(0);
      ui.statusAcc += dt;
      if (ui.statusAcc >= 0.15) { ui.statusAcc = 0; updateConsoleStatus(); }
      requestAnimationFrame(frame);
      return;
    }
    if (game.phase === "COUNTDOWN" || game.phase === "FLYING" || game.phase === "RESULT") {
      game.tick(dt);
      renderer.draw(game, dt);
      var f = game.physics.flags;
      sound.setThrust(f.thrusting ? 1 : 0);
      if (game.phase === "FLYING") {
        // v2.4 最后 10 秒倒计时滴答音
        var rem = game.timeLimit() - game.elapsed;
        var sec = Math.ceil(rem);
        if (rem <= 10 && rem > 0 && sec >= 1 && sec !== ui.lastTickSec) { ui.lastTickSec = sec; sound.countdownTick(sec); }
        // v2.4 燃料首次跌破 20% 提示
        var gp = game.physics;
        if (gp.fuelMax > 0 && gp.fuel / gp.fuelMax < 0.2 && !ui.fuelWarned) {
          ui.fuelWarned = true; sound.fuelLow(); toast("⛽ 燃料不足 20%！", "bad"); log("燃料不足：低于 20%，注意主推油耗");
        }
        var empty = game.physics.fuel <= 0;
        ["left", "right", "thrust"].forEach(function (k) { if (touchBtns[k]) touchBtns[k].classList.toggle("empty", empty); });
      } else {
        ["left", "right", "thrust"].forEach(function (k) { if (touchBtns[k]) touchBtns[k].classList.remove("empty"); });
      }
      if (game.phase === "RESULT" && !ui.resultShown && renderer.resultDelay <= 0) {
        ui.resultShown = true;
        clearAllInputs();
        syncTouchBar();
        showScreen("result");
        renderResult(game.result);
        updateConsoleStatus();
      }
    } else {
      sound.setThrust(0);
    }
    ui.statusAcc += dt;
    if (ui.statusAcc >= 0.15) { ui.statusAcc = 0; updateConsoleStatus(); }
    requestAnimationFrame(frame);
  }

  // =====================================================================
  // 对外接口（测试 / 调试）
  // =====================================================================
  window.LunarApp = {
    cfg: cfg, game: game, progress: progress, renderer: renderer, sound: sound, leaderboard: leaderboard,
    aiAdvisor: window.Lunar.AiAdvisor, shareCard: window.Lunar.ShareCard, shareCopy: window.Lunar.ShareCopy,
    startRound: startRound, restartLanding: restartLanding, showScreen: showScreen, renderHangar: renderHangar,
    renderResult: renderResult, renderRank: renderRank, openRank: openRank, closeRank: closeRank, renderAiCard: renderAiCard,
    aiApplyOne: aiApplyOne, aiApplyBatch: aiApplyBatch, aiDetect: aiDetect, aiDiagnose: aiDiag,
    renderSupplyCard: renderSupplyCard, openShare: openShare, closeShareModal: closeShareModal, onShareSuccess: onShareSuccess,
    openSupplyFlow: openSupplyFlow, doSupplyOpen: doSupplyOpen, supplySkip: supplySkip, closeSupplyModal: closeSupplyModal,
    showCeremony: showCeremony, closeCeremony: closeCeremony, finishCeremonyUI: finishCeremonyUI,
    openRename: openRename, closeRename: closeRename, applyShipName: applyShipName, validateShipName: validateShipName,
    swapCopy: swapCopy, doSaveImage: doSaveImage, doSystemShare: doSystemShare, shareEnv: shareEnv,
    cmpItems: cmpItems, synthLevelsForTier: synthLevelsForTier,
    fitStage: fitStage, toast: toast, resetSave: resetSave, closeAllModals: closeAllModals,
    openBgThemeModal: openBgThemeModal, closeBgThemeModal: closeBgThemeModal, applyBgTheme: applyBgTheme, bgThemes: BG_THEMES,
    toggleConsole: setConsoleVisible, touchBtns: touchBtns, keys: keys, ui: ui,
    lastFun: null, lastRank: null, lastResult: null
  };
  // 兼容：sync 引用 lastFun/lastRank 到顶层属性
  try {
    Object.defineProperty(window.LunarApp, "lastFun", { get: function () { return ui.lastFun; }, set: function (v) { ui.lastFun = v; }, configurable: true });
    Object.defineProperty(window.LunarApp, "lastRank", { get: function () { return ui.lastRank; }, set: function (v) { ui.lastRank = v; }, configurable: true });
    Object.defineProperty(window.LunarApp, "lastResult", { get: function () { return ui.lastResult; }, set: function (v) { ui.lastResult = v; }, configurable: true });
    Object.defineProperty(window.LunarApp, "share", { get: function () { return ui.share; }, configurable: true });
    Object.defineProperty(window.LunarApp, "supply", { get: function () { return ui.supply; }, configurable: true });
    Object.defineProperty(window.LunarApp, "ceremony", { get: function () { return ui.ceremony; }, configurable: true });
  } catch (e) { /* ignore */ }

  // =====================================================================
  // 启动
  // =====================================================================
  ui.consoleOpen = !isNarrow();
  syncConsole();
  window.addEventListener("resize", function () {
    if (ui.consoleOpen === null || ui.consoleOpen === undefined) ui.consoleOpen = !isNarrow();
    syncConsole();
  });
  window.addEventListener("orientationchange", function () { setTimeout(syncConsole, 150); });
  showScreen("hangar");
  updateConsoleStatus();
  log("登陆月球 v2.4.0 星际货运版 已就绪：① 限时随等级 120→30s + 最后 10 秒大倒计时 ② 燃料 60L 起 + 燃料条 ③ 六部件新数值 / 近月精控 / 按损坏程度维修 ④ AI 极简大开关自动升级 ⑤ 取消选矿区，按等级自动匹配 ⑥ 9 档外观 + 新舰首航礼 + Lv.5 自定义舰名 ⑦ 五星评价 ⑧ 分享不限次数：月面补给站·星际货运线");
  syncTouchBar();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      try { navigator.serviceWorker.register("sw.js").catch(function () { /* 离线缓存失败不影响游戏 */ }); } catch (e) { /* ignore */ }
    });
  }
  requestAnimationFrame(frame);
})();