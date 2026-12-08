// 수업 내비 — 화면과 상관없는 로직: 자료 가져오기 — PDF와 PPTX가 같은 자료인지 · 새 장면 이름 · PDF 쪽의 줄
// index.html에서 그대로 옮겨 왔어요(2026-12-02, 동작은 바꾸지 않음). 화면(DOM) · 전역 상태 · Firebase를 쓰지 않아요.
// 브라우저: index.html이 이 파일을 먼저 불러 window.NaviCore에서 꺼내 써요. 단위 시험: test-unit/이 Node(node:test)에서 같은 파일을 불러요.
// 고칠 때는 `npm run test:unit`과 Playwright 시험을 함께 돌려요. 설계: docs/SLIDE-IMPORT.md
(function (root) {
  "use strict";
  // ---------- is this PDF the same deck as this PPTX? (2026-11-14, docs/SLIDE-IMPORT.md) ----------
  // Never by the file name alone: the number of slides first, then the words on each slide (pairs of letters, so spacing and line breaks
  // do not matter). Hidden PPTX slides are left out when the PDF left them out, as PowerPoint does by default.
  // ok: the notes go on. count · text · order: nothing goes on and the screen says why.
  // few (too few words to tell) · some (a few slides differ, nothing moved: edited after saving the PDF, maybe): the teacher decides
  const normWords = (s) => String(s || "").toLowerCase().replace(/[^0-9a-zㄱ-ㆎ가-힣]+/g, "");
  function grams(s) { const t = normWords(s), g = new Set(); for (let i = 0; i + 1 < t.length; i++) g.add(t.slice(i, i + 2)); return g; }
  function overlap(a, b) { let n = 0; a.forEach((x) => { if (b.has(x)) n++; }); return n / Math.min(a.size, b.size); }
  const askPair = (v) => v === "few" || v === "some";
  // The template: pairs of letters found on most pages of one deck (a school header and footer, the lesson name on every slide)
  // say nothing about which slide is which. Left in, they made two different lessons on the same school template look the same,
  // and the notes went on the wrong lesson (2026-11-15, PR #18). Each deck is cleaned on its own: its PDF pages, its PPTX slides.
  // share: how much of the deck's words were template, so the screen can say so
  function stripCommon(list) {
    const n = list.length;
    if (n < 3) return { list, share: 0 };
    const lim = Math.max(3, Math.ceil(n * 0.6)), cnt = new Map();
    list.forEach((g) => g.forEach((x) => cnt.set(x, (cnt.get(x) || 0) + 1)));
    let all = 0, kept = 0;
    const out = list.map((g) => { const s = new Set(); g.forEach((x) => { all++; if (cnt.get(x) < lim) { s.add(x); kept++; } }); return s; });
    return { list: out, share: all ? 1 - kept / all : 0 };
  }
  // texts: the words of each PDF page (at most 40), total: the PDF's number of pages, slides: readPptx (or the lesson's own scenes).
  // The same number of slides only lets the two be compared; each slide's own words (template left out) decide, slide by slide
  function pairCheck(texts, slides, total) {
    const shown = slides.filter((s) => !s.hidden), hid = slides.length - shown.length;
    const all = total === shown.length ? shown : total === slides.length ? slides : null;
    if (!all) return { v: "count", pdf: total, pptx: shown.length, hid };
    const use = all.slice(0, texts.length), n = use.length;
    const sa = stripCommon(texts.map(grams)), sb = stripCommon(use.map((s) => grams(s.words)));
    const A = sa.list, B = sb.list, can = (g) => g.size >= 4, tpl = Math.max(sa.share, sb.share) >= 0.3;
    const off = [], moved = [];
    let cmp = 0, good = 0;
    for (let i = 0; i < n; i++) {
      if (!can(A[i]) || !can(B[i])) continue;
      cmp++;
      if (overlap(A[i], B[i]) >= 0.45) { good++; continue; }
      off.push(i + 1);
      // this page's words are on another slide of the PPTX: the order differs, and notes put on in order would land on the wrong slides
      for (let j = 0; j < n; j++) if (j !== i && can(B[j]) && overlap(A[i], B[j]) >= 0.6) { moved.push([i + 1, j + 1]); break; }
    }
    const h = all === shown ? hid : 0;
    if (moved.length) return { v: "order", moved, n };
    if (cmp >= Math.min(3, n) && good >= cmp * 0.8) return { v: "ok", use, off, n, hid: h, tpl };
    if (cmp && good < cmp * 0.5) return { v: "text", off, n, tpl };
    if (cmp >= Math.min(3, n)) return { v: "some", use, off, n, hid: h, tpl };
    return { v: "few", use, n, hid: h, tpl };
  }
  const fewPages = (a) => a.slice(0, 3).join(" · ") + "장" + (a.length > 3 ? " 외 " + (a.length - 3) + "장" : "");
  // why nothing was put on, in the teacher's words (what, with its particle: "PPTX는" for a PPTX picked, "이 수업은" for the lesson on screen)
  function pairWhy(c, what) {
    if (c.v === "count") return "PDF는 " + c.pdf + "장, " + what + " " + c.pptx + "장이라 같은 자료가 아니에요" + (c.hid ? "(숨긴 장 " + c.hid + "개는 빼고 셌어요)" : "") + ".";
    if (c.v === "order") return "장 순서가 서로 달라요(PDF " + c.moved[0][0] + "장의 글자가 " + (what === "PPTX는" ? "PPTX" : "이 수업의") + " " + c.moved[0][1] + "장에 있어요). 순서대로 붙이면 다른 장에 붙어요.";
    // the same school template on two different lessons: said plainly, so the teacher does not think the files only look a little off
    if (c.tpl) return "두 파일은 같은 머리글 · 바닥글을 쓰지만 장마다의 내용이 달라요(" + fewPages(c.off) + "). 장 수(" + c.n + "장)만 같은 다른 수업 같아요.";
    return "장 수(" + c.n + "장)는 같지만 " + fewPages(c.off) + "의 글자가 서로 달라 다른 자료 같아요.";
  }
  // the question asked once when the teacher has to decide (few · some): what was found, and that the slides below can be compared
  function pairAskWhy(a) {
    const head = a.look ? "PDF와 이 수업의 장 수(" + a.n + "장)는 같지만, " : "PDF와 PPTX의 장 수(" + a.n + "장)는 같지만, ";
    const why = a.v === "some" ? fewPages(a.off) + "의 글자가 달라요. PDF로 저장한 뒤 고쳤을 수도, 다른 수업일 수도 있어요."
      : (a.tpl ? "같은 머리글 · 바닥글을 빼면 장마다의 글자가 적어" : "글자가 적어") + " 같은 자료인지 확인하지 못했어요." + (a.look ? "" : a.same ? " 파일 이름은 같아요." : " 파일 이름도 달라요.");
    return head + why + " 아래 장을 비교해 보고 같은 수업일 때만 " + (a.look ? "원래 모양을 넣어 주세요." : "노트를 붙여 주세요.");
  }
  // the slides shown side by side for that question: the slides that differ, else the first, the middle and the last
  function askRows(a) {
    const n = a.n, pick = a.v === "some" && a.off && a.off.length ? a.off.slice(0, 2).concat([[1, Math.ceil(n / 2), n].find((i) => !a.off.includes(i))]) : [1, Math.ceil(n / 2), n];
    return Array.from(new Set(pick.filter((i) => i >= 1 && i <= n))).sort((x, y) => x - y);
  }
  // ---------- scene names for imported slides (2026-11-15, docs/SLIDE-IMPORT.md 6) ----------
  // pieces: each slide's words as they read: [title, line, …] from a PPTX, the lines of a PDF page. Never a name: a line on most slides
  // (a template's header · footer, numbers aside: "· 3 / 18" counts as the same footer), a page number. Slides that share a title (a teacher's
  // deck puts the activity's name on each of its slides) read apart: the title's short form and the slide's own first line ("활동1 · 역할
  // 나누기"); none of its own → its place among them ("활동1 (4/5)"). No words at all → "글자 없는 장". Only new scenes are named so:
  // a saved lesson keeps its names, and slides · notes keep their order
  const cutAt = (s, max) => {
    s = String(s || "").trim();
    if (s.length <= max) return s;
    const c = s.slice(0, max - 1), sp = c.lastIndexOf(" ");
    return (sp >= max * 0.5 ? c.slice(0, sp) : c).replace(/[\s,.·:;\-–]+$/, "") + "…";
  };
  const numOnly = (s) => /^[\s\d·/.,:\-–()|#]*$/.test(s) || /^(p\.?\s*)?\d+\s*(쪽|장|p)?$/i.test(s);
  // "활동1. 문제 찾기" → "활동1", "도입: 생각 열기" → "도입"; no such mark → its first two words
  const shortTitle = (t) => { const m = t.match(/^(\S{1,8}?)\s*[.:·)]\s*\S/); if (m) return m[1]; const w = t.split(" "); return w.length > 2 ? w.slice(0, 2).join(" ") : t; };
  function sceneNames(pieces) {
    const n = pieces.length, lim = n >= 3 ? Math.max(3, Math.ceil(n * 0.6)) : Infinity, key = (s) => s.replace(/\d+/g, "#"), cnt = new Map();
    const P = pieces.map((ps) => (ps || []).map((s) => String(s || "").replace(/\s+/g, " ").trim()).filter((s) => s && !numOnly(s)));
    P.forEach((ps) => new Set(ps.map(key)).forEach((k) => cnt.set(k, (cnt.get(k) || 0) + 1)));
    const own = P.map((ps) => ps.filter((s) => cnt.get(key(s)) < lim));
    const base = own.map((ps) => ps[0] || ""), at = new Map();
    base.forEach((b, i) => at.set(b, (at.get(b) || []).concat(i)));
    const out = base.map((b, i) => {
      const g = at.get(b), k = g.indexOf(i) + 1;
      if (!b) return "글자 없는 장" + (g.length > 1 ? " (" + k + "/" + g.length + ")" : "");
      if (g.length === 1) return cutAt(b, 24);
      // its own line: one the others of the same title do not have (a shared "모둠 활동 · 10분" tells nothing)
      const theirs = new Set();
      g.forEach((j) => { if (j !== i) own[j].slice(1).forEach((s) => theirs.add(s)); });
      const mine = own[i].slice(1).find((s) => s !== b && !theirs.has(s)), short = cutAt(shortTitle(b), 12);
      return mine ? cutAt(short + " · " + mine, 28) : short + " (" + k + "/" + g.length + ")";
    });
    // still the same (two own lines that start alike and were cut): their place among those
    const same = new Map();
    out.forEach((l, i) => same.set(l, (same.get(l) || []).concat(i)));
    return out.map((l, i) => { const g = same.get(l); return g.length > 1 ? cutAt(l, 20) + " (" + (g.indexOf(i) + 1) + "/" + g.length + ")" : l; });
  }
  // a PDF page's words in lines (pdf.js marks a line's end, or the line moves down): the pieces sceneNames reads
  const pageLines = (tc) => {
    const out = [];
    let cur = "", y = null;
    const put = () => { const s = cur.replace(/\s+/g, " ").trim(); if (s) out.push(s); cur = ""; };
    tc.items.forEach((x) => {
      const yy = x.transform ? Math.round(x.transform[5]) : y;
      if (y !== null && yy !== y) put();
      cur += (cur ? " " : "") + (x.str || "");
      y = yy;
      if (x.hasEOL) { put(); y = null; }
    });
    put();
    return out;
  };
  root.NaviCore = Object.assign(root.NaviCore || {}, { normWords, grams, overlap, askPair, stripCommon, pairCheck, fewPages, pairWhy, pairAskWhy, askRows, cutAt, numOnly, shortTitle, sceneNames, pageLines });
})(globalThis);
