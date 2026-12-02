# 개발 · 배포 절차

2026-12-02 기준. 지금 상태는 `docs/STATUS.md`, 작업 규칙과 원칙은 `CLAUDE.md`.

## 1. 저장소 · 브랜치 · PR

- 공식 저장소: `sinjhon1245-cell/navi-presenter-app`(공개). 옛 비공개 저장소는 바꾸지 않아요.
- **main은 보호돼요**: PR로만 바꾸고, GitHub Actions 검사 `playwright`가 통과하고 main 최신이어야 병합돼요(삭제 · 강제 푸시 금지, 우회 없음).
- **main 병합 = 정식 사이트 배포예요.** Vercel이 main을 Production으로 바로 배포해요. 그래서 병합은 늘 교사 승인 뒤에 해요(병합 방식: Merge commit).
- 작업은 main에서 가지를 내 PR로 올려요. 여러 작업을 한 번에 할 때는 작업 트리(`git worktree`)를 따로 만들어요. 작업 트리마다 `npm ci`를 하거나, 같은 판의 `node_modules`를 연결(Windows: `mklink /J`)해 써요.
- 커밋 · PR 전에 비밀 값이 없는지 확인해요(5절).

### 1-1. Draft PR #5(수업 시계)와 겹치지 않게

PR #5는 `index.html`의 수업 소유 · 쓰기 · 세션 · 명령 · 기록 · 시계 부분과 `claude-shim.js` · `firestore.rules`를 고쳐요(main보다 2,100여 줄 더함). 실기기 확인 보류로 오래 열려 있을 수 있어요.

| 작업이 건드리는 곳 | 어디서 시작 |
| --- | --- |
| 기록 · 세션 · 시계 · 동기화 · 수업 소유(허브) · 휴대폰 명령 | PR #5 위에서(기준 브랜치 `feature/class-clock`) 하거나, PR #5가 정해질 때까지 기다려요. main에서 억지로 떼어 내지 않아요 |
| 그 밖(가져오기 · 내 수업 저장 · 영상 · 문서 · CI · 서버 함수) | main에서 따로 |

PR을 열기 전에 PR #5와 함께 병합해 봐요(충돌이 없어야 해요):

```
git fetch origin
git merge-tree --write-tree origin/feature/class-clock HEAD
```

## 2. 내 컴퓨터에서 실행 · 시험

Node.js 22 이상. Firebase 에뮬레이터 시험은 자바 21이 필요해요.

| 명령 | 하는 일 |
| --- | --- |
| `npm ci` | 의존성 설치(`package-lock.json` 그대로) |
| `npm run dev` | http://localhost:3000 — Firebase 꺼짐(이 브라우저 안에서만) |
| `npm run test:unit` | **단위 시험**(`node:test`, `test-unit/`): 화면과 상관없는 로직(`public/core/`)과 CI 판정. 브라우저 · 에뮬레이터 없이 1초 안. 의존성 없음 |
| `npm run test:ui` | Playwright **화면 시험**: 화면 크기 6가지(PC 1536×864 · 1366×768, 태블릿 1024×768 · 768×1024, 휴대폰 390×844 · 360×800), 에뮬레이터 없이 |
| `npm run test:emu` | Playwright **Firebase 시험**: 에뮬레이터(가짜 프로젝트 `demo-navi`) 안에서 `firebase` 프로젝트만 |
| `npm run test:all` | 에뮬레이터 안에서 Playwright 전부(`test:ui` + `test:emu`와 같은 시험) |
| `npm test` | Playwright 전부, 에뮬레이터가 없으면 Firebase 시험은 건너뜀 |

- 화면과 상관없는 로직을 고치면 `npm run test:unit`, 화면을 바꾸면 적어도 교탁 PC(1536×864)와 휴대폰(390×844)에서 오류가 없는지, 발표자 보기가 스크롤 없이 한 화면인지 확인해요.
- `public/core/`의 규칙(글자 그대로 옮기기 · `index.html`에 다시 만들지 않기 · DOM 안 씀)은 `test-unit/README.md`.
- 시험을 지우거나 건너뛰거나 기대를 낮춰 통과시키지 않아요. 실패하면 원인을 찾아 그 PR에서 고쳐요(기능 결함이면 기능을, 시험의 기다림이 모자라면 기다림을).
- 실제 Firebase · 실제 기기 시험은 시험 프로젝트에서만(`docs/FIREBASE-TEST-ENV.md`).

## 3. CI (GitHub Actions)

`.github/workflows/test.yml` — PR · main · 수동 실행에서 돌아요. 같은 브랜치에 새로 올리면 앞의 실행은 취소돼요.

| 작업(검사 이름) | 하는 일 | 제한 |
| --- | --- | --- |
| `unit` | `npm run test:unit`. 시험이 하나도 돌지 않으면 실패 | 5분 |
| `시험 (화면 크기 6가지)` | `npm run test:ui` — 6개 프로젝트마다 실제로 돈 시험이 있는지, 다른 프로젝트가 돌지 않았는지 요약 단계가 확인(아니면 실패) | 작업 30분 · 시험 단계 24분 |
| `시험 (Firebase 에뮬레이터)` | `npm run test:emu` — `firebase` 프로젝트만 돌았는지 같은 방식으로 확인 | 작업 30분 · 시험 단계 24분 |
| **`playwright`**(필수 검사) | 위 세 시험이 **모두 success일 때만 통과**. 하나라도 실패 · 취소 · 건너뜀 · 결과 없음이면 실패(`scripts/ci-gate.js`, 단위 시험 있음) | 5분 |

- main 보호 규칙은 검사 이름 `playwright`를 기다려요. 이 이름은 바꾸지 않아요(저장소 설정 변경 없이 세 시험을 모두 묶어요).
- 글꼴: apt로 받는 한글 글꼴 · Playwright 글꼴 `.deb`를 `actions/cache`에 보관해(열쇠 = GitHub 서버 이미지 판 + `package-lock.json`) 다음부터 받지 않아요. 깔리는 글꼴은 예전과 같아요. 서버 이미지가 바뀌면 한 번 새로 받아요.
- 시험 단계가 24분을 넘으면 ‘취소’가 아니라 ‘실패’로 끝나 요약 · 결과 파일이 남아요. 작업 30분 제한은 늘리지 않아요.
- 결과 요약(실행 화면의 Summary): 시험 줄마다 통과 · 실패 · 불안정 · 건너뜀(그 화면 크기에 해당 없음) · 미실행, 화면 크기별 수, 실패한 시험의 위치와 첫 줄 오류, 오래 걸린 시험 파일. **숫자를 그대로 보고해요**(건너뜀을 통과로 세지 않아요).
- 결과 파일: `playwright-results-json-ui` · `-firebase`(늘, 7일), 실패하면 `test-results-*`(화면 사진 포함, 7일).

## 4. 배포 · 환경

| 환경 | 주소 · 프로젝트 | 무엇이 올라가나 |
| --- | --- | --- |
| 정식(Production) | https://navi-presenter.vercel.app · Firebase `navi-presenter-fd289` | main. 되돌리기: Vercel Instant Rollback(바로 전 Production) |
| 미리보기(Preview) | 브랜치마다 Vercel 주소(Vercel 로그인 보호) | 그 브랜치. Firebase 꺼짐(`navi-config.js`가 정식 주소에서만 켬) |
| 시험 주소 | 브랜치 `test/live-firebase`의 고정 주소 · Firebase `navi-presenter-test` | 시험할 PR + 시험 설정. 병합하지 않음(`docs/FIREBASE-TEST-ENV.md`) |
| 에뮬레이터 | 내 컴퓨터 · CI, 가짜 프로젝트 `demo-navi` | 실제 Firebase · 실제 구글 계정에 닿지 않음 |

- Vercel 미리보기의 임시 공유 링크(`_vercel_share=…`)는 링크를 아는 누구나 열 수 있어요. 문서 · 커밋 · PR에 적지 않아요.

### 4-1. Firestore 보안 규칙 바꾸기

규칙은 운영 데이터를 지키는 장치라 앱보다 조심해요(`CLAUDE.md` 규칙 ‘DB 변경’).

1. 지금 운영 규칙을 **읽기만** 해서 사본으로 남기고(지문 sha256 기록), 저장소의 규칙과 비교해요.
2. 에뮬레이터 시험(`tests/rules.spec.js` 등) 통과.
3. 시험 프로젝트에 먼저 배포(`firebase deploy --only firestore:rules --project navi-presenter-test`, 승인 뒤) → 다시 읽어 지문 확인 → 시험 주소로 확인.
4. **교사 승인 뒤** 운영 규칙을 **앱보다 먼저** 배포(`--project navi-presenter-fd289`) → 다시 읽어 지문 확인.
5. 앱(PR)을 main에 병합 → Production 배포 확인.
6. 되돌릴 때는 **앱 먼저**(Vercel Rollback), 그다음 규칙(사본을 다시 배포).

- 명령에는 늘 `--project`를 적어요. 운영 프로젝트에 쓰는 일은 승인 없이 하지 않아요.
- 데이터 삭제 · 권한을 넓히는 변경 · 대량 수정은 실행 전에 교사에게 확인받아요.

### 4-2. 운영 콘솔 설정

App Check · 인증 공급자(익명 로그인 끄기 등) · 웹 API 키 주소 제한 · 사용량 알림 · PIN 스위치(`config/pin`)는 **운영 콘솔 변경이라 별도 승인 뒤**에만 해요(2026-12-02 보류).

## 5. 비밀 값과 공개 정보

- 서버 비밀(Anthropic API 키, Firebase 서비스 계정 키)은 서버 환경 변수에만. 저장소 · 문서 · 프런트엔드에 넣지 않아요.
- Firebase 웹 앱 설정(apiKey · authDomain · projectId · appId)은 브라우저용 공개 값이라 `public/navi-config.js`에 있어요(보호는 보안 규칙이 해요).
- 문서 · 커밋 · PR에 적지 않는 것: 계정 UID · 이메일, 임시 공유 링크, 학생 정보(애초에 저장하지 않아요).

## 6. 문서

- 지금 상태가 바뀌면 같은 PR에서 `docs/STATUS.md`를 고쳐요(병합 · 배포 · 운영 설정 · 실기기 결과).
- 날짜는 `2026-12-02`처럼 적어요. ‘어제’ · ‘다음 주’처럼 쓰지 않아요.
- PR 번호: 이 저장소는 `#N`, 옛 비공개 저장소는 `옛 #N`(`docs/STATUS.md` 5절).
- 기능별 문서(`docs/*.md`)는 설계 · 결정 기록이에요. 지금 동작과 다르면 `STATUS.md`와 코드가 기준이에요.
