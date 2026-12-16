/* ميزان — glass instruments */
(function () {
  'use strict';
  var R2D = 180 / Math.PI, D2R = Math.PI / 180;
  var SPAN = 5;          // degrees from centre to the end of a tube (full scale)
  var TRAVEL = .78;      // bubble travel at full scale, as a fraction of the tube's half length
  var DARK = false;
  function setTheme(d) { DARK = !!d; }
  function sh(a) { return DARK ? 'rgba(0,0,0,' + (a === undefined ? .55 : a) + ')' : 'rgba(92,58,0,' + (a === undefined ? .38 : a) + ')'; }
  function inkCol() { return DARK ? '#F7F1E2' : '#14100A'; }
  function faintCol(a) { return DARK ? 'rgba(247,241,226,' + a + ')' : 'rgba(20,16,10,' + a + ')'; }

  // shadow -> paint -> clear shadow, the idiom every glass frame uses
  function withShadow(c, col, blur, oy, fn) {
    c.shadowColor = col; c.shadowBlur = blur; c.shadowOffsetY = oy;
    fn();
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  }

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* ================= BUBBLE (glass) ================= */
  function bubble(c, x, y, r) {
    c.save();
    // faint shadow cast on the liquid
    c.shadowColor = 'rgba(0,48,20,.38)';
    c.shadowBlur = r * .45;
    c.shadowOffsetX = r * .07;
    c.shadowOffsetY = r * .12;
    c.beginPath(); c.arc(x, y, r, 0, 7);
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.fill();
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0;

    // glass body: light from top-left, greener and denser at the rim
    var g = c.createRadialGradient(x - r * .40, y - r * .44, r * .06, x, y, r * 1.02);
    g.addColorStop(0, 'rgba(255,255,255,.52)');
    g.addColorStop(.26, 'rgba(248,255,250,.18)');
    g.addColorStop(.58, 'rgba(226,252,232,.05)');
    g.addColorStop(.84, 'rgba(255,255,255,.22)');
    g.addColorStop(1, 'rgba(255,255,255,.70)');
    c.beginPath(); c.arc(x, y, r, 0, 7);
    c.fillStyle = g; c.fill();

    // denser lower-right edge (refraction)
    var g2 = c.createRadialGradient(x + r * .35, y + r * .40, r * .10, x, y, r);
    g2.addColorStop(0, 'rgba(0,70,30,0)');
    g2.addColorStop(.75, 'rgba(0,70,30,.05)');
    g2.addColorStop(1, 'rgba(0,60,26,.22)');
    c.beginPath(); c.arc(x, y, r, 0, 7);
    c.fillStyle = g2; c.fill();

    // thin darker rim + bright glass edge
    c.beginPath(); c.arc(x, y, r - r * .012, 0, 7);
    c.lineWidth = r * .045; c.strokeStyle = 'rgba(0,58,24,.30)'; c.stroke();
    c.beginPath(); c.arc(x, y, r - r * .05, 0, 7);
    c.lineWidth = r * .035; c.strokeStyle = 'rgba(255,255,255,.62)'; c.stroke();

    // crisp specular highlight
    c.save();
    c.translate(x - r * .34, y - r * .40);
    c.rotate(-.62);
    c.beginPath(); c.ellipse(0, 0, r * .30, r * .155, 0, 0, 7);
    c.fillStyle = 'rgba(255,255,255,.92)'; c.fill();
    c.restore();
    // small secondary glint
    c.beginPath(); c.ellipse(x + r * .30, y + r * .28, r * .12, r * .065, .7, 0, 7);
    c.fillStyle = 'rgba(255,255,255,.45)'; c.fill();
    c.restore();
  }

  /* ================= TUBE ================= */
  function tube(c, W, H, val, tol, small, oy) {
    var r = H / 2, pad = 3;
    c.save();
    c.translate(0, oy || 0);
    // drop shadow
    withShadow(c, sh(.42), small ? 12 : 22, small ? 5 : 9, function () {
      rr(c, pad, pad, W - pad * 2, H - pad * 2, r - pad);
      var g0 = c.createLinearGradient(0, pad, 0, H - pad);
      g0.addColorStop(0, 'rgba(255,255,255,.62)');
      g0.addColorStop(.45, 'rgba(255,255,255,.26)');
      g0.addColorStop(1, 'rgba(255,250,235,.20)');
      c.fillStyle = g0; c.fill();
    });

    // glass rim
    c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,255,255,.72)'; c.stroke();

    // liquid
    var inset = small ? 5 : 8;
    c.save();
    rr(c, pad + inset, pad + inset, W - (pad + inset) * 2, H - (pad + inset) * 2, r - pad - inset);
    c.clip();
    var lg = c.createLinearGradient(0, pad + inset, 0, H - pad - inset);
    lg.addColorStop(0, '#7FE394');
    lg.addColorStop(.42, '#2FBE4F');
    lg.addColorStop(1, '#128B39');
    c.fillStyle = lg;
    c.fillRect(0, 0, W, H);
    // darker ends (meniscus)
    var eg = c.createLinearGradient(0, 0, W, 0);
    eg.addColorStop(0, 'rgba(0,70,25,.42)');
    eg.addColorStop(.13, 'rgba(0,70,25,0)');
    eg.addColorStop(.87, 'rgba(0,70,25,0)');
    eg.addColorStop(1, 'rgba(0,70,25,.42)');
    c.fillStyle = eg; c.fillRect(0, 0, W, H);
    // top shade inside liquid
    var tg = c.createLinearGradient(0, pad + inset, 0, pad + inset + H * .3);
    tg.addColorStop(0, 'rgba(0,60,20,.30)');
    tg.addColorStop(1, 'rgba(0,60,20,0)');
    c.fillStyle = tg; c.fillRect(0, 0, W, H);
    c.restore();

    // graduations (yellow accent marks at the tolerance band)
    var cx = W / 2, half = W / 2 - r;
    // the mark sits exactly where the bubble centre is at that tilt: same
    // TRAVEL fraction the bubble uses, so a tolerance is a place, not a guess
    var bandPx = (tol / SPAN) * TRAVEL * half;
    c.lineCap = 'round';
    [-1, 1].forEach(function (s) {
      var x = cx + s * bandPx;
      c.beginPath(); c.moveTo(x, pad + inset + 2); c.lineTo(x, H - pad - inset - 2);
      c.strokeStyle = 'rgba(10,40,15,.55)'; c.lineWidth = small ? 4 : 5; c.stroke();
      c.strokeStyle = 'rgba(255,226,120,.98)'; c.lineWidth = small ? 2 : 2.6; c.stroke();
    });

    // bubble
    var br = H * (small ? .30 : .32);
    // identical normalisation for both orientations: full scale is the same
    // fraction of the tube's half length, whatever its pixel length.
    var t = Math.max(-1, Math.min(1, val / SPAN));
    var bx = cx + t * TRAVEL * Math.max(6, half);
    var by = H / 2;
    bubble(c, bx, by, br);

    // glass top highlight line
    c.beginPath();
    c.moveTo(pad + r * .9, pad + (small ? 5 : 7));
    c.lineTo(W - pad - r * .9, pad + (small ? 5 : 7));
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.lineWidth = small ? 2 : 3;
    c.stroke();
    c.restore();
  }

  /* ================= BULLSEYE ================= */
  // the vial, in whichever orientation: turned a quarter, the canvas turns with it
  function tubeIn(t, val, tol, vert) {
    if (vert) {
      var vw = Math.min(66, t.w * .8), vh = t.h - 8;
      t.c.save();
      t.c.translate(t.w / 2 + vw / 2, (t.h - vh) / 2);
      t.c.rotate(Math.PI / 2);
      tube(t.c, vh, vw, -val, tol, false, 0);
      t.c.restore();
    } else {
      var th = Math.min(66, t.h * .8);
      tube(t.c, t.w, th, val, tol, false, (t.h - th) / 2);
    }
  }

  function bullseye(c, W, H, roll, pitch, maxR) {
    var cx = W / 2, cy = H / 2, R = Math.min(maxR || 1e5, Math.min(W, H) / 2 - 4);
    c.save();
    withShadow(c, sh(.45), 26, 12, function () {
      c.beginPath(); c.arc(cx, cy, R, 0, 7);
      var rim = c.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      rim.addColorStop(0, '#F8D983');
      rim.addColorStop(.30, '#C98F12');
      rim.addColorStop(.58, '#E8B53F');
      rim.addColorStop(.80, '#A8720A');
      rim.addColorStop(1, '#8C5C06');
      c.fillStyle = rim; c.fill();
    });

    // glass body
    var Ri = R * .93;
    c.beginPath(); c.arc(cx, cy, Ri, 0, 7);
    var gl = c.createRadialGradient(cx - Ri * .3, cy - Ri * .4, Ri * .1, cx, cy, Ri);
    gl.addColorStop(0, 'rgba(255,255,255,.55)');
    gl.addColorStop(.55, 'rgba(255,255,255,.14)');
    gl.addColorStop(1, 'rgba(120,80,10,.20)');
    c.fillStyle = gl; c.fill();

    // liquid
    var Rl = R * .86;
    c.save();
    c.beginPath(); c.arc(cx, cy, Rl, 0, 7); c.clip();
    var lq = c.createRadialGradient(cx - Rl * .25, cy - Rl * .3, Rl * .08, cx, cy, Rl);
    lq.addColorStop(0, '#63D97B');
    lq.addColorStop(.45, '#2CBB4B');
    lq.addColorStop(1, '#0C7431');
    c.fillStyle = lq; c.fillRect(cx - Rl, cy - Rl, Rl * 2, Rl * 2);
    // darker rim inside liquid (meniscus)
    var mg = c.createRadialGradient(cx, cy, Rl * .70, cx, cy, Rl);
    mg.addColorStop(0, 'rgba(0,60,22,0)');
    mg.addColorStop(1, 'rgba(0,60,22,.45)');
    c.fillStyle = mg; c.fillRect(cx - Rl, cy - Rl, Rl * 2, Rl * 2);
    c.restore();

    // target ring
    c.beginPath(); c.arc(cx, cy, Rl * .56, 0, 7);
    c.strokeStyle = 'rgba(15,12,8,.88)'; c.lineWidth = Math.max(2, R * .022); c.stroke();

    // cross ticks
    c.strokeStyle = 'rgba(15,12,8,.35)'; c.lineWidth = 1.4;
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d) {
      c.beginPath();
      c.moveTo(cx + d[0] * Rl * .60, cy + d[1] * Rl * .60);
      c.lineTo(cx + d[0] * Rl * .94, cy + d[1] * Rl * .94);
      c.stroke();
    });

    // bubble
    var lim = Rl * .58;
    var bx = cx + Math.max(-1, Math.min(1, roll / SPAN)) * lim;
    var by = cy + Math.max(-1, Math.min(1, pitch / SPAN)) * lim;
    bubble(c, bx, by, Rl * .27);

    // glass highlight arc
    c.beginPath();
    c.arc(cx, cy, R * .96, Math.PI * 1.12, Math.PI * 1.46);
    c.strokeStyle = 'rgba(255,255,255,.42)'; c.lineWidth = R * .022; c.stroke();
    c.restore();
  }

  /* ================= DUAL FRAME ================= */
  function dual(c, W, H, roll, pitch, tol) {
    c.save();
    var pad = 16, vt = 46, gap = 14;
    var fw = W - 8, fh = Math.min(H - 8, 186), fx = 4, fy = (H - fh) / 2;
    withShadow(c, sh(.45), 22, 10, function () {
      rr(c, fx, fy, fw, fh, 30);
      var fg = c.createLinearGradient(0, fy, 0, fy + fh);
      fg.addColorStop(0, '#2C2926');
      fg.addColorStop(.55, '#1B1916');
      fg.addColorStop(1, '#121110');
      c.fillStyle = fg; c.fill();
    });
    c.strokeStyle = 'rgba(255,255,255,.09)'; c.lineWidth = 1.4; c.stroke();

    // vertical tube on the left inside edge
    var vy = fy + pad, vh = fh - pad * 2, vx = fx + pad;
    c.save(); c.translate(vx + vt, vy); c.rotate(Math.PI / 2);
    tube(c, vh, vt, -pitch, tol, true, 0);
    c.restore();

    // horizontal tube across the middle of the remaining space
    var hx = vx + vt + gap, hw = fx + fw - pad - hx, hh = 58;
    c.save(); c.translate(hx, fy + fh / 2 - hh / 2);
    tube(c, hw, hh, roll, tol, true, 0);
    c.restore();
    c.restore();
  }

  /* ================= DIAL ================= */
  function dial(c, W, H, angle) {
    var cx = W / 2, cy = H - 34, R = Math.min(W / 2 - 6, H - 46) - 4;
    c.save();
    c.shadowColor = sh(.45); c.shadowBlur = 24; c.shadowOffsetY = 10;
    c.beginPath();
    c.moveTo(cx - R, cy - 14);
    c.lineTo(cx - R, cy);
    c.arc(cx, cy, R, Math.PI, 2 * Math.PI);
    c.lineTo(cx + R, cy - 14);
    c.arcTo(cx + R, cy + 4, cx + R - 14, cy + 4, 14);
    c.lineTo(cx - R + 14, cy + 4);
    c.arcTo(cx - R, cy + 4, cx - R, cy - 14, 14);
    c.closePath();
    var fg = c.createLinearGradient(0, cy - R, 0, cy);
    fg.addColorStop(0, '#2B2824');
    fg.addColorStop(1, '#141210');
    c.fillStyle = fg; c.fill();
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;

    // ticks: 0 at left (180deg screen), 180 at right
    for (var a = 0; a <= 180; a += 5) {
      var ang = Math.PI + a * D2R;
      var major = (a % 45 === 0);
      var mid = (a % 15 === 0);
      var len = major ? R * .12 : (mid ? R * .075 : R * .045);
      var r1 = R * .93, r2 = r1 - len;
      c.beginPath();
      c.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      c.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      c.lineWidth = major ? 3.4 : (mid ? 2.4 : 1.6);
      c.strokeStyle = major ? '#FFD230' : (mid ? 'rgba(255,210,48,.75)' : 'rgba(255,253,246,.42)');
      c.lineCap = 'round';
      c.stroke();
    }
    // labels
    c.font = '600 ' + Math.round(R * .085) + 'px MizanSans, sans-serif';
    c.fillStyle = 'rgba(255,253,246,.92)';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('0°', cx - R * .60, cy - R * .14);
    c.fillText('180°', cx + R * .60, cy - R * .14);
    c.fillText('90°', cx, cy - R * .60);

    // needle
    var needleA = Math.PI + Math.max(0, Math.min(180, angle)) * D2R;
    c.save();
    c.translate(cx, cy);
    c.beginPath();
    var nx = Math.cos(needleA), ny = Math.sin(needleA);
    var px = -ny, py = nx;
    c.moveTo(nx * R * .88, ny * R * .88);
    c.lineTo(px * 5.5 + nx * R * .18, py * 5.5 + ny * R * .18);
    c.lineTo(-px * 5.5 + nx * R * .18, -py * 5.5 + ny * R * .18);
    c.closePath();
    c.fillStyle = '#FFD230'; c.fill();
    c.restore();
    // pivot
    c.beginPath(); c.arc(cx, cy, R * .045, 0, 7);
    c.fillStyle = '#FFD230'; c.fill();
    c.beginPath(); c.arc(cx, cy, R * .018, 0, 7);
    c.fillStyle = '#141210'; c.fill();
    c.restore();
  }

  /* ================= HORIZON ================= */
  function horizon(c, W, H, val, tol, small) {
    var lw = small ? 2.6 : 4.5, tick = small ? 9 : 16, cm = small ? 5 : 7;
    var cx = W / 2, cy = H / 2, len = Math.min(W * .88, 330);
    var ang = Math.max(-25, Math.min(25, val)) * D2R;
    var level = Math.abs(val) <= tol;
    c.save();
    // reference line
    c.strokeStyle = faintCol(.30);
    c.lineWidth = 1.5;
    c.setLineDash([6, 7]);
    c.beginPath(); c.moveTo(cx - len / 2, cy); c.lineTo(cx + len / 2, cy); c.stroke();
    c.setLineDash([]);
    // centre mark
    c.fillStyle = faintCol(.55);
    c.beginPath();
    c.moveTo(cx - cm, cy - (small ? 10 : 16)); c.lineTo(cx + cm, cy - (small ? 10 : 16));
    c.lineTo(cx, cy - (small ? 4 : 6));
    c.closePath(); c.fill();

    c.translate(cx, cy);
    c.rotate(-ang);
    c.lineCap = 'round';
    c.shadowColor = sh(.40); c.shadowBlur = 16; c.shadowOffsetY = 6;
    c.strokeStyle = level ? '#1FA34A' : inkCol();
    c.lineWidth = lw;
    c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(len / 2, 0); c.stroke();
    // end ticks
    c.lineWidth = lw;
    c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(-len / 2, -tick); c.stroke();
    c.beginPath(); c.moveTo(len / 2, 0); c.lineTo(len / 2, -tick); c.stroke();
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
    // small centre dot
    c.beginPath(); c.arc(0, 0, small ? 3 : 4.5, 0, 7);
    c.fillStyle = level ? '#1FA34A' : inkCol(); c.fill();
    c.restore();
  }

  /* ================= SIZING / LOOP ================= */
  var cvs = {};
  function ctxOf(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    var c = cvs[id];
    if (!c) { c = cvs[id] = el.getContext('2d'); }
    return c;
  }

  function fit(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    var box = el.parentElement.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var w = Math.max(120, box.width), h = Math.max(120, box.height);
    if (el.dataset.w !== String(w) || el.dataset.h !== String(h)) {
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      el.style.width = w + 'px'; el.style.height = h + 'px';
      el.dataset.w = String(w); el.dataset.h = String(h);
    }
    var c = ctxOf(id);
    if (!c) return null;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c: c, w: w, h: h };
  }

  function draw(S) {
    var t;
    if (S.mode === 'level') {
      t = fit('cvLevel');
      if (t) {
        t.c.clearRect(0, 0, t.w, t.h);
        if (S.style === 'ring') {
          var rr0 = Math.min(t.w, t.h) * .46;
          bullseye(t.c, t.w, t.h, S.tilt, 0, rr0);
        } else if (S.style === 'horizon') {
          horizon(t.c, t.w, t.h, S.tilt, S.tol);
        } else {
          tubeIn(t, S.tilt, S.tol, S.vert);
        }
      }
    } else if (S.mode === 'surface') {
      t = fit('cvSurface');
      if (t) { t.c.clearRect(0, 0, t.w, t.h); bullseye(t.c, t.w, t.h, S.roll, S.pitch); }
    } else if (S.mode === 'dual') {
      t = fit('cvDual');
      if (t) { t.c.clearRect(0, 0, t.w, t.h); dual(t.c, t.w, t.h, S.roll, S.pitch, S.tol); }
    } else if (S.mode === 'angle') {
      t = fit('cvAngle');
      if (t) {
        t.c.clearRect(0, 0, t.w, t.h);
        dial(t.c, t.w, t.h, S.dialAngle);
      }
    }
  }

  function preview(kind, el) {
    if (!el) return;
    var box = el.parentElement.getBoundingClientRect();
    var w = Math.max(40, box.width || 90), h = Math.max(30, box.height || 58);
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    el.style.width = '100%'; el.style.height = h + 'px';
    var c = el.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    if (kind === 'tube') {
      var th = Math.min(h * .52, 30);
      tube(c, w, th, 0.9, .3, true, (h - th) / 2);
    } else if (kind === 'ring') {
      bullseye(c, w, h, 1.1, .5, Math.min(w, h) * .46);
    } else {
      horizon(c, w, h, 3.4, .3, true);
    }
  }

  window.MizanRender = {
    SPAN: SPAN,
    draw: draw,
    resize: function () { cvs = {}; },
    setTheme: setTheme,
    preview: preview
  };
})();
