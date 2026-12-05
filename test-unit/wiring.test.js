// 앱이 실제로 이 파일들을 쓰는지 · 같은 함수를 다시 만들지 않았는지 · 화면에 기대지 않는지 확인해요
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { C, CORE_FILES } from "./core.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const html = read("../public/index.html");
const taken = (() => {
  const m = html.match(/const \{([^}]+)\} = window\.NaviCore;/);
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
})();

describe("index.html과 public/core/", () => {
  it("core 파일을 앱 스크립트보다 먼저 불러요", () => {
    const app = html.indexOf("const { " + taken[0]);
    assert.ok(taken.length > 0, "index.html이 window.NaviCore에서 꺼내 쓰는 줄이 있어요");
    for (const f of CORE_FILES) {
      const tag = html.indexOf('<script src="core/' + f + '"></script>');
      assert.ok(tag > 0, f + "를 불러요");
      assert.ok(tag < app, f + "가 앱 스크립트보다 먼저예요");
    }
  });
  it("앱이 꺼내 쓰는 이름은 모두 core에 있어요", () => {
    for (const n of taken) assert.ok(n in C, n);
  });
  it("index.html이 부르는 core 함수는 모두 꺼내 왔어요(빠지면 누를 때 ReferenceError)", () => {
    // 주석을 빼고, 다른 객체의 메서드(db.settle( 같은)는 빼고 봐요
    const code = html.replace(/(^|[^:"'\\])\/\/.*$/gm, "$1");
    for (const n of Object.keys(C).filter((k) => typeof C[k] === "function")) {
      if (new RegExp("(?<![.\\w$])" + n + "\\(").test(code)) assert.ok(taken.includes(n), n + "를 부르는데 window.NaviCore에서 꺼내지 않았어요");
    }
  });
  it("core로 옮긴 함수를 index.html에 다시 만들지 않아요(같은 로직 두 벌 금지)", () => {
    for (const n of Object.keys(C)) {
      const again = new RegExp("(function\\s+" + n + "\\s*\\(|(const|let|var)\\s+" + n + "\\s*=)");
      assert.equal(again.test(html), false, n + "가 index.html에도 있어요");
    }
  });
  it("core 파일은 화면 · 저장소 · 네트워크를 쓰지 않아요", () => {
    for (const f of CORE_FILES) {
      const src = read("../public/core/" + f).split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
      for (const bad of ["document.", "window.", "localStorage", "indexedDB", "fetch(", "render(", "navigator."]) assert.equal(src.includes(bad), false, f + ": " + bad);
    }
  });
});

describe("내 수업 id(2026-12-03, docs/DATA-SAFETY.md)", () => {
  it("새 수업 id는 newMineId 한 곳에서만 만들고, 만든 id는 모두 첫 저장에서 새 수업(mineNew)이에요", () => {
    const def = html.match(/const newMineId = \(\) => \{([^\n]*)\};/);
    assert.ok(def, "newMineId가 있어요");
    assert.match(def[1], /mineNew\.add\(id\)/, "만든 id를 바로 새 수업으로 표시해요(빠지면 파일로 만든 수업의 첫 저장을 ‘지운 수업’으로 봐요)");
    assert.ok(html.indexOf("const mineNew = new Set()") < html.indexOf("const newMineId"), "mineNew를 newMineId보다 먼저 만들어요");
    const code = html.replace(/(^|[^:"'\\])\/\/.*$/gm, "$1");
    assert.equal((code.match(/"m-" \+/g) || []).length, 1, "‘m-’ id를 만드는 곳은 newMineId 하나예요");
  });
});
