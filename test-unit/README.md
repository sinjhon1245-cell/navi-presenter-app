# 단위 시험 (화면과 상관없는 로직)

`npm run test:unit` — Node 기본 시험 도구(`node:test`)로 돌려요. 의존성을 더하지 않았고, 브라우저 · Firebase 에뮬레이터 없이 1초 안에 끝나요.

## 왜 있나요

지금 시험(Playwright, `tests/`)은 모두 화면을 거쳐요. 화면 · 디자인을 다시 만들면 그 시험 대부분을 함께 고쳐야 해서, 로직을 지켜 주는 시험이 꼭 그때 약해져요.
여기 시험은 화면 없이 로직만 확인해서, 화면을 바꿔도 그대로 남아요. Playwright 시험을 대신하지 않아요(둘 다 돌려요).

## 규칙

- 시험하는 것은 **앱이 실제로 쓰는 함수 그 자체**예요. `public/core/*.js`를 브라우저에서는 `index.html`이 먼저 불러 `window.NaviCore`에서 꺼내 쓰고, 여기서는 Node가 같은 파일을 불러요(`core.js`). 시험용으로 로직을 복제하지 않아요.
- `public/core/`의 파일은 화면(DOM) · 전역 상태 · 저장소 · 네트워크를 쓰지 않아요(`wiring.test.js`가 확인해요).
- `index.html`에서 옮길 때는 **글자 그대로** 옮기고(동작을 바꾸지 않음), 옮긴 함수를 `index.html`에 다시 만들지 않아요(`wiring.test.js`가 확인해요).
- 새 파일을 만들면 `index.html`의 불러오기 줄(앱 스크립트보다 위) · 꺼내 쓰는 줄, `core.js`의 `import`와 `CORE_FILES`에 함께 더해요.
- 빌드가 없어서 파일은 ES 모듈이 아니라 평범한 스크립트예요(`(function (root) { … })(globalThis)`). 브라우저의 일반 `<script>`와 Node의 `import` 둘 다에서 돌아요.

## 지금 있는 것 (2026-12-02)

| 파일 | 내용 | 시험 |
| --- | --- | --- |
| `public/core/slide-match.js` | PDF와 PPTX가 같은 자료인지(`pairCheck` · 양식 빼기 `stripCommon`), 교사에게 하는 설명(`pairWhy` · `pairAskWhy`), 새 장면 이름(`sceneNames`), PDF 쪽의 줄(`pageLines`) | `slide-match.test.js` |
| `public/core/media.js` | YouTube 주소 · 시작 시각(`ytId` · `ytStart`), 화면에 넣어도 되는 주소(`safeUrl`), 파일 종류(`isPdfFile` · `isPptxFile`) | `media.test.js` |
| `public/core/deck.js` | 장면 단계(`stageOf`), AI 없는 기본 정리(`heuristic`), 장면 글자(`textOf`), 수업이 쓰는 파일 id(`fidsOf`) | `deck.test.js` |
| `scripts/ci-gate.js` | (앱 로직 아님) CI 필수 검사 `playwright`의 판정: 단위 · 화면 · Firebase 시험이 모두 성공일 때만 통과 | `ci-gate.test.js` |

시험이 정말 결함을 잡는지는 로직을 일부러 바꿔 실패하는지로 확인했어요(기준값 8곳: 양식 60% · 같은 장 45% · 시작 시각 · 안전한 주소 · 이름 길이 등).

## 아직 옮기지 않은 것 (다음 작업)

수업 시계 · 기록 · 세션 · 동기화(`ownMerge` · `applyCmd` · `recV3` · 장면 시간 계산)는 Draft PR #5(수업 시계)가 크게 고치는 곳이라, 지금 main에서 옮기면 PR #5와 부딪혀요.
PR #5가 정해진 뒤(병합 또는 정리) 같은 방식으로 옮기고 시험해요. 후보와 순서는 `docs/STATUS.md`(문서 최신화 PR)에 적어요.
