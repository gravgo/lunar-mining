// 登陆月球 · 地形模块：确定性随机地形（平滑起伏 + 陨石坑 + 山头 + 矿石堆 + 平坦着陆区）
(function (root) {
  "use strict";

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Terrain(cfg, zoneKey, seed) {
    this.cfg = cfg;
    this.width = cfg.world.width;
    this.baseY = cfg.world.groundBaseY;
    var zones = cfg.zones || cfg.difficulties || {};
    var fallbackKey = cfg.startZone || cfg.defaultDifficulty || "standard";
    this.zoneKey = (zoneKey && zones[zoneKey]) ? zoneKey : (zones[fallbackKey] ? fallbackKey : Object.keys(zones)[0]);
    this.zone = zones[this.zoneKey];
    this.difficultyKey = this.zoneKey;
    this.diff = this.zone;
    this.seed = (typeof seed === "number" && isFinite(seed)) ? (seed >>> 0) : Math.floor(Math.random() * 0x7fffffff);
    this.rand = mulberry32(this.seed);
    this._generate();
    this._sample();
  }

  Terrain.prototype._rand = function (min, max) { return min + this.rand() * (max - min); };

  // v3.0 P0 M2 多平台：读取灰盒平台配置（开关关闭时返回 null，地形退回单平台）
  Terrain.prototype._platformCfg = function () {
    var gb = this.cfg.graybox || {}, pl = gb.platforms || {};
    if (gb.enabled === false || pl.enabled === false) return null;
    return {
      richWidthRatio: pl.richWidthRatio != null ? pl.richWidthRatio : 0.78,
      bufferWidthRatio: pl.bufferWidthRatio != null ? pl.bufferWidthRatio : 1.15,
      richOreMult: pl.richOreMult != null ? pl.richOreMult : 1.4,
      bufferOreMult: pl.bufferOreMult != null ? pl.bufferOreMult : 0.8
    };
  };

  Terrain.prototype._generate = function () {
    var W = this.width, rnd = this.rand, self = this;

    // 1) 安全着陆区（矿区）/ 先定，其它要素避让
    var safeW = this.diff.safeWidth || 140;
    var jitter = this.diff.widthJitter != null ? this.diff.widthJitter : 14;
    var safeWReal = safeW + this._rand(-jitter, jitter);
    var safeC = this._rand(280 + safeWReal / 2, W - 280 - safeWReal / 2);
    if (safeC < safeWReal / 2 + 60) safeC = safeWReal / 2 + 60;
    if (safeC > W - safeWReal / 2 - 60) safeC = W - safeWReal / 2 - 60;
    this.safe = { x0: safeC - safeWReal / 2, x1: safeC + safeWReal / 2, center: safeC, width: safeWReal, y: this.baseY };

    // 2) 特征装箱：先定各要素宽度，再按左右两侧可用区间分配并排布（保证全部放下、互不重叠）
    var GAP = 12, MARGIN = 26;
    var feats = [];
    var fi;
    for (fi = 0; fi < (this.diff.ores || 2); fi++) feats.push({ type: "ore", w: this._rand(44, 68), h: this._rand(30, 48) });
    for (fi = 0; fi < (this.diff.pits || 2); fi++) feats.push({ type: "pit", w: this._rand(120, 190), d: this._rand(55, 95) });
    for (fi = 0; fi < (this.diff.peaks || 1); fi++) feats.push({ type: "peak", w: this._rand(100, 150), h: this._rand(85, 135) });
    // 洗牌
    for (fi = feats.length - 1; fi > 0; fi--) {
      var sj = Math.floor(rnd() * (fi + 1));
      var ftmp = feats[fi]; feats[fi] = feats[sj]; feats[sj] = ftmp;
    }

    var sides = [
      { a: MARGIN, b: this.safe.x0 - GAP, items: [] },
      { a: this.safe.x1 + GAP, b: W - MARGIN, items: [] }
    ];
    function sideRemain(side) {
      var used = 0;
      for (var q = 0; q < side.items.length; q++) used += side.items[q].w + GAP;
      return (side.b - side.a) - used;
    }
    // 分配：每次放入剩余可用长度更大的一侧
    for (fi = 0; fi < feats.length; fi++) {
      var pickSide = sideRemain(sides[0]) >= sideRemain(sides[1]) ? sides[0] : sides[1];
      pickSide.items.push(feats[fi]);
    }

    this.pits = [];
    this.peaks = [];
    this.ores = [];
    for (var si = 0; si < sides.length; si++) {
      var side = sides[si], items = side.items, n = items.length;
      if (!n) continue;
      var avail = side.b - side.a;
      var gaps = GAP * (n - 1);
      var sumW = 0, ii;
      for (ii = 0; ii < n; ii++) sumW += items[ii].w;
      if (sumW + gaps > avail) {
        var scale = Math.max(0.2, (avail - gaps) / sumW);
        for (ii = 0; ii < n; ii++) items[ii].w *= scale;
        sumW = 0;
        for (ii = 0; ii < n; ii++) sumW += items[ii].w;
      }
      var slack = Math.max(0, avail - sumW - gaps);
      var weights = [], sumR = 0;
      for (ii = 0; ii < n; ii++) { var rv = rnd(); weights.push(rv); sumR += rv; }
      if (sumR <= 0) sumR = 1;
      var cursor = side.a;
      for (ii = 0; ii < n; ii++) {
        var extra = slack * weights[ii] / sumR;
        var c = cursor + extra + items[ii].w / 2;
        cursor += extra + items[ii].w + (ii < n - 1 ? GAP : 0);
        var fobj = items[ii];
        if (fobj.type === "pit") this.pits.push({ c: c, w: fobj.w, d: fobj.d });
        else if (fobj.type === "peak") this.peaks.push({ c: c, w: fobj.w, h: fobj.h });
        else this.ores.push({ c: c, w: fobj.w, h: fobj.h });
      }
    }

    // v3.0 P0 M2：高产台（窄、高收益）/ 缓冲台（宽、低收益），全局扫描左右可行落点；避让坑/峰/矿与边距
    this.platforms = [];
    var pcfg = this._platformCfg();
    if (pcfg) {
      var mainW = safeWReal, mainC = safeC;
      var richW = mainW * pcfg.richWidthRatio;
      var bufW = mainW * pcfg.bufferWidthRatio;
      var platGap = 26, margin = MARGIN;
      var allFeats = this.pits.concat(this.peaks, this.ores);
      function clearOfFeatures(c, w) {
        var lo = c - w / 2, hi = c + w / 2;
        for (var k = 0; k < allFeats.length; k++) {
          var f = allFeats[k];
          if (lo < f.c + f.w / 2 + GAP && hi > f.c - f.w / 2 - GAP) return false;
        }
        return lo >= margin && hi <= W - margin;
      }
      // 在 [rangeLo, rangeHi] 内找一个不压特征、且与已放平台不重叠的中心；步长 4px
      function findSpot(w, existing) {
        var lo = margin + w / 2, hi = W - margin - w / 2;
        for (var c = lo; c <= hi; c += 4) {
          if (c > mainC - mainW / 2 - platGap - w / 2 && c < mainC + mainW / 2 + platGap + w / 2) continue; // 不压主平台
          var clash = false;
          for (var e = 0; e < existing.length; e++) {
            if (c + w / 2 > existing[e].x0 - platGap && c - w / 2 < existing[e].x1 + platGap) { clash = true; break; }
          }
          if (!clash && clearOfFeatures(c, w)) return c;
        }
        return null;
      }
      function makePlat(kind, w, oreMult, label, c) {
        return { id: kind, kind: kind, center: c, x0: c - w / 2, x1: c + w / 2, width: w, y: self.baseY, oreMult: oreMult, label: label };
      }
      var main = { id: "main", kind: "main", center: mainC, x0: this.safe.x0, x1: this.safe.x1, width: mainW, y: this.baseY, oreMult: 1.0, label: "标准台" };
      this.platforms.push(main);
      var existing = [main];
      // 先放缓冲台（更宽，优先抢可用宽位），再放高产台；宽位放不下则降级到主宽再试
      var bufWUsed = bufW, bufC = findSpot(bufW, existing);
      if (!bufC) { bufWUsed = mainW; bufC = findSpot(mainW, existing); }
      if (bufC) { var buf = makePlat("buffer", bufWUsed, pcfg.bufferOreMult, "缓冲台", bufC); this.platforms.push(buf); existing.push(buf); }
      var richC = findSpot(richW, existing);
      if (richC) this.platforms.push(makePlat("rich", richW, pcfg.richOreMult, "高产台", richC));
    }

    // 5) 基础起伏：多正弦叠加 + 随机相位
    this.waves = [];
    for (var wv = 0; wv < 3; wv++) {
      this.waves.push({
        amp: [14, 8, 4][wv] * this._rand(0.8, 1.25),
        freq: [0.0052, 0.011, 0.023][wv],
        phase: this._rand(0, Math.PI * 2)
      });
    }
  };

  // 解析高度函数（y 向下为正；baseY 为平均地表）
  Terrain.prototype._heightAt = function (x) {
    var y = this.baseY;
    for (var i = 0; i < this.waves.length; i++) {
      var w = this.waves[i];
      y += Math.sin(x * w.freq + w.phase) * w.amp;
    }
    for (var p = 0; p < this.pits.length; p++) {
      var k = this.pits[p];
      var s = (x - k.c) / (k.w / 3.4);
      if (s > -3.2 && s < 3.2) y += k.d * Math.exp(-s * s);
    }
    for (var q = 0; q < this.peaks.length; q++) {
      var m = this.peaks[q];
      var s2 = (x - m.c) / (m.w / 3.6);
      if (s2 > -3.2 && s2 < 3.2) y -= m.h * Math.exp(-s2 * s2);
    }
    for (var r = 0; r < this.ores.length; r++) {
      var o = this.ores[r];
      var s3 = (x - o.c) / (o.w / 4.6);
      if (s3 > -3.2 && s3 < 3.2) y -= o.h * Math.exp(-s3 * s3);
    }
    if (x >= this.safe.x0 && x <= this.safe.x1) y = this.safe.y;
    // v3.0 P0 M2：其它平台区间同样压平到 baseY
    if (this.platforms) {
      for (var pi = 0; pi < this.platforms.length; pi++) {
        var pl = this.platforms[pi];
        if (x >= pl.x0 && x <= pl.x1) { y = pl.y; break; }
      }
    }
    return y;
  };

  // v3.0 P0 M2：判断 x 落在哪个平台（返回平台对象或 null）
  Terrain.prototype.platformAt = function (x) {
    if (!this.platforms || !this.platforms.length) return this.inSafe(x) ? this.safe : null;
    for (var i = 0; i < this.platforms.length; i++) {
      var pl = this.platforms[i];
      if (x >= pl.x0 && x <= pl.x1) return pl;
    }
    return null;
  };

  Terrain.prototype.platformById = function (id) {
    if (!this.platforms) return id === "main" || !id ? this.safe : null;
    for (var i = 0; i < this.platforms.length; i++) if (this.platforms[i].id === id) return this.platforms[i];
    return null;
  };

  Terrain.prototype._sample = function () {
    var step = 6, pts = [];
    for (var x = 0; x <= this.width + step; x += step) {
      pts.push({ x: Math.min(x, this.width), y: this._heightAt(Math.min(x, this.width)) });
    }
    this.points = pts;
  };

  // 采样地面高度（线性插值）
  Terrain.prototype.groundY = function (x) {
    if (this.inSafe(x)) return this.safe.y;
    if (x <= 0) return this.points[0].y;
    if (x >= this.width) return this.points[this.points.length - 1].y;
    var i = Math.floor(x / 6), f = x / 6 - i;
    var a = this.points[i], b = this.points[Math.min(i + 1, this.points.length - 1)];
    return a.y + (b.y - a.y) * f;
  };

  Terrain.prototype.inSafe = function (x) {
    return x >= this.safe.x0 && x <= this.safe.x1;
  };

  Terrain.prototype.zoneAt = function (x) {
    if (this.platformAt(x)) return "safe";
    if (this.inSafe(x)) return "safe";
    for (var i = 0; i < this.pits.length; i++) if (Math.abs(x - this.pits[i].c) < this.pits[i].w / 2) return "pit";
    for (var j = 0; j < this.peaks.length; j++) if (Math.abs(x - this.peaks[j].c) < this.peaks[j].w / 2) return "peak";
    for (var k = 0; k < this.ores.length; k++) if (Math.abs(x - this.ores[k].c) < this.ores[k].w / 2) return "ore";
    return "flat";
  };

  root.Lunar = root.Lunar || {};
  root.Lunar.Terrain = Terrain;
  root.Lunar.mulberry32 = mulberry32;
})(typeof window !== "undefined" ? window : globalThis);