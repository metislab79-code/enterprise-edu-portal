/* =========================================================================
 * voice-meeting.js — 음성 브리핑 · 음성 메모 · 회의 도우미
 * -------------------------------------------------------------------------
 * · Web Speech API(speechSynthesis / SpeechRecognition)가 있으면 실제로 동작합니다.
 * · 미지원 · 헤드리스 · 권한 거부 환경에서도 콘솔 에러 없이
 *   "텍스트 안내 + 시뮬레이션"으로 대체 동작합니다.
 * · 외부 요청 없음(오프라인 동작).
 * ========================================================================= */
(function (global) {
  'use strict';

  var Voice = {
    ready: false,
    speaking: false,
    listening: false,
    log: [],
    onLog: null,
    onStatus: null,
    getScript: null,
    _safetyTimer: null,
    _memoTimer: null,
    _recognition: null,
    _utterance: null
  };

  var MAX_LOG = 40;

  /* ---------- 지원 여부 확인 ---------- */
  function ttsSupported() {
    try {
      return !!(global.speechSynthesis && typeof global.SpeechSynthesisUtterance === 'function');
    } catch (e) { return false; }
  }

  function asrSupported() {
    try {
      return !!(global.SpeechRecognition || global.webkitSpeechRecognition);
    } catch (e) { return false; }
  }

  /* 실제 음성 목록이 있는지 (헤드리스에서는 비어 있는 경우가 많습니다) */
  function hasVoices() {
    try {
      if (!ttsSupported()) { return false; }
      var v = global.speechSynthesis.getVoices();
      return !!(v && v.length);
    } catch (e) { return false; }
  }

  /* ---------- 기록 ---------- */
  function addLog(who, text, kind) {
    var item = { who: who, text: text, kind: kind || 'sys', at: new Date().toISOString() };
    Voice.log.push(item);
    if (Voice.log.length > MAX_LOG) { Voice.log.shift(); }
    if (typeof Voice.onLog === 'function') {
      try { Voice.onLog(item, Voice.log.slice()); } catch (e) { /* 화면 갱신 실패는 무시 */ }
    }
    return item;
  }

  function setStatus(text, on) {
    if (typeof Voice.onStatus === 'function') {
      try { Voice.onStatus(text, !!on); } catch (e) { /* 무시 */ }
    }
  }

  /* ---------- 음성 합성 ---------- */
  function speak(text) {
    var body = String(text || '').trim();
    if (!body) { return false; }

    addLog('브리핑', body, 'sys');

    if (!ttsSupported()) {
      setStatus('음성 합성 미지원 — 화면 텍스트로 안내합니다', false);
      addLog('안내', '이 브라우저에서는 음성 합성을 지원하지 않아 글로만 표시했습니다. (기록은 정상 저장)', 'sys');
      return false;
    }

    try {
      global.speechSynthesis.cancel();
    } catch (e) { /* 무시 */ }

    var utter = new global.SpeechSynthesisUtterance(body);
    utter.lang = 'ko-KR';
    utter.rate = 1.02;
    utter.pitch = 1.0;
    Voice._utterance = utter;

    Voice.speaking = true;
    setStatus('브리핑 재생 중', true);

    utter.onend = function () {
      Voice.speaking = false;
      if (Voice._safetyTimer) { clearTimeout(Voice._safetyTimer); Voice._safetyTimer = null; }
      setStatus('브리핑 재생 완료', false);
    };
    utter.onerror = function () {
      /* 음성 엔진이 없거나 사용자가 차단한 경우 — 오류를 띄우지 않고 안내로 전환 */
      Voice.speaking = false;
      if (Voice._safetyTimer) { clearTimeout(Voice._safetyTimer); Voice._safetyTimer = null; }
      setStatus('음성 재생 불가 — 화면 텍스트로 안내합니다', false);
    };

    try {
      global.speechSynthesis.speak(utter);
    } catch (e) {
      Voice.speaking = false;
      setStatus('음성 재생 불가 — 화면 텍스트로 안내합니다', false);
      return false;
    }

    /* 음성 엔진이 이벤트를 주지 않는 환경을 위한 안전 장치 */
    if (!hasVoices()) {
      setStatus('음성 엔진 대기 중 — 동시에 화면 텍스트로도 표시합니다', true);
      Voice._safetyTimer = setTimeout(function () {
        Voice.speaking = false;
        Voice._safetyTimer = null;
        setStatus('음성 엔진 없음 — 화면 텍스트로 안내했습니다', false);
      }, 1200);
    }
    return true;
  }

  function stop() {
    try {
      if (ttsSupported()) { global.speechSynthesis.cancel(); }
    } catch (e) { /* 무시 */ }
    if (Voice._safetyTimer) { clearTimeout(Voice._safetyTimer); Voice._safetyTimer = null; }
    if (Voice.speaking) { addLog('안내', '브리핑을 중지했습니다.', 'sys'); }
    Voice.speaking = false;
    setStatus('대기 중', false);
  }

  var EXAMPLE_MEMO = '김주현 강사 영수증 2건 확인 완료, 박서연 강사는 매출전표 보완 요청 필요.';

  function clearMemoTimer() {
    if (Voice._memoTimer) { clearTimeout(Voice._memoTimer); Voice._memoTimer = null; }
  }

  /* 음성 인식이 결과를 주지 않는 환경(헤드리스 등)을 위한 대체 기록 */
  function fallbackMemo(reasonText) {
    clearMemoTimer();
    Voice.listening = false;
    if (Voice._recognition) {
      try { Voice._recognition.stop(); } catch (e) { /* 무시 */ }
    }
    if (reasonText) { addLog('안내', reasonText, 'sys'); }
    addLog('음성 메모', EXAMPLE_MEMO, 'me');
    assist(EXAMPLE_MEMO);
    setStatus('음성 인식 결과 없음 — 시뮬레이션 메모로 기록했습니다', false);
  }

  /* ---------- 음성 메모 (음성 인식) ---------- */
  function startMemo() {
    if (Voice.listening) { return false; }

    if (!asrSupported()) {
      /* 미지원 환경: 시뮬레이션 모드로 안내 */
      setStatus('음성 인식 미지원 — 시뮬레이션으로 기록합니다', false);
      addLog('안내', '이 브라우저에서는 음성 인식을 지원하지 않습니다. 아래 예시 문장을 메모로 기록했습니다.', 'sys');
      addLog('음성 메모', EXAMPLE_MEMO, 'me');
      assist(EXAMPLE_MEMO);
      return false;
    }

    var Ctor = global.SpeechRecognition || global.webkitSpeechRecognition;
    var rec;
    try {
      rec = new Ctor();
    } catch (e) {
      setStatus('음성 인식을 시작할 수 없습니다', false);
      return false;
    }

    rec.lang = 'ko-KR';
    rec.continuous = false;
    rec.interimResults = false;
    Voice._recognition = rec;
    Voice.listening = true;
    setStatus('음성 인식 중 — 말씀해 주세요', true);

    rec.onresult = function (event) {
      clearMemoTimer();
      var text = '';
      try {
        for (var i = event.resultIndex; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
      } catch (e) { /* 무시 */ }
      if (text) {
        addLog('음성 메모', text, 'me');
        assist(text);
      }
    };
    rec.onerror = function (ev) {
      clearMemoTimer();
      Voice.listening = false;
      var code = ev && ev.error ? ev.error : 'unknown';
      if (code === 'no-speech') {
        setStatus('음성이 감지되지 않았습니다', false);
        fallbackMemo('음성이 감지되지 않아 예시 메모로 대체했습니다.');
      } else if (code === 'not-allowed' || code === 'service-not-allowed') {
        fallbackMemo('마이크 권한이 거부되어 예시 메모로 기록했습니다.');
      } else {
        fallbackMemo('음성 인식을 사용할 수 없어 예시 메모로 기록했습니다. (' + code + ')');
      }
    };
    rec.onend = function () {
      clearMemoTimer();
      Voice.listening = false;
      setStatus('음성 메모 종료', false);
    };

    try {
      rec.start();
    } catch (e) {
      fallbackMemo('음성 인식을 시작할 수 없어 예시 메모로 기록했습니다.');
      return false;
    }

    /* 결과가 오지 않는 환경 대비 안전 장치 (5초) */
    clearMemoTimer();
    Voice._memoTimer = setTimeout(function () {
      if (Voice.listening) {
        fallbackMemo('음성 인식 결과가 없어 예시 메모로 대체했습니다.');
      }
    }, 5000);
    return true;
  }

  function stopMemo() {
    clearMemoTimer();
    if (Voice._recognition) {
      try { Voice._recognition.stop(); } catch (e) { /* 무시 */ }
    }
    Voice.listening = false;
    setStatus('대기 중', false);
  }

  /* ---------- 회의 도우미: 메모에서 할 일 뽑기 ---------- */
  function assist(text) {
    var t = String(text || '');
    var notes = [];
    if (/영수증|전표|증빙/.test(t)) { notes.push('영수증 · 증빙 확인 항목이 있습니다.'); }
    if (/입금|정산|강사료/.test(t)) { notes.push('입금 · 정산 확인이 필요합니다.'); }
    if (/보완|누락|재첨부/.test(t)) { notes.push('보완 요청 대상 강사를 확인하세요.'); }
    if (/주강사|배정/.test(t)) { notes.push('강사 배정 상태를 확인하세요.'); }
    var nums = t.match(/\d+\s*(건|명|개|원)/g);
    if (nums && nums.length) { notes.push('언급된 수치: ' + nums.join(', ')); }
    if (!notes.length) { notes.push('기록해 두었습니다. 필요하면 교육 상세에서 연결하세요.'); }
    addLog('회의 도우미', notes.join(' '), 'sys');
    return notes;
  }

  /* ---------- 브리핑 문장 만들기 (기본 제공) ---------- */
  function buildDefaultScript(summary) {
    var s = summary || {};
    var lines = [];
    lines.push('기업교육 업무 브리핑입니다.');
    if (typeof s.courseCount === 'number') { lines.push('이번 주 교육은 ' + s.courseCount + '건입니다.'); }
    if (typeof s.receiptDone === 'number' && typeof s.receiptTotal === 'number') {
      lines.push('영수증 제출은 ' + s.receiptDone + '명 중 ' + s.receiptTotal + '명 완료되었습니다.');
    }
    if (s.leadWarnings && s.leadWarnings.length) {
      lines.push('주강사가 배정되지 않은 교육이 ' + s.leadWarnings.length + '건 있어 동기화가 차단됩니다.');
    }
    if (s.conflicts && s.conflicts.length) {
      lines.push('강사 일정이 겹치는 교육이 ' + s.conflicts.length + '건 있습니다.');
    }
    if (s.needFix && s.needFix.length) {
      lines.push('보완 요청 상태인 강사는 ' + s.needFix.join(', ') + '입니다.');
    }
    lines.push('자세한 내용은 교육 목록과 강사 영수증 화면에서 확인하실 수 있습니다.');
    return lines.join(' ');
  }

  /* ---------- 공개 API ---------- */
  Voice.init = function (options) {
    options = options || {};
    Voice.onLog = options.onLog || null;
    Voice.onStatus = options.onStatus || null;
    Voice.getScript = options.getScript || null;
    Voice.ready = true;
    if (ttsSupported()) {
      /* 음성 목록이 늦게 로드되는 브라우저 대응 */
      try {
        global.speechSynthesis.onvoiceschanged = function () { /* 목록 갱신만 반영 */ };
      } catch (e) { /* 무시 */ }
    }
    return Voice;
  };

  Voice.support = function () {
    return {
      tts: ttsSupported(),
      asr: asrSupported(),
      voices: hasVoices(),
      label: ttsSupported()
        ? (hasVoices() ? '음성 합성 사용 가능' : '음성 합성 지원(음성 목록 없음)')
        : '음성 합성 미지원'
    };
  };

  Voice.speak = speak;
  Voice.stop = stop;
  Voice.startMemo = startMemo;
  Voice.stopMemo = stopMemo;
  Voice.assist = assist;
  Voice.buildDefaultScript = buildDefaultScript;
  Voice.addLog = addLog;
  Voice.clearLog = function () {
    Voice.log = [];
    if (typeof Voice.onLog === 'function') { try { Voice.onLog(null, []); } catch (e) { /* 무시 */ } }
  };

  global.PortalVoice = Voice;
})(window);
