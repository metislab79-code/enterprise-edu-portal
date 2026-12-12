/* =========================================================================
 * config.js — 프론트엔드 공개 설정
 * -------------------------------------------------------------------------
 * 이 파일에는 화면 표시에 필요한 공개 설정만 둡니다.
 * API Key, 시트 비공개 키, 관리자 토큰 같은 비밀값은 절대 넣지 않습니다.
 * (비밀값은 Apps Script의 스크립트 속성(Script Properties)에만 보관합니다.)
 * ========================================================================= */
window.PORTAL_CONFIG = {
  앱이름: '기업교육 업무 포털',
  버전: '1.0.0',

  /* 데이터 소스 모드
   * 'auto'       : endpoint가 비어 있으면 데모, 값이 있으면 구글 시트에 저장 (연결 실패 시 저장 불가를 알림)
   * 'demo'       : 항상 데모 데이터 (오프라인 시연용)
   * 'appsScript' : Apps Script 웹 앱만 사용 */
  데이터소스: 'auto',

  /* Apps Script 웹 앱 배포 URL (doGet/doPost JSON API)
   * 예: 'https://script.google.com/macros/s/XXXX/exec'
   * 비밀키가 아닌 공개 엔드포인트이므로 이곳에 둘 수 있습니다.
   * 비워 두면 데모 데이터 모드로 동작합니다. */
  endpoint: 'https://script.google.com/macros/s/AKfycbyyXc64aoq5d0IgCre5PduepNEhQ6Dz3ub98c5kdPBuF4fOF6Rw-c-m0ZLR2eD4D3wx/exec',

  /* 메타버스 강의장 실시간 주소 (Firebase Realtime Database 주소)
   * 예: 'https://내프로젝트-default-rtdb.firebaseio.com'
   * 비워 두면 같은 PC에서 연 창끼리만 서로 보입니다. */
  실시간주소: '',

  /* 관리자 구글 로그인 클라이언트 ID (공개 값입니다. 비밀번호가 아닙니다)
   * Google Cloud 콘솔 → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션)
   * 서버 코드(Code.gs)의 GOOGLE_CLIENT_ID 와 같은 값이어야 합니다. */
  구글클라이언트ID: '33954759007-enmh8lo1a339d344n97vjphnhn0fd6f4.apps.googleusercontent.com',

  /* 요청 제한 시간(ms)  */
  요청제한시간: 20000,

  /* 데모 모드에서 로컬 변경 사항을 저장하는 localStorage 키 */
  저장키: 'edu-portal-demo-v1',

  /* 주강사 최소 인원 검증 규칙 (0명이면 동기화 차단) */
  주강사최소인원: 1,

  /* 정산 제출 기한(강의 종료일로부터 며칠 이내) — '전원 제출' 판정에 사용 */
  정산제출기한일수: 7,

  /* 메타버스 과정 방 입장 코드 자릿수 (4~6) */
  입장코드자릿수: 4,

  /* 주간 점검 기준 요일 (0=일요일, 1=월요일) */
  주간점검요일: 1,

  /* 동기화 가능 시간대 표시용 (참고 정보) */
  동기화가능시간: '평일 07:00 ~ 22:00'
};
