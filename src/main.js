// 登陆月球 v2.2 解压反馈版 · 应用主控：界面渲染（船坞 / 矿区 / 结算 + 今日金句）、操控输入（键盘双通道 + 手机三键触屏）、合成音效（含成功/失败解压音效曲线）、调试台
(function () {
  "use strict";
  var cfg = window.LUNAR_CONFIG;
  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var progress = new window.Lunar.Progress(cfg, storage);
  var game = new window.Lunar.Game(cfg, progress);
  var canvas = document.getElementById("game");
  var renderer = new window.Lunar.Renderer(canvas, cfg);

  var $ = function (id) { return document.getElementById(id); };
  var ui = { screen: null, resultShown: false, statusAcc: 1 };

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
      if (!timeout) {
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
      } else {
        // 超时：泄气轻音 + 下班铃
        this.rTone(420, 0.45, "triangle", 0.12, 0, { freqEnd: 110, vibrato: { rate: 9, depth: 10 }, lowpassFrom: 1200, lowpassTo: 320 });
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
    ["hangar", "map", "result"].forEach(function (n) { $("screen-" + n).classList.add("hidden"); });
    ui.screen = null;
  }

  function showScreen(name) {
    ["hangar", "map", "result"].forEach(function (n) { $("screen-" + n).classList.toggle("hidden", n !== name); });
    ui.screen = name;
    if (name === "hangar") renderHangar();
    else if (name === "map") renderMap();
  }

  function maxScore() {
    return (cfg.partOrder || []).length * (cfg.partMaxLevel || 6);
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
      return "矿石 +" + Math.round(m.drillOrePerLevel * e * 100) + "% · 月核零件 +" + Math.floor(e / m.drillPartsEvery);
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
    $("ship-level").textContent = "登月舱 · 评分 " + score + "/" + maxScore();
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
        status = '<div class="zone-status lock">🔒 需要评分 ' + z.unlockScore + '</div><div class="zone-clear">当前评分 ' + progress.score() + '</div>';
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
      ["落点偏差", Math.round(r.offset) + " px"]
    ];
    $("result-stats").innerHTML = cells.map(function (c) {
      return '<div class="stat-cell"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>';
    }).join("");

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

  // ---------- 事件桥 ----------
  game.onEvent = function (ev) {
    renderer.pushEvent(ev);
    var d = ev.data || {};
    if (ev.type === "round_start") {
      hideScreens();
      ui.resultShown = false;
      sound.stopResult();
      sound.tick();
      log("开始着陆：" + d.zoneName + "（种子 " + d.seed + "）" + (d.restart ? " · 重开（不计成绩）" : "") + " · ← → 平移 / ↑ 空格 推");
    } else if (ev.type === "flying") {
      log("进入飞行阶段 · 剩余 " + cfg.physics.timeLimit + " 秒");
    } else if (ev.type === "land") {
      // v2.2：成功用整条「结算音」替代旧 land 提示音
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultSuccess(d.stars, !!(d.rewards && d.rewards.firstClear), !!(d.fun && d.fun.combo));
      else sound.land();
      var rw = d.rewards || {};
      log("着陆成功 " + d.stars + "★：" + d.zoneName + " · 矿石 +" + rw.totalOre + (rw.parts ? " · 月核零件 +" + rw.parts : "") + (rw.firstClear ? "（首通 +" + rw.firstClearBonus + "）" : "") + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
    } else if (ev.type === "crash") {
      // v2.2：失败 / 超时用整条「结算音」
      var isTo = !!d.timeout || (d.reasons && d.reasons.some && d.reasons.some(function (r) { return String(r).indexOf("任务超时") >= 0; }));
      if (!(cfg.feedback && cfg.feedback.enabled === false)) sound.resultFail(isTo ? "timeout" : "crash", (d.rewards && d.rewards.repairPaid) || 0);
      else sound.crash();
      var rw2 = d.rewards || {};
      log("着陆失败：" + d.reasonText + " · 维修费 -" + (rw2.repairPaid || 0) + " 矿石" + (d.fun ? " · 金句「" + d.fun.line + "」" : ""));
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
  $("btn-reset").addEventListener("click", resetSave);

  $("parts-grid").addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-upgrade]") : null;
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute("data-upgrade");
    var info = progress.upgradeInfo(id);
    if (!info) return;
    sound.ensure();
    var r = progress.upgrade(id);
    if (r.ok) {
      sound.upgrade();
      toast(info.name + " 升到 Lv." + r.level + "！", "good");
      log("升级 " + info.name + " → Lv." + r.level + "（-" + r.cost.ore + " 矿石" + (r.cost.parts ? "、" + r.cost.parts + " 月核零件" : "") + "）");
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
    progress.reset();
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
    var txt = "阶段：" + ph + " · 矿区：" + (z.name || "-") + "\n矿石 " + s.ore + " · 月核零件 " + s.parts + " · 飞船评分 " + progress.score() + "/" + maxScore() + " · 着陆次数 " + s.runs;
    if (game.phase === "FLYING" && game.terrain) {
      var tele = game.telemetry();
      txt += "\n燃料 " + Math.round(tele.fuel) + "/" + Math.round(tele.fuelMax) + " · 高度 " + Math.round(tele.height) + "px · 垂速 " + Math.round(tele.vy) + " · 横速 " + Math.round(tele.vx) + " · 偏差 " + Math.round(tele.offset) + "px";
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
    cfg: cfg, game: game, progress: progress, renderer: renderer, sound: sound,
    startRound: startRound, restartLanding: restartLanding, showScreen: showScreen, renderHangar: renderHangar, renderMap: renderMap,
    renderResult: renderResult, fitStage: fitStage, toast: toast, resetSave: resetSave,
    toggleConsole: setConsoleVisible, touchBtns: touchBtns, keys: keys, lastFun: null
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
  log("登陆月球 v2.2 解压反馈版已就绪：← → 平移飞船、↑ / 空格 主推进，Enter 开始 / 再来一局，R 重开本次着陆（手机端用底部三键） · 成功/失败有全屏金句闪字 + 合成音效");
  syncTouchBar();
  // PWA：在 https 或 localhost 下注册 Service Worker（Electron 的 file:// 与局域网 http 不注册，不影响运行）
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      try { navigator.serviceWorker.register("sw.js").catch(function () { /* 离线缓存失败不影响游戏 */ }); } catch (e) { /* ignore */ }
    });
  }
  requestAnimationFrame(frame);
})();