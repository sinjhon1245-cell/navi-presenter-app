// 수업 내비 — 화면과 상관없는 로직: 수업 자료(장면) 데이터 — 단계 나누기 · 기본 정리 · 장면 글자 · 파일 id
// index.html에서 그대로 옮겨 왔어요(2026-12-02, 동작은 바꾸지 않음). 화면(DOM) · 전역 상태 · Firebase를 쓰지 않아요.
// 브라우저: index.html이 이 파일을 먼저 불러 window.NaviCore에서 꺼내 써요. 단위 시험: test-unit/이 Node(node:test)에서 같은 파일을 불러요.
// 고칠 때는 `npm run test:unit`과 Playwright 시험을 함께 돌려요. 설계: docs/SPEC.md, docs/LOCAL-FILES.md
(function (root) {
  "use strict";
  const STAGES = ["도입", "전개", "정리"];
  const fidsOf = (d) => !d ? [] : Array.from(new Set([d.file && d.file.fid].concat((d.pages || []).map((p) => p.fid), (d.res || []).map((r) => r.fid)).filter((x) => typeof x === "string" && /^f-/.test(x))));
  function stageOf(p, i, n) {
    if (STAGES.includes(p.stage)) return p.stage;
    if (n >= 4 && i < Math.max(1, Math.round(n * 0.2))) return "도입";
    if (n >= 5 && i >= n - Math.max(1, Math.round(n * 0.2))) return "정리";
    return "전개";
  }
  function textOf(p) {
    if (p.layout) return [p.title, p.sub, (p.rows || []).map((r) => r.join(" ")).join(" / "), (p.choices || []).join(" "), (p.items || []).join(" / "), (p.defs || []).map((d) => d.join(": ")).join(" / ")].filter(Boolean).join(" · ");
    return p.text || [p.title, (p.lines || []).join(" / ")].filter(Boolean).join(" · ");
  }
  // no AI: keep the deck's order, mark stages, and turn question-like titles into a first line to say
  function heuristic(list) {
    const n = list.length;
    return list.map((p, i) => Object.assign({}, p, {
      stage: stageOf(p, i, n),
      say: (p.say && p.say.length) ? p.say : (/[?？]\s*$/.test(p.title || p.label || "") ? [(p.title || p.label).slice(0, 100)] : []),
      concepts: p.concepts || [], rec: p.rec || [], want: p.want || ""
    }));
  }
  root.NaviCore = Object.assign(root.NaviCore || {}, { STAGES, stageOf, textOf, heuristic, fidsOf });
})(globalThis);
