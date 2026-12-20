// 登陆月球 v2.3 五项新功能版 · 应用主控：界面渲染（船坞 9 级外观 + AI 升级助手 / 矿区 / 结算 + 今日金句 / 排行榜）、操控输入（键盘双通道 + 手机三键触屏）、合成音效（含成功/失败增强解压音效曲线）、本机排行榜、调试台
(function () {
  "use strict";
  var cfg = window.LUNAR_CONFIG;
  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var progress = new window.Lunar.Progress(cfg, storage);
  var game = new window.Lunar.Game(cfg, progress);
  var leaderboard = new window.Lunar.Leaderboard(cfg, storage);
  var canvas = document.getElementById("game");
  var renderer = new window.Lunar.Renderer(canvas, cfg);

  var $ = function (id) { return document.getElementById(id); };
  var ui = { screen: null, resultShown: false, statusAcc: 1, lastRank: null, aiPickIdx: 0, aiCollapsed: false, partsOpen: false, aiRec: null, rankTab: "top", rankFrom: "hangar", clearArmed: false, clearTimer: null };
  // AI 卡片收起/展开偏好（localStorage：lunar_mining_ai_pref_v1 {collapsed:bool}）
  (function loadAiPref() {
    try {
      var prefKey = (cfg.aiUpgrade && cfg.aiUpgrade.prefKey) || "lunar_mining_ai_pref_v1";
      var raw = storage ? storage.getItem(prefKey) : null;
      if (raw) { var p = JSON.parse(raw); ui.aiCollapsed = !!(p && p.collapsed); }
    } catch (e) { /* ignore */ }
  })();
  function saveAiPref() {
    try {
      var prefKey = (cfg.aiUpgrade && cfg.aiUpgrade.prefKey) || "lunar_mining_ai_pref_v1";
      if (storage) storage.setItem(prefKey, JSON.stringify({ collapsed: !!ui.aiCollapsed }));
    } catch (e) { /* ignore */ }
  }
  // 手动升级部件折叠偏好（localStorage：lunar_mining_parts_pref_v1 {open:bool}；默认收起）
  var PARTS_PREF_KEY = "lunar_mining_parts_pref_v1";
  (function loadPartsPref() {
    try {
      var raw = storage ? storage.getItem(PARTS_PREF_KEY) : null;
      if (raw) { var p = JSON.parse(raw); ui.partsOpen = !!(p && p.open); }
    } catch (e) { /* ignore */ }
  })();
  function savePartsPref() {
    try { if (storage) storage.setItem(PARTS_PREF_KEY, JSON.stringify({ open: !!ui.partsOpen })); } catch (e) { /* ignore */ }
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; });
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function nowStr() { var d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()); }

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
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1600);
  }

  // ---------- 合成音效（WebAudio，无外部资源） ----------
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

    // ---------- v2.2 解压反馈：结算音（全部走独立的 resultGain，重开/切屏可一键停掉） ----------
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
    // 结算音基础音元：支持滑音 / 低通扫频 / 左右声像 / 颤音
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
      var s = stars >= 3 ? 3 : (stars === 2 ? 2 : 1);
      // ① 落地闷响
      this.rTone(98, 0.28, "sine", 0.30, 0, { freqEnd: 48 });
      // ② 三音上行（★ 只取前两音）
      var up = s === 1 ? [523, 659] : [523, 659, 784];
      for (var i = 0; i < up.length; i++) this.rTone(up[i], 0.18, "triangle", 0.20, 0.02 + i * 0.12);
      // ③ ★★★ 四音琶音
      if (s === 3) {
        var arp = [523, 659, 784, 1047];
        for (var j = 0; j < arp.length; j++) {
          this.rTone(arp[j], 0.16, "triangle", 0.15, 0.30 + j * 0.09);
          this.rTone(arp[j], 0.14, "square", 0.05, 0.30 + j * 0.09);
        }
      }
      // ④ 高频铃音撒落
      var bells = [1319, 1568, 1760, 2093, 2349, 2637];
      this._bells(bells, s === 3 ? 6 : (s === 2 ? 3 : 1), 0.42, 0.055, true);
      // 首通彩蛋 + 连续 3 次成功号角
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
          // v2.3 失败增强音效：次低音 60→35Hz + 爆炸带通噪声 900→200 + 金属碎裂 3 连 + 残骸落地 2 声 + 遗憾号角 + 原泄气/木鱼
          this.rTone(60, 0.9, "sine", 0.55, 0, { freqEnd: 35 });
          this.rNoise(0.5, 0.5, 0, 900, 200, "bandpass");
          this.rNoise(0.08, 0.22, 0.02, 1800, 1200, "bandpass");
          this.rNoise(0.08, 0.2, 0.12, 2600, 1800, "bandpass");
          this.rNoise(0.10, 0.2, 0.22, 3400, 2400, "bandpass");
          this.rTone(420, 0.35, "triangle", 0.16, 0.04, { freqEnd: 220 });
          // 残骸落地 2 声
          this.rTone(90, 0.16, "sine", 0.26, 0.35, { freqEnd: 50 });
          this.rNoise(0.10, 0.2, 0.35, 700, 300, "bandpass");
          this.rTone(70, 0.2, "sine", 0.22, 0.60, { freqEnd: 40 });
          this.rNoise(0.13, 0.18, 0.60, 600, 240, "bandpass");
          // 遗憾号角 392 → 311 → 233Hz（0.5s 后起，共 0.9s）
          this.rTone(392, 0.30, "triangle", 0.16, 0.50, { lowpassFrom: 1400, lowpassTo: 900 });
          this.rTone(311, 0.30, "triangle", 0.16, 0.78, { lowpassFrom: 1300, lowpassTo: 850 });
          this.rTone(233, 0.34, "triangle", 0.17, 1.06, { lowpassFrom: 1200, lowpassTo: 760 });
          // 保留泄气下滑 + 木鱼
          this.rTone(520, 0.55, "triangle", 0.14, 0.35, { freqEnd: 90, vibrato: { rate: 11, depth: 14 }, lowpassFrom: 1400, lowpassTo: 300 });
          this.rTone(196, 0.12, "sine", 0.18, 1.50, { freqEnd: 150 });
          this.rNoise(0.05, 0.14, 1.50, 900, 900, "bandpass");
        } else {
          // ① 强化「轰」
          this.rNoise(1.3, 0.62, 0, 1100, 110);
          this.rTone(110, 0.8, "sawtooth", 0.30, 0, { freqEnd: 60 });
          this.rTone(55, 1.0, "sine", 0.34, 0.02, { freqEnd: 28 });
          this.rTone(40, 0.5, "square", 0.12, 0.16);
          this.rTone(28, 0.6, "sine", 0.22, 0.30);
          // ② 泄气下滑「噗——」
          this.rTone(520, 0.55, "triangle", 0.18, 0.35, { freqEnd: 90, vibrato: { rate: 11, depth: 14 }, lowpassFrom: 1400, lowpassTo: 300 });
          // ③ 滑稽木鱼「咚」
          this.rTone(196, 0.12, "sine", 0.20, 1.0, { freqEnd: 150 });
          this.rNoise(0.05, 0.16, 1.0, 900, 900, "bandpass");
        }
      } else {
        // 超时：泄气轻音 + 2 声 800Hz 滴答 + 下班铃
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

  // 舞台等比缩放；窄屏（手机）底部为触屏三键预留空间，舞台整体上移居中
  var TOUCH_RESERVE = 152;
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

  // ---------- 界面切换 ----------
  function hideScreens() {
    ["hangar", "map", "result", "rank"].forEach(function (n) { $("screen-" + n).classList.add("hidden"); });
    ui.screen = null;
    ui.clearArmed = false;
  }

  function showScreen(name) {
    ["hangar", "map", "result", "rank"].forEach(function (n) { $("screen-" + n).classList.toggle("hidden", n !== name); });
    ui.screen = name;
    if (name === "hangar") renderHangar();
    else if (name === "map") renderMap();
    else if (name === "result") { if (game.result) renderResult(game.result); }
    else if (name === "rank") renderRank();
  }

  function maxScore() {
    return (cfg.partOrder || []).length * (cfg.partMaxLevel || 9);
  }

  // 每个部件在指定等级下的效果文案
  function effectLine(id, lv) {
    var p = cfg.physics, m = cfg.modifiers, e = lv - 1;
    if (id === "engine") {
      return "推力 " + Math.round(p.thrust * (1 + m.engineThrustPerLevel * e)) + " px/s² · 耗油 " + Math.max(m.minPushFuelPerSec, p.fuelPushPerSec - m.engineFuelSavePerLevel * e).toFixed(1) + "/s";
    }
    if (id === "tank") return "燃料上限 " + Math.round(p.fuelMax + m.tankFuelPerLevel * e);
    if (id === "gear") {
      return "垂速≤" + Math.round(p.safeMaxVy + m.gearVyPerLevel * e) + " · 横速≤" + Math.round(p.safeMaxVx + m.gearVxPerLevel * e);
    }
    if (id === "stabilizer") {
      return "自动刹停 " + (p.strafeDamp + m.stabilizerDampPerLevel * e).toFixed(2) + " /s（松开方向键后横向衰减）";
    }
    if (id === "rcs") {
      return "平移加速度 " + Math.round(p.strafeAccel + m.rcsAccelPerLevel * e) + " px/s² · 耗油 " + p.fuelStrafePerSec + "/s";
    }
    if (id === "drill") {
      var partsBonus = Math.floor(e / m.drillPartsEvery) + (lv >= 9 ? (m.drillPartsLevel9Bonus != null ? m.drillPartsLevel9Bonus : 1) : 0);
      return "矿石 +" + Math.round(m.drillOrePerLevel * e * 100) + "% · 月核零件 +" + partsBonus;
    }
    return "";
  }

  function fillResBar(prefix) {
    var s = progress.state;
    $(prefix + "-ore").textContent = s.ore;
    $(prefix + "-parts").textContent = s.parts;
    $(prefix + "-score").textContent = progress.score() + "/" + maxScore();
  }

  // ---------- 船坞界面 ----------
  function renderHangar() {
    fillResBar("hangar");
    var score = progress.score();
    var ti = progress.shipTierInfo();
    $("ship-level").textContent = "登月舱 Lv." + ti.tier + " " + ti.name + " · 评分 " + score + "/" + maxScore();
    var svgWrap = $("ship-visual");
    if (svgWrap && window.Lunar.ShipArt) {
      var svgHtml = window.Lunar.ShipArt.svg(ti.tier);
      if (svgWrap.getAttribute("data-tier") !== String(ti.tier) || svgWrap.innerHTML.length < 50) {
        svgWrap.innerHTML = svgHtml;
        svgWrap.setAttribute("data-tier", String(ti.tier));
      }
    }
    var badge = $("ship-lv-badge");
    if (badge) badge.textContent = "Lv." + ti.tier;
    var tierNext = $("ship-tier-next");
    if (tierNext) {
      tierNext.textContent = ti.maxed ? "已达最高外观 Lv.9 月神号 · 全部部件满级！" : ("下一级外观：评分 " + ti.nextScore + " 解锁 Lv." + ti.nextTier + " " + ti.nextName + "（还差 " + ti.toNext + " 评分）");
    }
    var st = progress.shipStats();
    var drillPct = Math.round(cfg.modifiers.drillOrePerLevel * (progress.partLevel("drill") - 1) * 100);
    $("ship-stats").innerHTML =
      '<span class="stat-chip">引擎推力<b>' + Math.round(st.thrust) + '</b></span>' +
      '<span class="stat-chip">燃料上限<b>' + Math.round(st.fuelMax) + '</b></span>' +
      '<span class="stat-chip">安全垂速<b>≤' + Math.round(st.safeMaxVy) + '</b></span>' +
      '<span class="stat-chip">安全横速<b>≤' + Math.round(st.safeMaxVx) + '</b></span>' +
      '<span class="stat-chip">平移加速<b>' + Math.round(st.strafeAccel) + '</b></span>' +
      '<span class="stat-chip">自动刹停<b>' + st.strafeDamp.toFixed(2) + '/s</b></span>' +
      '<span class="stat-chip">钻探加成<b>+' + drillPct + '%</b></span>';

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
    $("parts-grid").innerHTML = html;
    syncPartsPanel();
    renderAiCard();
  }

  // ---------- v2.3.1 手动升级部件折叠区（默认收起成一个按钮，点开弹出 6 张部件卡） ----------
  function syncPartsPanel() {
    var panel = $("parts-panel"), btn = $("btn-parts-toggle"), txt = $("parts-toggle-text"), sub = $("parts-toggle-sub");
    if (panel) panel.classList.toggle("collapsed", !ui.partsOpen);
    var hb = document.querySelector("#screen-hangar .hangar-body");
    if (hb) hb.classList.toggle("parts-open", !!ui.partsOpen);
    if (btn) btn.setAttribute("aria-expanded", ui.partsOpen ? "true" : "false");
    if (txt) txt.textContent = ui.partsOpen ? "收起手动升级部件" : ("展开手动升级部件（" + (cfg.partOrder ? cfg.partOrder.length : 6) + " 个）");
    if (sub) sub.textContent = ui.partsOpen ? "点此收起 · 回到 AI 一键升级" : "AI 已按性价比给出建议 · 想自己微调再点开";
  }

  // ---------- v2.3 AI 升级助手卡片（离线规则引擎，零 Token） ----------
  function aiBtnCostText(cost) {
    return cost.ore + " 矿石" + (cost.parts ? " + " + cost.parts + " 零件" : "");
  }

  function renderAiCard() {
    var card = $("ai-card");
    if (!card) return;
    var aiCfg = cfg.aiUpgrade;
    if (!aiCfg || aiCfg.enabled === false || !window.Lunar.AiAdvisor) { card.style.display = "none"; return; }
    card.style.display = "";
    card.classList.toggle("collapsed", !!ui.aiCollapsed);
    var colBtn = $("btn-ai-collapse");
    if (colBtn) colBtn.textContent = ui.aiCollapsed ? "展开" : "收起";
    var body = $("ai-body");
    if (!body) return;
    if (ui.aiCollapsed) return;
    var zoneId = game.zoneId || progress.state.lastZone || "calm";
    var rec = null;
    try {
      rec = window.Lunar.AiAdvisor.recommend(cfg, progress, zoneId, ui.aiPickIdx);
      var visN = Math.min(3, rec.optionCount || 0);
      if (visN > 0 && ui.aiPickIdx >= visN) {
        ui.aiPickIdx = 0;
        rec = window.Lunar.AiAdvisor.recommend(cfg, progress, zoneId, 0);
      }
    }
    catch (e) { card.style.display = "none"; return; }
    if (!rec) { card.style.display = "none"; return; }
    ui.aiRec = rec;
    var mainEl = $("ai-main"), reasonEl = $("ai-reason"), budgetEl = $("ai-budget");
    var applyBtn = $("btn-ai-apply"), batchBtn = $("btn-ai-batch"), swapBtn = $("btn-ai-swap"), altsEl = $("ai-alts");
    if (rec.allMaxed) {
      mainEl.textContent = "全部部件已满级 · 月神号完工";
      reasonEl.textContent = rec.reason;
      budgetEl.textContent = "评分 " + rec.score + "/" + rec.maxScore + " · 外观 Lv." + rec.tier;
      if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = "已满级"; }
      if (batchBtn) batchBtn.style.display = "none";
      if (swapBtn) swapBtn.style.display = "none";
      if (altsEl) altsEl.innerHTML = "";
      return;
    }
    var pick = rec.pick;
    mainEl.innerHTML =
      '<span class="ai-kicker">推荐升级</span>' +
      '<span class="ai-pick-name">' + esc(pick.name) + "</span>" +
      '<span class="ai-lv-move"><b>Lv.' + pick.level + '</b><i aria-hidden="true">→</i><b class="ai-lv-next">Lv.' + pick.nextLevel + "</b></span>" +
      '<span class="ai-cost">' + esc(aiBtnCostText(pick.cost)) + "</span>";
    reasonEl.textContent = "理由：" + rec.reason;
    if (rec.affordable) {
      budgetEl.textContent = "预算：你的 " + progress.state.ore + " 矿石 · " + progress.state.parts + " 零件，足够支付 " + aiBtnCostText(pick.cost);
    } else {
      var partsTxt = [];
      if (rec.gap.ore > 0) partsTxt.push(rec.gap.ore + " 矿石");
      if (rec.gap.parts > 0) partsTxt.push(rec.gap.parts + " 零件");
      budgetEl.textContent = "预算：还缺 " + partsTxt.join(" + ") + (rec.farmZone ? " · 最快补齐：" + rec.farmZone.name + "（3★ 约 " + rec.farmZone.ore + " 矿石 + " + rec.farmZone.parts + " 零件/局）" : "");
    }
    if (applyBtn) {
      applyBtn.disabled = !rec.affordable;
      applyBtn.textContent = rec.affordable ? ("按建议升级 →") : "资源不足";
    }
    if (batchBtn) {
      var bp = rec.batchPlan || { count: 0 };
      if (rec.affordable && ui.aiPickIdx === 0 && bp.count >= 2) {
        batchBtn.style.display = "";
        batchBtn.disabled = false;
        batchBtn.textContent = "一键升级 " + bp.count + " 次（" + bp.totalOre + " 矿石" + (bp.totalParts ? " + " + bp.totalParts + " 零件" : "") + "）";
      } else {
        batchBtn.style.display = "none";
      }
    }
    if (swapBtn) swapBtn.style.display = rec.optionCount > 1 ? "" : "none";
    if (altsEl) {
      altsEl.innerHTML = rec.options.slice(1).map(function (o, idx) {
        return '<button class="ai-chip" type="button" data-ai-pick="' + (idx + 1) + '" title="' + esc(o.name + " Lv." + o.level + "→" + o.nextLevel) + '">' + esc(o.name) + " →Lv." + o.nextLevel + '</button>';
      }).join("");
    }
  }

  function announceTierChange(beforeTier) {
    var ti = progress.shipTierInfo();
    if (ti.tier > beforeTier) {
      var desc = "";
      try { desc = (window.Lunar.ShipArt && window.Lunar.ShipArt.info(progress.score(), cfg).desc) || ""; } catch (e) { /* ignore */ }
      toast("外观升级！Lv." + ti.tier + " " + ti.name + " 已解锁", "good");
      log("外观升级：Lv." + ti.tier + " " + ti.name + (desc ? " —— " + desc : ""));
      var wrap = $("ship-visual");
      if (wrap) {
        wrap.classList.remove("ship-tier-up");
        void wrap.offsetWidth;
        wrap.classList.add("ship-tier-up");
      }
    }
  }

  // ---------- 矿区选择界面 ----------
  function renderMap() {
    fillResBar("map");
    var list = progress.zoneList();
    var html = "";
    list.forEach(function (z) {
      var sel = z.id === game.zoneId;
      var starsHtml = [1, 2, 3].map(function (i) {
        return '<span class="' + (i <= z.bestStars ? "" : "off") + '">★</span>';
      }).join("");
      var chips = [
        '<span class="chip">着陆区 ' + z.safeWidth + 'px</span>',
        '<span class="chip">重力 ' + z.gravity + '</span>',
        '<span class="chip">坑 ' + z.pits + ' · 峰 ' + z.peaks + ' · 矿 ' + z.ores + '</span>',
        '<span class="chip gold">基础矿石 ' + z.baseOre + '</span>',
        '<span class="chip cyan">基础零件 ' + z.baseParts + '</span>',
        '<span class="chip red">维修费 ' + z.repairCost + '</span>'
      ].join("");
      var status;
      if (!z.unlocked) {
        var curSc = progress.score();
        var gapSc = Math.max(0, z.unlockScore - curSc);
        var pctSc = Math.max(4, Math.min(100, Math.round(curSc / z.unlockScore * 100)));
        status = '<div class="zone-status lock">🔒 需要评分 ' + z.unlockScore + '</div>' +
          '<div class="zone-bar"><i style="width:' + pctSc + '%"></i></div>' +
          '<div class="zone-clear">当前 ' + curSc + ' 分 · 还差 ' + gapSc + ' 分解锁</div>';
      } else if (z.firstClear) {
        status = '<div class="zone-status ok">可前往</div><div class="zone-status first">首通额外 +50% 矿石</div>';
      } else {
        status = '<div class="zone-status ok">已通关</div><div class="zone-clear">最佳 ' + z.bestStars + ' 星 · 可重复采矿</div>';
      }
      html += '<div class="zone-card' + (sel ? " selected" : "") + (z.unlocked ? "" : " locked") + '" data-zone="' + z.id + '">' +
        '<div class="zone-badge"><b>' + z.tier + '</b><small>级矿区</small></div>' +
        '<div class="zone-info">' +
          '<div class="zone-name">' + esc(z.name) + '<span class="zone-stars-inline">' + starsHtml + '</span></div>' +
          '<div class="zone-desc">' + esc(z.desc) + '</div>' +
          '<div class="zone-chips">' + chips + '</div>' +
        '</div>' +
        '<div class="zone-right">' + status + '</div>' +
      '</div>';
    });
    $("zone-list").innerHTML = html;
    var cur = game.zone();
    $("btn-launch").textContent = "出发采矿 · " + (cur ? cur.name : "");
  }

  // ---------- 结算界面 ----------
  function renderResult(r) {
    if (!r) return;
    var rw = r.rewards || {};
    var zone = (cfg.zones && cfg.zones[r.zoneId]) || {};
    var card = $("result-card");
    card.classList.toggle("fail", !r.success);
    $("result-title").textContent = r.success ? (r.stars === 3 ? "完美着陆" : (r.stars === 2 ? "漂亮着陆" : "着陆成功")) : "着陆失败";
    $("result-stars").innerHTML = r.success ? [1, 2, 3].map(function (i) {
      return '<span class="' + (i <= r.stars ? "" : "off") + '">★</span>';
    }).join("") : "";
    $("result-sub").textContent = r.success
      ? ((r.zoneName || "") + " · 稳稳落在着陆区 · 用时 " + r.elapsed.toFixed(1) + "s")
      : ((r.zoneName || "") + " · 失败原因：" + r.reasonText);

    var rh = "";
    if (r.success) {
      rh = '<div class="reward-main">矿石 +' + rw.totalOre + '</div>' +
        '<div class="reward-line"><b>明细：</b>基础 ' + zone.baseOre + ' × 星级 ' + Number(rw.mult).toFixed(1) + ' × 钻探 ×' + (1 + rw.drillPct).toFixed(2) + ' = ' + rw.ore +
          (rw.firstClear ? ' ｜ 首通 +' + rw.firstClearBonus : '') + '</div>' +
        '<div class="reward-line cyan"><b>月核零件 +' + rw.parts + '</b> <small>' + (rw.parts > 0 ? '（三星 +1 / 矿区基础 / 钻探加成）' : '（三星或 3 级矿区起掉落）') + '</small></div>' +
        (rw.firstClear ? '<div class="reward-line"><b>首次通关「' + esc(r.zoneName) + '」</b> <small>额外 +50% 矿石奖励已计入</small></div>' : '');
    } else {
      rh = '<div class="reward-main red">维修费 -' + rw.repairPaid + ' 矿石</div>' +
        '<div class="reward-line">该矿区维修费 ' + rw.repairCost + ' 矿石（最多扣到 0）· 本局没有采矿收益</div>' +
        '<div class="reward-line"><b>当前矿石：' + progress.state.ore + '</b> <small>回船坞提升飞船后再来挑战</small></div>';
    }
    $("result-rewards").innerHTML = rh;

    var cells = [
      ["用时", r.elapsed.toFixed(1) + " s"],
      ["剩余燃料", Math.round(r.fuelLeft) + " / " + Math.round(r.fuelMax)],
      ["垂直速度", r.vy.toFixed(0) + " px/s"],
      ["水平速度", r.vx.toFixed(0) + " px/s"],
      ["接地速度", Math.round(r.impactSpeed != null ? r.impactSpeed : Math.sqrt(r.vy * r.vy + r.vx * r.vx)) + " px/s"],
      ["落点偏差", Math.round(r.offset) + " px"],
      ["躲过陨石", (r.dodged || 0) + " 颗"]
    ];
    $("result-stats").innerHTML = cells.map(function (c) {
      return '<div class="stat-cell"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>';
    }).join("");

    // v2.3：得分行（成功卡显示得分与新纪录/名次；失败卡不显示得分行，只保留查看排行榜小链接）
    var rankEl = $("result-rank");
    if (rankEl) {
      var lr = ui.lastRank;
      if (window.LunarApp) window.LunarApp.lastRank = lr || null;
      if (r.success && lr && lr.detail) {
        var rankTxt = "本局得分 " + lr.score;
        if (lr.isRecord) rankTxt += " · 新纪录 🏆";
        else if (lr.rank && lr.isTop10) rankTxt += " · 总榜第 " + lr.rank + " 名";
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

    // ---------- v2.2 结算卡「今日金句」 ----------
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
      if (fun.combo) sub = (sub ? sub + " · " : "") + "三连成功 · 手感正热！";
      jokeSub.textContent = sub;
      jokeSub.style.display = sub ? "" : "none";
    }
    if (window.LunarApp) window.LunarApp.lastFun = fun ? JSON.parse(JSON.stringify(fun)) : null;
  }

  // ---------- v2.3 排行榜界面（总榜 Top 10 / 矿区纪录 / 生涯统计） ----------
  var ZONE_ICONS = { calm: "🌕", hills: "⛰️", storm: "🌀", rain: "☄️", south: "🧊" };
  function fmtRankDate(s) {
    s = String(s || "");
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(5, 10) + " " + s.slice(11, 16);
    return s.length > 16 ? s.slice(0, 16) : (s || "-");
  }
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
          var stars = ""; for (var k = 0; k < r.stars; k++) stars += "★";
          return '<div class="rank-row' + (i < 3 ? " top3" : "") + '">' +
            '<span class="rank-medal ' + (i < 3 ? "m" + (i + 1) : "mn") + '">' + (i + 1) + '</span>' +
            '<span class="rank-main"><b>' + r.score + '</b> 分<small>' + icon(r.zoneId) + ' ' + esc(r.zoneName) + ' · ' + stars + ' · Lv.' + r.shipTier + ' · ' + Number(r.elapsed).toFixed(1) + 's' + (r.dodged ? ' · 躲陨石 ' + r.dodged + ' 颗' : '') + '</small></span>' +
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
        var stars = ""; for (var k = 0; k < b.stars; k++) stars += "★";
        return '<div class="rank-zone-card"><div class="rank-zone-name">' + icon(z.zoneId) + ' ' + esc(z.zoneName) + ' <b>' + b.score + '</b> 分</div>' +
          '<div class="rank-zone-sub">' + stars + ' · Lv.' + b.shipTier + ' · ' + Number(b.elapsed).toFixed(1) + 's · 偏差 ' + b.offset + 'px · 余油 ' + b.fuelLeft + ' · 躲陨石 ' + b.dodged + ' 颗</div>' +
          '<div class="rank-zone-date">' + esc(fmtRankDate(b.date)) + '</div></div>';
      }).join("");
      if (!html) html = '<div class="rank-empty">暂无矿区纪录</div>';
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
    if (cb) cb.textContent = "清空排行榜";
    sound.ensure(); sound.blip();
    showScreen("rank");
  }
  function closeRank() {
    ui.clearArmed = false;
    sound.blip();
    if (ui.rankFrom === "result" && game.phase === "RESULT" && ui.resultShown) showScreen("result");
    else if (ui.rankFrom === "map" && game.phase === "MAP") showScreen("map");
    else showScreen("hangar");
  }

  // ---------- 事件桥 ----------
  game.onEvent = function (ev) {
    renderer.pushEvent(ev);
    var d = ev.data || {};
    if (ev.type === "round_start") {
      hideScreens();
      ui.resultShown = false;
      ui.lastRank = null;
      sound.stopResult();
      sound.tick();
      log("开始着陆：" + d.zoneName + "（种子 " + d.seed + "）" + (d.restart ? " · 重开（不计成绩）" : "") + " · ← → 平移 / ↑ 空格 推");
    } else if (ev.type === "flying") {
      log("进入飞行阶段 · 剩余 " + cfg.physics.timeLimit + " 秒");
    } else if (ev.type === "meteor_spawn" || ev.type === "meteor_land" || ev.type === "meteor_dodge" || ev.type === "meteor_hit") {
      if (ev.type === "meteor_dodge") log("躲过陨石！（本局累计 " + d.dodged + " 颗）");
      else if (ev.type === "meteor_hit") log("被陨石击中！");
    } else if (ev.type === "land") {
      // v2.2：成功用整条「结算音」替代旧 land 提示音
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultSuccess(d.stars, !!(d.rewards && d.rewards.firstClear), !!(d.fun && d.fun.combo));
      else sound.land();
      var rw = d.rewards || {};
      log("着陆成功 " + d.stars + "★：" + d.zoneName + " · 矿石 +" + rw.totalOre + (rw.parts ? " · 月核零件 +" + rw.parts : "") + (rw.firstClear ? "（首通 +" + rw.firstClearBonus + "）" : "") + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
      // v2.3：本机排行榜（成功才入榜）
      try {
        ui.lastRank = leaderboard.addRun(d);
        if (ui.lastRank && ui.lastRank.detail) {
          log("排行榜：本局得分 " + ui.lastRank.score + (ui.lastRank.isRecord ? " · 新纪录！" : " · 总榜第 " + ui.lastRank.rank + " 名"));
        }
      } catch (e) { ui.lastRank = null; }
    } else if (ev.type === "crash") {
      // v2.2：失败 / 超时用整条「结算音」
      var isTo = !!d.timeout || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; }));
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultFail(isTo ? "timeout" : "crash", (d.rewards && d.rewards.repairPaid) || 0);
      else sound.crash();
      var rw2 = d.rewards || {};
      log("着陆失败：" + d.reasonText + " · 维修费 -" + (rw2.repairPaid || 0) + " 矿石" + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
      // v2.3：失败不计分、不入榜（仅记生涯）
      try { ui.lastRank = leaderboard.addRun(d); } catch (e) { ui.lastRank = null; }
    } else if (ev.type === "screen") {
      sound.stopResult();
      if (d.screen === "hangar") showScreen("hangar");
      else if (d.screen === "map") showScreen("map");
    } else if (ev.type === "zone_select") {
      log("选择矿区：" + d.name);
    }
  };

  // ---------- 开局 / 界面跳转 ----------
  function startRound() {
    sound.ensure();
    if (game.isRunning()) return { ok: false, code: "already_running" };
    if (progress && !progress.isUnlocked(game.zoneId)) {
      toast("该矿区尚未解锁：需要评分 " + (game.zone().unlockScore || 0), "bad");
      return { ok: false, code: "locked" };
    }
    var r = game.startRound();
    if (r.ok) log("出发采矿：" + (game.zone().name) + " · 第 " + r.round + " 次着陆");
    return r;
  }

  function refreshCurrentScreen() {
    if (ui.screen === "hangar") renderHangar();
    else if (ui.screen === "map") renderMap();
  }

  // ---------- DOM 事件绑定 ----------
  $("btn-go-map").addEventListener("click", function () { sound.ensure(); sound.blip(); game.goMap(); });
  $("btn-back-hangar").addEventListener("click", function () { sound.blip(); game.goHangar(); });
  $("btn-launch").addEventListener("click", function () { startRound(); });
  $("btn-again").addEventListener("click", function () { startRound(); });
  $("btn-result-hangar").addEventListener("click", function () { sound.blip(); game.goHangar(); });
  // v2.3.2：船坞「重置存档」改为两次点击确认，3.5 秒不点自动恢复，防误触清档
  var resetArmTimer = null;
  function disarmReset() {
    var rb = $("btn-reset");
    if (resetArmTimer) { clearTimeout(resetArmTimer); resetArmTimer = null; }
    if (rb) { rb.classList.remove("armed"); rb.textContent = "重置存档"; }
  }
  $("btn-reset").addEventListener("click", function () {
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

  $("parts-grid").addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-upgrade]") : null;
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute("data-upgrade");
    var info = progress.upgradeInfo(id);
    if (!info) return;
    sound.ensure();
    var beforeTier = progress.shipTier();
    var r = progress.upgrade(id);
    if (r.ok) {
      sound.upgrade();
      toast(info.name + " 升到 Lv." + r.level + "！", "good");
      log("升级 " + info.name + " → Lv." + r.level + "（-" + r.cost.ore + " 矿石" + (r.cost.parts ? "、" + r.cost.parts + " 月核零件" : "") + "）");
      announceTierChange(beforeTier);
      ui.aiPickIdx = 0;
      renderHangar();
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

  // ---------- v2.3 AI 升级助手按钮 ----------
  function aiZoneId() { return game.zoneId || progress.state.lastZone || "calm"; }
  function aiApplyOne() {
    var ai = window.Lunar.AiAdvisor;
    if (!ai) return { ok: false, code: "no_advisor" };
    if (game.isRunning && game.isRunning()) return { ok: false, code: "running" };
    sound.ensure();
    var beforeTier = progress.shipTier();
    var res = ai.applyOne(cfg, progress, aiZoneId(), ui.aiPickIdx);
    if (res && res.ok) {
      sound.upgrade();
      toast("AI 助手：" + res.name + " 升到 Lv." + res.to + "！", "good");
      log("AI 升级 " + res.name + " Lv." + res.from + " → Lv." + res.to + "（-" + res.cost.ore + " 矿石" + (res.cost.parts ? "、" + res.cost.parts + " 月核零件" : "") + "）");
      announceTierChange(beforeTier);
      ui.aiPickIdx = 0;
      renderHangar();
    } else if (res && res.code === "max_level") {
      toast("全部部件已满级", "good");
      renderHangar();
    } else if (res) {
      toast("资源不足，AI 已帮你算好缺口", "bad");
    }
    updateConsoleStatus();
    return res;
  }
  function aiApplyBatch() {
    var ai = window.Lunar.AiAdvisor;
    if (!ai) return { ok: false, code: "no_advisor" };
    if (game.isRunning && game.isRunning()) return { ok: false, code: "running" };
    sound.ensure();
    var beforeTier = progress.shipTier();
    var res = ai.applyBatch(cfg, progress, aiZoneId(), (cfg.aiUpgrade && cfg.aiUpgrade.maxBatch) || 5);
    if (res && res.ok) {
      sound.upgrade();
      var names = res.steps.map(function (s) { return s.name + "→Lv." + s.to; }).join("、");
      toast("AI 连升 " + res.count + " 次：" + names, "good");
      log("AI 一键升级 " + res.count + " 次（-" + res.totalOre + " 矿石" + (res.totalParts ? "、" + res.totalParts + " 月核零件" : "") + "）：" + names);
      announceTierChange(beforeTier);
      ui.aiPickIdx = 0;
      renderHangar();
    }
    updateConsoleStatus();
    return res;
  }
  if ($("btn-ai-apply")) $("btn-ai-apply").addEventListener("click", function () { aiApplyOne(); });
  if ($("btn-ai-batch")) $("btn-ai-batch").addEventListener("click", function () { aiApplyBatch(); });
  if ($("btn-ai-swap")) $("btn-ai-swap").addEventListener("click", function () {
    var rec = ui.aiRec;
    var visN = rec ? Math.min(3, rec.optionCount || 0) : 0;
    if (visN > 1) { ui.aiPickIdx = (ui.aiPickIdx + 1) % visN; sound.blip(); renderAiCard(); }
  });
  if ($("btn-ai-collapse")) $("btn-ai-collapse").addEventListener("click", function () {
    ui.aiCollapsed = !ui.aiCollapsed; saveAiPref(); sound.blip(); renderAiCard();
  });
  if ($("btn-parts-toggle")) $("btn-parts-toggle").addEventListener("click", function () {
    ui.partsOpen = !ui.partsOpen;
    savePartsPref();
    sound.ensure(); sound.blip();
    syncPartsPanel();
  });
  if ($("ai-alts")) $("ai-alts").addEventListener("click", function (e) {
    var chip = e.target && e.target.closest ? e.target.closest("[data-ai-pick]") : null;
    if (!chip) return;
    ui.aiPickIdx = parseInt(chip.getAttribute("data-ai-pick"), 10) || 0;
    sound.blip(); renderAiCard();
  });

  // ---------- v2.3 排行榜按钮 ----------
  if ($("btn-rank")) $("btn-rank").addEventListener("click", function () { openRank("hangar"); });
  if ($("btn-result-rank")) $("btn-result-rank").addEventListener("click", function () { openRank("result"); });
  if ($("btn-rank-back")) $("btn-rank-back").addEventListener("click", function () { closeRank(); });
  var rankTabsEl = document.querySelectorAll("#screen-rank [data-rank-tab]");
  for (var rt = 0; rt < rankTabsEl.length; rt++) {
    rankTabsEl[rt].addEventListener("click", function () {
      ui.rankTab = this.getAttribute("data-rank-tab") || "top";
      ui.clearArmed = false;
      var cb0 = $("btn-rank-clear"); if (cb0) cb0.textContent = "清空排行榜";
      sound.blip();
      renderRank();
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

  $("zone-list").addEventListener("click", function (e) {
    var card = e.target && e.target.closest ? e.target.closest("[data-zone]") : null;
    if (!card) return;
    var id = card.getAttribute("data-zone");
    var z = cfg.zones[id];
    if (!z) return;
    if (!progress.isUnlocked(id)) {
      toast("飞船评分达到 " + z.unlockScore + " 解锁（当前 " + progress.score() + "）", "bad");
      log("矿区未解锁：" + z.name + "（需要评分 " + z.unlockScore + "）");
      return;
    }
    var r = game.selectZone(id);
    if (r.ok) { sound.ensure(); sound.blip(); renderMap(); updateConsoleStatus(); }
  });

  function resetSave() {
    if (game.isRunning()) return;
    if (typeof disarmReset === "function") disarmReset();
    progress.reset();
    ui.aiPickIdx = 0; ui.aiRec = null; ui.lastRank = null;
    game.zoneId = cfg.startZone;
    game.goHangar();
    showScreen("hangar");
    toast("存档已重置", "bad");
    log("存档已重置：矿石 " + progress.state.ore + "、飞船评分 " + progress.score());
    updateConsoleStatus();
  }

  // 调试台按钮
  $("dev-start").addEventListener("click", function () { startRound(); });
  $("dev-map").addEventListener("click", function () { game.goMap(); });
  $("dev-hangar").addEventListener("click", function () { game.goHangar(); });
  $("dev-ore").addEventListener("click", function () {
    progress.state.ore += 100; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("矿石 +100（调试）", "good"); log("调试：矿石 +100");
  });
  $("dev-parts").addEventListener("click", function () {
    progress.state.parts += 5; progress.save(); refreshCurrentScreen(); updateConsoleStatus();
    toast("月核零件 +5（调试）", "good"); log("调试：月核零件 +5");
  });
  $("dev-reset").addEventListener("click", resetSave);
  $("btn-sound").addEventListener("click", function () {
    sound.enabled = !sound.enabled;
    if (sound.enabled) sound.ensure(); else sound.stopResult();
    this.textContent = "音效：" + (sound.enabled ? "开" : "关");
  });

  // 调试台显隐：桌面端默认展开、收起后竖屏舞台居中铺满；窄屏（手机）默认隐藏，点右上角「调试台」以浮层抽屉打开
  var NARROW_MQ = "(max-width: 820px)";
  function isNarrow() { return !!(window.matchMedia && window.matchMedia(NARROW_MQ).matches); }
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
  function setConsoleVisible(v) {
    ui.consoleOpen = !!v;
    syncConsole();
  }
  $("btn-hide-console").addEventListener("click", function () { setConsoleVisible(false); });
  $("btn-show-console").addEventListener("click", function () { setConsoleVisible(true); });

  // ---------- 操控输入（v2.1）：键盘双通道（←/→ 或 A/D 平移，↑/空格 主推进，可同时按）+ 手机三键触屏（左下 左移/右移，右下 推） ----------
  // 键盘：按下/抬起直接置位；触屏：每个按钮独立追踪 pointerId（多指同时按），短按补 120ms 脉冲，左右互斥
  var PULSE_MS = 120;
  var keys = { left: false, right: false, thrust: false };
  var touchHold = { left: [], right: [], thrust: [] };   // [{ id, t0 }]
  var pulseUntil = { left: 0, right: 0, thrust: 0 };
  var touchBtns = { left: $("tc-left"), right: $("tc-right"), thrust: $("tc-thrust") };
  var uiTouch = { visible: null };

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
    ["left", "right", "thrust"].forEach(function (k) { if (touchBtns[k]) touchBtns[k].classList.remove("pressed"); });
    if (game) game.setInput(null);
  }

  // R「重开本次着陆」：倒计时/着陆中可用；作废本局，不扣维修费、不计成绩、不加着陆次数，同矿区换新地形重开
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
    if (ui.screen === "rank") {
      // 排行榜屏：Enter 不触发开局，Esc / Backspace 返回
      if (key === "Escape" || key === "Backspace") { if (document.activeElement && document.activeElement.id === "rank-name-input") return; closeRank(); e.preventDefault(); }
      return;
    }
    if (key === "Enter") {
      if (e.repeat) return;
      e.preventDefault();
      if (game.phase === "HANGAR") { sound.ensure(); sound.blip(); game.goMap(); }
      else if (game.phase === "MAP") { startRound(); }
      else if (game.phase === "RESULT" && ui.resultShown) { startRound(); }
      return;
    }
    if (key === "r" || key === "R") {
      if (e.repeat) return;
      if (game.phase === "COUNTDOWN" || game.phase === "FLYING") { restartLanding(); e.preventDefault(); }
      return;
    }
    if (key === "Escape") {
      if (game.phase === "MAP" || game.phase === "RESULT" || game.phase === "HANGAR") game.goHangar();
      return;
    }
    var act = keyAction(e);
    if (!act) return;
    if (game.phase === "FLYING" || game.phase === "COUNTDOWN") {
      keys[act] = true;
      e.preventDefault();
      sound.ensure();
    }
  });
  window.addEventListener("keyup", function (e) {
    var act = keyAction(e);
    if (act) keys[act] = false;
  });
  window.addEventListener("blur", clearAllInputs);
  document.addEventListener("visibilitychange", function () { if (document.hidden) clearAllInputs(); });

  // 触屏按钮：每键独立 pointerId，可多指同时按住（左移 + 推）；松手若按住不足 PULSE_MS 则补足脉冲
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
    if (!list.length && touchBtns[ch]) touchBtns[ch].classList.remove("pressed");
  }
  function bindTouchButton(ch) {
    var btn = touchBtns[ch];
    if (!btn) return;
    btn.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      if (game.phase !== "FLYING") return;
      sound.ensure();
      // 左右互斥：按下一侧时清掉另一侧
      if (ch === "left" || ch === "right") {
        var other = ch === "left" ? "right" : "left";
        touchHold[other].forEach(function (h) { if (touchBtns[other]) touchBtns[other].classList.remove("pressed"); });
        touchHold[other] = [];
        pulseUntil[other] = 0;
      }
      touchHold[ch] = touchHold[ch].filter(function (h) { return h.id !== e.pointerId; });
      touchHold[ch].push({ id: e.pointerId, t0: performance.now() });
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
  function applyInput(now) {
    if (game.phase === "FLYING") {
      var strafe = 0;
      if (channelActive("left", now)) strafe = -1;
      else if (channelActive("right", now)) strafe = 1;
      game.setInput({ thrust: channelActive("thrust", now), strafe: strafe });
    } else {
      game.setInput(null);
    }
  }
  // 手机触屏操控条：仅倒计时/着陆阶段显示（其余阶段隐藏，避免遮挡界面按钮）
  function syncTouchBar() {
    var bar = $("touch-controls");
    if (!bar) return;
    var show = (game.phase === "COUNTDOWN" || game.phase === "FLYING");
    if (uiTouch.visible === show) return;
    uiTouch.visible = show;
    bar.classList.toggle("tc-off", !show);
  }

  // ---------- 调试台状态 ----------
  function updateConsoleStatus() {
    var el = $("status-line");
    if (!el) return;
    var ph = { HANGAR: "船坞", MAP: "矿区选择", COUNTDOWN: "倒计时", FLYING: "着陆中", RESULT: "结算" }[game.phase] || game.phase;
    var z = game.zone() || {};
    var s = progress.state;
    var txt = "阶段：" + ph + " · 矿区：" + (z.name || "-") + "\n矿石 " + s.ore + " · 月核零件 " + s.parts + " · 飞船评分 " + progress.score() + "/" + maxScore() + "（Lv." + progress.shipTier() + "）· 着陆次数 " + s.runs;
    var bestTop = leaderboard.top(1)[0];
    txt += "\n本机最高分：" + (bestTop ? bestTop.score + " 分（" + bestTop.zoneName + "）" : "—") + " · 上榜 " + leaderboard.state.records.length + " 条";
    if (game.phase === "FLYING" && game.terrain) {
      var tele = game.telemetry();
      txt += "\n燃料 " + Math.round(tele.fuel) + "/" + Math.round(tele.fuelMax) + " · 高度 " + Math.round(tele.height) + "px · 垂速 " + Math.round(tele.vy) + " · 横速 " + Math.round(tele.vx) + " · 偏差 " + Math.round(tele.offset) + "px";
      if (game.meteorField) txt += "\n陨石：躲过 " + game.meteorField.dodged + " 颗 · 擦肩 " + game.meteorField.nearMiss + " 次";
    }
    if (game.phase === "RESULT" && game.result) {
      txt += "\n本局：" + (game.result.success ? "成功 " + game.result.stars + " 星" : "失败（" + game.result.reasonText + "）");
      if (game.result.rewards) {
        txt += " · 矿石+" + game.result.rewards.totalOre + " 零件+" + game.result.rewards.parts;
        if (game.result.rewards.repairPaid) txt += " 维修-" + game.result.rewards.repairPaid;
      }
    }
    el.textContent = txt;
  }

  // ---------- 主循环 ----------
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var now = performance.now();
    applyInput(now);
    syncTouchBar();
    if (game.phase === "COUNTDOWN" || game.phase === "FLYING" || game.phase === "RESULT") {
      game.tick(dt);
      renderer.draw(game, dt);
      var f = game.physics.flags;
      sound.setThrust(f.thrusting ? 1 : 0);
      // 燃料耗尽时触屏按钮变灰提示
      if (game.phase === "FLYING") {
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

  // ---------- 对外接口（测试 / 调试） ----------
  window.LunarApp = {
    cfg: cfg, game: game, progress: progress, renderer: renderer, sound: sound, leaderboard: leaderboard,
    aiAdvisor: window.Lunar.AiAdvisor,
    startRound: startRound, restartLanding: restartLanding, showScreen: showScreen, renderHangar: renderHangar, renderMap: renderMap,
    renderResult: renderResult, renderRank: renderRank, openRank: openRank, closeRank: closeRank, renderAiCard: renderAiCard,
    aiApplyOne: aiApplyOne, aiApplyBatch: aiApplyBatch,
    fitStage: fitStage, toast: toast, resetSave: resetSave,
    toggleConsole: setConsoleVisible, touchBtns: touchBtns, keys: keys, ui: ui, lastFun: null, lastRank: null
  };

  // ---------- 启动 ----------
  ui.consoleOpen = !isNarrow();
  syncConsole();
  window.addEventListener("resize", function () {
    if (ui.consoleOpen === null || ui.consoleOpen === undefined) ui.consoleOpen = !isNarrow();
    syncConsole();
  });
  window.addEventListener("orientationchange", function () { setTimeout(syncConsole, 150); });
  showScreen("hangar");
  updateConsoleStatus();
  log("登陆月球 v2.3.3 已就绪：← → 平移飞船、↑ / 空格 主推进，Enter 开始 / 再来一局，R 重开本次着陆（手机端用底部三键） · 空中陨石会躲、飞船 9 级外观、离线 AI 升级助手、手动部件默认收起、本机排行榜、2 秒金句贴纸 + 失败增强特效；v2.3.2 UI 打磨：手机调试入口右下角、重置存档二次确认、矿区解锁进度条；v2.3.3：船坞 AI 升级助手放大为主面板（推荐升级大字高亮 + 花费胶囊），手动部件收起为紧凑短条");
  syncTouchBar();
  // PWA：在 https 或 localhost 下注册 Service Worker（Electron 的 file:// 与局域网 http 不注册，不影响运行）
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      try { navigator.serviceWorker.register("sw.js").catch(function () { /* 离线缓存失败不影响游戏 */ }); } catch (e) { /* ignore */ }
    });
  }
  requestAnimationFrame(frame);
})();