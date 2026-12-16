/* ميزان — core: sensor in, one reading out, the UI around it */
(function () {
  'use strict';

  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var TAU = 0.135;        // s, easing of the gravity direction toward the sensor
  var REARM = 0.4;        // deg past the tolerance before the alert can fire again
  var STALE = 1500;       // ms without a sample before the screen says so
  var G_MIN = 3, G_MAX = 25;   // plausible |g|, in m/s^2
  var MAX_UNIT_DEG = 45;  // % and mm/m are not readable past this

  var S = {
    mode: 'level',
    tol: 0.3,
    sound: true,
    vibe: true,
    angRef: 'surface',
    vert: false,
    style: 'tube',
    theme: 'system',
    unit: 'deg',
    prec: 0.1,
    ra: 0, rb: 0, hasRef: false,
    g: null,               // eased gravity direction (unit vector)
    lastT: 0,
    vial: 0,               // tilt of the vial axis, the number on screen
    roll: 0, pitch: 0, fromFlat: 0, gz: 1,
    dialAngle: 0,
    isLevel: false, levelBoth: false,
    armed: null,
    lastSample: 0,
    noData: false,
    noSensor: false,
    version: '1.6'
  };

  // The numeric regression harness reads these two names.
  Object.defineProperty(S, 'tilt', { get: function () { return S.vial; } });
  Object.defineProperty(S, 'flat', { get: function () { return S.fromFlat; } });

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function $id(id) { return document.getElementById(id); }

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
      S.hasRef = g('hasref', '0') === '1';
      S.ra = parseFloat(g('ra', '0')) || 0;
      S.rb = parseFloat(g('rb', '0')) || 0;
      if (!isFinite(S.tol) || S.tol <= 0) S.tol = 0.3;
      if (!isFinite(S.prec) || S.prec <= 0) S.prec = 0.1;
    } catch (e) { }
  }
  function save(k, v) { try { localStorage.setItem('mizan.' + k, String(v)); } catch (e) { } }

  /* ---------- sensor ---------- */
  function readSensor() {
    if (!window.Android || !Android.sample) return null;
    var s = Android.sample();
    if (!s) return null;
    var p = String(s).split(',');
    if (p.length !== 3) return null;
    var x = parseFloat(p[0]), y = parseFloat(p[1]), z = parseFloat(p[2]);
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return null;
    var m = Math.sqrt(x * x + y * y + z * z);
    if (!isFinite(m) || m < G_MIN || m > G_MAX) return null;   // no gravity reading: not a tilt
    return { x: x / m, y: y / m, z: z / m };
  }

  /* ---------- one reading, used by every screen ---------- */
  function update(now) {
    var v = readSensor();
    if (v) S.lastSample = now;
    S.noData = !v && (now - S.lastSample) > STALE;
    if (S.noSensor) S.noData = true;

    if (v) {
      if (!S.g) S.g = { x: v.x, y: v.y, z: v.z };
      var dt = S.lastT ? Math.min(0.1, Math.max(0, (now - S.lastT) / 1000)) : 0.016;
      var a = 1 - Math.exp(-dt / TAU);
      S.g.x += (v.x - S.g.x) * a;
      S.g.y += (v.y - S.g.y) * a;
      S.g.z += (v.z - S.g.z) * a;
      var gm = Math.sqrt(S.g.x * S.g.x + S.g.y * S.g.y + S.g.z * S.g.z) || 1;
      S.g.x /= gm; S.g.y /= gm; S.g.z /= gm;
    }
    S.lastT = now;
    if (!S.g) return;

    var x = S.g.x, y = S.g.y, z = S.g.z;
    var ca = Math.cos(S.ra), sa = Math.sin(S.ra);
    var cb = Math.cos(S.rb), sb = Math.sin(S.rb);
    var y1 = y * ca - z * sa, z1 = y * sa + z * ca;
    var x2 = x * cb - z1 * sb, z2 = x * sb + z1 * cb;

    // asin of each axis: the tilt of that axis, and 0 when the phone lies face down
    S.roll = Math.asin(clamp(x2, -1, 1)) * R2D;
    S.pitch = Math.asin(clamp(y1, -1, 1)) * R2D;
    S.fromFlat = Math.acos(clamp(z2, -1, 1)) * R2D;
    S.gz = z2;

    // the vial's own axis: across the short side when horizontal, along the long side when turned
    var ux = S.vert ? 0 : 1, uy = S.vert ? 1 : 0;
    S.vial = Math.asin(clamp(ux * x2 + uy * y1, -1, 1)) * R2D;
    S.dialAngle = dialAngle();

    var r = rnd(S.vial, decimals()), pr = rnd(S.roll, decimals()), pp = rnd(S.pitch, decimals());
    S.levelBoth = Math.abs(pr) <= S.tol && Math.abs(pp) <= S.tol;
    S.isLevel = S.mode === 'surface' || S.mode === 'dual' ? S.levelBoth : Math.abs(r) <= S.tol;
    checkAlert();
  }

  function dialAngle() {
    if (S.angRef === 'surface') return S.gz >= 0 ? S.fromFlat : 180 - S.fromFlat;
    return clamp(90 - S.pitch, -90, 180);
  }

  /* ---------- level alert ---------- */
  function alertReading() {
    if (S.mode === 'surface' || S.mode === 'dual') {
      return Math.max(Math.abs(rnd(S.roll, decimals())), Math.abs(rnd(S.pitch, decimals())));
    }
    if (S.mode === 'angle') return null;
    return Math.abs(rnd(S.vial, decimals()));
  }
  function checkAlert() {
    var r = alertReading();
    if (r === null) { S.armed = null; return; }
    if (S.armed === null || S.armed === undefined) { S.armed = r > S.tol + REARM; return; }
    if (S.armed && r <= S.tol) {
      S.armed = false;
      if (window.Android) {
        if (S.sound && Android.beep) Android.beep();
        if (S.vibe && Android.vibrate) Android.vibrate();
      }
    } else if (!S.armed && r > S.tol + REARM) {
      S.armed = true;
    }
  }

  /* ---------- calibration ---------- */
  function setRef(x, y, z) {
    var m = Math.sqrt(x * x + y * y + z * z) || 1;
    x /= m; y /= m; z /= m;
    S.ra = Math.atan2(y, z);
    S.rb = Math.atan2(x, Math.sqrt(y * y + z * z));
    S.hasRef = true;
    save('ra', S.ra); save('rb', S.rb); save('hasref', '1');
  }
  function calibrate() {
    if (S.g) setRef(S.g.x, S.g.y, S.g.z);
    if (window.Android) {
      if (Android.tick) Android.tick();
      if (Android.toast) Android.toast('تم تصفير المرجع');
    }
    update(now());
    paintText();
  }

  /* ---------- formatting ---------- */
  function decimals() { return S.prec === 0.01 ? 2 : (S.prec === 1 ? 0 : 1); }
  function dMm() { return S.prec === 0.01 ? 1 : 0; }
  function rnd(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }
  function num(v, d) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    var a = Math.abs(v), s = a.toFixed(d);
    return (v < 0 && parseFloat(s) !== 0 ? '-' : '') + s;
  }
  function degTxt(v) { return num(v, decimals()) + '°'; }
  function pctTxt(v) { return Math.abs(v) > MAX_UNIT_DEG ? '—' : num(Math.tan(v * D2R) * 100, decimals()) + '%'; }
  function mmTxt(v) { return Math.abs(v) > MAX_UNIT_DEG ? '—' : num(Math.tan(v * D2R) * 1000, dMm()) + ' mm/m'; }
  function tolStr() { return '±' + S.tol.toFixed(S.tol % 1 ? 1 : 0) + '°'; }

  function unitParts(v) {
    var past = Math.abs(v) > MAX_UNIT_DEG;
    if (S.unit === 'pct') {
      return { main: past ? '—' : num(Math.tan(v * D2R) * 100, decimals()), suf: past ? '' : '%', wide: false, sec: [degTxt(v), mmTxt(v)] };
    }
    if (S.unit === 'mm') {
      return { main: past ? '—' : num(Math.tan(v * D2R) * 1000, dMm()), suf: past ? '' : 'mm/m', wide: true, sec: [degTxt(v), pctTxt(v)] };
    }
    return { main: num(v, decimals()), suf: '°', wide: false, sec: [mmTxt(v), pctTxt(v)] };
  }

  /* ---------- cues ---------- */
  function edgeCue(v, vert) {
    if (vert) return v > 0 ? 'الطرف العلوي أعلى' : 'الطرف السفلي أعلى';
    return v > 0 ? 'الطرف الأيمن أعلى' : 'الطرف الأيسر أعلى';
  }
  function cornerCue(roll, pitch) {
    var r = rnd(roll, decimals()), p = rnd(pitch, decimals());
    if (Math.abs(r) <= S.tol && Math.abs(p) <= S.tol) return 'مستوٍ تمامًا';
    if (Math.abs(r) <= S.tol) return edgeCue(p, true);
    if (Math.abs(p) <= S.tol) return edgeCue(r, false);
    return 'الزاوية ' + (p > 0 ? 'العلوية' : 'السفلية') + ' ' + (r > 0 ? 'اليمنى' : 'اليسرى') + ' أعلى';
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
  function readout() {
    if (S.noData) {
      return {
        big: '—', suf: '', wide: false,
        tag: S.noSensor ? 'لا يوجد مستشعر' : 'لا توجد قراءة',
        sub: S.noSensor ? 'الجهاز لا يوفّر مستشعر حركة' : 'انتظر ثانية ثم أعد المحاولة',
        sec: []
      };
    }
    var u = unitParts(S.vial);
    return {
      big: u.main, suf: u.suf, wide: u.wide,
      tag: S.isLevel ? 'مستوٍ' : edgeCue(S.vial, S.vert),
      sub: '', sec: u.sec
    };
  }

  function paintText() {
    var o = readout();
    var big = $id('lvBig');
    big.style.fontSize = S.unit === 'mm' ? '52px' : (S.unit === 'pct' ? '88px' : '104px');
    big.innerHTML = o.big + (o.suf ? '<span class="deg' + (o.wide ? ' uw' : '') + '">' + o.suf + '</span>' : '');
    $id('lvTag').textContent = o.tag;
    $id('lvSub').innerHTML = o.sec.length
      ? '<span dir="ltr">' + o.sec[0] + '</span> · <span dir="ltr">' + o.sec[1] +
        '</span> · التفاوت <span dir="ltr">' + tolStr() + '</span>'
      : o.sub;

    // with no live reading every screen says so: a stale number is worse than none
    if (S.noData) {
      $id('sfX').textContent = '—';
      $id('sfY').textContent = '—';
      $id('sfTotal').textContent = '—';
      $id('sfTag').textContent = o.tag;
      $id('duX').textContent = '—';
      $id('duY').textContent = '—';
      $id('duTol').textContent = tolStr();
      $id('duTag').textContent = o.tag;
      $id('anBig').innerHTML = '—';
      $id('anTag').textContent = o.tag;
      $id('anSub').innerHTML = o.sub;
      $id('tolChip').textContent = tolStr();
      return;
    }

    var r = S.roll, p = S.pitch;
    $id('sfX').textContent = degTxt(r);
    $id('sfY').textContent = degTxt(p);
    $id('sfTotal').textContent = degTxt(Math.min(S.fromFlat, 180 - S.fromFlat));
    $id('sfTag').textContent = cornerCue(r, p);

    $id('duX').textContent = degTxt(r);
    $id('duY').textContent = degTxt(p);
    $id('duTol').textContent = tolStr();
    $id('duTag').textContent = S.levelBoth ? 'مستوٍ في المحورين' : cornerCue(r, p);

    var ang = rnd(S.dialAngle, decimals());
    $id('anBig').innerHTML = num(ang, decimals()) + '<span class="deg">°</span>';
    var near = Math.min(Math.abs(ang), Math.abs(180 - ang));
    $id('anTag').textContent = near <= S.tol ? (S.angRef === 'surface' ? 'سطح مستوٍ' : 'حافة عمودية') : 'مائل';
    $id('anSub').innerHTML = 'الميل <span dir="ltr">' + pctTxt(ang) +
      '</span> · التفاوت <span dir="ltr">' + tolStr() + '</span>';
    $id('tolChip').textContent = tolStr();
  }

  function signature() {
    return [S.mode, S.vert, S.unit, S.prec, S.tol, S.angRef, S.noData, S.noSensor,
      rnd(S.vial, 2), rnd(S.roll, 2), rnd(S.pitch, 2), rnd(S.fromFlat, 2), S.isLevel].join('|');
  }

  /* ---------- frame ---------- */
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  var lastPaint = 0, lastSig = '';

  function frame(t) {
    try {
      update(t);
      if (window.MizanRender) window.MizanRender.draw(S);
      if (t - lastPaint > 60) {
        var sig = signature();
        if (sig !== lastSig) { paintText(); lastSig = sig; }
        lastPaint = t;
      }
    } catch (e) {
      // a broken frame must not stop the next one
    } finally {
      requestAnimationFrame(frame);
    }
  }

  /* ---------- modes ---------- */
  function setMode(m) {
    S.mode = m;
    $id('btnRotate').style.display = (m === 'level') ? 'grid' : 'none';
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
    var b = $id('btnRotate');
    b.classList.toggle('dark', v);
    b.innerHTML = v
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="2.5" width="6" height="19" rx="3"/><path d="M9 12H5.4M15 12h3.6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2.5" y="9" width="19" height="6" rx="3"/><path d="M12 9V5.4M12 15v3.6"/></svg>';
    if (window.Android && Android.tick) Android.tick();
    if (window.MizanRender) window.MizanRender.resize();
    paintText();
  }

  /* ---------- settings page ---------- */
  function openSettings(v) {
    $id('settings').classList.toggle('on', v);
    if (window.Android && Android.setPage) Android.setPage(v ? 'settings' : 'main');
    if (v) drawPreviews();
    if (window.MizanRender) window.MizanRender.resize();
  }
  window.MizanBack = function () {
    if ($id('settings').classList.contains('on')) { openSettings(false); return true; }
    return false;
  };

  function drawPreviews() {
    if (!window.MizanRender || !window.MizanRender.preview) return;
    window.MizanRender.preview('tube', $id('pvTube'));
    window.MizanRender.preview('ring', $id('pvRing'));
    window.MizanRender.preview('horizon', $id('pvHorizon'));
  }

  /* ---------- controls ---------- */
  function markGroup(sel, attr, val) {
    var btns = document.querySelectorAll(sel + ' button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', String(btns[i].getAttribute(attr)) === String(val));
    }
  }
  function bindSeg(sel, attr, apply) {
    var btns = document.querySelectorAll(sel + ' button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        apply(this.getAttribute(attr), this);
        syncControls();
        paintText();
      });
    }
  }

  function syncControls() {
    markGroup('#themeSeg', 'data-theme-opt', S.theme);
    markGroup('#unitSeg', 'data-unit', S.unit);
    markGroup('#precSeg', 'data-prec', S.prec);
    markGroup('#tolSeg', 'data-tol', S.tol);
    var tiles = document.querySelectorAll('#styleRow .stile');
    for (var i = 0; i < tiles.length; i++) tiles[i].classList.toggle('on', tiles[i].dataset.style === S.style);
    var seg = document.querySelectorAll('#angSeg .segbtn');
    for (var k = 0; k < seg.length; k++) seg[k].classList.toggle('on', seg[k].dataset.ref === S.angRef);
    if ($id('tolVal')) $id('tolVal').textContent = tolStr();
    $id('swSound').classList.toggle('on', S.sound);
    $id('swVibe').classList.toggle('on', S.vibe);
  }

  function wire() {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { setMode(this.dataset.mode); });
    }
    bindSeg('#angSeg', 'data-ref', function (v) { S.angRef = v; save('angref', v); });
    bindSeg('#themeSeg', 'data-theme-opt', function (v) { S.theme = v; save('theme', v); applyTheme(); });
    bindSeg('#unitSeg', 'data-unit', function (v) { S.unit = v; save('unit', v); });
    bindSeg('#precSeg', 'data-prec', function (v) { S.prec = parseFloat(v); save('prec', S.prec); });
    bindSeg('#tolSeg', 'data-tol', function (v) { S.tol = parseFloat(v); save('tol', S.tol); });

    $id('btnCalib').addEventListener('click', calibrate);
    $id('btnCalib2').addEventListener('click', calibrate);
    $id('btnSettings').addEventListener('click', function () { openSettings(true); });
    $id('setBack').addEventListener('click', function () { openSettings(false); });
    $id('btnRotate').addEventListener('click', function () { setVert(!S.vert); });

    var tiles = document.querySelectorAll('#styleRow .stile');
    for (var t = 0; t < tiles.length; t++) {
      tiles[t].addEventListener('click', function () {
        S.style = this.dataset.style;
        save('style', S.style);
        syncControls();
      });
    }
    $id('swSound').addEventListener('click', function () {
      S.sound = !S.sound; save('sound', S.sound ? '1' : '0'); this.classList.toggle('on', S.sound);
      if (S.sound && window.Android && Android.beep) Android.beep();
    });
    $id('swVibe').addEventListener('click', function () {
      S.vibe = !S.vibe; save('vibe', S.vibe ? '1' : '0'); this.classList.toggle('on', S.vibe);
      if (S.vibe && window.Android && Android.vibrate) Android.vibrate();
    });
    $id('introOk').addEventListener('click', function () {
      $id('intro').classList.remove('on');
      if (window.Android && Android.setIntroSeen) Android.setIntroSeen();
    });
    if (window.Android && Android.introSeen && Android.introSeen()) $id('intro').classList.remove('on');
    else if (!window.Android) $id('intro').classList.remove('on');
  }

  function boot() {
    load();
    S.noSensor = !!(window.Android && Android.hasSensor && !Android.hasSensor());
    if (window.Android && Android.version) { try { S.version = Android.version(); } catch (e) { } }
    var ver = $id('build');
    if (ver) ver.textContent = 'ميزان ' + S.version;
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
    if (qs.get('intro') === '1') $id('intro').classList.add('on');
    if (qs.get('settings') === '1') openSettings(true);
    if (window.matchMedia) {
      try {
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
          if (S.theme === 'system') applyTheme();
        });
      } catch (e) { }
    }
    setMode(S.mode);
    S.lastSample = now();
    update(now());
    paintText();
    lastSig = signature();
    requestAnimationFrame(frame);
  }

  window.MizanState = S;
  document.addEventListener('DOMContentLoaded', boot);
})();
