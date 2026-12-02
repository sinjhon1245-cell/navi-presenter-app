// 수업 자료(장면) 데이터: 단계 나누기 · 기본 정리 · 장면 글자 · 파일 id(public/core/deck.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { C } from "./core.js";

const stagesOf = (n) => Array.from({ length: n }, (_, i) => C.stageOf({}, i, n));

describe("stageOf: 장면의 단계(도입 · 전개 · 정리)", () => {
  it("교사가 정한 단계는 그대로", () => {
    assert.deepEqual(C.STAGES, ["도입", "전개", "정리"]);
    assert.equal(C.stageOf({ stage: "정리" }, 0, 10), "정리");
    assert.equal(C.stageOf({ stage: "도입" }, 9, 10), "도입");
  });
  it("정하지 않았으면 장 순서로: 짧은 수업은 모두 전개, 길면 앞 20% 도입 · 뒤 20% 정리", () => {
    assert.deepEqual(stagesOf(1), ["전개"]);
    assert.deepEqual(stagesOf(3), ["전개", "전개", "전개"]);
    assert.deepEqual(stagesOf(4), ["도입", "전개", "전개", "전개"]);
    assert.deepEqual(stagesOf(5), ["도입", "전개", "전개", "전개", "정리"]);
    assert.deepEqual(stagesOf(10), ["도입", "도입", "전개", "전개", "전개", "전개", "전개", "전개", "정리", "정리"]);
  });
  it("모르는 단계 이름은 없는 것과 같아요", () => {
    assert.equal(C.stageOf({ stage: "기타" }, 0, 10), "도입");
  });
});

describe("heuristic: AI 없이 하는 기본 정리", () => {
  it("단계를 붙이고, 물음표로 끝나는 제목은 핵심 발화로", () => {
    const list = [{ id: "a", title: "물은 언제 끓을까?" }, { id: "b", title: "관찰", say: ["원래 하던 말"] }, { id: "c", label: "정리하기？" }, { id: "d", title: "실험 순서" }];
    const out = C.heuristic(list);
    assert.deepEqual(out.map((p) => p.stage), ["도입", "전개", "전개", "전개"]);
    assert.deepEqual(out.map((p) => p.say), [["물은 언제 끓을까?"], ["원래 하던 말"], ["정리하기？"], []]);
    for (const p of out) { assert.deepEqual(p.concepts, []); assert.deepEqual(p.rec, []); assert.equal(p.want, ""); }
    assert.equal(out[1].id, "b");
  });
  it("넘겨준 장면은 바꾸지 않고 새 장면을 돌려줘요", () => {
    const list = [{ id: "a", title: "왜 그럴까?", concepts: ["끓음"], rec: ["r1"], want: "이해" }];
    const out = C.heuristic(list);
    assert.equal(list[0].stage, undefined);
    assert.equal(list[0].say, undefined);
    assert.notEqual(out[0], list[0]);
    assert.deepEqual(out[0].concepts, ["끓음"]);
    assert.deepEqual(out[0].rec, ["r1"]);
    assert.equal(out[0].want, "이해");
  });
  it("핵심 발화로 옮기는 제목은 100자까지", () => {
    const long = "가".repeat(120) + "?";
    assert.equal(C.heuristic([{ title: long }])[0].say[0].length, 100);
  });
});

describe("textOf: 장면의 글자(검색 · 짝 맞추기용)", () => {
  it("만든 장면(layout)은 제목 · 부제 · 표 · 보기 · 목록 · 뜻풀이를 잇고, 빈 것은 빼요", () => {
    const p = { layout: "quiz", title: "T", sub: "S", rows: [["a", "b"], ["c"]], choices: ["x", "y"], items: ["i1", "i2"], defs: [["k", "v"]] };
    assert.equal(C.textOf(p), "T · S · a b / c · x y · i1 / i2 · k: v");
    assert.equal(C.textOf({ layout: "cover", title: "표지" }), "표지");
  });
  it("가져온 장면은 글자(text)가 있으면 그것, 없으면 제목과 줄", () => {
    assert.equal(C.textOf({ text: "원문 그대로", title: "무시" }), "원문 그대로");
    assert.equal(C.textOf({ title: "제목", lines: ["가", "나"] }), "제목 · 가 / 나");
    assert.equal(C.textOf({}), "");
  });
});

describe("fidsOf: 수업이 쓰는 이 브라우저의 파일 id", () => {
  it("수업 파일 · 장면 그림 · 수업 자료의 f- id만, 한 번씩", () => {
    const deck = { file: { fid: "f-aaa" }, pages: [{ fid: "f-bbb" }, { fid: "f-aaa" }, {}], res: [{ fid: "f-ccc" }, { fid: "x-1" }, { fid: 42 }, { link: "https://example.com" }] };
    assert.deepEqual(C.fidsOf(deck), ["f-aaa", "f-bbb", "f-ccc"]);
  });
  it("수업이 없거나 비어 있으면 빈 목록", () => {
    assert.deepEqual(C.fidsOf(null), []);
    assert.deepEqual(C.fidsOf(undefined), []);
    assert.deepEqual(C.fidsOf({}), []);
  });
});
