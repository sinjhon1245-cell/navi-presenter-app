// 내 수업 저장의 판 확인 · 임시 판(public/core/mine-sync.js, docs/DATA-SAFETY.md). 앱이 쓰는 함수 그대로 시험해요
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { C } from "./core.js";

const body = (title, n) => ({ v: 1, kind: "mine", myId: "m-1", title, pages: Array.from({ length: n }, (_, i) => ({ id: "p" + i, label: "장면 " + (i + 1) })), res: [] });
const doc = (title, n, at) => Object.assign(body(title, n), { at, made: 100 });

describe("같은 내용 · 지문", () => {
  it("칸 순서 · undefined 칸과 상관없이 같은 내용", () => {
    assert.equal(C.sameBody({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2, d: undefined }], a: 1 }), true);
    assert.equal(C.sameBody({ a: [1, 2] }, { a: [2, 1] }), false);
    assert.equal(C.stableJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
  });
  it("서버 문서의 내용은 고친 시각 · 만든 시각을 빼고 봐요", () => {
    assert.deepEqual(C.bodyOf({ title: "x", at: 5, made: 1 }), { title: "x" });
    assert.equal(C.bodyHash(C.bodyOf(doc("가", 2, 9))), C.bodyHash(body("가", 2)));
    assert.deepEqual(C.verOf(doc("가", 2, 9)), { at: 9, h: C.bodyHash(body("가", 2)) });
    assert.equal(C.verOf({ title: "x" }).at, 0);
  });
});

describe("decideDel: 지워도 되는지(2026-12-04, 거래 안에서 서버 문서를 읽고 판정)", () => {
  const seen = C.verOf(doc("원래", 1, 1000));
  it("지울지 물을 때 본 판이면 지워요", () => {
    assert.equal(C.decideDel(doc("원래", 1, 1000), [seen]), "delete");
  });
  it("그 뒤 다른 창 · 기기가 고쳤으면(시각이나 내용이 다름) 지우지 않고 다시 물어요", () => {
    assert.equal(C.decideDel(doc("원래", 2, 2000), [seen]), "changed");
    assert.equal(C.decideDel(doc("원래", 2, 1000), [seen]), "changed", "같은 밀리초여도 내용이 다르면");
    assert.equal(C.decideDel(doc("원래", 1, 2000), [seen]), "changed", "내용이 같아도 다른 판");
    assert.equal(C.decideDel(doc("원래", 1, 1000), []), "changed", "본 판이 없으면 지우지 않음");
    assert.equal(C.decideDel(doc("원래", 1, 1000), [null]), "changed");
  });
  it("이 창이 저장한 판(본 판 목록에 함께)이면 지워요", () => {
    const mine = C.verOf(doc("이 창이 고침", 2, 3000));
    assert.equal(C.decideDel(doc("이 창이 고침", 2, 3000), [seen, mine]), "delete");
  });
  it("서버에 없으면(이미 지움 · 아직 저장 전) 지울 것이 없어요", () => {
    assert.equal(C.decideDel(null, [seen]), "gone");
  });
});

describe("decide: 저장해도 되는지(거래 안에서 서버 문서를 읽고 판정)", () => {
  const base = C.verOf(doc("원래", 1, 1000));
  it("서버가 이 창이 아는 판 그대로면 write", () => {
    assert.equal(C.decide(doc("원래", 1, 1000), body("고침", 1), [base], false), "write");
  });
  it("서버가 이미 이 내용이면 done(응답만 잃은 저장 · 같은 수정) — 다시 쓰지 않아요", () => {
    assert.equal(C.decide(doc("고침", 1, 2000), body("고침", 1), [base], false), "done");
  });
  it("보냈지만 답을 못 받은 판이 서버에 있고, 그 뒤에 더 고쳤으면 write(내 판으로 알아봐요)", () => {
    const sent = C.verOf(doc("고침", 1, 2000));
    assert.equal(C.decide(doc("고침", 1, 2000), body("더 고침", 2), [base, sent], false), "write");
  });
  it("다른 창 · 기기 · 옛 앱이 고친 판이면 conflict(덮지 않아요)", () => {
    assert.equal(C.decide(doc("남이 고침", 2, 1500), body("고침", 1), [base], false), "conflict");
  });
  it("같은 밀리초라도 내용이 다르면 conflict(at만 보지 않아요)", () => {
    assert.equal(C.decide(doc("남이 고침", 2, 1000), body("고침", 1), [base], false), "conflict");
  });
  it("기기 시계가 달라 남의 at이 더 작아도 크기가 아니라 같은지로 판정", () => {
    assert.equal(C.decide(doc("남이 고침", 1, 10), body("고침", 1), [base], false), "conflict");
  });
  it("서버에 없음: 새 수업이면 write, 있던 수업이면 deleted", () => {
    assert.equal(C.decide(null, body("새", 1), [], true), "write");
    assert.equal(C.decide(null, body("고침", 1), [base], false), "deleted");
  });
  it("새 수업인데 서버에 이미 있으면: 같은 내용이면 done(앞 저장이 들어감), 다르면 conflict", () => {
    assert.equal(C.decide(doc("새", 1, 5), body("새", 1), [], true), "done");
    assert.equal(C.decide(doc("다름", 1, 5), body("새", 1), [], true), "conflict");
  });
  it("at이 없는 옛 문서도 내용 지문으로 판정", () => {
    const old = C.bodyOf(doc("옛", 1, 0));
    assert.equal(C.decide(old, body("고침", 1), [C.verOf(old)], false), "write");
  });
  it("nextAt: 지금 시각, 아는 판과 같으면 1씩 비켜요", () => {
    assert.equal(C.nextAt(1000, [{ at: 900 }]), 1000);
    assert.equal(C.nextAt(1000, [{ at: 1000 }, { at: 1001 }]), 1002);
  });
});

describe("임시 판(복구용): 계정별 · 페이지별 · 수업별", () => {
  it("열쇠는 계정마다 따로(로그인 전은 끝이 없음), 항목은 창 × 수업", () => {
    assert.equal(C.pendingKey("uidA"), "navi-mine-pending-uidA");
    assert.equal(C.pendingKey(""), "navi-mine-pending");
    assert.notEqual(C.pendingKey("uidA"), C.pendingKey("uidB"));
    assert.equal(C.entryKey("t1", "m-1"), "t1:m-1");
  });
  it("열쇠는 열린 페이지마다 하나(쓰는 곳이 하나), 그 계정의 열쇠만 알아봐요", () => {
    assert.equal(C.journalKey("uidA", "p1"), "navi-mine-pending-uidA~p1");
    assert.equal(C.journalKey("", "p1"), "navi-mine-pending~p1");
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending-uidA~p1"), "p1");
    assert.equal(C.pageOfKey("", "navi-mine-pending~p1"), "p1");
    // 다른 계정 · 이름이 겹치는 계정 · 로그인 전 · 다른 값의 열쇠는 아니에요
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending-uidB~p1"), "");
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending-uidAB~p1"), "");
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending~p1"), "");
    assert.equal(C.pageOfKey("", "navi-mine-pending-uidA~p1"), "");
    assert.equal(C.pageOfKey("uid", "navi-mine-pending-uid~A~p1"), "");
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending-uidA"), "");
    assert.equal(C.pageOfKey("uidA", "navi-mine-pending-uidA~"), "");
    assert.equal(C.pageOfKey("uidA", "navi-last-uidA"), "");
    assert.equal(C.pageOfKey("uidA", null), "");
  });
  it("모양이 틀린 값은 빈 것으로 읽고, 맞는 항목만 남겨요", () => {
    assert.deepEqual(C.readJournal("{깨짐"), { v: 1, items: {} });
    assert.deepEqual(C.readJournal(null), { v: 1, items: {} });
    const j = C.readJournal(JSON.stringify({ v: 1, items: { "t:m": { id: "m", body: {}, known: [] }, bad: { id: 3 } } }));
    assert.deepEqual(Object.keys(j.items), ["t:m"]);
  });
  it("고칠 때마다 그 창 · 그 수업 항목을 덮고, 처음 아는 판은 이어 가요", () => {
    const base = C.verOf(doc("원래", 1, 1000));
    let j = C.putEntry({ v: 1, items: {} }, "t1", "m-1", body("a", 1), [base], false, 10, "제목");
    j = C.putEntry(j, "t1", "m-1", body("b", 1), [], false, 20, "제목");
    j = C.putEntry(j, "t2", "m-1", body("c", 1), [base], false, 30, "제목");
    assert.equal(Object.keys(j.items).length, 2);
    assert.equal(j.items["t1:m-1"].body.title, "b");
    assert.deepEqual(j.items["t1:m-1"].known, [base]);
    assert.equal(j.items["t2:m-1"].body.title, "c");
  });
  it("보낸 판을 더해 두고, 서버가 확인하면: 그 사이 안 고쳤으면 지우고 더 고쳤으면 남겨요", () => {
    const base = C.verOf(doc("원래", 1, 1000)), sent = { at: 2000, h: C.bodyHash(body("a", 1)) };
    let j = C.putEntry({ v: 1, items: {} }, "t1", "m-1", body("a", 1), [base], false, 10);
    j = C.markSent(j, "t1", "m-1", sent);
    assert.deepEqual(j.items["t1:m-1"].known, [base, sent]);
    assert.deepEqual(C.settle(j, "t1", "m-1", body("a", 1), sent, 10).items, {});
    const more = C.putEntry(j, "t1", "m-1", body("a2", 1), [], false, 11);
    const left = C.settle(more, "t1", "m-1", body("a", 1), sent, 10);
    assert.equal(left.items["t1:m-1"].body.title, "a2");
    assert.deepEqual(left.items["t1:m-1"].known, [sent]);
  });
  it("저장 공간이 모자라 새 임시 판을 못 적어 예전 판이 남았어도, 서버가 그 뒤의 판을 확인하면 예전 판을 지워요(나중에 예전 판으로 덮지 않게)", () => {
    const base = C.verOf(doc("원래", 1, 1000));
    const j = C.putEntry({ v: 1, items: {} }, "t1", "m-1", body("첫 수정", 1), [base], false, 10);
    // 둘째 수정(고친 시각 20)은 임시 판에 못 적었고, 그 내용이 서버에 저장됨
    const v2 = { at: 3000, h: C.bodyHash(body("둘째 수정", 2)) };
    assert.deepEqual(C.settle(j, "t1", "m-1", body("둘째 수정", 2), v2, 20).items, {});
    // 보낸 것보다 나중에 고친 항목은 남겨요
    const later = C.putEntry(j, "t1", "m-1", body("셋째 수정", 3), null, false, 30);
    assert.equal(C.settle(later, "t1", "m-1", body("둘째 수정", 2), v2, 20).items["t1:m-1"].body.title, "셋째 수정");
  });
  it("닫힌 페이지의 항목은 이 페이지의 것이 되고(아는 판 · 새 수업 표시는 그대로), 이 페이지에 같은 수업이 있으면 덮지 않고 따로 남아요", () => {
    const k1 = [{ at: 5, h: "a" }];
    const mine = C.putEntry({ v: 1, items: {} }, "self", "m-1", body("이 페이지", 1), [], false, 9);
    let theirs = C.putEntry({ v: 1, items: {} }, "dead", "m-1", body("닫힌 창 m-1", 1), k1, false, 3);
    theirs = C.putEntry(theirs, "dead", "m-2", body("닫힌 창 m-2", 1), k1, true, 4);
    const j = C.adoptJournal(mine, theirs, "self");
    assert.deepEqual(Object.keys(j.items).sort(), ["dead:m-1", "self:m-1", "self:m-2"]);
    assert.equal(j.items["self:m-1"].body.title, "이 페이지");
    assert.equal(j.items["dead:m-1"].body.title, "닫힌 창 m-1");
    assert.equal(j.items["self:m-2"].tab, "self");
    assert.deepEqual(j.items["self:m-2"].known, k1);
    assert.equal(j.items["self:m-2"].isNew, true);
    // 넘겨준 값은 바꾸지 않아요
    assert.deepEqual(Object.keys(mine.items), ["self:m-1"]);
    assert.equal(theirs.items["dead:m-2"].tab, "dead");
  });
  it("이 페이지가 이미 화면에 연 수업(hold)은 이 페이지의 것으로 바꾸지 않고 원래 열쇠로 남겨요(화면의 판에 덮이지 않게)", () => {
    const theirs = C.putEntry(C.putEntry({ v: 1, items: {} }, "dead", "m-1", body("닫힌 창 m-1", 1), [], false, 3), "dead", "m-2", body("닫힌 창 m-2", 1), [], false, 4);
    const j = C.adoptJournal({ v: 1, items: {} }, theirs, "self", ["m-1"]);
    assert.deepEqual(Object.keys(j.items).sort(), ["dead:m-1", "self:m-2"]);
  });
  it("두 닫힌 페이지가 같은 수업을 남겼으면 하나는 이 페이지의 것, 하나는 원래 열쇠로 — 둘 다 남아요", () => {
    const a = C.putEntry({ v: 1, items: {} }, "p1", "m-1", body("첫 창", 1), [], false, 1);
    const b = C.putEntry({ v: 1, items: {} }, "p2", "m-1", body("둘째 창", 1), [], false, 2);
    const j = C.adoptJournal(C.adoptJournal({ v: 1, items: {} }, a, "self"), b, "self");
    assert.deepEqual(Object.keys(j.items).sort(), ["p2:m-1", "self:m-1"]);
    assert.deepEqual(Object.values(j.items).map((e) => e.body.title).sort(), ["둘째 창", "첫 창"]);
  });
  it("30일 지난 항목은 ‘오래됨’(저절로 지우지 않고 교사가 골라요)", () => {
    const day = 24 * 3600 * 1000;
    assert.equal(C.isOld({ at: 0 }, 31 * day), true);
    assert.equal(C.isOld({ at: 0 }, 29 * day), false);
  });
});
