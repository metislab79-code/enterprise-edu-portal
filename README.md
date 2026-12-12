# 메티스경영연구소 · Metis Lab — 기업교육 운영 포털

메티스경영연구소(대표 · 경영학박사 이화자)의 **기업교육 운영 포털**입니다.
교육 목록 · 강사 배정 · 영수증 제출 · 입금 확인 · 메타버스 강의장을 한 화면에서 관리하는
정적 웹 포털이며, 첫 페이지는 연구소 공식 홈페이지입니다. 빌드 도구 없이 `index.html`을 브라우저로 열면 바로 동작하며,
데이터 소스를 연결하지 않아도 **데모 데이터**로 화면이 비지 않습니다.

- 순수 HTML/CSS/JavaScript (프레임워크·번들러·외부 CDN 없음)
- `file://`로 열어도 CORS·모듈 로딩 오류 없음
- 데이터 미연결 시 자동으로 **데모 데이터 모드** (상단 배지 `○ 데모 데이터`)
- 역할 4종(관리자 / 주강사 / 보조강사 / 교육담당자) 권한 분리
- 3D 공간 뷰(Canvas 2D 원근 투영) + 음성 브리핑/음성 메모
- 모바일 390px까지 가로 스크롤 없음

---

## 1. 파일 구조

```
enterprise-edu-portal/
├─ index.html                 화면 마크업 + 스타일 + 화면 애플리케이션 로직
├─ config.js                  공개 설정 (데이터 소스, 엔드포인트, 검증 규칙) — 비밀값 없음
├─ assets/
│  ├─ hall3d.js               입장 화면 3D 강의장 (Canvas 2D + 정적 SVG 대체)
│  ├─ room3d.js               메타버스 복도(차수별 방 도어) · 공용 존
│  ├─ zip.js                  무압축 ZIP 작성기(CRC32) · 데모 영수증 PNG 생성
│  └─ voice-meeting.js        음성 브리핑 · 음성 메모 · 회의 도우미
└─ README.md                  이 문서
```

> `index.html`은 `config.js` → `assets/room3d.js` → `assets/voice-meeting.js` 순서로
> **일반 `<script src="...">`** 로 불러옵니다. `type="module"`을 쓰지 않기 때문에
> `file://`에서도 모듈·CORS 오류가 나지 않습니다.

---

## 2. 파일 저장 순서

폴더를 처음부터 만든다면 아래 순서로 저장하면 중간에 화면이 깨지지 않습니다.

1. `enterprise-edu-portal/` 폴더 생성
2. `config.js` 저장
3. `assets/` 폴더 생성 후 `assets/room3d.js` 저장
4. `assets/voice-meeting.js` 저장
5. `index.html` 저장 (가장 마지막: 나머지 파일을 참조하므로)
6. `README.md` 저장

> 파일명과 경로는 **대소문자까지 그대로** 유지하세요. (`index.html`은 `assets/room3d.js`를
> 상대 경로로 찾습니다.)

---

## 3. 실행 방법

### 방법 A — 파일을 그대로 열기 (가장 간단)

1. `enterprise-edu-portal` 폴더를 내려받습니다.
2. `index.html`을 더블클릭하거나 브라우저 창에 끌어다 놓습니다. (`file:///.../index.html`)
3. 상단에 `○ 데모 데이터` 배지와 함께 `A사 리더십 과정`이 보이면 정상입니다.

### 방법 B — 로컬 서버로 열기 (권장, 선택)

```bash
cd enterprise-edu-portal
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 접속
```

두 방법 모두 결과는 같습니다. 인터넷이 없어도 화면·3D·음성 안내가 모두 동작합니다.

---

## 4. 주요 기능

### 4.1 DataStore 추상화

화면 코드는 시트나 DB를 직접 호출하지 않고 아래 API만 사용합니다.

| 메서드 | 설명 |
| --- | --- |
| `Store.list(resource)` | 표준 필드로 정규화된 배열 |
| `Store.get(resource, id)` | 단일 행 |
| `Store.upsert(resource, row)` | 추가/수정 (**쓰기 권한 필요**) |
| `Store.remove(resource, id)` | 삭제 (**쓰기 권한 필요**) |

- `resource`: `courses`, `assignments`, `receipts`, `instructors`, `clients`, `managers`
- **쓰기 허용 조건**: `provider === 'appsScript'` 이고 현재 역할이 **관리자**일 때만.
  그 외 provider/모드는 읽기 전용이며, 시도하면 오류 메시지를 반환합니다.
- **데모 모드**: 서버에 저장하지 않고 `localStorage`(키: `edu-portal-demo-v1`)에 변경분만 보관합니다.
  설정 → 데이터 연결 → `데모 변경 초기화`로 언제든 되돌릴 수 있습니다.

### 4.2 헤더 어댑터 (스네이크 케이스 · 한글 헤더 허용)

시트 헤더가 `course_id` / `courseId` / `교육ID` 어느 쪽이어도 같은 필드로 변환합니다.

| 표준 필드 | 허용 별칭(예) |
| --- | --- |
| `id` | `id`, `course_id`, `교육ID`, `과정ID` |
| `title` | `course_name`, `과정명`, `교육명` |
| `client` | `client`, `client_name`, `고객사`, `회사명` |
| `start` / `end` | `start_at`, `시작일시`, `end_at`, `종료일시` |
| `status` | `status`, `상태`, `진행상태` (`confirmed`→확정 등) |
| `visibility` | `visibility`, `공개범위` (`private`→비공개 등) |
| `instructor_name` | `강사명`, `instructor_name` |
| `receipt_status` | `영수증상태`, `제출상태` (`approved`→확인완료 등) |
| `review_note` | `보완사유`, `반려사유` |
| `pay_confirmed` / `pay_date` / `pay_by` | `입금확인`, `입금일`, `확인자` |

날짜는 `2026-12-08T09:00`, `2026-12-08 09:00`, `2026.12.08`, `12/03 18:20` 형식을 모두 인식합니다.

### 4.3 역할 · 권한

상단에서 **역할**과 **현재 사용자**를 바꾸며 권한을 확인할 수 있습니다.

| 기능 | 관리자 | 주강사 | 보조강사 | 교육담당자 |
| --- | --- | --- | --- | --- |
| 교육 열람 범위 | 전체 | 배정된 교육 | 배정된 교육 | **자사 교육만** |
| 강사배정 표 | 전체 | 전체(타 강사 영수증 잠금) | **본인 행만** | 자사 전체 |
| 영수증 열람 | O | 본인 것만 | 본인 것만 | 자사 교육 것만 |
| 영수증 업로드 | O | 본인 것만 | 본인 것만 | **X** |
| 강사 배정·수정 | O | X | X | X |
| 입금 확인 | O | 본인 것 조회 | 본인 것 조회 | **X (비공개)** |
| 다운로드 | O | O | O | **O (다운로드 전용)** |
| 동기화 | O | X | X | X |

- 영수증 파일 열람: **관리자 · 제출 강사 본인 · 해당 고객사 교육담당자**만 가능
- 입금 정보(입금확인·입금일·확인자): **관리자 · 해당 강사 본인**만 표시, 나머지는 `🔒 비공개`
- 교육담당자 화면에는 다른 고객사 교육이 아예 나타나지 않습니다.

### 4.4 검증 규칙

- **주강사 최소 1명**: 주강사가 0명인 교육은 목록·상세에 빨간 배지를 표시하고 **동기화를 차단**합니다.
  (설정값: `config.js` → `주강사최소인원`)
- **일정 중복**: 같은 강사가 겹치는 시간에 두 교육에 배정되면 주황색 경고를 표시합니다.

### 4.5 3D 공간 뷰 (`assets/room3d.js`)

- 순수 Canvas 2D 원근 투영으로 폭 10m · 깊이 22m · 높이 3m 교육장을 그립니다.
- 이동: **W/A/S/D 또는 방향키**, 화면의 이동 패드 버튼
- 존 워프: **교육 현황판 · 강사 자료실 · 정산·영수증 존** 버튼 → 해당 존 앞으로 이동하며 HUD에 위치 표시
- 존에 다가가면 활성 표시(테두리·바닥 링)와 안내 문구가 바뀝니다.

### 4.6 음성 브리핑 (`assets/voice-meeting.js`)

- `브리핑 듣기`: 현재 데이터로 만든 브리핑 문장을 **Web Speech API**로 읽어 줍니다.
- `음성 메모`: `SpeechRecognition` 지원 시 실제 음성 인식, 미지원·무응답·권한 거부 시
  **시뮬레이션 메모**로 기록하고 콘솔 오류 없이 안내합니다.
- 인식된 메모에서 영수증·입금·보완·배정 키워드와 수치를 뽑아 **회의 도우미** 요약을 남깁니다.

### 4.7 접근성 · 반응형

- 키보드 포커스 표시, `aria-label`, `aria-live`, 역할 탭 화살표 이동
- 모달은 **ESC**로 닫히고, 닫힐 때 이전 포커스로 돌아갑니다.
- 390px 폭에서 표가 카드형으로 바뀌며 문서 가로 스크롤이 없습니다.
- 숫자는 `tabular-nums`로 정렬, 폰트는 `Pretendard` → 시스템 폰트 순서로 대체됩니다.

---

## 5. 데모 데이터

| 교육 | 고객사 | 일정 | 상태 | 공개범위 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **A사 리더십 과정** | A사 | 12/08 09:00~18:00 | 확정 | **비공개** | 기준 데이터 |
| B사 신입사원 온보딩 | B사 | 12/15 10:00~17:00 | 확정 | 공개 | **주강사 0명** (동기화 차단) |
| C사 데이터 리터러시 워크숍 | C사 | 12/08 09:00~18:00 | 확정 | 공개 | **김주현 강사 일정 중복** |
| A사 협상 스킬 워크숍 | A사 | 12/18 13:00~17:00 | 확정 | 공개 | 정상 배정 |
| C사 리더십 코칭 (초안) | C사 | 12/22 09:00~13:00 | 대기 | 비공개 | 주강사 0명 |

`A사 리더십 과정` 강사 배정 (영수증 **3/4명**):

| 강사 | 역할 | 영수증 상태 | 제출일시 | 영수증 |
| --- | --- | --- | --- | --- |
| 김주현 | 주강사 | 확인완료 | 12/03 18:20 | 2건 |
| 이도연 | 주강사 | 제출 | 12/04 09:10 | 1건 |
| 박서연 | 보조강사 | 보완요청 | 12/04 11:45 | 1건 |
| 최민수 | 보조강사 | 미제출 | – | 0건 |

박서연 보완 사유: `법인카드 매출전표 누락 — 시간 확인 필요`

---

## 6. 내 시트 · Apps Script 연결 방법

### 6.1 시트 준비

구글 스프레드시트를 만들고 아래 이름으로 탭(시트)을 만듭니다.
1행은 헤더이며, **한글 헤더도 그대로 사용할 수 있습니다.**

| 시트 이름 | 헤더 예시 |
| --- | --- |
| `courses` | `교육ID`, `과정명`, `고객사`, `시작일시`, `종료일시`, `상태`, `공개범위`, `장소`, `교육담당자`, `비고` |
| `assignments` | `배정ID`, `교육ID`, `강사ID`, `강사명`, `역할`, `영수증상태`, `제출일시`, `영수증건수`, `보완사유`, `입금확인`, `입금일`, `확인자` |
| `receipts` | `영수증ID`, `배정ID`, `교육ID`, `강사ID`, `파일명`, `금액`, `업로드일시`, `파일URL` |
| `instructors` | `강사ID`, `강사명`, `역할`, `연락처` |
| `clients` | `고객사ID`, `고객사` |
| `managers` | `담당자ID`, `담당자`, `고객사ID`, `고객사` |

추가 열(선택): `sessions` 시트에 `기관입금`(TRUE/FALSE) 한 열을 두면 「기관 입금 완료」 체크가 그대로 저장됩니다. `receipts` 시트에 `썸네일`을 두면 현장 사진 미리보기(dataURL 또는 Drive 썸네일 URL)가 함께 보관됩니다. 열이 없으면 `FALSE`·빈 값으로 동작합니다.

### 6.2 Apps Script 코드 (`doGet` / `doPost`)

스프레드시트 → 확장 프로그램 → Apps Script에 아래를 붙여 넣습니다.
**시트 ID·관리자 이메일은 코드에 쓰지 않고 스크립트 속성에 저장**합니다.

```javascript
/** 스크립트 속성에 등록: SHEET_ID, ADMIN_EMAILS(쉼표 구분) */
const RESOURCES = ['courses', 'assignments', 'receipts', 'instructors', 'clients', 'managers'];

function props_() { return PropertiesService.getScriptProperties(); }

function sheet_(resource) {
  if (RESOURCES.indexOf(resource) === -1) throw new Error('알 수 없는 resource: ' + resource);
  const ss = SpreadsheetApp.openById(props_().getProperty('SHEET_ID'));
  const sh = ss.getSheetByName(resource);
  if (!sh) throw new Error('시트가 없습니다: ' + resource);
  return sh;
}

/** 1행 헤더를 키로, 나머지 행을 객체 배열로 반환 */
function read_(resource) {
  const sh = sheet_(resource);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(function (h) { return String(h).trim(); });
  return values.slice(1).filter(function (row) { return String(row[0]).trim() !== ''; })
    .map(function (row) {
      const obj = {};
      headers.forEach(function (h, i) { if (h) obj[h] = row[i]; });
      return obj;
    });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isAdmin_() {
  let email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { email = ''; }
  const list = (props_().getProperty('ADMIN_EMAILS') || '').toLowerCase()
    .split(',').map(function (s) { return s.trim(); }).filter(String);
  return list.length > 0 && list.indexOf(email) !== -1;
}

/** 읽기: ?resource=courses&action=list  |  ?resource=courses&action=get&id=CO-2601 */
function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    const resource = p.resource || 'courses';
    const action = p.action || 'list';
    if (action === 'get') {
      const rows = read_(resource).filter(function (r) { return String(r.id || r['교육ID'] || '') === String(p.id); });
      return json_({ ok: true, resource: resource, item: rows[0] || null });
    }
    return json_({ ok: true, resource: resource, items: read_(resource) });
  } catch (err) {
    return json_({ ok: false, message: String(err) });
  }
}

/** 쓰기: POST { action, resource, row | id } — 관리자만 허용 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (!isAdmin_()) return json_({ ok: false, message: '관리자만 쓰기할 수 있습니다.' });
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const resource = body.resource;
    const sh = sheet_(resource);
    const values = sh.getDataRange().getValues();
    const headers = values[0].map(function (h) { return String(h).trim(); });
    const idCol = headers.findIndex(function (h) {
      return ['id', 'course_id', '배정ID', '교육ID', '영수증ID', '강사ID', '고객사ID', '담당자ID'].indexOf(h) !== -1;
    });
    if (idCol < 0) throw new Error('ID 열을 찾을 수 없습니다.');

    lock.waitLock(10000);

    if (body.action === 'upsert' && body.row) {
      const row = body.row;
      const targetId = String(row.id || '');
      let rowIndex = -1;
      for (let i = 1; i < values.length; i++) {
        if (String(values[i][idCol]) === targetId) { rowIndex = i + 1; break; }
      }
      const line = headers.map(function (h) {
        if (row[h] !== undefined) return row[h];
        // 표준 필드 → 한글 헤더 매핑 (필요한 항목만 확장)
        const alias = {
          '과정명': row.title, '고객사': row.client, '시작일시': row.start, '종료일시': row.end,
          '상태': row.status, '공개범위': row.visibility, '장소': row.location,
          '강사명': row.instructorName, '역할': row.role, '영수증상태': row.receiptStatus,
          '제출일시': row.submittedAt, '영수증건수': row.receiptCount, '보완사유': row.reviewNote,
          '입금확인': row.payConfirmed, '입금일': row.payDate, '확인자': row.payBy,
          '파일명': row.fileName, '금액': row.amount, '업로드일시': row.uploadedAt
        };
        return alias[h] !== undefined ? alias[h] : '';
      });
      if (rowIndex > 0) sh.getRange(rowIndex, 1, 1, line.length).setValues([line]);
      else sh.appendRow(line);
      return json_({ ok: true, action: 'upsert', id: targetId });
    }

    if (body.action === 'remove') {
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][idCol]) === String(body.id)) { sh.deleteRow(i + 1); }
      }
      return json_({ ok: true, action: 'remove', id: body.id });
    }

    return json_({ ok: false, message: '알 수 없는 action' });
  } catch (err) {
    return json_({ ok: false, message: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { /* 무시 */ }
  }
}
```

### 6.3 배포 순서

1. **스크립트 속성** 등록: `SHEET_ID`(스프레드시트 ID), `ADMIN_EMAILS`(관리자 구글 계정, 쉼표 구분)
2. **배포 → 새 배포** → 유형 `웹 앱`
   - 실행 계정: **나**
   - 액세스 권한: **Google 계정이 있는 모든 사용자** (조직 내부라면 조직으로 제한)
3. 배포 후 나온 **웹 앱 URL**(`https://script.google.com/macros/s/.../exec`)을 복사
4. `config.js`의 `endpoint`에 그 URL을 넣고 저장

```javascript
endpoint: 'https://script.google.com/macros/s/XXXXXXXXXXXX/exec'
```

5. `index.html`을 다시 열면 상단 배지가 `● 연결됨`으로 바뀝니다.
   연결에 실패하면 자동으로 데모 데이터로 돌아가고, 배지에 `○ 데모 데이터`가 다시 표시됩니다.

> **CORS**: Apps Script `doPost`는 `Content-Type: text/plain`으로 호출해 사전 요청(Preflight)을 피합니다.
> 이미 구현되어 있으므로 별도 설정이 필요 없습니다.

### 6.4 연결 확인

- 설정 → 데이터 연결 → `연결 확인 및 재로드`
- 상단 `동기화` 버튼: 전체 교육을 다시 읽고 주강사 0명 교육이 있으면 **동기화를 차단**합니다.

---

## 7. 보안 원칙

- **비밀키는 프론트에 두지 않습니다.** `config.js`에는 공개 설정(엔드포인트·검증 규칙)만 있습니다.
  시트 ID, 관리자 이메일, 토큰은 모두 Apps Script **스크립트 속성**에 보관합니다.
- **쓰기는 관리자만**: 프론트에서 관리자 역할 + `appsScript` provider일 때만 POST하며,
  서버에서도 `Session.getActiveUser()`와 `ADMIN_EMAILS`를 다시 검사합니다.
- **영수증 열람 제한**: 관리자 · 제출 강사 본인 · 해당 고객사 교육담당자
- **입금 정보 비공개**: 교육담당자·타 강사에게는 입금확인·입금일·확인자를 표시하지 않습니다.
- **다른 고객사 자료 미노출**: 교육담당자는 자사 교육만 조회됩니다.
- **링크 공유 금지**: 외부 공유 링크를 만들지 않으며, 모든 열람은 계정·역할 기준입니다.

---

## 8. 자체 검증 결과

헤드리스 Chromium(Playwright)으로 `file://`에서 직접 열어 확인했습니다.

| # | 항목 | 결과 |
| --- | --- | --- |
| 1 | 콘솔 에러 0건 · 실패 요청 0건 (`file://` 요청만 발생) | 통과 |
| 2 | 데이터 미연결 시 데모 자동 표시 (`○ 데모 데이터`, `A사 리더십 과정`) | 통과 |
| 3 | 필터(검색·고객사·상태·경고만), 모달 ESC 닫기, 4개 역할별 숨김 동작 | 통과 |
| 4 | 주강사 0명 경고 배지 + 동기화 차단 (배정 후 해제) | 통과 |
| 5 | `A사 리더십 과정` 상세 영수증 **3/4명** 집계 | 통과 |
| 6 | 3D 키보드 이동 · 존 워프(교육 현황판/자료실/정산) 동작 | 통과 |
| 7 | 390px 뷰포트에서 `scrollWidth <= innerWidth` (모든 탭·모달) | 통과 |

상세 점검 내역은 설정 → **주간 점검 결과**에서도 확인할 수 있습니다.

---

## 9. 자주 묻는 점

**Q. 인터넷이 없는데 폰트가 깨지나요?**
`Pretendard`가 없으면 시스템 한글 폰트로 자동 대체됩니다. 외부 CDN을 요청하지 않으므로 오프라인에서도
콘솔 오류가 없습니다.

**Q. 데모에서 바꾼 내용이 사라지면?**
데모 변경분은 브라우저 `localStorage`에만 저장됩니다. 다른 브라우저·시크릿 모드에서는 보이지 않으며,
설정 → `데모 변경 초기화`로 원래 데모 값으로 되돌릴 수 있습니다.

**Q. 실제 파일 업로드는 어떻게 되나요?**
현재 포털은 파일 자체를 저장하지 않고 **메타데이터(파일명·금액·업로드시각)** 를 기록합니다.
실제 파일 보관은 Apps Script에서 Drive에 업로드한 뒤 `receipts` 시트의 `파일URL`에 주소를 기록하는 방식으로
확장하세요. 이때 `index.html`의 `ALIASES.receipts`에 `fileUrl: ['file_url', '파일URL', 'url']`을 추가하면
`다운로드` 버튼이 해당 주소를 사용합니다. (추가하기 전에는 안내 메시지만 표시됩니다.)

**Q. 상태·공개범위 값이 영어로 들어와도 되나요?**
`confirmed`→확정, `private`→비공개, `approved`→확인완료처럼 자동 변환됩니다. (`assets`가 아닌
`index.html`의 `STATUS_MAP`·`VIS_MAP`·`RECEIPT_MAP`에서 확장 가능)

---

## 10. 2026-12-12 추가: 메타버스 캠퍼스 · 차수 · 정산 · 강사 관리

### 10.1 화면 흐름

```
공개 홈(첫 화면)
 ├─ 교육생으로 입장 → 3D 강의장(입장 화면) → 이름 → 입장 코드 → (조 선택) → 과정 방
 ├─ 강사 등록 → 강사 정보(내 정보 / 관리자는 강사 관리)
 └─ 대시보드로 가기 → 사무실 전경 · 과정 운영(입장 코드·제출·정산) · 기존 업무 화면
```

- **공개 홈(= 메티스경영연구소 홈페이지)**: 메티스경영연구소 로고 락업(원형 M + `메티스경영연구소` / `etis Lab`), 대표 소개(`대표 · 경영학박사 이화자`), 큰 제목, 주요 버튼 3개(`교육생으로 입장` / `강사 등록` / `대시보드로 가기`), 사업 영역 4개(기업교육·경영자문·심사·컨설팅), 진행 중인 교육 과정 카드, 강사진 소개, 이용 흐름 3단계, 하단 공식 연락처 블록(명함과 동일).
  강사진 카드에는 **이름·한 줄 소개·전문 분야·경력 연차·담당 과정**만 표시합니다.
  **휴대폰·이메일·계좌는 홈에서 어떤 경우에도 표시하지 않습니다.** 문의는 화면 안 문의 폼으로만 접수되고(데모는 접수 이력만 저장), 접수 내역은 강사 관리 화면에서만 보입니다.
- **입장 화면(3D 강의장)**: 좌석·강단·대형 스크린(진행 중 또는 다음 과정명·시간·장소), 느린 카메라 팬.
  좁은 화면(≤640px)이거나 `prefers-reduced-motion`이면 같은 장면을 **정적 SVG**로 표시합니다.
  입장은 **3단계**(이름 → 코드 → 조)이며 각 단계에 큰 안내와 `← 이전` 버튼이 있습니다.
- **복도(3D 공간)**: 차수마다 방(도어)이 자동 생성됩니다. 도어에 마우스를 올리면 과정명·참여자 수, 클릭(또는 `E`)하면 입장.
  차수가 늘면 복도가 길어집니다. 좁은 화면은 목록이 기본이고 상단 `3D 복도 / 목록` 토글로 바꿀 수 있습니다.
- **과정 방**: 교재·실습자료(파일명·용량·등록일·등록자), 자료 업로드(권한자만), Q&A, 조 게시판, 전체 공개 게시판, 채팅·손들기·반응, 투표·퀴즈, 수업 질문 챗봇, 참여자·출석.
- **정산 자료**: 3조건 판정, 강사별 다중 영수증과 합계, ZIP·CSV, 담당자 이메일, 발송 예약·조기 발송·2차(추가지급), 링크 공유, 발송 이력.

### 10.2 과정 → 차수 → 방 → 조

| 단위 | 키 | 설명 |
| --- | --- | --- |
| 과정 | `courses` | 과정명·고객사·공개범위·담당자 |
| 차수 | `sessions` | 차수마다 일시·장소·방 이름·**입장 코드**·**공유 토큰**·담당자 이메일 |
| 방 | = 차수 1건 | 복도의 도어 1개. 자료·출석·정산·게시판이 차수 단위로 묶입니다. |
| 조 | `groups` | 차수마다 조 이름·인원. 교육생은 입장 시 조를 고르거나 자동 배정됩니다. |

- 과정 등록 폼에서 `+ 차수 추가`로 2차·3차를 이어 만들 수 있고, 기존 과정은 목록의 `n개 ▼`를 펼쳐 `+ 차수 추가`를 누릅니다.
- **정산·영수증·출석·발송 예약은 모두 차수 단위**로 집계합니다. 과정 단위 숫자는 상위 요약으로만 사용합니다.

### 10.3 입장 코드 · 출석

- 차수마다 4자리 코드가 자동 발급됩니다. `config.js`의 `입장코드자릿수`(4~6)로 조정합니다.
- 코드는 **대시보드 과정 운영 카드·교육 목록(차수 펼침)·과정 상세**에서 확인·복사할 수 있습니다.
- 권한: 관리자·교육담당자는 **확인·재발급**, 강사(주·보조)는 **확인만**.
- 코드를 가진 교육생은 비공개 과정에도 입장할 수 있습니다(코드 = 초대장).
- 입장·퇴장은 `attendance`에 기록되고, 관리자·교육담당자는 **과정별 출석 명단과 CSV**를 내려받습니다.

### 10.4 조 보드 · 게시판

- 조 보드는 **같은 조원·배정 강사·관리자**만 봅니다. 다른 조에는 보이지 않습니다.
- 전체 게시판에는 강사가 **전체 공개**로 올린 글만 표시됩니다. 강사는 조 글을 전체 공개로 전환하고 코멘트·좋아요를 남길 수 있습니다.
- 글에는 파일(이미지·문서)을 첨부할 수 있고, 첨부 파일은 IndexedDB에 보관되어 다시 내려받을 수 있습니다.

### 10.5 수업 소통 · 챗봇

- 채팅, 손들기(강사 화면에 인원 배지), 반응(👍👏🙂❓), 투표·퀴즈(보기별 응답률 막대).
- 서버가 없으므로 같은 브라우저의 탭끼리는 `localStorage` + `storage` 이벤트로, 단일 사용자는 즉시 반영됩니다.
  실제 실시간 연동 지점은 `Store`의 스텁 주석(`askRoomBot`, 메일 발송부)을 참고하세요.
- **수업 질문 챗봇**은 방의 교재·실습자료 텍스트와 FAQ를 키워드로 검색해 가장 관련 있는 문단을 **근거(자료명·쪽)**와 함께 인용합니다.
  찾지 못하면 `강사에게 손들기로 물어보세요` 안내와 손들기 버튼을 보여 줍니다.
  강사·관리자는 방에서 FAQ를 추가하고 `마지막 질문 FAQ로 승격`을 쓸 수 있으며, 관리자 화면에서 **많이 물어본 질문**을 확인합니다.
- `Store.askRoomBot(sessionId, grade, question)` 자리에 주석으로 실제 LLM/사내 모델 연결 지점을 남겨 두었습니다.

### 10.6 자료 업로드 권한

| 역할 | 업로드 | 다운로드 |
| --- | --- | --- |
| 관리자 | O | O |
| 교육담당자 | O(자사) | O |
| 주강사 | O(본인 배정 과정만) | O |
| 보조강사 | **X** | O |
| 교육생 | **X** | O |

- 방 안의 업로드 폼(파일 선택 + 구분(교재/실습자료) + 자료 이름)은 권한이 있을 때만 렌더링됩니다.
- 업로드 파일은 브라우저에서 읽어 **IndexedDB**에 보관하고, 다시 **blob URL**로 내려받습니다.
- 메타데이터는 `materials` 리소스로 **DataStore.upsert**를 거쳐 저장됩니다(이름·구분·용량·등록자·등록일·`driveFileId`).

### 10.7 정산 규칙

- **전원 제출 판정 3조건** (화면에 체크리스트로 표시)
  1. 배정 강사(주·보조) 전원이 **1건 이상** 영수증 제출
  2. 관리자 검토에서 **보완 요청/반려 0건**
  3. 강의 종료 후 **`정산제출기한일수`(기본 7일) 경과**
- 영수증은 **한 과정에 여러 건** 올릴 수 있고(구분: 교통비/식대/숙박/기타, 금액, 사용일자), 강사별 합계·전체 합계를 보여 줍니다.
- **발송 예정일** = 기한 다음 영업일. 기한 전에는 `발송 예약(D-n)` 상태로 두고 **발송하지 않습니다**.
  예정일이 되면 `담당자에게 발송`이 활성화되고, 관리자는 `지금 보내기`로 조기 발송할 수 있습니다(추가 영수증 경고 포함).
- 기한 이후 도착분은 **추가지급(2차)** 묶음으로 분리 집계하고 `2차(추가지급) 발송`으로 따로 보냅니다.
- 발송은 **사람이 버튼을 눌러 확인**해야만 이뤄집니다(자동 발송 없음). 데모에서는 실제 메일 대신 **미리보기(받는 사람·제목·본문·첨부 목록)**와 **발송 이력**만 기록합니다.
- 독촉 메일 발송 기능과 `독촉 대상 n명` 배지는 **사용하지 않습니다**(요청에 따라 UI·모달·전송 스텁을 제거). 정산은 3조건 판정 → 발송 예약 → 담당자 발송 흐름만 사용합니다.
- 수신자는 **강사 프로필의 이메일**입니다(강사 등록 화면에서 관리).

### 10.8 ZIP 내려받기

- `전체 내려받기(ZIP)`는 외부 라이브러리 없이 **무압축 STORE 방식 ZIP**을 직접 만듭니다(CRC32 포함, UTF-8 파일명).
- ZIP 구성: `01_김주현_교통비.png` … (영수증 원본, 데모는 canvas로 만든 PNG) + `정산요약.csv` + `안내.txt`.
- 파일이 없는 데모 영수증은 canvas로 만든 **실제 PNG**로 대체되어 압축 해제 후에도 정상적으로 열립니다.

### 10.9 Google Drive · Gmail 연동 자리

지금은 네트워크 호출이 전혀 없습니다. `config.js`의 `endpoint`를 채우면 아래 자리를 실제 연동으로 바꿉니다.

```js
// index.html의 Store
Store.uploadFile(file, meta)          // → doPost { action:'uploadFile' } → DriveApp.createFile
Store.sendSettlementMail(sessionId)   // → GmailApp.sendEmail(담당자, 제목, 본문, { attachments:[zip] })
Store.askRoomBot(sessionId, grade, question) // → 교재 텍스트를 컨텍스트로 LLM 호출
```
- Drive 파일 ID는 `materials.driveFileId` / `receipts.driveFileId`에 저장하도록 필드를 미리 두었습니다.
- 25MB를 넘는 첨부는 Drive 링크로 대체하는 것을 전제로 주석을 남겼습니다.

### 10.10 교육생 화면 접근성 (중년층 기준)

- 교육생 화면은 **본문 18px 이상**, 주요 버튼 **최소 48px**, 한 화면에 주요 행동 하나.
- 영어·전문용어 라벨 대신 한글(`자료 받기`, `질문하기`, `손들기`, `처음으로`).
- 입장 3단계, 각 단계 큰 안내와 `← 이전`.
- 우상단 고정 `처음으로`, 하단 큰 탭 `자료 / 게시판 / 질문 / 나가기`.
- 호버에만 나타나는 기능 없음(모두 클릭·터치).
- 첫 입장 시 3장 안내(건너뛰기 가능), `설정 · 보안`과 방 상단 `🔠`에서 다시 보기·글자 크기 전환.
- **큰 글씨 모드**(20px) / **아주 큰 글씨 모드**(24px)는 `localStorage`에 기억됩니다.
- 교육생 역할 또는 코드로 입장한 화면에서는 관리자 탭이 숨겨집니다.

### 10.11 저장 키 · 데이터

| 키/저장소 | 내용 |
| --- | --- |
| `edu-portal-demo-v1` | 데모 데이터 변경분(courses, sessions, assignments, receipts, materials, qa, attendance, groups, posts, polls, …) |
| `edu-portal-visitor-v1` | 마지막 입장 이름/닉네임 |
| `edu-portal-a11y-v1` | 글자 크기 설정 |
| `edu-portal-guide-v1` | 첫 입장 안내 확인 여부 |
| IndexedDB `edu-portal-files` | 업로드한 자료·영수증 원본(blob) |

### 10.12 자체 검증 결과 (2026-12-12)

Playwright 헤드리스 Chromium, `file://` 직접 실행.

| 구분 | 결과 |
| --- | --- |
| 기존 46개 항목 회귀(데모 배지·역할별 숨김·영수증 3/4·주강사 0명·3D 이동·워프·390px) | **46/46 통과** (첫 화면이 공개 홈으로 바뀌어 ‘A사 리더십 과정’ 확인 위치만 대시보드·교육 목록으로 조정) |
| 신규 기능(공개 홈·3D 입장·복도 호버·3단계 입장·자료·Q&A·조 보드 격리·투표·챗봇·차수 분리·정산 3조건·ZIP 해제·공유 링크·출석 CSV·강사 등록·영수증 다중 제출·큰 글씨) | **91/91 통과** |

스크린샷: `downloads/포털-메타버스-화면/`

---

## 11. 2026-12-12 디자인 리뉴얼 — 메티스경영연구소 브랜드

### 11.1 디자인 컨셉 (명함 기반)

| 항목 | 내용 |
| --- | --- |
| 브랜드 | 메티스경영연구소 · Metis Lab (대표 · 경영학박사 이화자) |
| 로고 | 라임-옐로우 `#c8e33c` → 민트-틸 `#28b5ad` 원형 그라데이션 안의 흰색 필기체 `M` (인라인 SVG, 외부 이미지 없음) |
| 워드마크 | 원형 `M` + 작은 고딕 `메티스경영연구소` + 세리프 `etis Lab` → `Metis Lab`으로 읽히는 명함 구조 그대로 |
| 테마 | 다크 네이비 + 주황 → **화이트 · 소프트 민트 라이트** 전면 전환 |

**색상 토큰** (`index.html` `:root`)

| 용도 | 값 |
| --- | --- |
| 배경 | `#f7faf9` (보조 `#eef5f3`) |
| 카드 | `#ffffff` (보조 `#f8fbfa`) |
| 테두리 | `#dcebe9` (강조 `#bcd9d4`) |
| 본문 / 보조 글자 | `#1e293b` / `#526570` |
| 포인트(민트-틸) | `#1fa8a1` · `#28b5ad` · 짙은 틸 `#137a76` |
| 라임-민트 그라데이션 | `linear-gradient(135deg,#a6dc48,#28b5ad)` — 주요 버튼·로고·진행바 |
| 역할 색 | 주강사 `#1fa8a1` · 보조강사 `#5d8f18` (배지·번호표) |

### 11.2 3D·전경 그래픽 톤

- `assets/hall3d.js`(입장 3D 강의장): 밝은 회랑·흰 좌석·흰 강단, 스크린은 짙은 틸 `#0f6f6b` + 라임 라인, 천장 조명은 흰 스트립 + 라임 바닥광.
- `assets/room3d.js`(메타버스 복도): 밝은 바닥·벽, 흰 도어 프레임 + 구역 색(민트/라임/앰버) 틴트, 이름표는 흰 배경 + 진한 글자.
- 대시보드 `사무실 전경` SVG: 흰 가구 · 민트/라임/슬레이트 구역 바닥, 화면은 짙은 틸.
- 과정 방 일러스트·홈 히어로 일러스트도 같은 팔레트로 교체.

### 11.3 정산 화면에서 제거한 것

- `독촉 메일 (대상 n명)` 버튼, `기한 D-3 / D-1 · 독촉 대상 n명` 배지, 독촉 메일 미리보기 모달, `Store.sendReminderMail`·`PERM.canSendReminder` 스텁.
- 유지: 3조건 체크리스트, 강사별 다중 영수증·합계, 발송 예정일(D-n) 예약, `지금 보내기`, 2차(추가지급) 발송, ZIP·CSV 내려받기, 정산 자료 공유 링크, 발송 이력.

### 11.4 자체 검증 결과 (2026-12-12 디자인 리뉴얼)

Playwright 헤드리스 Chromium, `file://` 직접 실행.

| 구분 | 결과 |
| --- | --- |
| 기존 46개 항목 회귀(데모 배지·역할별 숨김·영수증 3/4·주강사 0명·3D 이동·워프·390px 등) | **46/46 통과** |
| 확장 91개 항목(차수 분리·정산 3조건·ZIP 해제·공유 링크·출석 CSV·강사 등록·큰 글씨 등) | **90/91 → 수정 후 91/91** (홈 연락처 블록 선택자 변경 반영) |
| 디자인·브랜드 신규 점검(홈=메티스 홈페이지·로고·대표 소개·사업 영역·공식 연락처, 라이트 테마 밝기, 3D 캔버스 평균 밝기, 독촉 UI 제거, 유지 기능, 390px) | **35/35 통과** |
| 콘솔 에러 · pageerror · 실패 요청 | **0건** |

스크린샷: `downloads/포털-메티스-화면/` (`01_메티스랩_홈` · `02_메티스랩_대시보드` · `03_메티스랩_3D강의장` · `04_메티스랩_교육생방` · `05_모바일_홈`)


---

## 12. 글꼴 — 페이퍼로지(Paperlogy)

| 항목 | 내용 |
| --- | --- |
| 글꼴 | **페이퍼로지(Paperlogy)** — G마켓산스 한글 + Montserrat 영문 + M PLUS 2 일문 결합, 제작 이주임(피티꾼) × 김도균(페이퍼로지) |
| 라이선스 | **SIL Open Font License 1.1 (OFL 1.1)** — 상업적 사용·수정·재배포·번들 가능, 글꼴 단독 판매만 금지. 전문: `assets/fonts/OFL.txt` |
| 출처 | https://freesentation.blog/paperlogyfont · 미러 https://cdn.jsdelivr.net/gh/fonts-archive/Paperlogy/ |
| 자체 호스팅 | `assets/fonts/Paperlogy-4Regular.woff` · `-5Medium` · `-6SemiBold` · `-7Bold` · `-8ExtraBold` (5굵기, 합계 약 1.3MB). `assets/fonts.css`의 `@font-face`에서 `font-display: swap`, `local()` 없이 woff만 사용 — 미니앱 폴더가 woff2를 받지 않아(허용 형식에 woff 포함) 같은 5굵기를 woff로 자체 호스팅합니다 |
| 전역 스택 | `'Paperlogy','Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',system-ui,sans-serif` (`:root --font`) |
| 굵기 매핑 | 제목 700~800 · 소제목·버튼 600 · 본문 400~500 · 숫자 강조 800. 100~300 값은 쓰지 않음 |
| 본문 | 18px · 줄간격 1.6 · 자간 -0.01em (중년층 가독성 기준 유지, 주 버튼 48px 이상) |
| 로고 | 인라인 SVG 필기체 `M`은 이미지라 글꼴 영향 없음(그대로 유지) |
| 확인 | `file://`에서 `document.fonts.check('16px Paperlogy') === true`, woff 404·콘솔 오류 0, 390px 텍스트 넘침 0 |

> 웹 워프에는 KS X 1001 한글 2,780자가 들어 있어 아주 드문 글자는 대체 글꼴로 표시됩니다. Google Fonts에는 없으므로 링크로 넣지 않고 위 파일을 함께 배포합니다. 미니앱(`portal-preview/`)에도 `assets/fonts/*.woff`와 `assets/fonts.css`가 함께 올라가야 화면에 적용됩니다(미니앱은 woff2 확장자를 받지 않습니다).

---

## 13. 2026-12-12 홈 재설계 · 강사 스케줄 · 강의 상세

### 13.1 홈(랜딩) 구조

1. **메타버스형 히어로** — 교육장 입구·무대·스크린·좌석·안내 데스크를 이소메트릭 인라인 SVG로 그린 장면(부유 라벨·조명 미세 애니메이션). 로고 락업·한 줄 카피·대표 소개 유지.
2. **입장 문 3개(위계)** — `교육생 입장`은 폭을 거의 채운 큰 카드(버튼 60px), `관리자 입장`·`기업교육 강사 입장`은 두 칸의 작은 테두리 카드. 관리자는 기존 대시보드(`home-portal`), 강사는 내 스케줄 캘린더로 연결.
3. **오늘의 강의** — 오늘 날짜와 시간·과정/차수·기업·장소·담당 강사·진행 상태(`진행 중`/`예정`/`종료`) 카드를 3열(모바일 1열)로. 데이터가 없으면 “오늘은 등록된 강의가 없습니다”와 일정 등록 버튼(교육생·외부인 숨김).
4. **다가오는 강의** — 내일·모레·그 이후를 `12/13 (일)`처럼 요일 포함 날짜 헤더로 묶어 카드 표시.
5. 사업 영역 4개·강사진(연락처 비노출)·이용 흐름·공식 연락처 블록은 아래에 그대로 유지.

### 13.2 강사 모드 · 강의 상세

- **기업교육 강사로 입장하면 홈이 월간 캘린더**가 됩니다. 날짜 칸에 회사·과정 축약과 시간 칩, 오늘은 라임-민트로 강조. 칩 → 강의 상세, 빈 날짜 → 그 날짜로 일정 등록. 상단에 이번 달·예정·완료 카운트, 아래에 이번 주 내 강의 목록.
- **강의 상세**는 `일정` · `교재` · `정산 서류` 3탭.
  - 일정: 날짜·시간·기업·장소·강의실·차수·담당 강사/역할 수정·저장.
  - 교재: 여러 파일 업로드(이름·용량·시각), 다운로드, 삭제. 과정 방 자료실과 같은 `materials` 저장소라 교육생 화면에 바로 반영됩니다.
  - 정산 서류: 기존 3조건 체크리스트·강사별 다중 영수증·발송 예약·ZIP·CSV·공유 링크를 그대로 재사용하고, **현장 사진 업로드(썸네일·삭제)** 를 더했습니다. 강의 종료 전에는 “강의 종료 후 제출할 수 있습니다”로 잠깁니다.
- **기관 입금 확인** — 차수 1건당 체크박스 하나(`sessions.paid`). 관리자·교육담당자만 체크하고 강사는 읽기 전용 `입금 완료` 배지만 봅니다. 입금일·금액·강사별 줄은 두지 않았고, 3조건 판정에는 영향을 주지 않습니다.
- **파일 경계** — 데모(`config.js` endpoint 없음)에서는 `uploadFile()`이 브라우저 안(메타데이터·썸네일 localStorage, 본문 IndexedDB)에만 저장하고 4MB 초과는 안내 후 막습니다. Apps Script/Drive 연결 시 `uploadFile()` 안에서 Drive 업로드로 바꾸면 됩니다(주석 표기).
- 현장 사진은 `receipts` 시트의 `구분='현장사진'` 행으로 저장해 영수증 합계·3조건에서 제외하고 ZIP에만 함께 담습니다.

### 13.3 자체 검증 결과 (2026-12-12 홈 재설계)

| 구분 | 결과 |
| --- | --- |
| 기존 46개 회귀 | **46/46 통과** (데모 과정 3건 추가로 교육 목록 행 수 5→8만 조정) |
| 확장 91개 | **91/91 통과** |
| 디자인·브랜드 35개 | **35/35 통과** (홈 구조 변경에 맞춰 히어로·입장 문·카드 선택자 갱신) |
| 신규 57개(히어로 장면·입장 위계·오늘/내일/모레·일정 등록 반영·빈 상태·캘린더 월 이동·강의 상세 3탭·교재 공유·종료 전 차단·영수증/사진·기관 입금 체크·새로고침 유지·4MB 제한·390px) | **57/57 통과** |
| 콘솔 에러 · pageerror · 실패 요청 | **0건** |

스크린샷: `downloads/포털-메티스-화면/` (`06_오늘의강의` · `07_강사_캘린더` · `08_강의상세_교재정산` · `09_기관입금_체크` 추가)
