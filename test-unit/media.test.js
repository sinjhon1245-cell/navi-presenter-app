// 영상 주소 · 안전한 주소 · 파일 종류(public/core/media.js). 앱이 쓰는 함수 그대로 시험해요
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { C } from "./core.js";

const ID = "dQw4w9WgXcQ";

describe("ytId: YouTube 주소에서 영상 id(11자)", () => {
  it("여러 모양의 YouTube 주소를 알아봐요", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=" + ID,
      "https://www.youtube.com/watch?list=PL123&v=" + ID + "&t=30",
      "https://m.youtube.com/watch?v=" + ID,
      "https://youtu.be/" + ID + "?t=90",
      "https://www.youtube.com/shorts/" + ID,
      "https://www.youtube.com/embed/" + ID,
      "https://www.youtube.com/live/" + ID,
      "https://www.youtube-nocookie.com/embed/" + ID + "?start=5",
      "HTTPS://WWW.YOUTUBE.COM/watch?v=" + ID
    ]) assert.equal(C.ytId(u), ID, u);
  });
  it("YouTube가 아니거나 id가 짧으면 빈 글자", () => {
    for (const u of ["https://vimeo.com/123456", "https://www.youtube.com/watch?v=short", "https://example.com/watch?v=" + ID.slice(0, 5), "", null, undefined, 42])
      assert.equal(C.ytId(u), "", String(u));
  });
});

describe("ytStart: 주소에 적힌 시작 시각(초)", () => {
  it("t=90 · t=90s · t=1m30s · t=1h2m3s · start=45 · #t=2m", () => {
    assert.equal(C.ytStart("https://youtu.be/" + ID + "?t=90"), 90);
    assert.equal(C.ytStart("https://youtu.be/" + ID + "?t=90s"), 90);
    assert.equal(C.ytStart("https://www.youtube.com/watch?v=" + ID + "&t=1m30s"), 90);
    assert.equal(C.ytStart("https://www.youtube.com/watch?v=" + ID + "&t=1h2m3s"), 3723);
    assert.equal(C.ytStart("https://www.youtube.com/embed/" + ID + "?start=45"), 45);
    assert.equal(C.ytStart("https://www.youtube.com/watch?v=" + ID + "#t=2m"), 120);
    assert.equal(C.ytStart("https://youtu.be/" + ID + "?si=abc&t=15"), 15);
  });
  it("시작 시각이 없거나 읽을 수 없으면 0", () => {
    for (const u of ["https://youtu.be/" + ID, "https://youtu.be/" + ID + "?t=abc", "", null, undefined]) assert.equal(C.ytStart(u), 0, String(u));
  });
});

describe("safeUrl: 화면에 넣어도 되는 주소만(http · https · blob)", () => {
  it("http · https · blob 주소는 그대로", () => {
    for (const u of ["https://example.com/a?b=1", "http://example.com", "HTTPS://EXAMPLE.COM", "blob:https://example.com/123"]) assert.equal(C.safeUrl(u), u);
  });
  it("javascript: · data: · 앞 공백 · 빈 값은 빈 글자", () => {
    for (const u of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,<b>x</b>", " https://example.com", "ftp://example.com", "", null, undefined])
      assert.equal(C.safeUrl(u), "", String(u));
  });
});

describe("isPdfFile · isPptxFile: 고른 파일의 종류", () => {
  it("PDF는 이름(.pdf) 또는 종류(application/pdf)로", () => {
    assert.equal(C.isPdfFile({ name: "수업.PDF" }), true);
    assert.equal(C.isPdfFile({ name: "scan", type: "application/pdf" }), true);
    assert.equal(C.isPdfFile({ name: "수업.pptx", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }), false);
    assert.equal(C.isPdfFile(null), false);
    assert.equal(C.isPdfFile(undefined), false);
  });
  it("PPTX는 이름(.pptx)으로만(예전 .ppt는 아니에요)", () => {
    assert.equal(C.isPptxFile({ name: "수업.PPTX" }), true);
    assert.equal(C.isPptxFile({ name: "수업.ppt" }), false);
    assert.equal(C.isPptxFile({ name: "pptx" }), false);
    assert.equal(C.isPptxFile({}), false);
    assert.equal(C.isPptxFile(null), false);
  });
});
