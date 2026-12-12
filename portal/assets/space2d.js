/* =========================================================================
 * space2d.js — 2D 메타버스 강의장
 * 캐릭터 이동, 같은 구역 채팅, 조별 방, 강사의 전체 소집·조별 이동.
 * 실시간주소(config.js)가 있으면 그 주소로, 없으면 이 PC의 창끼리만 연결합니다.
 * ========================================================================= */
(function () {
  'use strict';

  var W = 1600, H = 1000, SPEED = 300, R = 20;
  var cur = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function cut(v, n) { return String(v === undefined || v === null ? '' : v).slice(0, n); }
  function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

  /* ---------------- 구역 ---------------- */
  function buildZones(groups) {
    var zones = [
      { id: 'hall', name: '강의장', x: 40, y: 40, w: 1040, h: 540, kind: 'hall' },
      { id: 'lounge', name: '휴게 라운지', x: 1120, y: 40, w: 440, h: 540, kind: 'lounge' }
    ];
    var list = (groups || []).slice(0, 12).map(function (g) { return { id: 'g:' + g.id, name: cut(g.name, 14) + ' 방' }; });
    var n = 1;
    while (list.length < 4) { list.push({ id: 'free:' + n, name: '자유 토론방 ' + n }); n += 1; }
    var rows = list.length > 6 ? 2 : 1;
    var per = Math.ceil(list.length / rows);
    var gap = 20, top = 620, areaH = 340, areaW = 1520;
    var rh = (areaH - (rows - 1) * gap) / rows;
    var rw = (areaW - (per - 1) * gap) / per;
    list.forEach(function (g, i) {
      var r = Math.floor(i / per), c = i % per;
      zones.push({ id: g.id, name: g.name, x: 40 + c * (rw + gap), y: top + r * (rh + gap), w: rw, h: rh, kind: 'group' });
    });
    return zones;
  }
  function spotIn(z) {
    var m = 46;
    return { x: z.x + m + Math.random() * Math.max(1, z.w - m * 2), y: z.y + m + 20 + Math.random() * Math.max(1, z.h - m * 2 - 20) };
  }

  /* ---------------- 연결 방식 ---------------- */
  function localTransport(key, onEvt, onStatus) {
    var ch = null;
    try { ch = new BroadcastChannel('metis-space-' + key); } catch (e) { ch = null; }
    if (ch) { ch.onmessage = function (ev) { onEvt(ev.data); }; }
    onStatus('local');
    return {
      send: function (evt) { if (ch) { try { ch.postMessage(evt); } catch (e) { /* 무시 */ } } },
      leave: function () { if (ch) { ch.close(); } }
    };
  }

  function liveTransport(dbUrl, key, onEvt, onStatus) {
    var base = dbUrl.replace(/\/+$/, '') + '/spaces/' + encodeURIComponent(key);
    var ready = false;
    function parse(ev) { try { return JSON.parse(ev.data); } catch (e) { return null; } }
    function people(ev) {
      var d = parse(ev);
      if (!d) { return; }
      var parts = String(d.path || '/').split('/').filter(Boolean);
      if (!parts.length) {
        Object.keys(d.data || {}).forEach(function (id) { onEvt({ k: 'p', id: id, s: d.data[id], first: ev.type === 'put' }); });
      } else if (parts.length === 1) {
        onEvt(d.data ? { k: 'p', id: parts[0], s: d.data } : { k: 'bye', id: parts[0] });
      }
    }
    function talk(ev) {
      var d = parse(ev);
      if (!d) { return; }
      var parts = String(d.path || '/').split('/').filter(Boolean);
      if (!parts.length) { ready = true; return; }
      if (ready && parts.length === 1 && d.data) { onEvt(d.data); }
    }
    var esP = new EventSource(base + '/p.json');
    var esM = new EventSource(base + '/m.json?orderBy=%22%24key%22&limitToLast=1');
    esP.addEventListener('put', people);
    esP.addEventListener('patch', people);
    esM.addEventListener('put', talk);
    esP.onopen = function () { onStatus('live'); };
    esP.onerror = function () { onStatus('retry'); };
    esM.onerror = function () { ready = false; };
    function call(method, path, body, keep) {
      var opt = { method: method, keepalive: !!keep };
      if (body !== undefined) { opt.body = JSON.stringify(body); }
      return fetch(base + path, opt).then(function (r) { if (!r.ok) { onStatus('retry'); } }).catch(function () { onStatus('retry'); });
    }
    return {
      send: function (evt) {
        if (evt.k === 'p') { call('PUT', '/p/' + encodeURIComponent(evt.id) + '.json', evt.s); }
        else if (evt.k === 'bye') { call('DELETE', '/p/' + encodeURIComponent(evt.id) + '.json', undefined, true); }
        else if (evt.k !== 'hello') { call('POST', '/m.json', evt); }
      },
      leave: function () { esP.close(); esM.close(); }
    };
  }

  function okDbUrl(u) {
    return /^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)\/?$/i.test(String(u || '')) ||
      /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/i.test(String(u || ''));
  }

  /* ---------------- 화면 ---------------- */
  var CSS = '' +
    '#space2d{position:fixed;inset:0;z-index:9000;background:#0d2b24;color:#f6f1e3;display:grid;grid-template-rows:auto auto 1fr;font-family:inherit}' +
    '#space2d .sp-head{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(201,168,106,.35)}' +
    '#space2d .sp-title{font-size:17px;font-weight:800;margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#space2d .sp-stat{font-size:13px;color:#d9c9a3;white-space:nowrap}' +
    '#space2d .sp-sp{flex:1}' +
    '#space2d button{font:inherit;cursor:pointer}' +
    '#space2d .sp-btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid rgba(201,168,106,.6);background:transparent;color:#f6f1e3;font-weight:700}' +
    '#space2d .sp-btn.gold{background:#c9a86a;color:#12241f;border-color:#c9a86a}' +
    '#space2d .sp-btn:focus-visible,#space2d .sp-chip:focus-visible,#space2d input:focus-visible,#space2d canvas:focus-visible{outline:3px solid #f1d9a0;outline-offset:2px}' +
    '#space2d .sp-zones{display:flex;gap:8px;padding:8px 14px;overflow-x:auto;border-bottom:1px solid rgba(255,255,255,.08)}' +
    '#space2d .sp-chip{flex:none;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:#f6f1e3;font-size:14px}' +
    '#space2d .sp-chip.here{background:#c9a86a;color:#12241f;border-color:#c9a86a;font-weight:800}' +
    '#space2d .sp-body{display:grid;grid-template-columns:1fr 320px;min-height:0}' +
    '#space2d .sp-stage{position:relative;min-width:0;min-height:0;background:#dfe7df}' +
    '#space2d canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}' +
    '#space2d .sp-side{display:flex;flex-direction:column;min-height:0;border-left:1px solid rgba(201,168,106,.35);background:#12352c}' +
    '#space2d .sp-host{display:flex;gap:8px;padding:10px;border-bottom:1px solid rgba(255,255,255,.08)}' +
    '#space2d .sp-host .sp-btn{flex:1;padding:0 8px;font-size:14px}' +
    '#space2d .sp-where{padding:10px 12px 0;font-size:13px;color:#d9c9a3}' +
    '#space2d .sp-log{flex:1;overflow-y:auto;padding:8px 12px;font-size:15px;line-height:1.5;min-height:0}' +
    '#space2d .sp-log p{margin:0 0 6px;overflow-wrap:anywhere}' +
    '#space2d .sp-log .sys{color:#d9c9a3;font-size:13px}' +
    '#space2d .sp-log .all b{color:#f1d9a0}' +
    '#space2d .sp-form{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(255,255,255,.08);flex-wrap:wrap}' +
    '#space2d .sp-form input[type=text]{flex:1;min-width:0;min-height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:#0d2b24;color:#f6f1e3;padding:0 12px;font:inherit}' +
    '#space2d .sp-form label{flex-basis:100%;font-size:13px;color:#d9c9a3;display:flex;align-items:center;gap:6px}' +
    '@media (max-width:820px){#space2d .sp-body{grid-template-columns:1fr;grid-template-rows:1fr 42%}#space2d .sp-side{border-left:0;border-top:1px solid rgba(201,168,106,.35)}#space2d .sp-stat{display:none}}';

  function open(opts) {
    if (cur) { close(); }
    opts = opts || {};
    var key = cut(opts.key || 'demo', 80);
    var meIn = opts.me || {};
    var host = !!meIn.host;
    var zones = buildZones(opts.groups);
    var myZoneId = meIn.groupId ? 'g:' + meIn.groupId : '';
    var myId = 'u' + rid();
    var players = {};
    var seenMsg = {};
    var keys = {};
    var lastFocus = document.activeElement;

    if (!document.getElementById('space2d-css')) {
      var st = el('style'); st.id = 'space2d-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var root = el('div'); root.id = 'space2d';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '메타버스 강의장');
    var head = el('div', 'sp-head');
    var title = el('h2', 'sp-title', cut(opts.title || '메타버스 강의장', 60));
    var stat = el('span', 'sp-stat', '연결 중');
    var exit = el('button', 'sp-btn', '나가기'); exit.type = 'button';
    head.appendChild(title); head.appendChild(el('span', 'sp-sp')); head.appendChild(stat); head.appendChild(exit);
    var zoneBar = el('div', 'sp-zones'); zoneBar.setAttribute('aria-label', '구역으로 이동');
    var body = el('div', 'sp-body');
    var stage = el('div', 'sp-stage');
    var canvas = el('canvas'); canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '강의장 지도. 눌러서 이동하거나 방향키로 움직입니다.');
    stage.appendChild(canvas);
    var side = el('div', 'sp-side');
    var hostBar = el('div', 'sp-host');
    var gatherBtn = el('button', 'sp-btn gold', '전체 소집'); gatherBtn.type = 'button';
    var groupBtn = el('button', 'sp-btn', '조별 방으로'); groupBtn.type = 'button';
    hostBar.appendChild(gatherBtn); hostBar.appendChild(groupBtn);
    var where = el('div', 'sp-where'); where.setAttribute('aria-live', 'polite');
    var log = el('div', 'sp-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-label', '대화');
    var form = el('form', 'sp-form');
    var input = el('input'); input.type = 'text'; input.maxLength = 200; input.placeholder = '같은 구역 사람에게 말하기';
    input.setAttribute('aria-label', '보낼 말');
    var sendBtn = el('button', 'sp-btn gold', '보내기'); sendBtn.type = 'submit';
    var allBox = null;
    form.appendChild(input); form.appendChild(sendBtn);
    if (host) {
      var lab = el('label'); allBox = el('input'); allBox.type = 'checkbox';
      lab.appendChild(allBox); lab.appendChild(document.createTextNode('모든 구역에 공지로 보내기'));
      form.appendChild(lab);
      side.appendChild(hostBar);
    }
    side.appendChild(where); side.appendChild(log); side.appendChild(form);
    body.appendChild(stage); body.appendChild(side);
    root.appendChild(head); root.appendChild(zoneBar); root.appendChild(body);
    document.body.appendChild(root);

    var start = spotIn(zones[0]);
    var me = players[myId] = {
      x: start.x, y: start.y, tx: start.x, ty: start.y,
      n: cut(meIn.name || '참가자', 20), c: /^#[0-9a-f]{6}$/i.test(meIn.color || '') ? meIn.color : '#28b5ad',
      h: host ? 1 : 0, g: myZoneId, seen: Date.now()
    };

    function zoneAt(x, y) {
      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) { return z; }
      }
      return null;
    }
    function zoneById(id) { return zones.filter(function (z) { return z.id === id; })[0] || null; }
    function zoneName(z) { return z ? z.name : '복도'; }
    function say(text, cls) {
      var p = el('p', cls || '', text);
      log.appendChild(p);
      while (log.childNodes.length > 200) { log.removeChild(log.firstChild); }
      log.scrollTop = log.scrollHeight;
      return p;
    }
    function sayChat(m, all) {
      var p = el('p', all ? 'all' : '');
      var b = el('b', '', (all ? '[공지] ' : '') + cut(m.n, 20) + ' ');
      p.appendChild(b); p.appendChild(document.createTextNode(cut(m.x, 200)));
      log.appendChild(p); log.scrollTop = log.scrollHeight;
    }
    function goTo(z) { var s = spotIn(z); me.tx = s.x; me.ty = s.y; dirty = true; }

    /* 구역 버튼 */
    var chips = {};
    zones.forEach(function (z) {
      var b = el('button', 'sp-chip'); b.type = 'button';
      b.addEventListener('click', function () { goTo(z); canvas.focus(); });
      chips[z.id] = b; zoneBar.appendChild(b);
    });
    var hereId = null;
    function refreshChips() {
      var count = {};
      Object.keys(players).forEach(function (id) { var z = zoneAt(players[id].x, players[id].y); if (z) { count[z.id] = (count[z.id] || 0) + 1; } });
      var mine = zoneAt(me.x, me.y);
      zones.forEach(function (z) {
        var label = z.name + (z.id === myZoneId ? ' (내 조)' : '') + ' ' + (count[z.id] || 0) + '명';
        if (chips[z.id].textContent !== label) { chips[z.id].textContent = label; }
        chips[z.id].classList.toggle('here', !!mine && mine.id === z.id);
      });
      var id = mine ? mine.id : 'out';
      if (id !== hereId) {
        hereId = id;
        where.textContent = '지금 위치: ' + zoneName(mine);
        input.placeholder = (mine ? mine.name : '복도') + '에 있는 사람에게 말하기';
      }
      stat.textContent = statusText + ' · ' + Object.keys(players).length + '명';
    }

    /* 연결 */
    var statusText = '연결 중';
    function onStatus(s) {
      statusText = s === 'live' ? '실시간 연결됨' : s === 'local' ? '이 PC의 창끼리만 연결' : '다시 연결하는 중';
    }
    function onEvt(evt) {
      if (!evt || typeof evt !== 'object') { return; }
      if (evt.k === 'hello') { beat(); return; }
      if (evt.k === 'bye') { if (evt.id !== myId) { delete players[evt.id]; } return; }
      if (evt.k === 'p') {
        var s = evt.s || {};
        if (evt.id === myId || typeof s.x !== 'number' || typeof s.y !== 'number') { return; }
        if (evt.first && Date.now() - Number(s.t || 0) > 30000) { return; }
        var p = players[evt.id];
        var tx = clamp(Number(s.tx) || s.x, R, W - R), ty = clamp(Number(s.ty) || s.y, R, H - R);
        if (!p) {
          p = players[evt.id] = { x: clamp(s.x, R, W - R), y: clamp(s.y, R, H - R) };
        }
        p.tx = tx; p.ty = ty; p.n = cut(s.n || '참가자', 20);
        p.c = /^#[0-9a-f]{6}$/i.test(s.c || '') ? s.c : '#5b6b74';
        p.h = s.h ? 1 : 0; p.seen = Date.now();
        return;
      }
      if (!evt.i || seenMsg[evt.i]) { return; }
      seenMsg[evt.i] = 1;
      var from = evt.f === myId ? me : players[evt.f];
      if (evt.k === 'm') {
        var mine = zoneAt(me.x, me.y);
        var all = evt.a && from && from.h;
        if (!all && (mine ? mine.id : 'out') !== evt.z) { return; }
        sayChat({ n: from ? from.n : evt.n, x: evt.x }, all);
        if (from) { from.bubble = cut(evt.x, 26) + (String(evt.x).length > 26 ? '…' : ''); from.bubbleUntil = Date.now() + 5000; }
      } else if (evt.k === 'c' && from && from.h) {
        if (evt.c === 'gather') {
          say('강사님이 모두를 강의장으로 불렀습니다.', 'sys');
          goTo(zones[0]);
        } else if (evt.c === 'groups') {
          var z = zoneById(myZoneId);
          if (z && !host) { say('조별 활동 시간입니다. ' + z.name + '으로 이동합니다.', 'sys'); goTo(z); }
          else { say('조별 활동 시간입니다.' + (host ? '' : ' 아래 구역 버튼에서 방을 골라 주세요.'), 'sys'); }
        }
      }
    }
    var tr = okDbUrl(opts.dbUrl) ? liveTransport(opts.dbUrl, key, onEvt, onStatus) : localTransport(key, onEvt, onStatus);
    function post(evt) { evt.i = rid(); evt.f = myId; evt.n = me.n; tr.send(evt); onEvt(evt); }
    tr.send({ k: 'hello' });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = input.value.trim();
      if (!text) { return; }
      var mine = zoneAt(me.x, me.y);
      post({ k: 'm', x: cut(text, 200), z: mine ? mine.id : 'out', a: allBox && allBox.checked ? 1 : 0 });
      input.value = '';
    });
    gatherBtn.addEventListener('click', function () { post({ k: 'c', c: 'gather' }); });
    groupBtn.addEventListener('click', function () { post({ k: 'c', c: 'groups' }); });
    exit.addEventListener('click', function () { close(); });

    /* 입력 */
    var view = { s: 1, ox: 0, oy: 0, cw: 0, ch: 0 };
    canvas.addEventListener('pointerdown', function (ev) {
      var r = canvas.getBoundingClientRect();
      me.tx = clamp((ev.clientX - r.left - view.ox) / view.s, R, W - R);
      me.ty = clamp((ev.clientY - r.top - view.oy) / view.s, R, H - R);
      dirty = true;
    });
    var MOVE = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
    function typing(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'); }
    function onKeyDown(ev) {
      if (ev.key === 'Escape') { close(); return; }
      if (typing(ev.target)) { return; }
      var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (MOVE[k]) { keys[k] = 1; ev.preventDefault(); }
    }
    function onKeyUp(ev) { var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key; delete keys[k]; }
    function onBlur() { keys = {}; }
    function onHide() { tr.send({ k: 'bye', id: myId }); }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onHide);

    /* 그리기 */
    var ctx = canvas.getContext('2d');
    function fit() {
      var r = stage.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.cw = Math.max(1, r.width); view.ch = Math.max(1, r.height);
      canvas.width = Math.round(view.cw * dpr); canvas.height = Math.round(view.ch * dpr);
      view.dpr = dpr;
      view.s = Math.max(Math.min(view.cw / W, view.ch / H), 0.62);
    }
    function rr(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    function drawZone(z) {
      var mineRoom = z.id === myZoneId;
      rr(z.x, z.y, z.w, z.h, 18);
      ctx.fillStyle = z.kind === 'hall' ? '#f7f3e8' : z.kind === 'lounge' ? '#e6efe2' : '#f1ede2';
      ctx.fill();
      ctx.lineWidth = mineRoom ? 5 : 2; ctx.strokeStyle = mineRoom ? '#c9a86a' : '#9fb3a6'; ctx.stroke();
      ctx.fillStyle = '#12352c'; ctx.font = '800 22px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(z.name + (mineRoom ? ' · 내 조' : ''), z.x + 18, z.y + 14);
      if (z.kind === 'hall') {
        rr(z.x + z.w / 2 - 220, z.y + 56, 440, 54, 10); ctx.fillStyle = '#12352c'; ctx.fill();
        ctx.fillStyle = '#f1d9a0'; ctx.font = '700 18px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('강단', z.x + z.w / 2, z.y + 83);
        ctx.fillStyle = '#d9d2bf';
        for (var r = 0; r < 4; r++) { for (var c = 0; c < 8; c++) { rr(z.x + 110 + c * 108, z.y + 190 + r * 88, 72, 22, 6); ctx.fill(); } }
      } else {
        ctx.fillStyle = z.kind === 'lounge' ? '#cfdcc9' : '#ded6c2';
        ctx.beginPath(); ctx.arc(z.x + z.w / 2, z.y + z.h / 2 + 14, Math.min(z.w, z.h) * 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    function drawPlayer(p, isMe) {
      ctx.beginPath(); ctx.ellipse(p.x, p.y + R - 2, R * 0.8, 6, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fillStyle = p.c; ctx.fill();
      ctx.lineWidth = p.h ? 5 : 3; ctx.strokeStyle = p.h ? '#c9a86a' : (isMe ? '#12352c' : '#ffffff'); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 18px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.n.slice(0, 1), p.x, p.y + 1);
      var label = (p.h ? '강사 ' : '') + p.n + (isMe ? ' (나)' : '');
      ctx.font = '700 15px ' + FONT;
      var tw = ctx.measureText(label).width + 14;
      rr(p.x - tw / 2, p.y + R + 6, tw, 22, 11); ctx.fillStyle = 'rgba(18,53,44,.86)'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(label, p.x, p.y + R + 18);
      if (p.bubble && p.bubbleUntil > Date.now()) {
        ctx.font = '600 16px ' + FONT;
        var bw = ctx.measureText(p.bubble).width + 22;
        rr(p.x - bw / 2, p.y - R - 42, bw, 32, 12); ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#12352c'; ctx.stroke();
        ctx.fillStyle = '#12241f'; ctx.fillText(p.bubble, p.x, p.y - R - 25);
      }
    }
    var FONT = (window.getComputedStyle(document.body).fontFamily || 'sans-serif');
    function step(p, dt) {
      var dx = p.tx - p.x, dy = p.ty - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) { return; }
      var m = Math.min(d, SPEED * dt);
      p.x += dx / d * m; p.y += dy / d * m;
    }

    var dirty = true, lastSend = 0, lastT = performance.now(), lastChips = 0, raf = 0, alive = true;
    function frame(t) {
      if (!alive) { return; }
      var dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
      var vx = 0, vy = 0;
      Object.keys(keys).forEach(function (k) { vx += MOVE[k][0]; vy += MOVE[k][1]; });
      if (vx || vy) {
        var l = Math.sqrt(vx * vx + vy * vy);
        me.x = clamp(me.x + vx / l * SPEED * dt, R, W - R); me.y = clamp(me.y + vy / l * SPEED * dt, R, H - R);
        me.tx = me.x; me.ty = me.y; dirty = true;
      }
      var now = Date.now();
      Object.keys(players).forEach(function (id) {
        var p = players[id];
        if (id !== myId && now - p.seen > 75000) { delete players[id]; return; }
        if (id !== myId || !(vx || vy)) { step(p, dt); }
      });
      if ((dirty && now - lastSend > 150) || now - lastSend > 5000) { beat(); }
      if (now - lastChips > 400) { lastChips = now; refreshChips(); }

      var s = view.s, dpr = view.dpr || 1;
      view.ox = W * s <= view.cw ? (view.cw - W * s) / 2 : -clamp(me.x * s - view.cw / 2, 0, W * s - view.cw);
      view.oy = H * s <= view.ch ? (view.ch - H * s) / 2 : -clamp(me.y * s - view.ch / 2, 0, H * s - view.ch);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#dfe7df'; ctx.fillRect(0, 0, view.cw, view.ch);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.ox, dpr * view.oy);
      rr(0, 0, W, H, 24); ctx.fillStyle = '#cfdacf'; ctx.fill();
      zones.forEach(drawZone);
      Object.keys(players).sort(function (a, b) { return players[a].y - players[b].y; }).forEach(function (id) { drawPlayer(players[id], id === myId); });
      raf = requestAnimationFrame(frame);
    }
    function beat() {
      dirty = false; lastSend = Date.now();
      tr.send({ k: 'p', id: myId, s: { x: Math.round(me.x), y: Math.round(me.y), tx: Math.round(me.tx), ty: Math.round(me.ty), n: me.n, c: me.c, h: me.h, t: lastSend } });
    }
    /* 창이 가려져 화면이 멈춰도 접속 표시는 이어 갑니다. */
    var pulse = setInterval(function () { if (Date.now() - lastSend > 4500) { beat(); } }, 5000);
    window.addEventListener('resize', fit);
    fit();
    beat();
    raf = requestAnimationFrame(frame);

    say('강의장에 들어왔습니다. 지도를 누르거나 방향키로 움직이세요.', 'sys');
    say('말은 같은 구역에 있는 사람에게만 보입니다.', 'sys');
    if (statusText.indexOf('이 PC') === 0) { say('실시간 주소가 연결되지 않아 이 PC에서 연 창끼리만 보입니다.', 'sys'); }
    canvas.focus();

    cur = {
      players: players, me: me, myId: myId, zones: zones, post: post,
      stop: function () {
        alive = false; cancelAnimationFrame(raf); clearInterval(pulse);
        tr.send({ k: 'bye', id: myId }); tr.leave();
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('pagehide', onHide);
        window.removeEventListener('resize', fit);
        if (root.parentNode) { root.parentNode.removeChild(root); }
        if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* 무시 */ } }
        if (typeof opts.onClose === 'function') { opts.onClose(); }
      }
    };
    return cur;
  }

  function close() {
    if (!cur) { return; }
    var c = cur; cur = null; c.stop();
  }

  window.PortalSpace = { open: open, close: close, current: function () { return cur; } };
})();
