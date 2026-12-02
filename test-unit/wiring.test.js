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
