// 필수 검사(playwright)의 판정(scripts/ci-gate.js): 세 시험이 모두 통과할 때만 통과하는지
// (앱 로직은 아니지만, 이 판정이 틀리면 실패한 PR이 main에 들어갈 수 있어서 단위 시험으로 지켜요)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gate } from "../scripts/ci-gate.js";

const REQ = ["unit", "browser"];
const needs = (unit, browser) => ({ unit: { result: unit, outputs: {} }, browser: { result: browser, outputs: {} } });

describe("ci-gate: 필수 검사 판정", () => {
  it("단위 시험과 화면 · Firebase 시험(두 줄 모두)이 성공일 때만 통과", () => {
    assert.equal(gate(needs("success", "success"), REQ).ok, true);
  });
  it("하나라도 실패 · 취소 · 건너뜀이면 통과하지 않아요", () => {
    for (const bad of ["failure", "cancelled", "skipped"]) {
      assert.equal(gate(needs(bad, "success"), REQ).ok, false, "unit " + bad);
      assert.equal(gate(needs("success", bad), REQ).ok, false, "browser " + bad);
    }
  });
  it("작업 결과가 없으면(예상과 달리 돌지 않음) 통과하지 않아요", () => {
    assert.equal(gate({ browser: { result: "success" } }, REQ).ok, false);
    assert.equal(gate({}, REQ).ok, false);
    assert.equal(gate(null, REQ).ok, false);
    assert.equal(gate({ unit: {}, browser: { result: "success" } }, REQ).ok, false);
  });
  it("기다릴 작업 목록이 비면 통과하지 않아요(설정 실수)", () => {
    assert.equal(gate(needs("success", "success"), []).ok, false);
  });
  it("판정 표에 작업마다 한 줄", () => {
    const r = gate(needs("success", "failure"), REQ);
    assert.equal(r.lines.length, 2);
    assert.match(r.lines[1], /browser.*failure.*통과 못 함/);
  });
});
