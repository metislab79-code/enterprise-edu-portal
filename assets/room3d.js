/* =========================================================================
 * room3d.js — 메타버스 캠퍼스 3D 뷰 (외부 라이브러리 없음, 순수 Canvas 2D 원근 투영)
 * -------------------------------------------------------------------------
 * · 좌표계: 방 폭 x(-5 ~ 5), 깊이 z(0 ~ depth), 높이 y(0 ~ 3)
 * · 카메라: 1인칭(눈높이 1.65), 전방(+z) 고정 시점
 * · 이동  : 키보드 WASD / 방향키, 화면 이동 패드 버튼
 * · 구조  : 입구 → 복도(양쪽 벽의 과정별 방 도어) → 복도 끝 공용 존
 *           (교육 현황판 · 강사 자료실 · 정산·영수증 존)
 * · 방    : Room.setDoors([{id,name,participants,...}]) 로 과정 수만큼 자동 생성.
 *           도어에 마우스를 올리면 과정명·참여자 수를 보여주고,
 *           클릭(또는 E / Enter)하면 onEnterRoom(id) 콜백으로 입장합니다.
 * · 외부 라이브러리·이미지·폰트 요청이 없어 file:// 오프라인에서도 동작합니다.
 * ========================================================================= */
(function (global) {
  'use strict';

  /* 기본 치수 */
  var ROOM = { halfWidth: 5, depth: 22, height: 3 };
  /* 눈높이 */
  var EYE = 1.65;
  /* 복도 배치 상수: 입구 여백 → 도어 구간(양쪽 1개씩) → 공용 존 꼬리 */
  var BASE = { doorStart: 6.4, seg: 4.8, tail: 10.5, doorW: 2.7, doorH: 2.3, halfWidth: 4.0 };

  /* 공용 존 정의 — 복도 끝(깊이)에 배치되며 layout()에서 z가 갱신됩니다. */
  var ZONES = [
    { id: 'board',   name: '교육 현황판',    desc: '이번 주 교육 · 경고 확인', x: 0,    z: 10,   w: 3.2, h: 1.6, d: 0.3,  color: '#1fa8a1', action: 'dashboard' },
    { id: 'library', name: '강사 자료실',    desc: '강의 자료 · 영수증 업로드', x: -2.7, z: 13.5, w: 1.9, h: 2.1, d: 0.45, color: '#7cb337', action: 'assignments' },
    { id: 'settle',  name: '정산 · 영수증 존', desc: '입금 확인 · 보완 요청',   x: 2.7,  z: 13.5, w: 2.2, h: 1.0, d: 0.9,  color: '#e0a03a', action: 'assignments' }
  ];

  var DOORS = [];
  var HOVER = null;
  var REDUCE = false;
  try {
    REDUCE = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { REDUCE = false; }

  var Room = {
    canvas: null,
    ctx: null,
    cw: 720,
    ch: 405,
    focal: 640,
    running: false,
    keys: {},
    player: { x: 0, z: 1.6 },
    activeZone: null,
    onZoneChange: null,
    onEnterZone: null,
    onEnterRoom: null,
    onHoverDoor: null,
    dpr: 1,
    lastTime: 0,
    ZONES: ZONES,
    DOORS: DOORS
  };

  /* ---------- 수학 유틸 ---------- */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* 월드 좌표 → 화면 좌표 (원근 투영) */
  function project(x, y, z) {
    var dz = z - Room.player.z;
    if (dz < 0.4) { dz = 0.4; }
    var s = Room.focal / dz;
    return {
      x: Room.cw / 2 + (x - Room.player.x) * s,
      y: Room.ch * 0.47 + (EYE - y) * s,
      s: s,
      d: dz
    };
  }

  /* 다각형 그리기 */
  function poly(points, fill, stroke, lineWidth) {
    var ctx = Room.ctx, i, p = points[0];
    if (!p) { return; }
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (i = 1; i < points.length; i++) { ctx.lineTo(points[i].x, points[i].y); }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
  }

  /* 카메라를 향한 사각 면 (z 고정) */
  function face(x0, x1, y0, y1, z, fill, stroke, lw) {
    poly([
      project(x0, y0, z), project(x1, y0, z),
      project(x1, y1, z), project(x0, y1, z)
    ], fill, stroke, lw);
  }

  /* 벽면(x 고정) 사각 면 — 복도 좌우 벽의 도어에 사용 */
  function wallFace(x, z0, z1, y0, y1, fill, stroke, lw) {
    poly([
      project(x, y0, z0), project(x, y0, z1),
      project(x, y1, z1), project(x, y1, z0)
    ], fill, stroke, lw);
  }

  function hexToRgba(hex, a) {
    var h = String(hex || '#ffffff').replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function fontFamily() {
    return 'Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  }

  function truncate(text, max) {
    var s = String(text === null || text === undefined ? '' : text);
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  /* ---------- 배치 계산 ---------- */
  function layout() {
    var segs = Math.max(1, Math.ceil(DOORS.length / 2));
    var end = BASE.doorStart + segs * BASE.seg;
    ROOM.depth = DOORS.length ? end + BASE.tail : 22;
    ROOM.halfWidth = BASE.halfWidth;

    DOORS.forEach(function (d, i) {
      d.side = i % 2 === 0 ? -1 : 1;                   /* -1 왼쪽 벽, 1 오른쪽 벽 */
      d.z = BASE.doorStart + Math.floor(i / 2) * BASE.seg + BASE.seg * 0.5;
      d.w = BASE.doorW;
      d.color = d.color || ['#1fa8a1', '#7cb337', '#137a76', '#e0a03a', '#5f8fb8', '#a6dc48'][i % 6];
      d.no = i + 1;
      d.rect = null;
    });

    ZONES[0].z = ROOM.depth - 0.45;
    ZONES[1].z = ROOM.depth - 5.6;
    ZONES[2].z = ROOM.depth - 5.6;

    Room.player.z = clamp(Room.player.z, 0.8, Math.max(1.2, ROOM.depth - 1.6));
    if (Room.canvas) { resize(); }
  }

  /* ---------- 캔버스 크기 ---------- */
  function resize() {
    var canvas = Room.canvas;
    if (!canvas) { return; }
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(300, Math.round(rect.width || 720));
    var h = Math.round(w * 9 / 16);
    Room.dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * Room.dpr);
    canvas.height = Math.round(h * Room.dpr);
    canvas.style.height = h + 'px';
    Room.cw = w;
    Room.ch = h;
    Room.focal = w * 0.72;
    Room.ctx.setTransform(Room.dpr, 0, 0, Room.dpr, 0, 0);
  }

  /* ---------- 배경 ---------- */
  function drawBackground() {
    var ctx = Room.ctx, w = Room.cw, h = Room.ch;
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#e8f4f1');
    g.addColorStop(0.46, '#dfeeeb');
    g.addColorStop(0.47, '#f3faf8');
    g.addColorStop(1, '#f7faf9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    var rg = ctx.createRadialGradient(w * 0.5, h * 0.2, 8, w * 0.5, h * 0.2, w * 0.7);
    rg.addColorStop(0, 'rgba(31,168,161,0.12)');
    rg.addColorStop(1, 'rgba(31,168,161,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }

  /* ---------- 바닥 ---------- */
  function drawFloor() {
    var ctx = Room.ctx;
    var near = Room.player.z + 0.5;
    var far = ROOM.depth;

    var pNearL = project(-ROOM.halfWidth, 0, near);
    var pNearR = project(ROOM.halfWidth, 0, near);
    var pFarL = project(-ROOM.halfWidth, 0, far);
    var pFarR = project(ROOM.halfWidth, 0, far);
    var fg = ctx.createLinearGradient(0, pNearL.y, 0, pFarL.y);
    fg.addColorStop(0, '#eff8f6');
    fg.addColorStop(1, '#f7faf9');
    poly([pNearL, pNearR, pFarR, pFarL], fg);

    /* 중앙 통로 */
    poly([
      project(-1.7, 0.005, near), project(1.7, 0.005, near),
      project(1.7, 0.005, far), project(-1.7, 0.005, far)
    ], 'rgba(122,162,255,0.05)');

    var x, z;
    /* 세로 격자 */
    ctx.lineWidth = 1;
    for (x = -ROOM.halfWidth; x <= ROOM.halfWidth; x += 1) {
      var a = project(x, 0, near);
      var b = project(x, 0, far);
      ctx.strokeStyle = 'rgba(122,162,255,' + (Math.abs(x) < 2 ? 0.12 : 0.06) + ')';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    /* 가로 격자 */
    for (z = Math.ceil(near / 2) * 2; z <= far; z += 2) {
      var l = project(-ROOM.halfWidth, 0, z);
      var r = project(ROOM.halfWidth, 0, z);
      var fade = clamp(1 - (z - Room.player.z) / 40, 0.25, 1);
      ctx.strokeStyle = 'rgba(122,162,255,' + (0.07 * fade).toFixed(3) + ')';
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(r.x, r.y); ctx.stroke();
    }
  }

  /* ---------- 벽 · 천장 ---------- */
  function drawWalls() {
    var ctx = Room.ctx;
    var near = Room.player.z + 0.5;
    var top = ROOM.height;

    [-ROOM.halfWidth, ROOM.halfWidth].forEach(function (x) {
      var yN0 = project(x, 0, near), yN1 = project(x, top, near);
      var yF0 = project(x, 0, ROOM.depth), yF1 = project(x, top, ROOM.depth);
      var side = x < 0 ? 1 : -1;
      var g = ctx.createLinearGradient(yN0.x, 0, yF0.x, 0);
      g.addColorStop(0, side < 0 ? '#e6f1ee' : '#e1edea');
      g.addColorStop(1, '#f2f9f7');
      poly([yN0, yN1, yF1, yF0], g, 'rgba(15,58,60,0.06)', 1);

      for (var z = Math.ceil(near / 2.5) * 2.5; z < ROOM.depth; z += 2.5) {
        var b = project(x, 0, z), t = project(x, top, z);
        ctx.strokeStyle = 'rgba(15,58,60,0.07)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke();
      }
      var s1 = project(x, 0.12, near), s2 = project(x, 0.12, ROOM.depth);
      ctx.strokeStyle = 'rgba(15,58,60,0.09)';
      ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
    });

    /* 천장 */
    poly([
      project(-ROOM.halfWidth, top, near), project(ROOM.halfWidth, top, near),
      project(ROOM.halfWidth, top, ROOM.depth), project(-ROOM.halfWidth, top, ROOM.depth)
    ], '#f5fbf9');

    /* 천장 조명 스트립 */
    [-2.4, 2.4].forEach(function (lx) {
      for (var z1 = 4; z1 < ROOM.depth - 1.5; z1 += 4.2) {
        var z2 = Math.min(z1 + 1.4, ROOM.depth - 0.6);
        var fade = clamp(1 - (z1 - Room.player.z) / 40, 0.16, 1);
        poly([
          project(lx - 0.26, 2.58, z1), project(lx + 0.26, 2.58, z1),
          project(lx + 0.26, 2.58, z2), project(lx - 0.26, 2.58, z2)
        ], 'rgba(255,255,255,' + (0.95 * fade).toFixed(3) + ')');
        var c = project(lx, 0.008, (z1 + z2) / 2);
        var rr = Math.max(14, c.s * 0.85);
        var rg2 = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rr);
        rg2.addColorStop(0, 'rgba(200,227,60,' + (0.20 * fade).toFixed(3) + ')');
        rg2.addColorStop(1, 'rgba(200,227,60,0)');
        ctx.fillStyle = rg2;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, rr, rr * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    /* 천장 빔 */
    for (var zb = 6; zb < ROOM.depth; zb += 4.8) {
      var b1 = project(-ROOM.halfWidth, top, zb), b2 = project(ROOM.halfWidth, top, zb);
      ctx.strokeStyle = 'rgba(15,58,60,0.06)';
      ctx.lineWidth = Math.max(1, b1.s * 0.03);
      ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    }

    /* 뒷벽 */
    face(-ROOM.halfWidth, ROOM.halfWidth, 0, top, ROOM.depth, '#eef7f5', 'rgba(15,58,60,0.07)', 1);
  }

  /* ---------- 과정 방 도어 ---------- */
  function drawDoor(d) {
    var ctx = Room.ctx;
    var x = d.side * ROOM.halfWidth;
    var z0 = d.z - d.w / 2, z1 = d.z + d.w / 2;
    var dz = d.z - Room.player.z;
    if (dz < 0.6 || dz > 60) { d.rect = null; return; }

    var isHover = HOVER === d.id;
    var isNear = dz < 6.5;
    var alpha = clamp(1 - (dz - 4) / 46, 0.22, 1);
    var col = d.color;
    var innerX = x - d.side * 0.06;      /* 벽 안쪽(복도 쪽) */

    /* 바닥에 비치는 빛 */
    var pool = project(x - d.side * 1.15, 0.01, d.z);
    var pr = Math.max(18, pool.s * 1.25);
    var pg = ctx.createRadialGradient(pool.x, pool.y, 0, pool.x, pool.y, pr);
    pg.addColorStop(0, hexToRgba(col, (isHover ? 0.4 : 0.2) * alpha));
    pg.addColorStop(1, hexToRgba(col, 0));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(pool.x, pool.y, pr * 0.62, pr * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();

    /* 도어 프레임 */
    wallFace(innerX, z0 - 0.12, z1 + 0.12, 0, BASE.doorH + 0.16,
      'rgba(255,255,255,' + (0.94 * alpha).toFixed(2) + ')', hexToRgba(col, (isHover ? 0.95 : 0.45) * alpha), isHover ? 2.2 : 1.2);

    /* 도어 유리(안쪽 빛) */
    wallFace(innerX, z0, z1, 0, BASE.doorH,
      hexToRgba(col, (isHover ? 0.34 : 0.17) * alpha), hexToRgba(col, 0.6 * alpha), 1);

    /* 도어 안쪽 세로 살 */
    var bars = 3;
    for (var i = 1; i <= bars; i++) {
      var zz = z0 + (z1 - z0) * i / (bars + 1);
      var b0 = project(innerX, 0.02, zz), b1 = project(innerX, BASE.doorH, zz);
      ctx.strokeStyle = 'rgba(15,58,60,' + (0.12 * alpha).toFixed(2) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
    }

    /* 바닥 문턱 */
    poly([
      project(innerX, 0.012, z0), project(innerX - d.side * 0.55, 0.012, z0),
      project(innerX - d.side * 0.55, 0.012, z1), project(innerX, 0.012, z1)
    ], hexToRgba(col, (isHover ? 0.5 : 0.26) * alpha));

    /* 이름표(빌보드) */
    /* 이름표가 서로 겹치지 않도록 홀수/짝수 문의 높이를 번갈아 둡니다 */
    var anchor = project(x - d.side * 0.55, BASE.doorH + 0.5 + (d.no % 2 ? 0.95 : 0), d.z);
    var fs = clamp(anchor.s * 0.062, 9, 19);
    var name = truncate(d.name, 14);
    ctx.font = '800 ' + fs.toFixed(1) + 'px ' + fontFamily();
    var nameW = ctx.measureText(name).width;
    var sub = '참여 ' + (d.participants || 0) + '명 · 클릭 입장';
    ctx.font = '600 ' + (fs * 0.72).toFixed(1) + 'px ' + fontFamily();
    var subW = ctx.measureText(sub).width;
    var bw = Math.max(nameW, subW) + fs * 1.6;
    var bh = fs * 2.5;
    var bx = anchor.x - bw / 2, by = anchor.y - bh * 0.78;

    ctx.fillStyle = 'rgba(255,255,255,' + (0.94 * alpha).toFixed(2) + ')';
    roundRect(bx, by, bw, bh, fs * 0.5);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(col, (isHover ? 1 : 0.55) * alpha);
    ctx.lineWidth = isHover ? 2 : 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(20,45,50,' + alpha.toFixed(2) + ')';
    ctx.font = '800 ' + fs.toFixed(1) + 'px ' + fontFamily();
    ctx.fillText(name, anchor.x, by + bh * 0.36);
    ctx.fillStyle = hexToRgba(col, (isHover ? 1 : 0.85) * alpha);
    ctx.font = '600 ' + (fs * 0.72).toFixed(1) + 'px ' + fontFamily();
    ctx.fillText(sub, anchor.x, by + bh * 0.72);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    /* 방 번호 배지 */
    var nb = project(x - d.side * 0.25, 0.55, d.z);
    if (nb.s > 20) {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath(); ctx.arc(nb.x, nb.y, Math.max(7, nb.s * 0.05), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = hexToRgba(col, 0.9); ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#123f45';
      ctx.font = '800 ' + Math.max(7, nb.s * 0.05).toFixed(1) + 'px ' + fontFamily();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(d.no), nb.x, nb.y);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    /* 호버 링 (바닥) */
    if (isHover) {
      var ring = project(x - d.side * 1.15, 0.014, d.z);
      ctx.strokeStyle = hexToRgba(col, 0.95);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, ring.s * 0.95, ring.s * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    /* 클릭·호버 판정 영역(화면 좌표) */
    var p1 = project(innerX, 0, z0), p2 = project(innerX, 0, z1);
    var p3 = project(innerX, BASE.doorH, z1), p4 = project(innerX, BASE.doorH, z0);
    var minX = Math.min(p1.x, p2.x, p3.x, p4.x, bx);
    var maxX = Math.max(p1.x, p2.x, p3.x, p4.x, bx + bw);
    var minY = Math.min(p1.y, p2.y, p3.y, p4.y, by);
    var maxY = Math.max(p1.y, p2.y, p3.y, p4.y, by + bh);
    d.rect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY, cz: dz };
    if (isNear && !REDUCE) {
      /* 가까운 방은 살짝 밝게 (정적 표시) */
      d.rect.near = true;
    }
  }

  function roundRect(x, y, w, h, r) {
    var ctx = Room.ctx;
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawDoors() {
    DOORS.slice().sort(function (a, b) { return b.z - a.z; }).forEach(drawDoor);
  }

  /* 입구 표시 — 시작 지점 뒤편 안내 */
  function drawEntrance() {
    var ctx = Room.ctx;
    var z = 2.4;
    if (Room.player.z > 5.5) { return; }
    var p = project(0, 0.02, z);
    var a = clamp(1 - (z - Room.player.z) / 8, 0, 1);
    if (a <= 0.05) { return; }
    ctx.strokeStyle = 'rgba(122,162,255,' + (0.25 * a).toFixed(2) + ')';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(30, p.s * 1.9), Math.max(10, p.s * 0.7), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    var fs = clamp(p.s * 0.055, 9, 15);
    ctx.font = '700 ' + fs.toFixed(1) + 'px ' + fontFamily();
    ctx.fillStyle = 'rgba(60,90,96,' + (0.85 * a).toFixed(2) + ')';
    ctx.textAlign = 'center';
    ctx.fillText('메타버스 캠퍼스 · 복도 입구', p.x, p.y + fs * 2.2);
    ctx.textAlign = 'left';
  }

  /* ---------- 존(부스) ---------- */
  function drawZone(zone, isActive) {
    var ctx = Room.ctx;
    var x0 = zone.x - zone.w / 2, x1 = zone.x + zone.w / 2;
    var zF = zone.z - zone.d / 2, zB = zone.z + zone.d / 2;
    var yTop = zone.h;
    var dist = zone.z - Room.player.z;
    if (dist < -3 || dist > 40) { return; }

    var alpha = clamp(1 - (dist - 3) / 45, 0.16, 1);
    var base = 0.14;
    var col = zone.color;

    var pad = project(zone.x, 0.02, zF - 0.5);
    var padR = Math.max(16, pad.s * 1.35);
    var pg = ctx.createRadialGradient(pad.x, pad.y, 0, pad.x, pad.y, padR);
    pg.addColorStop(0, hexToRgba(col, (isActive ? 0.26 : 0.12) * alpha));
    pg.addColorStop(1, hexToRgba(col, 0));
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y, padR, padR * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    poly([
      project(x0 - 0.45, 0.006, zF - 0.9), project(x1 + 0.45, 0.006, zF - 0.9),
      project(x1 + 0.45, 0.006, zB + 0.2), project(x0 - 0.45, 0.006, zB + 0.2)
    ], hexToRgba(col, (isActive ? 0.20 : 0.07) * alpha),
      hexToRgba(col, (isActive ? 0.75 : 0.22) * alpha), isActive ? 2 : 1);

    face(x0, x1, 0, base, zF, 'rgba(255,255,255,' + (0.96 * alpha).toFixed(2) + ')', hexToRgba(col, 0.3 * alpha), 1);
    face(x0, x1, base, yTop, zB, 'rgba(250,253,252,' + (0.97 * alpha).toFixed(2) + ')');
    poly([
      project(x1, base, zB), project(x1, yTop, zB),
      project(x1, yTop, zF), project(x1, base, zF)
    ], 'rgba(238,247,245,' + (0.97 * alpha).toFixed(2) + ')');
    poly([
      project(x0, yTop, zB), project(x1, yTop, zB),
      project(x1, yTop, zF), project(x0, yTop, zF)
    ], 'rgba(226,240,237,' + (0.97 * alpha).toFixed(2) + ')', hexToRgba(col, 0.35 * alpha), 1);

    face(x0, x1, base, yTop, zF,
      'rgba(253,255,254,' + (0.98 * alpha).toFixed(2) + ')',
      hexToRgba(col, (isActive ? 0.95 : 0.55) * alpha),
      isActive ? 2.5 : 1.4);

    var innerX0 = x0 + 0.22, innerX1 = x1 - 0.22;
    var contentTop = yTop - 0.18;
    if (zone.id === 'board') {
      face(innerX0, innerX1, contentTop - 0.3, contentTop, zF - 0.02,
        hexToRgba(col, 0.5 * alpha));
      for (var i = 0; i < 3; i++) {
        var ly = contentTop - 0.5 - i * 0.36;
        var lw = innerX1 - innerX0 - 0.25;
        face(innerX0 + 0.12, innerX0 + 0.12 + lw * (0.9 - i * 0.18), ly - 0.1, ly, zF - 0.02,
          'rgba(15,58,60,' + (0.10 * alpha).toFixed(2) + ')');
      }
    } else if (zone.id === 'library') {
      for (var s = 0; s < 3; s++) {
        var sy0 = 0.35 + s * 0.52;
        var sy1 = sy0 + 0.38;
        face(innerX0, innerX1, sy0, sy1, zF - 0.02, 'rgba(233,243,240,' + (0.75 * alpha).toFixed(2) + ')');
        for (var bx = 0; bx < 7; bx++) {
          var bookX = innerX0 + 0.08 + bx * ((innerX1 - innerX0 - 0.16) / 7);
          face(bookX, bookX + 0.11, sy0 + 0.03, sy1 - 0.03, zF - 0.03,
            'rgba(15,58,60,' + ((0.14 + (bx % 3) * 0.06) * alpha).toFixed(2) + ')');
        }
      }
    } else {
      face(x0 + 0.25, x0 + 1.15, yTop, yTop + 0.55, zF + 0.25, 'rgba(10,17,33,0.95)', hexToRgba(col, 0.75 * alpha), 1.2);
      face(x0 + 0.33, x0 + 1.07, yTop + 0.07, yTop + 0.46, zF + 0.22, hexToRgba(col, 0.75 * alpha));
      face(x0 + 1.45, x0 + 2.15, yTop + 0.01, yTop + 0.05, zF + 0.3, 'rgba(15,58,60,' + (0.16 * alpha).toFixed(2) + ')');
      face(x0 + 1.5, x0 + 2.05, yTop + 0.05, yTop + 0.07, zF + 0.3, 'rgba(15,58,60,' + (0.10 * alpha).toFixed(2) + ')');
    }

    if (isActive) {
      var ring = project(zone.x, 0.01, zF - 0.9);
      ctx.strokeStyle = hexToRgba(col, 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, ring.s * 1.2, ring.s * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    var labelY = yTop + (zone.id === 'settle' ? 0.95 : 0.42);
    var label = project(zone.x, labelY, zF);
    var fs = clamp(label.s * 0.075, 10, 22);
    ctx.font = '700 ' + fs.toFixed(1) + 'px ' + fontFamily();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var tw = ctx.measureText(zone.name).width;
    var padX = fs * 0.6, padY = fs * 0.45;
    var bx0 = label.x - tw / 2 - padX, by0 = label.y - fs * 0.9 - padY / 2;
    var bw = tw + padX * 2, bh = fs * 1.6 + padY;
    ctx.fillStyle = 'rgba(255,255,255,' + (0.94 * alpha).toFixed(2) + ')';
    roundRect(bx0, by0, bw, bh, fs * 0.45);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(col, (isActive ? 0.95 : 0.4) * alpha);
    ctx.lineWidth = isActive ? 1.8 : 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,45,50,' + alpha.toFixed(2) + ')';
    ctx.fillText(zone.name, label.x, label.y);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function drawZones() {
    ZONES.slice().sort(function (a, b) { return b.z - a.z; }).forEach(function (z) {
      drawZone(z, Room.activeZone === z.id);
    });
  }

  function drawOverlay() {
    var ctx = Room.ctx, w = Room.cw, h = Room.ch;
    var vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(16,58,56,0.12)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(15,58,60,0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.47, 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  /* ---------- 상태 ---------- */
  function detectZone() {
    var found = null;
    for (var i = 0; i < ZONES.length; i++) {
      var z = ZONES[i];
      var dz = z.z - Room.player.z;
      var dx = z.x - Room.player.x;
      if (dz > -1.2 && dz < 6.8 && Math.abs(dx) < z.w / 2 + 1.5) { found = z; break; }
    }
    var id = found ? found.id : null;
    if (id !== Room.activeZone) {
      Room.activeZone = id;
      if (typeof Room.onZoneChange === 'function') { Room.onZoneChange(found, ZONES); }
    }
    return found;
  }

  function step(dt) {
    var speed = 4.2;
    var dx = 0, dz = 0;
    if (Room.keys.up) { dz += speed * dt; }
    if (Room.keys.down) { dz -= speed * dt; }
    if (Room.keys.left) { dx -= speed * dt; }
    if (Room.keys.right) { dx += speed * dt; }
    if (dx || dz) {
      Room.player.x = clamp(Room.player.x + dx, -ROOM.halfWidth + 0.6, ROOM.halfWidth - 0.6);
      Room.player.z = clamp(Room.player.z + dz, 0.8, ROOM.depth - 1.6);
    }
    detectZone();
  }

  function isVisible() {
    var c = Room.canvas;
    return !!(c && c.offsetParent !== null && Room.running);
  }

  function loop(time) {
    if (!Room.running) { return; }
    var dt = Math.min(0.05, (time - Room.lastTime) / 1000 || 0.016);
    Room.lastTime = time;
    if (isVisible()) {
      step(dt);
      Room.ctx.clearRect(0, 0, Room.cw, Room.ch);
      drawBackground();
      drawWalls();
      drawFloor();
      drawDoors();
      drawEntrance();
      drawZones();
      drawOverlay();
    }
    global.requestAnimationFrame(loop);
  }

  /* ---------- 포인터 · 키 입력 ---------- */
  var KEYMAP = {
    w: 'up', W: 'up', ArrowUp: 'up',
    s: 'down', S: 'down', ArrowDown: 'down',
    a: 'left', A: 'left', ArrowLeft: 'left',
    d: 'right', D: 'right', ArrowRight: 'right'
  };

  function onKeyDown(e) {
    if (!isVisible()) { return; }
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { return; }
    if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
      var d = nearestDoor();
      if (d) {
        e.preventDefault();
        enterDoor(d.id);
        return;
      }
    }
    var dir = KEYMAP[e.key];
    if (!dir) { return; }
    Room.keys[dir] = true;
    e.preventDefault();
  }

  function onKeyUp(e) {
    var dir = KEYMAP[e.key];
    if (dir) { Room.keys[dir] = false; }
  }

  function canvasPoint(e) {
    var canvas = Room.canvas;
    if (!canvas) { return null; }
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) { return null; }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function doorAt(pt) {
    if (!pt) { return null; }
    var best = null;
    for (var i = 0; i < DOORS.length; i++) {
      var d = DOORS[i];
      if (!d.rect) { continue; }
      var r = d.rect, pad = 2;
      if (pt.x >= r.x - pad && pt.x <= r.x + r.w + pad && pt.y >= r.y - pad && pt.y <= r.y + r.h + pad) {
        if (!best || r.cz < best.rect.cz) { best = d; }
      }
    }
    return best;
  }

  function nearestDoor() {
    var best = null;
    for (var i = 0; i < DOORS.length; i++) {
      var d = DOORS[i];
      var dz = d.z - Room.player.z;
      if (dz > -1.4 && dz < 5.2) {
        if (!best || Math.abs(dz) < Math.abs(best.z - Room.player.z)) { best = d; }
      }
    }
    return best;
  }

  function setHover(id) {
    if (HOVER === id) { return; }
    HOVER = id;
    var found = null;
    for (var i = 0; i < DOORS.length; i++) { if (DOORS[i].id === id) { found = DOORS[i]; } }
    if (typeof Room.onHoverDoor === 'function') { Room.onHoverDoor(found); }
    if (Room.canvas) { Room.canvas.style.cursor = found ? 'pointer' : 'default'; }
  }

  function onMouseMove(e) {
    if (!isVisible()) { return; }
    var d = doorAt(canvasPoint(e));
    setHover(d ? d.id : null);
  }

  function onMouseLeave() { setHover(null); }

  function onClick(e) {
    if (!isVisible()) { return; }
    var d = doorAt(canvasPoint(e));
    if (d) { enterDoor(d.id); }
  }

  function enterDoor(id) {
    var d = null;
    for (var i = 0; i < DOORS.length; i++) { if (DOORS[i].id === id) { d = DOORS[i]; } }
    if (!d) { return null; }
    setHover(null);
    if (typeof Room.onEnterRoom === 'function') { Room.onEnterRoom(d); }
    return d;
  }

  /* ---------- 공개 API ---------- */
  Room.init = function (canvas, options) {
    Room.canvas = canvas;
    Room.ctx = canvas.getContext('2d');
    options = options || {};
    Room.onZoneChange = options.onZoneChange || null;
    Room.onEnterZone = options.onEnterZone || null;
    Room.onEnterRoom = options.onEnterRoom || null;
    Room.onHoverDoor = options.onHoverDoor || null;

    resize();
    if (global.ResizeObserver) {
      var ro = new ResizeObserver(function () { resize(); });
      ro.observe(canvas.parentElement || canvas);
    } else {
      global.addEventListener('resize', resize);
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('click', onClick);

    Room.running = true;
    Room.lastTime = (global.performance && performance.now()) || 0;
    global.requestAnimationFrame(loop);
    detectZone();
    return Room;
  };

  Room.state = function () {
    var z = null;
    for (var i = 0; i < ZONES.length; i++) { if (ZONES[i].id === Room.activeZone) { z = ZONES[i]; } }
    return {
      x: Math.round(Room.player.x * 100) / 100,
      z: Math.round(Room.player.z * 100) / 100,
      zone: Room.activeZone,
      zoneName: z ? z.name : null,
      zones: ZONES.map(function (v) { return v.id; }),
      doors: DOORS.length,
      hover: HOVER,
      depth: Math.round(ROOM.depth * 10) / 10
    };
  };

  Room.setDoors = function (list) {
    DOORS.length = 0;
    (list || []).forEach(function (d) {
      if (!d || !d.id) { return; }
      DOORS.push({
        id: String(d.id),
        name: d.name || '과정 방',
        participants: Number(d.participants || 0),
        sub: d.sub || '',
        color: d.color || null,
        no: 0, side: -1, z: 0, w: BASE.doorW, rect: null
      });
    });
    layout();
    detectZone();
    return DOORS.length;
  };

  Room.doorRects = function () {
    return DOORS.map(function (d) {
      return d.rect
        ? { id: d.id, name: d.name, x: Math.round(d.rect.x), y: Math.round(d.rect.y), w: Math.round(d.rect.w), h: Math.round(d.rect.h) }
        : { id: d.id, name: d.name, x: 0, y: 0, w: 0, h: 0 };
    });
  };

  Room.enterDoor = enterDoor;
  Room.highlightDoor = setHover;
  Room.nearestDoor = function () { var d = nearestDoor(); return d ? { id: d.id, name: d.name } : null; };
  Room.warpToCorridor = function () {
    Room.player.x = 0;
    Room.player.z = 1.6;
    detectZone();
    return Room.state();
  };

  Room.warp = function (zoneId) {
    var z = null;
    for (var i = 0; i < ZONES.length; i++) { if (ZONES[i].id === zoneId) { z = ZONES[i]; } }
    if (!z) { return null; }
    Room.player.x = clamp(z.x, -ROOM.halfWidth + 0.6, ROOM.halfWidth - 0.6);
    Room.player.z = clamp(z.z - (z.d > 0.7 ? 6.0 : 4.2), 0.8, ROOM.depth - 1.6);
    detectZone();
    if (typeof Room.onEnterZone === 'function') { Room.onEnterZone(z); }
    return Room.state();
  };

  Room.move = function (dir, units) {
    var d = units || 1.2;
    if (dir === 'up') { Room.player.z = clamp(Room.player.z + d, 0.8, ROOM.depth - 1.6); }
    if (dir === 'down') { Room.player.z = clamp(Room.player.z - d, 0.8, ROOM.depth - 1.6); }
    if (dir === 'left') { Room.player.x = clamp(Room.player.x - d, -ROOM.halfWidth + 0.6, ROOM.halfWidth - 0.6); }
    if (dir === 'right') { Room.player.x = clamp(Room.player.x + d, -ROOM.halfWidth + 0.6, ROOM.halfWidth - 0.6); }
    detectZone();
    return Room.state();
  };

  Room.reset = function () {
    Room.player.x = 0;
    Room.player.z = 1.6;
    detectZone();
    return Room.state();
  };

  Room.resize = resize;
  Room.zones = ZONES;
  Room.doors = DOORS;
  Room.layout = layout;

  global.PortalRoom = Room;
})(window);
