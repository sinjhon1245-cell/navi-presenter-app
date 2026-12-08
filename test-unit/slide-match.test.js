// 자료 가져오기: PDF와 PPTX가 같은 자료인지 · 새 장면 이름 · PDF 쪽의 줄(public/core/slide-match.js, docs/SLIDE-IMPORT.md)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { C } from "./core.js";

// 직접 만든 시험 글자(출판사 자료 아님). 같은 수업의 다섯 장
const A = [
  "물이 끓을 때 어떤 일이 일어날까요",
  "비커에 물을 붓고 알코올램프로 가열해요",
  "온도계로 일 분마다 물의 온도를 재요",
  "기포가 생기고 온도가 더 오르지 않아요",
  "끓음은 액체 표면과 속에서 기화가 일어나는 현상이에요"
];
// 장 수만 같은 다른 수업
const B = [
  "우리 고장의 옛이야기를 찾아봅시다",
  "마을 어르신께 들은 전설을 정리해요",
  "옛 지도에서 달라진 곳을 찾아요",
  "문화유산 답사 계획을 세워 보아요",
  "알게 된 점을 친구들에게 소개해요"
];
const slides = (list) => list.map((words) => ({ words }));

describe("pairCheck: PDF(쪽 글자)와 PPTX(슬라이드)가 같은 자료인지", () => {
  it("같은 자료: ok, 노트를 붙일 슬라이드를 순서대로 돌려줘요", () => {
    const s = slides(A), c = C.pairCheck(A, s, 5);
    assert.equal(c.v, "ok");
    assert.equal(c.n, 5);
    assert.deepEqual(c.off, []);
    assert.equal(c.hid, 0);
    assert.equal(c.tpl, false);
    assert.equal(c.use.length, 5);
    c.use.forEach((x, i) => assert.equal(x, s[i]));
  });
  it("장 수가 다르면 count(숨긴 장은 따로 세어요)", () => {
    assert.deepEqual(C.pairCheck(A.slice(0, 4), slides(A), 4), { v: "count", pdf: 4, pptx: 5, hid: 0 });
    const s = slides(A);
    s.push({ words: "숨긴 장", hidden: true });
    assert.deepEqual(C.pairCheck(A.slice(0, 3), s, 3), { v: "count", pdf: 3, pptx: 5, hid: 1 });
  });
  it("PDF가 숨긴 슬라이드를 뺐으면(PowerPoint 기본) 숨긴 장을 빼고 맞춰요", () => {
    const s = slides(A);
    s.splice(2, 0, { words: "숨긴 장의 메모 내용입니다 다음 시간에 써요", hidden: true });
    const c = C.pairCheck(A, s, 5);
    assert.equal(c.v, "ok");
    assert.equal(c.hid, 1);
    assert.deepEqual(c.use.map((x) => x.words), A);
  });
  it("PDF가 숨긴 슬라이드까지 담았으면 전부와 맞추고 숨긴 장 수는 0", () => {
    const s = slides(A);
    s.splice(2, 0, { words: "숨긴 장의 메모 내용입니다 다음 시간에 써요", hidden: true });
    const c = C.pairCheck(s.map((x) => x.words), s, 6);
    assert.equal(c.v, "ok");
    assert.equal(c.hid, 0);
    assert.equal(c.use.length, 6);
  });
  it("장 순서가 다르면 order: 순서대로 붙이면 다른 장에 붙어요", () => {
    const pdf = [A[0], A[2], A[1], A[3], A[4]];
    assert.deepEqual(C.pairCheck(pdf, slides(A), 5), { v: "order", moved: [[2, 3], [3, 2]], n: 5 });
  });
  it("장 수만 같은 다른 자료는 text", () => {
    const c = C.pairCheck(A, slides(B), 5);
    assert.equal(c.v, "text");
    assert.deepEqual(c.off, [1, 2, 3, 4, 5]);
    assert.equal(c.tpl, false);
  });
  it("몇 장만 다르면 some(교사가 정해요): 다른 장 번호를 알려 줘요", () => {
    const pdf = [A[0], A[1], A[2], B[3], B[4]];
    const c = C.pairCheck(pdf, slides(A), 5);
    assert.equal(c.v, "some");
    assert.deepEqual(c.off, [4, 5]);
    assert.equal(C.askPair(c.v), true);
  });
  it("조금 고친 장(글자 묶음이 절반쯤 겹침)은 같은 장, 많이 바뀐 장은 다른 장으로 세요", () => {
    // 겹침 0.53: PDF로 저장한 뒤 한 줄을 고친 장
    const edited = [A[0], A[1], A[2], "기포가 생기고 온도가 계속 올라가요 왜 그럴까요", A[4]];
    const a = C.pairCheck(edited, slides(A), 5);
    assert.equal(a.v, "ok");
    assert.deepEqual(a.off, []);
    // 겹침 0.27: 같은 낱말 몇 개만 남은 장은 다른 장(다섯 장 중 넷이 같아 ok이지만 다른 장 번호를 남겨요)
    const changed = [A[0], A[1], A[2], "기포가 생기면 불을 끄고 결과를 적어요", A[4]];
    const b = C.pairCheck(changed, slides(A), 5);
    assert.equal(b.v, "ok");
    assert.deepEqual(b.off, [4]);
  });
  it("글자가 너무 적으면 few(교사가 정해요)", () => {
    const short = ["표지", "", "끝"];
    const c = C.pairCheck(short, slides(short), 3);
    assert.equal(c.v, "few");
    assert.equal(c.n, 3);
    assert.equal(C.askPair(c.v), true);
  });
  it("같은 학교 양식(머리글)을 쓰는 다른 수업은 같은 자료로 보지 않아요(2026-11-15 결함)", () => {
    const head = "새솔초등학교 4학년 2학기 과학 ";
    const pdf = A.map((t) => head + t), pptx = slides(B.map((t) => head + t));
    const c = C.pairCheck(pdf, pptx, 5);
    assert.equal(c.v, "text");
    assert.equal(c.tpl, true);
    assert.match(C.pairWhy(c, "PPTX는"), /같은 머리글 · 바닥글을 쓰지만/);
    // 같은 양식의 같은 수업은 그대로 ok
    assert.equal(C.pairCheck(pdf, slides(pdf), 5).v, "ok");
  });
});

describe("pairCheck가 쓰는 작은 함수", () => {
  it("normWords · grams: 띄어쓰기 · 기호 · 대소문자와 상관없는 두 글자 묶음", () => {
    assert.equal(C.normWords("물이 끓어요! 100°C"), "물이끓어요100c");
    assert.deepEqual([...C.grams("Ab c")], ["ab", "bc"]);
    assert.equal(C.grams("가").size, 0);
  });
  it("overlap: 작은 쪽을 기준으로 겹친 비율", () => {
    assert.equal(C.overlap(new Set(["a", "b", "c"]), new Set(["b", "c", "d", "e"])), 2 / 3);
  });
  it("stripCommon: 대부분의 장에 있는 글자(양식)를 빼고, 뺀 비율을 알려 줘요", () => {
    const list = [new Set(["ab", "cd"]), new Set(["ab", "ef"]), new Set(["ab", "gh"])];
    const r = C.stripCommon(list);
    assert.deepEqual(r.list.map((s) => [...s]), [["cd"], ["ef"], ["gh"]]);
    assert.equal(r.share, 0.5);
    const two = [new Set(["ab"]), new Set(["ab"])];
    assert.deepEqual(C.stripCommon(two), { list: two, share: 0 });
  });
  it("stripCommon: 다섯 장 중 세 장(60%)에 있으면 양식, 두 장이면 내용", () => {
    const five = [["ab", "cd", "x1"], ["ab", "cd", "x2"], ["ab", "x3"], ["x4"], ["x5"]].map((g) => new Set(g));
    assert.deepEqual(C.stripCommon(five).list.map((s) => [...s].sort()), [["cd", "x1"], ["cd", "x2"], ["x3"], ["x4"], ["x5"]]);
  });
});

describe("pairWhy · pairAskWhy · askRows: 화면이 하는 설명과 비교할 장", () => {
  it("붙이지 않은 까닭", () => {
    assert.equal(C.pairWhy({ v: "count", pdf: 5, pptx: 6, hid: 1 }, "PPTX는"), "PDF는 5장, PPTX는 6장이라 같은 자료가 아니에요(숨긴 장 1개는 빼고 셌어요).");
    assert.equal(C.pairWhy({ v: "order", moved: [[2, 3]] }, "PPTX는"), "장 순서가 서로 달라요(PDF 2장의 글자가 PPTX 3장에 있어요). 순서대로 붙이면 다른 장에 붙어요.");
    assert.equal(C.pairWhy({ v: "order", moved: [[2, 3]] }, "이 수업은"), "장 순서가 서로 달라요(PDF 2장의 글자가 이 수업의 3장에 있어요). 순서대로 붙이면 다른 장에 붙어요.");
    assert.equal(C.pairWhy({ v: "text", off: [1, 2, 3, 4, 5], n: 5, tpl: true }, "PPTX는"), "두 파일은 같은 머리글 · 바닥글을 쓰지만 장마다의 내용이 달라요(1 · 2 · 3장 외 2장). 장 수(5장)만 같은 다른 수업 같아요.");
    assert.equal(C.pairWhy({ v: "text", off: [2], n: 5, tpl: false }, "PPTX는"), "장 수(5장)는 같지만 2장의 글자가 서로 달라 다른 자료 같아요.");
  });
  it("교사에게 묻는 말(some · few)", () => {
    assert.equal(C.pairAskWhy({ v: "some", n: 5, off: [2] }), "PDF와 PPTX의 장 수(5장)는 같지만, 2장의 글자가 달라요. PDF로 저장한 뒤 고쳤을 수도, 다른 수업일 수도 있어요. 아래 장을 비교해 보고 같은 수업일 때만 노트를 붙여 주세요.");
    assert.equal(C.pairAskWhy({ v: "few", n: 4, same: true }), "PDF와 PPTX의 장 수(4장)는 같지만, 글자가 적어 같은 자료인지 확인하지 못했어요. 파일 이름은 같아요. 아래 장을 비교해 보고 같은 수업일 때만 노트를 붙여 주세요.");
    assert.equal(C.pairAskWhy({ v: "few", n: 4, look: true }), "PDF와 이 수업의 장 수(4장)는 같지만, 글자가 적어 같은 자료인지 확인하지 못했어요. 아래 장을 비교해 보고 같은 수업일 때만 원래 모양을 넣어 주세요.");
    assert.equal(C.pairAskWhy({ v: "few", n: 4, tpl: true }), "PDF와 PPTX의 장 수(4장)는 같지만, 같은 머리글 · 바닥글을 빼면 장마다의 글자가 적어 같은 자료인지 확인하지 못했어요. 파일 이름도 달라요. 아래 장을 비교해 보고 같은 수업일 때만 노트를 붙여 주세요.");
  });
  it("나란히 보여 줄 장: 다른 장 먼저, 없으면 처음 · 가운데 · 끝", () => {
    assert.deepEqual(C.askRows({ n: 5, v: "few" }), [1, 3, 5]);
    assert.deepEqual(C.askRows({ n: 5, v: "some", off: [2, 4] }), [1, 2, 4]);
    assert.deepEqual(C.askRows({ n: 2, v: "few" }), [1, 2]);
    assert.deepEqual(C.askRows({ n: 1, v: "few" }), [1]);
  });
  it("fewPages: 다른 장 번호는 셋까지만 적어요", () => {
    assert.equal(C.fewPages([4]), "4장");
    assert.equal(C.fewPages([1, 2, 3, 4, 5]), "1 · 2 · 3장 외 2장");
  });
});

describe("sceneNames: 가져온 슬라이드의 새 장면 이름", () => {
  it("슬라이드마다 첫 줄, 길면 24자에서 자르기", () => {
    assert.deepEqual(C.sceneNames([["물의 상태 변화"], ["끓음 관찰하기"], ["정리하기"]]), ["물의 상태 변화", "끓음 관찰하기", "정리하기"]);
    const long = "아주 긴 제목이 들어간 슬라이드는 화면에 다 보이지 않아요";
    assert.equal(C.sceneNames([[long], ["둘"], ["셋"]])[0], C.cutAt(long, 24));
  });
  it("대부분의 장에 있는 줄(양식의 바닥글, 쪽 번호만 다름)과 숫자만 있는 줄은 이름이 되지 않아요", () => {
    const pieces = [["표지", "새솔초 · 1 / 18"], ["12", "실험 준비", "새솔초 · 2 / 18"], ["결과 정리", "새솔초 · 3 / 18"]];
    assert.deepEqual(C.sceneNames(pieces), ["표지", "실험 준비", "결과 정리"]);
  });
  it("제목이 같은 장은 짧은 제목 · 그 장의 줄로, 그 장의 줄이 없으면 차례로", () => {
    const pieces = [["도입: 생각 열기"], ["활동1. 문제 찾기", "역할 나누기"], ["활동1. 문제 찾기", "자료 조사"], ["활동2. 실험", "결과 적기"], ["활동2. 실험"], ["정리"]];
    assert.deepEqual(C.sceneNames(pieces), ["도입: 생각 열기", "활동1 · 역할 나누기", "활동1 · 자료 조사", "활동2 · 결과 적기", "활동2 (2/2)", "정리"]);
  });
  it("글자가 없는 장", () => {
    assert.deepEqual(C.sceneNames([[], ["제목"], []]), ["글자 없는 장 (1/2)", "제목", "글자 없는 장 (2/2)"]);
    assert.deepEqual(C.sceneNames([["12"], ["제목"]]), ["글자 없는 장", "제목"]);
  });
  it("cutAt · numOnly · shortTitle", () => {
    assert.equal(C.cutAt("짧은 말", 10), "짧은 말");
    assert.equal(C.cutAt("가나다 라마바 사아자 차카타", 10), "가나다 라마바…");
    for (const s of ["3 / 18", "p. 12", "12쪽", "", " · "]) assert.equal(C.numOnly(s), true, s);
    for (const s of ["활동1", "1단원 정리"]) assert.equal(C.numOnly(s), false, s);
    assert.equal(C.shortTitle("활동1. 문제 찾기"), "활동1");
    assert.equal(C.shortTitle("도입: 생각 열기"), "도입");
    assert.equal(C.shortTitle("물의 상태 변화 관찰"), "물의 상태");
  });
});

describe("pageLines: pdf.js 글자 조각을 줄로", () => {
  it("줄 끝 표시(hasEOL)나 높이가 바뀌면 새 줄", () => {
    const at = (str, y, eol) => Object.assign({ str }, y == null ? {} : { transform: [1, 0, 0, 1, 10, y] }, eol ? { hasEOL: true } : {});
    const tc = { items: [at("물이", 700), at("끓어요", 700), at("", null, true), at("두 번째", 680), at("줄", 680), at("세 번째 줄", 660), at("  ", 640)] };
    assert.deepEqual(C.pageLines(tc), ["물이 끓어요", "두 번째 줄", "세 번째 줄"]);
    assert.deepEqual(C.pageLines({ items: [] }), []);
  });
});
