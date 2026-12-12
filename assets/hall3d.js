/* =========================================================================
 * hall3d.js — 입장 화면용 3D 강의장 (순수 Canvas 2D 원근 투영)
 * -------------------------------------------------------------------------
 * · 좌석이 늘어선 강의실, 앞쪽 강단과 대형 스크린, 바닥 반사와 조명
 * · 스크린에 진행 중(없으면 다음) 과정명·시간·참여 인원을 표시
 * · 카메라는 아주 느린 좌우 팬 (prefers-reduced-motion 이면 정지)
 * · 좁은 화면(≤640px)이거나 모션 최소화 설정이면 같은 장면을 정적 SVG로 렌더
 * · 외부 라이브러리·이미지·폰트 요청 없음 (file:// 오프라인 동작)
 * ========================================================================= */
(function (global) {
  'use strict';

  var HALL = { halfWidth: 7, depth: 23, height: 6.4, eye: 2.35 };
  var SVG_W = 1000, SVG_H = 562;

  var el = { canvas: null, svg: null };
  var ctx = null;
  var info = { title: '진행 중인 과정이 없습니다', time: '', meta: '', status: 'idle' };
  var raf = 0;
  var running = false;
  var frames = 0;
  var mode = 'canvas';          /* canvas | svg */
  var staticMode = false;
  var reduce = false;
  var t0 = 0;
  var lastDraw = 0;
  var onResizeBound = false;
  var camAnimZ = 0;

  try {
    reduce = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduce = false; }

  function px(n) { return Math.round(n * 10) / 10; }

  /* ---------- 투영 ---------- */
  function makeProjector(W, H, camX, camZ) {
    var focal = W * 0.86;
    return function (x, y, z) {
      var dz = z - camZ;
      if (dz < 0.35) { dz = 0.35; }
      var s = focal / dz;
      return { x: W / 2 + (x - camX) * s, y: H * 0.52 + (HALL.eye - y) * s, s: s, d: dz };
    };
  }

  /* ---------- 장면 → 기본 도형 목록 ---------- */
  function buildScene(W, H, t) {
    var camX = 0, camZ = camAnimZ;
    if (!staticMode) {
      camX = Math.sin(t * 0.16) * 0.42;          /* 아주 느린 좌우 팬 */
      camZ = camAnimZ - 1.2 + Math.sin(t * 0.11) * 0.05;
    }
    var P = makeProjector(W, H, camX, camZ);
    var prims = [];
    var top = HALL.height, half = HALL.halfWidth, depth = HALL.depth;

    function poly(pts, fill, stroke, lw) {
      prims.push({ type: 'poly', pts: pts, fill: fill, stroke: stroke || null, lw: lw || 1 });
    }
    function quad(a, b, c, d, fill) { poly([a, b, c, d], fill); }
    function box(x0, x1, y0, y1, z0, z1, topFill, leftFill, rightFill, edge) {
      /* 앞면 */
      quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), leftFill);
      /* 윗면 */
      quad(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), topFill);
      /* 옆면 */
      quad(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), rightFill);
      if (edge) {
        poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], null, edge, 1);
      }
    }

    /* --- 바닥 (깊이 밴드로 원근감) --- */
    var bands = 9;
    for (var i = 0; i < bands; i++) {
      var zA = (depth * i) / bands, zB = (depth * (i + 1)) / bands;
      var shade = 0.055 + 0.02 * (1 - i / bands);
      quad(P(-half, 0, zA), P(half, 0, zA), P(half, 0, zB), P(-half, 0, zB),
        'rgba(126,158,232,' + shade.toFixed(3) + ')');
    }
    /* 중앙 통로 */
    quad(P(-1.5, 0.004, 0.4), P(1.5, 0.004, 0.4), P(1.5, 0.004, depth), P(-1.5, 0.004, depth),
      'rgba(122,162,255,0.05)');

    /* --- 벽 --- */
    quad(P(-half, 0, 0.4), P(-half, 0, depth), P(-half, top, depth), P(-half, top, 0.4), 'rgba(21,32,58,0.98)');
    quad(P(half, 0, 0.4), P(half, 0, depth), P(half, top, depth), P(half, top, 0.4), 'rgba(17,26,48,0.98)');
    /* 뒷벽 */
    quad(P(-half, 0, depth), P(half, 0, depth), P(half, top, depth), P(-half, top, depth), '#101a31');
    /* 천장 */
    quad(P(-half, top, 0.4), P(half, top, 0.4), P(half, top, depth), P(-half, top, depth), '#080e1c');

    /* 벽 패널 라인 */
    for (var wz = 3; wz < depth; wz += 3) {
      var a = P(-half, 0, wz), b = P(-half, top, wz);
      prims.push({ type: 'poly', pts: [a, b], fill: null, stroke: 'rgba(255,255,255,0.045)', lw: 1 });
      var c = P(half, 0, wz), d = P(half, top, wz);
      prims.push({ type: 'poly', pts: [c, d], fill: null, stroke: 'rgba(255,255,255,0.035)', lw: 1 });
    }

    /* --- 천장 조명 --- */
    for (var lz = 4; lz < depth - 1; lz += 4) {
      [-3.2, 0, 3.2].forEach(function (lx) {
        quad(P(lx - 0.5, top - 0.08, lz), P(lx + 0.5, top - 0.08, lz),
          P(lx + 0.5, top - 0.08, lz + 1.6), P(lx - 0.5, top - 0.08, lz + 1.6),
          'rgba(206,224,255,0.5)');
        var c = P(lx, 0.01, lz + 0.8);
        var r = Math.max(10, c.s * 0.55);
        prims.push({ type: 'ellipse', cx: c.x, cy: c.y, rx: r, ry: r * 0.34, fill: 'rgba(150,185,255,0.10)' });
      });
    }

    /* --- 강단 --- */
    var stageZ0 = 15.2, stageZ1 = depth - 0.4;
    box(-half + 0.4, half - 0.4, 0, 0.85, stageZ0, stageZ1, 'rgba(48,66,110,0.95)', 'rgba(27,39,69,0.98)', 'rgba(22,32,58,0.98)');
    /* 강단 앞 조명 */
    quad(P(-half + 0.5, 0.86, stageZ0), P(half - 0.5, 0.86, stageZ0),
      P(half - 0.5, 0.87, stageZ0 + 0.5), P(-half + 0.5, 0.87, stageZ0 + 0.5), 'rgba(122,162,255,0.22)');

    /* --- 대형 스크린 --- */
    var scX0 = -4.9, scX1 = 4.9, scY0 = 1.5, scY1 = 4.85, scZ = depth - 0.15;
    quad(P(scX0 - 0.22, scY0 - 0.22, scZ), P(scX1 + 0.22, scY0 - 0.22, scZ),
      P(scX1 + 0.22, scY1 + 0.22, scZ), P(scX0 - 0.22, scY1 + 0.22, scZ), '#070c18');
    quad(P(scX0, scY0, scZ), P(scX1, scY0, scZ), P(scX1, scY1, scZ), P(scX0, scY1, scZ), 'rgba(24,44,86,0.96)');
    /* 스크린 광택 */
    quad(P(scX0, scY0, scZ - 0.01), P(scX1, scY0, scZ - 0.01),
      P(scX1, scY0 + 0.12, scZ - 0.01), P(scX0, scY0 + 0.12, scZ - 0.01), 'rgba(122,162,255,0.35)');

    /* 스크린 위 텍스트 (화면 좌표 기준) */
    var sTL = P(scX0, scY1, scZ), sBR = P(scX1, scY0, scZ);
    var sw = sBR.x - sTL.x, sh = sBR.y - sTL.y;
    if (sw > 60 && sh > 30) {
      var base = Math.min(sw, sh * 2.6);
      var fs1 = Math.max(9, base * 0.085);
      var fs2 = Math.max(8, base * 0.055);
      var cx = sTL.x + sw / 2;
      prims.push({
        type: 'text', x: cx, y: sTL.y + sh * 0.26, text: 'LIVE · 메타버스 강의장',
        size: fs2, weight: '800', fill: 'rgba(150,200,255,0.85)', align: 'center'
      });
      prims.push({
        type: 'text', x: cx, y: sTL.y + sh * 0.5, text: info.title,
        size: fs1, weight: '800', fill: '#ffffff', align: 'center', maxWidth: sw * 0.9
      });
      if (info.time) {
        prims.push({
          type: 'text', x: cx, y: sTL.y + sh * 0.68, text: info.time,
          size: fs2 * 1.05, weight: '700', fill: 'rgba(210,224,255,0.92)', align: 'center', maxWidth: sw * 0.9
        });
      }
      if (info.meta) {
        prims.push({
          type: 'text', x: cx, y: sTL.y + sh * 0.82, text: info.meta,
          size: fs2, weight: '700', fill: 'rgba(150,200,255,0.8)', align: 'center', maxWidth: sw * 0.9
        });
      }
    }

    /* --- 좌석 (먼 줄부터) --- */
    var rows = 4, cols = 7;
    var rowZ0 = 5.8, rowStep = 2.25, colStep = 1.55;
    for (var r = rows - 1; r >= 0; r--) {
      var z0 = rowZ0 + r * rowStep;
      for (var cIdx = 0; cIdx < cols; cIdx++) {
        var x0 = -5.2 + cIdx * colStep;
        var sway = staticMode ? 0 : Math.sin(t * 1.4 + r * 1.7 + cIdx * 0.9) * 0.012;
        var d = P(x0, 0, z0).d;
        var alpha = Math.max(0.25, Math.min(1, 1.35 - d / 22));
        /* 좌석 그림자/반사 */
        prims.push({
          type: 'poly',
          pts: [P(x0 - 0.34, 0.002, z0 + 0.1), P(x0 + 0.34, 0.002, z0 + 0.1),
            P(x0 + 0.34, 0.002, z0 + 0.9), P(x0 - 0.34, 0.002, z0 + 0.9)],
          fill: 'rgba(10,16,30,' + (0.42 * alpha).toFixed(2) + ')', stroke: null, lw: 1
        });
        /* 좌석 본체 */
        box(x0 - 0.3, x0 + 0.3, 0.02 + sway, 0.5 + sway, z0, z0 + 0.72,
          'rgba(66,84,130,' + (0.95 * alpha).toFixed(2) + ')',
          'rgba(38,52,88,' + (0.98 * alpha).toFixed(2) + ')',
          'rgba(30,42,74,' + (0.98 * alpha).toFixed(2) + ')');
        /* 등받이 */
        box(x0 - 0.3, x0 + 0.3, 0.5 + sway, 1.05 + sway, z0 + 0.62, z0 + 0.78,
          'rgba(80,100,150,' + (0.9 * alpha).toFixed(2) + ')',
          'rgba(46,62,102,' + (0.96 * alpha).toFixed(2) + ')',
          'rgba(36,50,86,' + (0.96 * alpha).toFixed(2) + ')');
        /* 바닥 반사 */
        prims.push({
          type: 'poly',
          pts: [P(x0 - 0.26, 0.001, z0 - 0.55), P(x0 + 0.26, 0.001, z0 - 0.55),
            P(x0 + 0.26, 0.001, z0 - 0.05), P(x0 - 0.26, 0.001, z0 - 0.05)],
          fill: 'rgba(150,180,255,' + (0.05 * alpha).toFixed(2) + ')', stroke: null, lw: 1
        });
      }
    }

    /* --- 단상 연단 · 스피커 --- */
    box(4.4, 5.4, 0.85, 1.35, 17.2, 18.1, 'rgba(70,92,140,0.95)', 'rgba(36,50,84,0.98)', 'rgba(28,40,68,0.98)');
    box(-6.2, -5.5, 0.85, 2.6, 17.4, 17.9, 'rgba(40,54,90,0.95)', 'rgba(26,36,62,0.98)', 'rgba(20,30,52,0.98)');
    box(5.5, 6.2, 0.85, 2.6, 17.4, 17.9, 'rgba(40,54,90,0.95)', 'rgba(26,36,62,0.98)', 'rgba(20,30,52,0.98)');

    /* --- 비네트 --- */
    prims.push({ type: 'vignette', w: W, h: H });

    return prims;
  }

  /* ---------- 캔버스 페인터 ---------- */
  function paintCanvas(prims) {
    var W = el.canvas.width / (global.devicePixelRatio > 2 ? 2 : Math.min(global.devicePixelRatio || 1, 2));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#060a14';
    ctx.fillRect(0, 0, W, el.canvas.height / dpr);

    prims.forEach(function (p) {
      if (p.type === 'poly') {
        if (!p.pts || !p.pts.length) { return; }
        ctx.beginPath();
        ctx.moveTo(p.pts[0].x, p.pts[0].y);
        for (var i = 1; i < p.pts.length; i++) { ctx.lineTo(p.pts[i].x, p.pts[i].y); }
        if (p.pts.length > 2) { ctx.closePath(); }
        if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
        if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.lw; ctx.stroke(); }
      } else if (p.type === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(p.cx, p.cy, Math.max(1, p.rx), Math.max(1, p.ry), 0, 0, Math.PI * 2);
        if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
      } else if (p.type === 'text') {
        ctx.font = p.weight + ' ' + p.size.toFixed(1) + 'px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
        ctx.textAlign = p.align || 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = p.fill || '#fff';
        var txt = p.text;
        if (p.maxWidth) {
          while (ctx.measureText(txt).width > p.maxWidth && txt.length > 4) {
            txt = txt.slice(0, -2) + '…';
            if (txt.length <= 4) { break; }
          }
        }
        ctx.fillText(txt, p.x, p.y);
      } else if (p.type === 'vignette') {
        var g = ctx.createRadialGradient(p.w / 2, p.h / 2, Math.min(p.w, p.h) * 0.35, p.w / 2, p.h / 2, Math.max(p.w, p.h) * 0.78);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(2,5,12,0.62)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, p.w, p.h);
      }
    });
  }

  /* ---------- SVG 페인터 (정적 대체) ---------- */
  function escXml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function paintSVG(prims, W, H) {
    var out = [];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" role="img" aria-label="메타버스 강의장 정적 이미지 — ' + escXml(info.title) + '">');
    out.push('<rect width="' + W + '" height="' + H + '" fill="#060a14"/>');
    prims.forEach(function (p) {
      if (p.type === 'poly') {
        if (!p.pts || p.pts.length < 2) { return; }
        var d = 'M' + p.pts.map(function (pt) { return px(pt.x) + ' ' + px(pt.y); }).join(' L') + (p.pts.length > 2 ? ' Z' : '');
        out.push('<path d="' + d + '" fill="' + (p.fill || 'none') + '"' +
          (p.stroke ? ' stroke="' + p.stroke + '" stroke-width="' + p.lw + '"' : '') + '/>');
      } else if (p.type === 'ellipse') {
        out.push('<ellipse cx="' + px(p.cx) + '" cy="' + px(p.cy) + '" rx="' + px(Math.max(1, p.rx)) +
          '" ry="' + px(Math.max(1, p.ry)) + '" fill="' + (p.fill || 'none') + '"/>');
      } else if (p.type === 'text') {
        out.push('<text x="' + px(p.x) + '" y="' + px(p.y) + '" fill="' + (p.fill || '#fff') +
          '" font-family="Pretendard, Apple SD Gothic Neo, Malgun Gothic, sans-serif" font-size="' + px(p.size) +
          '" font-weight="' + (p.weight || '700') + '" text-anchor="' + (p.align === 'center' ? 'middle' : 'start') +
          '" dominant-baseline="middle">' + escXml(p.text) + '</text>');
      } else if (p.type === 'vignette') {
        out.push('<defs><radialGradient id="hallv" cx="50%" cy="50%" r="65%"><stop offset="55%" stop-color="rgba(0,0,0,0)"/><stop offset="100%" stop-color="rgba(2,5,12,0.65)"/></radialGradient></defs>');
        out.push('<rect width="' + p.w + '" height="' + p.h + '" fill="url(#hallv)"/>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  /* ---------- 렌더 ---------- */
  function sizeCanvas() {
    var c = el.canvas;
    if (!c) { return; }
    var rect = c.getBoundingClientRect();
    var w = Math.max(280, Math.round(rect.width || 640));
    var h = Math.max(180, Math.round(rect.height || w * 9 / 16));
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = '100%';
    c.style.height = '100%';
    return { w: w, h: h, dpr: dpr };
  }

  function drawNow(t) {
    if (mode !== 'canvas' || !el.canvas || !ctx) { return; }
    var dim = sizeCanvas();
    if (!dim) { return; }
    paintCanvas(buildScene(dim.w, dim.h, t));
  }

  function drawSVG() {
    if (!el.svg) { return; }
    el.svg.innerHTML = paintSVG(buildScene(SVG_W, SVG_H, 0), SVG_W, SVG_H);
  }

  function loop(ts) {
    if (!running) { return; }
    if (!t0) { t0 = ts; }
    var t = (ts - t0) / 1000;
    var visible = el.canvas && el.canvas.offsetParent !== null;
    if (visible && !staticMode) {
      drawNow(t);
      frames++;
      if (frames % 60 === 0) { lastDraw = t; }
    }
    raf = global.requestAnimationFrame(loop);
  }

  function decideMode() {
    var narrow = (global.innerWidth || 1000) <= 640;
    staticMode = narrow || reduce;
    mode = narrow || reduce ? 'svg' : 'canvas';
    if (el.canvas) { el.canvas.style.display = mode === 'canvas' ? 'block' : 'none'; }
    if (el.svg) {
      el.svg.style.display = mode === 'svg' ? 'block' : 'none';
      if (mode === 'svg') { drawSVG(); }
    }
  }

  var Hall = {
    init: function (opts) {
      opts = opts || {};
      el.canvas = opts.canvas || null;
      el.svg = opts.svg || null;
      if (el.canvas) { ctx = el.canvas.getContext('2d'); }
      decideMode();
      if (!onResizeBound) {
        global.addEventListener('resize', function () {
          var was = mode;
          decideMode();
          if (mode === 'canvas' && was === 'canvas') { drawNow(0); }
        });
        onResizeBound = true;
      }
      if (mode === 'canvas') { drawNow(0); }
      return Hall;
    },
    setInfo: function (next) {
      info = Object.assign({}, info, next || {});
      if (mode === 'svg') { drawSVG(); }
      return info;
    },
    start: function () {
      if (running) { return; }
      running = true;
      t0 = 0;
      if (mode === 'canvas') { drawNow(0); }
      raf = global.requestAnimationFrame(loop);
    },
    stop: function () {
      running = false;
      if (raf) { global.cancelAnimationFrame(raf); raf = 0; }
    },
    /* 입장 전환 — 카메라가 문 쪽으로 다가가는 짧은 돌리 */
    transition: function (done) {
      var start = (global.performance && performance.now()) || Date.now();
      var from = camAnimZ, dur = 700;
      function step() {
        var now = (global.performance && performance.now()) || Date.now();
        var k = Math.min(1, (now - start) / dur);
        var ease = 1 - Math.pow(1 - k, 2.2);
        camAnimZ = from + ease * 5.2;
        if (mode === 'canvas') { drawNow(0); }
        if (k < 1) { global.requestAnimationFrame(step); }
        else if (typeof done === 'function') { done(); }
      }
      global.requestAnimationFrame(step);
    },
    redraw: function () {
      decideMode();
      if (mode === 'canvas') { drawNow(0); } else { drawSVG(); }
    },
    state: function () {
      return {
        mode: mode,
        static: staticMode,
        running: running,
        frames: frames,
        title: info.title,
        info: info,
        size: el.canvas ? { w: Math.round(el.canvas.getBoundingClientRect().width), h: Math.round(el.canvas.getBoundingClientRect().height) } : null
      };
    },
    info: function () { return info; }
  };

  global.PortalHall = Hall;
})(window);
