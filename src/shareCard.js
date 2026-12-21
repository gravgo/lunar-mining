// 登陆月球 v2.4 · 分享卡片（本地 Canvas 绘制，纯离线，不联网）
// Lunar.ShareCard.render(template, ctx, size) → Promise<HTMLCanvasElement>
// template: "ship" | "ceremony" | "five" | "base"; size: "3x4"(1080×1440) | "9x16"(1080×1920)
(function (root) {
  "use strict";
  var SIZES = { "3x4": [1080, 1440], "9x16": [1080, 1920] };
  var ZONE_SHORT = { calm: "静海平原", hills: "澄海丘陵", storm: "风暴洋裂谷", rain: "雨海矿脉", south: "南极-艾特肯" };
  var TIER_NAMES = ["雏鹰号", "鎏金号", "双舷号", "猎隼号", "铁壁号", "流光号", "旭日号", "天眼号", "月神号"];
  var imgCache = {};
  var FONT = "'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif";

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function loadShip(tier) {
    tier = Math.max(1, Math.min(9, tier || 1));
    if (imgCache[tier]) return imgCache[tier];
    var svgStr = "";
    try { svgStr = (root.Lunar && root.Lunar.ShipArt) ? root.Lunar.ShipArt.svg(tier, { detail: true, big: true }) : ""; } catch (e) { svgStr = ""; }
    var p = new Promise(function (resolve) {
      if (!svgStr || typeof Image === "undefined") { resolve(null); return; }
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
    });
    imgCache[tier] = p;
    return p;
  }
  function fmtDate() {
    var d = new Date();
    var p = function (n) { return n < 10 ? "0" + n : "" + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function drawBg(c, W, H, accent) {
    var g = c.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, "#04060f");
    g.addColorStop(0.45, "#0b1430");
    g.addColorStop(1, "#131f45");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // 星点
    var rnd = mulberry32(20261221);
    for (var i = 0; i < 190; i++) {
      var x = rnd() * W, y = rnd() * H, r = 0.6 + rnd() * 2.1;
      c.globalAlpha = 0.25 + rnd() * 0.7;
      c.fillStyle = rnd() < 0.2 ? "#ffe9a8" : (rnd() < 0.5 ? "#9fe6ff" : "#ffffff");
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // 中央光晕
    var gl = c.createRadialGradient(W / 2, H * 0.34, 40, W / 2, H * 0.34, W * 0.62);
    gl.addColorStop(0, accent || "rgba(255,212,92,0.22)");
    gl.addColorStop(0.55, "rgba(90,140,255,0.08)");
    gl.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gl; c.fillRect(0, 0, W, H);
    // 月面弧线
    c.save();
    c.fillStyle = "rgba(200,205,220,0.10)";
    c.beginPath(); c.ellipse(W / 2, H + 140, W * 0.9, 340, 0, Math.PI, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(200,220,255,0.18)"; c.lineWidth = 3;
    c.beginPath(); c.ellipse(W / 2, H + 140, W * 0.9, 340, 0, Math.PI, Math.PI * 2); c.stroke();
    c.restore();
  }

  function drawTop(c, W, ctx) {
    // 品牌
    c.textAlign = "left"; c.textBaseline = "alphabetic";
    c.fillStyle = "#ffe9a8"; c.font = "900 40px " + FONT;
    c.fillText("登陆月球", 48, 76);
    c.fillStyle = "rgba(232,238,255,0.62)"; c.font = "600 24px " + FONT;
    c.fillText("月面采矿养成 · 我的月面基地", 50, 112);
    // 昵称 + 日期
    c.textAlign = "right";
    c.fillStyle = "#e8eeff"; c.font = "700 30px " + FONT;
    c.fillText("机长 " + (ctx.pilot || "月面机长"), W - 48, 70);
    c.fillStyle = "rgba(232,238,255,0.55)"; c.font = "500 24px " + FONT;
    c.fillText(ctx.date || fmtDate(), W - 48, 108);
  }

  function drawTierBadge(c, x, y, tier, name) {
    var txt = "Lv." + tier;
    c.font = "900 46px " + FONT;
    var tw = c.measureText(txt).width;
    var w = tw + 58, h = 74;
    var g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#ffe98a"); g.addColorStop(1, "#ffb23a");
    c.fillStyle = g;
    roundRect(c, x, y, w, h, 37); c.fill();
    c.strokeStyle = "#fffbe0"; c.lineWidth = 3;
    roundRect(c, x, y, w, h, 37); c.stroke();
    c.fillStyle = "#3a2200"; c.textAlign = "left"; c.textBaseline = "middle";
    c.fillText(txt, x + 29, y + h / 2 + 3);
    if (name) {
      c.font = "800 36px " + FONT;
      c.fillStyle = "#fffbe0"; c.textBaseline = "middle";
      c.fillText("✦ " + name, x + w + 18, y + h / 2 + 2);
    }
    c.textBaseline = "alphabetic";
  }

  function wrapLines(c, text, maxW) {
    var lines = [], cur = "";
    var arr = Array.from ? Array.from(String(text || "")) : String(text || "").split("");
    for (var i = 0; i < arr.length; i++) {
      var ch = arr[i];
      if (ch === "\n") { lines.push(cur); cur = ""; continue; }
      if (c.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawFooter(c, W, H) {
    var y = H - 96;
    c.strokeStyle = "rgba(255,212,92,0.35)"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(48, y - 30); c.lineTo(W - 48, y - 30); c.stroke();
    c.textAlign = "left"; c.textBaseline = "alphabetic";
    c.fillStyle = "#ffe9a8"; c.font = "800 30px " + FONT;
    c.fillText("登陆月球 · 月面采矿养成", 48, y + 6);
    c.fillStyle = "rgba(232,238,255,0.66)"; c.font = "600 24px " + FONT;
    c.fillText("gravgo.github.io/lunar-mining", 48, y + 46);
    c.textAlign = "right"; c.fillStyle = "rgba(232,238,255,0.5)"; c.font = "600 24px " + FONT;
    c.fillText("扫码不如直接搜", W - 48, y + 46);
  }

  function drawStatsGrid(c, x, y, w, items, cols) {
    cols = cols || 2;
    var gap = 18, cw = (w - gap * (cols - 1)) / cols, ch = 92;
    for (var i = 0; i < items.length; i++) {
      var col = i % cols, row = Math.floor(i / cols);
      var bx = x + col * (cw + gap), by = y + row * (ch + gap);
      c.fillStyle = "rgba(10,16,38,0.78)";
      roundRect(c, bx, by, cw, ch, 20); c.fill();
      c.strokeStyle = "rgba(120,160,255,0.28)"; c.lineWidth = 2;
      roundRect(c, bx, by, cw, ch, 20); c.stroke();
      c.textAlign = "left"; c.textBaseline = "alphabetic";
      c.fillStyle = "rgba(232,238,255,0.6)"; c.font = "600 23px " + FONT;
      c.fillText(items[i][0], bx + 22, by + 36);
      c.fillStyle = items[i][2] || "#ffe9a8"; c.font = "900 36px " + FONT;
      c.fillText(items[i][1], bx + 22, by + 78);
    }
    return y + Math.ceil(items.length / cols) * (ch + gap);
  }

  function drawShip(c, img, cx, cy, maxW, maxH) {
    if (!img) {
      c.fillStyle = "rgba(255,212,92,0.25)";
      c.beginPath(); c.arc(cx, cy, Math.min(maxW, maxH) * 0.34, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#ffe9a8"; c.font = "900 64px " + FONT; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("🚀", cx, cy); c.textBaseline = "alphabetic";
      return;
    }
    // 光晕
    var gl = c.createRadialGradient(cx, cy, 30, cx, cy, Math.max(maxW, maxH) * 0.62);
    gl.addColorStop(0, "rgba(255,225,140,0.30)");
    gl.addColorStop(1, "rgba(255,225,140,0)");
    c.fillStyle = gl;
    c.beginPath(); c.arc(cx, cy, Math.max(maxW, maxH) * 0.62, 0, Math.PI * 2); c.fill();
    var iw = img.naturalWidth || 220, ih = img.naturalHeight || 300;
    var k = Math.min(maxW / iw, maxH / ih);
    var dw = iw * k, dh = ih * k;
    c.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  }

  function render(template, ctx, size) {
    ctx = ctx || {};
    var dim = SIZES[size] || SIZES["3x4"];
    var W = dim[0], H = dim[1];
    var tier = Math.max(1, Math.min(9, ctx.tier || 1));
    var shipName = (tier >= 5 && ctx.shipName) ? ctx.shipName : (TIER_NAMES[tier - 1] || "");
    var accent = tier >= 9 ? "rgba(255,233,160,0.30)" : (tier >= 6 ? "rgba(127,230,255,0.24)" : "rgba(255,212,92,0.22)");
    return loadShip(tier).then(function (img) {
      var cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      var c = cv.getContext("2d");
      drawBg(c, W, H, accent);
      drawTop(c, W, ctx);
      var tall = H >= 1920;
      var shipTop = 160, shipH = tall ? 780 : 640;
      var titleY = shipTop + shipH + (tall ? 60 : 30);

      if (template === "five") {
        // 金色外框 + 顶部五星徽章
        var fg = c.createLinearGradient(0, 0, W, H);
        fg.addColorStop(0, "#ffe98a"); fg.addColorStop(0.5, "#ffb23a"); fg.addColorStop(1, "#ffe98a");
        c.strokeStyle = fg; c.lineWidth = 10;
        roundRect(c, 22, 22, W - 44, H - 44, 40); c.stroke();
        c.strokeStyle = "rgba(255,251,224,0.5)"; c.lineWidth = 2;
        roundRect(c, 36, 36, W - 72, H - 72, 32); c.stroke();
        // 星级（5★ 金星满贯 / 4★ 银星战绩）
        var starN = Math.max(3, Math.min(5, ctx.stars || 5));
        var starStr = "";
        for (var si = 0; si < 5; si++) starStr += si < starN ? "★" : "☆";
        c.textAlign = "center"; c.textBaseline = "alphabetic";
        c.font = "900 96px " + FONT;
        c.shadowColor = starN >= 5 ? "rgba(255,200,80,0.9)" : "rgba(190,215,255,0.9)"; c.shadowBlur = 30;
        c.fillStyle = starN >= 5 ? "#ffe17a" : "#e6eeff";
        c.fillText(starStr, W / 2, 214);
        c.shadowBlur = 0;
        c.fillStyle = starN >= 5 ? "#fff7d6" : "#e6eeff"; c.font = "900 52px " + FONT;
        c.fillText(starN >= 5 ? "月神级完美着陆 · 月神认证" : "大师级降落 · 四星战绩", W / 2, 280);
        if (starN >= 5) {
          c.strokeStyle = "rgba(255,212,92,0.9)"; c.lineWidth = 4;
          roundRect(c, 60, 300, 300, 56, 28); c.stroke();
          c.fillStyle = "#ffe9a8"; c.font = "800 30px " + FONT;
          c.fillText("🌕 月神认证", 210, 338);
        }
        // 飞船缩小一些放在下方？保持大图：调整
        drawTierBadge(c, 60, 330, tier, shipName);
        drawShip(c, img, W / 2, 330 + 70 + shipH * 0.44, 620, shipH * 0.86);
        var y = 330 + 70 + shipH * 0.86 - 30;
        var zoneNm = ctx.zoneName || ZONE_SHORT[ctx.zoneId] || "月面";
        var quote = ctx.quote || "五星落地，帅到宇宙静音！";
        c.font = "800 40px " + FONT; c.textAlign = "center"; c.fillStyle = "#ffe9a8";
        var lines = wrapLines(c, "「" + quote + "」", W - 140);
        for (var li = 0; li < Math.min(2, lines.length); li++) c.fillText(lines[li], W / 2, y + 18 + li * 56);
        y += 18 + Math.min(2, lines.length) * 56 + 22;
        var fiveY = y;
        y = drawStatsGrid(c, 56, fiveY, W - 112, [
          ["矿区", zoneNm],
          ["用时", Number(ctx.elapsed || 0).toFixed(1) + " s"],
          ["落点偏差", Math.round(ctx.offset || 0) + " px"],
          ["余油", Math.round(ctx.fuelLeft || 0) + " L"],
          ["垂直速度", Math.round(Math.abs(ctx.vy || 0)) + " px/s"],
          ["水平速度", Math.round(Math.abs(ctx.vx || 0)) + " px/s"]
        ], 3);
        drawFooter(c, W, H);
        return cv;
      }

      if (template === "ceremony") {
        drawTierBadge(c, 60, 168, tier, shipName);
        drawShip(c, img, W / 2, shipTop + 30 + shipH * 0.46, 700, shipH * 0.90);
        c.textAlign = "center"; c.fillStyle = "#ffe9a8"; c.font = "900 60px " + FONT;
        c.fillText("新舰首航！", W / 2, titleY + 30);
        c.fillStyle = "#e8eeff"; c.font = "700 34px " + FONT;
        c.fillText("登月舱 Lv." + tier + " " + shipName + " · 评分 " + (ctx.score || tier * 6) + "/54", W / 2, titleY + 84);
        var y2 = titleY + 120;
        var cmp = ctx.compare || [];
        if (cmp.length) {
          var per = Math.min(cmp.length, 6), cols = 2, gap = 16;
          var cw = (W - 112 - gap) / cols, ch = 92;
          for (var i = 0; i < per; i++) {
            var col = i % cols, row = Math.floor(i / cols);
            var bx = 56 + col * (cw + gap), by = y2 + row * (ch + gap);
            c.fillStyle = "rgba(10,16,38,0.78)";
            roundRect(c, bx, by, cw, ch, 20); c.fill();
            c.strokeStyle = "rgba(120,255,180,0.45)"; c.lineWidth = 2;
            roundRect(c, bx, by, cw, ch, 20); c.stroke();
            c.textAlign = "left"; c.textBaseline = "alphabetic";
            c.fillStyle = "rgba(232,238,255,0.62)"; c.font = "600 22px " + FONT;
            c.fillText(cmp[i].label, bx + 20, by + 34);
            c.fillStyle = "#8dffb8"; c.font = "900 32px " + FONT;
            c.fillText(String(cmp[i].from) + " → " + String(cmp[i].to), bx + 20, by + 76);
          }
          y2 += Math.ceil(per / cols) * (ch + gap) + 10;
        }
        c.textAlign = "center"; c.fillStyle = "rgba(232,238,255,0.72)"; c.font = "600 28px " + FONT;
        c.fillText("推力更强 · 燃料更足 · 近月精控更跟手", W / 2, Math.min(y2 + 26, H - 140));
        drawFooter(c, W, H);
        return cv;
      }

      if (template === "base") {
        drawTierBadge(c, 60, 168, tier, shipName);
        drawShip(c, img, W / 2, shipTop + 30 + shipH * 0.44, 640, shipH * 0.86);
        var y3 = shipTop + shipH + 10;
        c.textAlign = "center"; c.fillStyle = "#ffe9a8"; c.font = "900 56px " + FONT;
        c.fillText("📡 月面补给站 Lv." + (ctx.stationLevel || 1) + " · " + (ctx.stationName || "临时补给点"), W / 2, y3 + 50);
        c.fillStyle = "#e8eeff"; c.font = "700 32px " + FONT;
        c.fillText("星际里程 " + (ctx.miles || 0) + " · 已开 " + (ctx.opened || 0) + " 箱 · 纪念章 " + (ctx.badgeGot || 0) + "/9", W / 2, y3 + 100);
        // 纪念章墙
        var badges = ctx.badgeNames || [];
        var got = ctx.badgeFlags || [];
        var n = Math.min(9, badges.length);
        if (n) {
          var bw = 104, gapB = 14, totalW = n * bw + (n - 1) * gapB;
          var sx = (W - totalW) / 2, sy = y3 + 140;
          for (var b = 0; b < n; b++) {
            var bx2 = sx + b * (bw + gapB);
            var on = !!got[b];
            c.fillStyle = on ? "rgba(255,212,92,0.22)" : "rgba(255,255,255,0.05)";
            c.beginPath(); c.arc(bx2 + bw / 2, sy + 46, 44, 0, Math.PI * 2); c.fill();
            c.strokeStyle = on ? "#ffd45c" : "rgba(180,195,230,0.35)"; c.lineWidth = 4;
            c.beginPath(); c.arc(bx2 + bw / 2, sy + 46, 44, 0, Math.PI * 2); c.stroke();
            c.fillStyle = on ? "#fff6d6" : "rgba(232,238,255,0.45)";
            c.font = "700 22px " + FONT; c.textAlign = "center"; c.textBaseline = "middle";
            c.fillText(on ? String(badges[b]).slice(0, 4) : "？", bx2 + bw / 2, sy + 47);
            c.textBaseline = "alphabetic";
          }
        }
        drawFooter(c, W, H);
        return cv;
      }

      // 默认：ship 我的飞船卡
      drawTierBadge(c, 60, 168, tier, shipName);
      drawShip(c, img, W / 2, shipTop + 30 + shipH * 0.46, 700, shipH * 0.90);
      c.textAlign = "center"; c.fillStyle = "#ffe9a8"; c.font = "900 58px " + FONT;
      c.fillText("我的飞船", W / 2, titleY + 26);
      c.fillStyle = "#e8eeff"; c.font = "700 34px " + FONT;
      c.fillText("登月舱 Lv." + tier + " " + shipName + " · 评分 " + (ctx.score || tier * 6) + "/54", W / 2, titleY + 80);
      var items = [
        ["引擎推力", Math.round(ctx.thrust || 620) + " px/s²"],
        ["燃料上限", Math.round(ctx.fuelMax || 60) + " L"],
        ["安全速度", "垂≤" + Math.round(ctx.safeMaxVy || 90) + " · 横≤" + Math.round(ctx.safeMaxVx || 60)],
        ["近月精控", "−" + Math.round((ctx.nearGroundPrecision || 0) * 100) + "% 输出"],
        ["平移加速", Math.round(ctx.strafeAccel || 220) + " px/s²"],
        ["钻探加成", "+" + Math.round((ctx.drillOrePct || 0) * 100) + "% 矿石"]
      ];
      var gy = titleY + 116;
      drawStatsGrid(c, 56, gy, W - 112, items, 3);
      drawFooter(c, W, H);
      return cv;
    });
  }

  function blobOf(canvas) {
    return new Promise(function (resolve) {
      if (!canvas) { resolve(null); return; }
      if (canvas.toBlob) canvas.toBlob(function (b) { resolve(b); }, "image/png");
      else resolve(null);
    });
  }

  root.Lunar = root.Lunar || {};
  root.Lunar.ShareCard = { render: render, SIZES: SIZES, ZONE_SHORT: ZONE_SHORT, blobOf: blobOf, TIER_NAMES: TIER_NAMES };
})(typeof window !== "undefined" ? window : globalThis);