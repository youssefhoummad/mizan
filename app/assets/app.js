/* ميزان — core */
(function () {
  'use strict';

  var S = {
    mode: 'level',
    tol: 0.3,
    sound: true,
    vibe: true,
    ref: { x: 0, y: 0, z: 1 },
    ra: 0, rb: 0,
    angRef: 'surface',
    vert: false,
    style: 'tube',
    theme: 'system',
    unit: 'deg',
    prec: 0.1,
    ax: 0, ay: 0, az: 9.81, tilt: 0, probe: false, g: null, lastT: 0, armed: null, alerts: 0,
    roll: 0, pitch: 0,
    flat: 0,
    isLevel: false,
    demo: null
  };

  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function $(id) { return document.getElementById(id); }

  /* ---------- storage ---------- */
  function load() {
    try {
      var g = function (k, d) { var v = localStorage.getItem('mizan.' + k); return v === null ? d : v; };
      S.tol = parseFloat(g('tol', '0.3'));
      S.sound = g('sound', '1') === '1';
      S.vibe = g('vibe', '1') === '1';
      S.vert = g('vert', '0') === '1';
      S.style = g('style', 'tube');
      S.theme = g('theme', 'system');
      S.unit = g('unit', 'deg');
      S.prec = parseFloat(g('prec', '0.1'));
      S.angRef = g('angref', 'surface');
    } catch (e) { }
  }
  function save(k, v) { try { localStorage.setItem('mizan.' + k, v); } catch (e) { } }

  /* ---------- sensor ---------- */
  function readSensor() {
    if (S.demo) return S.demo;
    if (window.Android && Android.sample) {
      var s = Android.sample();
      if (s) {
        var p = s.split(',');
        if (p.length >= 3) return { x: +p[0], y: +p[1], z: +p[2] };
      }
    }
    return null;
  }

  // one damping for the whole screen: the gravity direction is eased toward the
  // sensor with a fixed time constant, then every reading is derived from it, so
  // the number, the units and the bubble can never drift out of step.
  var TAU = 0.135;
  function update() {
    var v = readSensor();
    if (v) { S.ax = v.x; S.ay = v.y; S.az = v.z; }
    var m = Math.sqrt(S.ax * S.ax + S.ay * S.ay + S.az * S.az) || 1;
    var rx = S.ax / m, ry = S.ay / m, rz = S.az / m;
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var dt = S.sweep ? 0.0167 : (S.lastT ? Math.min(0.1, Math.max(0, (now - S.lastT) / 1000)) : 0.016);
    S.lastT = now;
    if (!S.g) S.g = { x: rx, y: ry, z: rz };
    var a = 1 - Math.exp(-dt / TAU);
    S.g.x += (rx - S.g.x) * a;
    S.g.y += (ry - S.g.y) * a;
    S.g.z += (rz - S.g.z) * a;
    var gm = Math.sqrt(S.g.x * S.g.x + S.g.y * S.g.y + S.g.z * S.g.z) || 1;
    var x = S.g.x / gm, y = S.g.y / gm, z = S.g.z / gm;
    var ca = Math.cos(S.ra), sa = Math.sin(S.ra);
    var cb = Math.cos(S.rb), sb = Math.sin(S.rb);
    var y1 = y * ca - z * sa, z1 = y * sa + z * ca;
    var x2 = x * cb - z1 * sb, z2 = x * sb + z1 * cb;
    S.roll = Math.atan2(x2, z2) * R2D;
    S.pitch = Math.atan2(y1, z2) * R2D;
    S.flat = Math.acos(clamp(z2, -1, 1)) * R2D;
    // single source of truth for the vial: the tilt of the vial axis itself,
    // taken from the same calibrated gravity vector the drawing uses.
    var ux = S.vert ? 0 : 1, uy = S.vert ? 1 : 0;
    S.tilt = Math.asin(clamp(ux * x2 + uy * y1, -1, 1)) * R2D;
    var worst = Math.max(Math.abs(S.roll), Math.abs(S.pitch));
    S.isLevel = worst <= S.tol;
    checkAlert();
  }

  /* ---------- level alert ----------
     One trigger for both the sound and the vibration: the reading of the
     instrument that is on screen, not "both axes at once" (which could never
     be true in level mode while the phone is held along one axis).
     Hysteresis: it fires on entering the band and re-arms only after the
     reading leaves by REARM beyond the tolerance, so it cannot repeat every
     frame, and it cannot chatter on the edge. */
  var REARM = 0.4;
  function alertReading() {
    if (S.mode === 'surface' || S.mode === 'dual') return Math.max(Math.abs(S.roll), Math.abs(S.pitch));
    if (S.mode === 'angle') return null;
    return Math.abs(S.tilt);
  }
  function checkAlert() {
    var r = alertReading();
    if (r === null) { S.armed = null; return; }
    if (S.armed === null || S.armed === undefined) { S.armed = r > S.tol + REARM; return; }
    if (S.armed && r <= S.tol) {
      S.armed = false;
      S.alerts = (S.alerts || 0) + 1;
      if (window.Android) {
        if (S.sound && Android.beep) Android.beep();
        if (S.vibe && Android.vibrate) Android.vibrate(40);
      }
    } else if (!S.armed && r > S.tol + REARM) {
      S.armed = true;
    }
  }

  function setRef(x, y, z) {
    var m = Math.sqrt(x * x + y * y + z * z) || 1;
    S.ref = { x: x / m, y: y / m, z: z / m };
    S.ra = Math.atan2(S.ref.y, S.ref.z);
    S.rb = Math.atan2(S.ref.x, Math.sqrt(S.ref.y * S.ref.y + S.ref.z * S.ref.z));
  }

  /* ---------- formatting ---------- */
  function dDeg() { return S.prec === 0.01 ? 2 : (S.prec === 1 ? 0 : 1); }
  function dPct() { return S.prec === 0.01 ? 2 : (S.prec === 1 ? 0 : 1); }
  function dMm() { return S.prec === 0.01 ? 1 : 0; }
  function num(v, d) { var a = Math.abs(v); var s = a.toFixed(d); return (v < 0 && parseFloat(s) !== 0 ? '-' : '') + s; }
  function degTxt(v) { return num(v, dDeg()) + '°'; }
  function pctTxt(v) { return num(Math.tan(v * D2R) * 100, dPct()) + '%'; }
  function mmTxt(v) { return num(Math.tan(v * D2R) * 1000, dMm()) + ' mm/m'; }
  function tolStr() { return '±' + S.tol.toFixed(S.tol % 1 ? 1 : 0) + '°'; }

  function unitParts(v) {
    if (S.unit === 'pct') return { main: num(Math.tan(v * D2R) * 100, dPct()), suf: '%', wide: false, sec: [degTxt(v), mmTxt(v)] };
    if (S.unit === 'mm') return { main: num(Math.tan(v * D2R) * 1000, dMm()), suf: 'mm/m', wide: true, sec: [degTxt(v), pctTxt(v)] };
    return { main: num(v, dDeg()), suf: '°', wide: false, sec: [mmTxt(v), pctTxt(v)] };
  }

  /* ---------- cues ---------- */
  function cornerCue(roll, pitch) {
    if (Math.abs(roll) <= S.tol && Math.abs(pitch) <= S.tol) return 'مستوٍ تمامًا';
    return 'الزاوية ' + (pitch > 0 ? 'العلوية' : 'السفلية') + ' ' + (roll > 0 ? 'اليمنى' : 'اليسرى') + ' أعلى';
  }

  /* ---------- theme ---------- */
  function systemDark() {
    if (window.Android && Android.night) return Android.night();
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme() {
    var t = S.theme === 'system' ? (systemDark() ? 'dark' : 'light') : S.theme;
    document.documentElement.setAttribute('data-theme', t);
    if (window.MizanRender) window.MizanRender.setTheme(t === 'dark');
    if (window.Android && Android.setBars) Android.setBars(t === 'dark' ? '#1A1610' : '#F2B01E', t !== 'dark');
  }

  /* ---------- paint ---------- */
  function paintText() {
    var r = S.roll, p = S.pitch;
    var v = S.tilt;
    var u = unitParts(v);
    $('lvBig').style.fontSize = S.unit === 'mm' ? '52px' : (S.unit === 'pct' ? '88px' : '104px');
    $('lvBig').innerHTML = u.main + '<span class="deg' + (u.wide ? ' uw' : '') + '">' + u.suf + '</span>';
    if (Math.abs(v) <= S.tol) $('lvTag').textContent = 'مستوٍ';
    else if (S.vert) $('lvTag').textContent = v > 0 ? 'الطرف العلوي أعلى' : 'الطرف السفلي أعلى';
    else $('lvTag').textContent = v > 0 ? 'الطرف الأيمن أعلى' : 'الطرف الأيسر أعلى';
    $('lvSub').innerHTML = '<span dir="ltr">' + u.sec[0] + '</span> · <span dir="ltr">' + u.sec[1] +
      '</span> · التفاوت <span dir="ltr">' + tolStr() + '</span>';

    $('sfX').textContent = degTxt(r);
    $('sfY').textContent = degTxt(p);
    $('sfTotal').textContent = num(Math.sqrt(r * r + p * p), dDeg()) + '°';
    $('sfTag').textContent = cornerCue(r, p);

    $('duX').textContent = degTxt(r);
    $('duY').textContent = degTxt(p);
    $('duTol').textContent = tolStr();
    $('duTag').textContent = S.isLevel ? 'مستوٍ في المحورين' : cornerCue(r, p);

    var ang = angleValue();
    $('anBig').innerHTML = num(ang, dDeg()) + '<span class="deg">°</span>';
    var near = S.angRef === 'surface' ? Math.min(Math.abs(ang), Math.abs(180 - ang)) : Math.abs(ang - 90);
    $('anTag').textContent = near <= S.tol ? (S.angRef === 'surface' ? 'سطح مستوٍ' : 'حافة عمودية') : 'مائل';
    $('anSub').innerHTML = 'الميل <span dir="ltr">' + pctTxt(ang - (S.angRef === 'surface' ? 0 : 90)) +
      '</span> · التفاوت <span dir="ltr">' + tolStr() + '</span>';
    $('tolChip').textContent = tolStr();
  }

  function angleValue() {
    if (S.angRef === 'surface') {
      var a = S.flat;
      return S.az < 0 ? 180 - a : a;
    }
    return clamp(90 - S.pitch, -90, 180);
  }

  /* ---------- frame ---------- */
  var last = 0;
  /* headless check of the alert path: 8 phases of 45 frames, alternating a 6 deg
     tilt (out of the band) and 0.05 deg (inside it). A correct trigger fires once
     per in-band phase: 4 alerts for 4 in-band phases, never once per frame. */
  function sweepTest(mode) {
    S.mode = mode;
    S.sweep = true; S.demo = { x: 0, y: 0, z: 9.81 };
    S.beeps = 0; S.vibs = 0; S.alerts = 0; S.armed = null;
    window.Android = {
      beep: function () { S.beeps++; },
      vibrate: function () { S.vibs++; },
      night: function () { return false; }
    };
    var log = [];
    for (var i = 0; i < 360; i++) {
      var inBand = (Math.floor(i / 45) % 2) === 1;
      var d = inBand ? 0.05 : 6.0;
      S.demo = { x: 9.81 * Math.sin(d * D2R), y: 0, z: 9.81 * Math.cos(d * D2R) };
      update();
      if (i % 45 === 44) log.push((inBand ? 'in' : 'out') + ':' + S.alerts);
    }
    document.title = 'MODE=' + mode + '|ALERTS=' + S.alerts + '|BEEP=' + S.beeps +
      '|VIB=' + S.vibs + '|LOG=' + log.join(',');
  }

  function frame(t) {
    if (S.sweep) {
      // deterministic script: 45 frames out of the band, 45 frames inside, twice
      S.frames = (S.frames || 0) + 1;
      var d = (Math.floor(S.frames / 45) % 2) ? 0.05 : 6.0;
      S.demo = { x: 9.81 * Math.sin(d * D2R), y: 0, z: 9.81 * Math.cos(d * D2R) };
    }
    update();
    if (window.MizanRender) window.MizanRender.draw(S);
    if (t - last > 60) {
      paintText(); last = t;
      if (S.probe) document.title = 'TILT=' + S.tilt.toFixed(2) + '|ROLL=' + S.roll.toFixed(2) +
        '|PITCH=' + S.pitch.toFixed(2) + '|FRAC=' + (S.tilt / (window.MizanRender ? MizanRender.SPAN : 5)).toFixed(3) + '|TXT=' + $('lvBig').textContent + '|SUB=' + $('lvSub').textContent +
        '|FRAMES=' + (S.frames || 0) + '|ALERTS=' + (S.alerts || 0) + '|BEEP=' + (S.beeps || 0) + '|VIB=' + (S.vibs || 0);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- modes ---------- */
  function setMode(m) {
    S.mode = m;
    $('btnRotate').style.display = (m === 'level') ? 'grid' : 'none';
    var secs = document.querySelectorAll('.mode');
    for (var i = 0; i < secs.length; i++) secs[i].classList.toggle('on', secs[i].dataset.mode === m);
    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) tabs[j].classList.toggle('on', tabs[j].dataset.mode === m);
    if (window.MizanRender) window.MizanRender.resize();
  }

  function setVert(v) {
    S.vert = v;
    save('vert', v ? '1' : '0');
    var lvl = document.querySelector('.mode[data-mode="level"]');
    if (lvl) lvl.classList.toggle('vert', v);
    var b = $('btnRotate');
    b.classList.toggle('dark', v);
    b.innerHTML = v
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="2.5" width="6" height="19" rx="3"/><path d="M9 12H5.4M15 12h3.6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2.5" y="9" width="19" height="6" rx="3"/><path d="M12 9V5.4M12 15v3.6"/></svg>';
    if (window.Android && Android.vibrate) Android.vibrate(12);
    paintText();
  }

  function calibrate() {
    setRef(S.ax, S.ay, S.az);
    if (window.Android) {
      if (Android.vibrate) Android.vibrate(18);
      if (Android.toast) Android.toast('تم تصفير المرجع');
    }
    update();
  }

  /* ---------- settings page ---------- */
  function openSettings(v) {
    $('settings').classList.toggle('on', v);
    if (window.Android && Android.setPage) Android.setPage(v ? 'settings' : 'main');
    if (v) drawPreviews();
  }
  window.MizanBack = function () {
    if ($('settings').classList.contains('on')) { openSettings(false); return true; }
    return false;
  };

  function drawPreviews() {
    if (!window.MizanRender || !window.MizanRender.preview) return;
    window.MizanRender.preview('tube', $('pvTube'));
    window.MizanRender.preview('ring', $('pvRing'));
    window.MizanRender.preview('horizon', $('pvHorizon'));
  }

  function markGroup(sel, attr, val) {
    var btns = document.querySelectorAll(sel + ' button');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.classList.toggle('on', String(b.getAttribute(attr)) === String(val));
    }
  }

  function syncControls() {
    markGroup('#themeSeg', 'data-theme-opt', S.theme);
    markGroup('#unitSeg', 'data-unit', S.unit);
    markGroup('#precSeg', 'data-prec', S.prec);
    markGroup('#tolSeg', 'data-tol', S.tol);
    var tiles = document.querySelectorAll('#styleRow .stile');
    for (var i = 0; i < tiles.length; i++) tiles[i].classList.toggle('on', tiles[i].dataset.style === S.style);
    if ($('tolVal')) $('tolVal').textContent = tolStr();
    $('swSound').classList.toggle('on', S.sound);
    $('swVibe').classList.toggle('on', S.vibe);
  }

  function wire() {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { setMode(this.dataset.mode); });
    }
    var seg = document.querySelectorAll('#angSeg .segbtn');
    for (var k = 0; k < seg.length; k++) {
      seg[k].addEventListener('click', function () {
        S.angRef = this.dataset.ref;
        save('angref', S.angRef);
        for (var q = 0; q < seg.length; q++) seg[q].classList.toggle('on', seg[q] === this);
      });
    }
    $('btnCalib').addEventListener('click', calibrate);
    $('btnCalib2').addEventListener('click', calibrate);
    $('btnSettings').addEventListener('click', function () { openSettings(true); });
    $('setBack').addEventListener('click', function () { openSettings(false); });
    $('btnRotate').addEventListener('click', function () { setVert(!S.vert); });

    var tiles = document.querySelectorAll('#styleRow .stile');
    for (var t = 0; t < tiles.length; t++) {
      tiles[t].addEventListener('click', function () {
        S.style = this.dataset.style;
        save('style', S.style);
        syncControls();
      });
    }
    var th = document.querySelectorAll('#themeSeg button');
    for (var a = 0; a < th.length; a++) {
      th[a].addEventListener('click', function () {
        S.theme = this.getAttribute('data-theme-opt');
        save('theme', S.theme);
        applyTheme(); syncControls();
      });
    }
    var un = document.querySelectorAll('#unitSeg button');
    for (var b = 0; b < un.length; b++) {
      un[b].addEventListener('click', function () {
        S.unit = this.getAttribute('data-unit');
        save('unit', S.unit);
        syncControls(); paintText();
      });
    }
    var pr = document.querySelectorAll('#precSeg button');
    for (var c = 0; c < pr.length; c++) {
      pr[c].addEventListener('click', function () {
        S.prec = parseFloat(this.getAttribute('data-prec'));
        save('prec', String(S.prec));
        syncControls(); paintText();
      });
    }
    var to = document.querySelectorAll('#tolSeg button');
    for (var d = 0; d < to.length; d++) {
      to[d].addEventListener('click', function () {
        S.tol = parseFloat(this.getAttribute('data-tol'));
        save('tol', String(S.tol));
        syncControls(); paintText();
      });
    }
    $('swSound').addEventListener('click', function () {
      S.sound = !S.sound; save('sound', S.sound ? '1' : '0'); this.classList.toggle('on', S.sound);
      if (S.sound && window.Android && Android.beep) Android.beep();
    });
    $('swVibe').addEventListener('click', function () {
      S.vibe = !S.vibe; save('vibe', S.vibe ? '1' : '0'); this.classList.toggle('on', S.vibe);
      if (S.vibe && window.Android && Android.vibrate) Android.vibrate(20);
    });
    $('introOk').addEventListener('click', function () {
      $('intro').classList.remove('on');
      if (window.Android && Android.setIntroSeen) Android.setIntroSeen();
    });
    if (window.Android && Android.introSeen && Android.introSeen()) $('intro').classList.remove('on');
    else if (!window.Android) $('intro').classList.remove('on');
  }

  function boot() {
    load();
    wire();
    syncControls();
    applyTheme();
    if (S.vert) setVert(true);
    var qs = new URLSearchParams(location.search);
    if (qs.get('mode')) setMode(qs.get('mode'));
    if (qs.get('vert') === '1') setVert(true);
    if (qs.get('theme')) { S.theme = qs.get('theme'); applyTheme(); syncControls(); }
    if (qs.get('unit')) { S.unit = qs.get('unit'); syncControls(); }
    if (qs.get('prec')) { S.prec = parseFloat(qs.get('prec')); syncControls(); }
    if (qs.get('style')) { S.style = qs.get('style'); syncControls(); }
    if (qs.get('ax') !== null || qs.get('ay') !== null || qs.get('az') !== null) {
      S.demo = { x: parseFloat(qs.get('ax') || '0'), y: parseFloat(qs.get('ay') || '0'), z: parseFloat(qs.get('az') || '9.81') };
    }
    S.probe = qs.get('probe') === '1';
    if (qs.get('probe') === '2') {
      // headless test harness: stand-in bridge that counts the alert calls,
      // and a scripted tilt that crosses the tolerance twice
      S.probe = true; S.sweep = true; S.sweepT0 = 0;
      S.demo = { x: 0, y: 0, z: 9.81 };
      S.beeps = 0; S.vibs = 0;
      window.Android = {
        beep: function () { S.beeps++; },
        vibrate: function () { S.vibs++; },
        night: function () { return false; }
      };
    }
    if (qs.get('intro') === '1') $('intro').classList.add('on');
    if (qs.get('settings') === '1') openSettings(true);
    if (window.matchMedia) {
      try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (S.theme === 'system') applyTheme(); }); } catch (e) { }
    }
    setMode(S.mode);
    if (qs.get('probe') === '3') { sweepTest(qs.get('mode') || 'level'); return; }
    update();
    paintText();
    requestAnimationFrame(frame);
  }

  window.MizanState = S;
  document.addEventListener('DOMContentLoaded', boot);
})();
