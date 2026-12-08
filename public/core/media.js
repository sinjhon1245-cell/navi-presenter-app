// 수업 내비 — 화면과 상관없는 로직: 영상 주소 · 안전한 주소 · 파일 종류
// index.html에서 그대로 옮겨 왔어요(2026-12-02, 동작은 바꾸지 않음). 화면(DOM) · 전역 상태 · Firebase를 쓰지 않아요.
// 브라우저: index.html이 이 파일을 먼저 불러 window.NaviCore에서 꺼내 써요. 단위 시험: test-unit/이 Node(node:test)에서 같은 파일을 불러요.
// 고칠 때는 `npm run test:unit`과 Playwright 시험을 함께 돌려요. 설계: docs/VIDEO.md, docs/LOCAL-FILES.md
(function (root) {
  "use strict";
  const safeUrl = (u) => /^(https?:\/\/|blob:)/i.test(String(u || "")) ? String(u) : "";
  function ytId(u) {
    const m = String(u || "").match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
    return m ? m[1] : "";
  }
  // start time written in a link: t=90 · t=90s · t=1m30s · start=90
  function ytStart(u) {
    const m = String(u || "").match(/[?&#](?:t|start)=([0-9hms]+)/i);
    if (!m) return 0;
    if (/^\d+$/.test(m[1])) return Number(m[1]);
    const part = (c) => { const x = new RegExp("(\\d+)" + c).exec(m[1]); return x ? Number(x[1]) : 0; };
    return part("h") * 3600 + part("m") * 60 + part("s");
  }
  const isPptxFile = (f) => /\.pptx$/i.test(String((f && f.name) || ""));
  const isPdfFile = (f) => !!f && (/\.pdf$/i.test(String(f.name || "")) || f.type === "application/pdf");
  root.NaviCore = Object.assign(root.NaviCore || {}, { ytId, ytStart, safeUrl, isPptxFile, isPdfFile });
})(globalThis);
