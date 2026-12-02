// GitHub Actions 결과 요약: Playwright JSON 결과를 통과 · 실패 · 불안정 · 건너뜀 · 미실행으로 나눠 실행 화면 요약에 적어요.
// 건너뜀 = 시험 안에서 "이 기기에는 해당 없어요"라고 정한 것(test.skip).
// 미실행 = 돌지 않은 것: 아직 만들지 않은 기능의 시험(test.fixme)이나 중단·시간 초과. 통과로 세지 않아요.
// firebase 묶음(보안 규칙 · 휴대폰 ↔ 교사 PC 실시간 · 저장 비교)은 따로 한 줄 더 적어요.
// NAVI_EXPECT_PROJECTS(쉼표로)가 있으면: 그 프로젝트마다 실제로 돈 시험이 1개 이상이고, 그 밖의 프로젝트는 돌지 않았는지 확인해요.
// 아니면(결과 파일이 없음 포함) 이 단계가 실패해서 필수 검사(playwright)도 통과하지 않아요(예상과 달리 돌지 않은 시험을 통과로 보지 않게).
// 2026-12-02: 화면 크기(프로젝트)별 수, 실패한 시험의 위치와 첫 줄 오류, 불안정한 시험 이름, 오래 걸린 시험 파일을 더했어요(실패 원인 · 시간 분석용)
import { readFileSync, appendFileSync, existsSync } from "node:fs";

const file = "playwright-report/results.json";
const lines = [];
// CI는 화면 시험과 Firebase 시험을 나란히 따로 돌려요(.github/workflows/test.yml). 어느 쪽 요약인지 제목에 적어요
const head = "## 시험 결과" + (process.env.NAVI_PART ? " — " + process.env.NAVI_PART : "");
const sec = (ms) => Math.round(ms / 1000);
const expect = String(process.env.NAVI_EXPECT_PROJECTS || "").split(",").map((x) => x.trim()).filter(Boolean);
const problems = [];
const plain = (s) => String(s || "").replace(/\u001b\[[0-9;]*m/g, "").split("\n").map((x) => x.trim()).filter(Boolean)[0] || "";
if (!existsSync(file)) {
  lines.push(head, "", "**시험이 실행되지 않았어요.** 결과 파일이 없어요(설치나 서버 시작 단계에서 멈췄을 수 있어요).");
  if (expect.length) problems.push("결과 파일이 없어요");
} else {
  const report = JSON.parse(readFileSync(file, "utf8"));
  const n = { passed: 0, failed: 0, flaky: 0, skipped: 0, notRun: 0 };
  const failed = [], flaky = [], notRun = [], notBuilt = new Set(), fb = { passed: 0, other: 0 };
  const byProject = new Map(), byFile = new Map();
  const proj = (p) => byProject.get(p) || byProject.set(p, { passed: 0, failed: 0, flaky: 0, skipped: 0, notRun: 0, ms: 0 }).get(p);
  const walk = (suite) => {
    (suite.suites || []).forEach(walk);
    (suite.specs || []).forEach((spec) => spec.tests.forEach((t) => {
      const name = "[" + t.projectName + "] " + spec.title;
      const where = (spec.file || "") + (spec.line ? ":" + spec.line : "");
      const ran = t.results.filter((r) => r.status !== "skipped");
      const ms = t.results.reduce((a, r) => a + (r.duration || 0), 0);
      const P = proj(t.projectName);
      if (ran.length) P.ran = (P.ran || 0) + 1;
      P.ms += ms;
      byFile.set(spec.file, (byFile.get(spec.file) || 0) + ms);
      if (t.projectName === "firebase") { if (t.status === "expected" && ran.length) fb.passed++; else fb.other++; }
      let k;
      if (t.status === "expected" && ran.length) k = "passed";
      else if (t.status === "unexpected") {
        k = "failed";
        const last = t.results[t.results.length - 1] || {};
        failed.push("- " + name + " — `" + where + "`" + (plain(last.error && last.error.message) ? "<br>" + plain(last.error.message).slice(0, 200) : ""));
      }
      else if (t.status === "flaky") { k = "flaky"; flaky.push("- " + name + " — `" + where + "`"); }
      else if (t.annotations.some((a) => a.type === "skip")) k = "skipped";
      else if (t.annotations.some((a) => a.type === "fixme")) { k = "notRun"; notBuilt.add(spec.title); }
      else { k = "notRun"; notRun.push("- " + name + " — `" + where + "`"); }
      n[k]++;
      P[k]++;
    }));
  };
  report.suites.forEach(walk);
  for (const p of expect) if (!(byProject.get(p) || {}).ran) problems.push("`" + p + "`에서 실제로 돈 시험이 없어요");
  if (expect.length) for (const [p, x] of byProject) if (!expect.includes(p) && x.ran) problems.push("이 실행에 없어야 할 `" + p + "` 시험이 돌았어요");
  lines.push(head, "",
    "| 통과 | 실패 | 불안정(다시 해서 통과) | 건너뜀(그 기기에 해당 없음) | 미실행 |", "| --- | --- | --- | --- | --- |",
    "| " + [n.passed, n.failed, n.flaky, n.skipped, n.notRun].join(" | ") + " |", "",
    "걸린 시간: " + sec(report.stats.duration) + "초");
  // Firebase 시험이 이 실행에 있을 때만(화면 시험만 돈 쪽에는 적지 않아요)
  if (fb.passed + fb.other) lines.push("", "Firebase 에뮬레이터 시험(보안 규칙 · 실시간 · 저장 비교): 통과 " + fb.passed + (fb.other ? " · 통과 못 함 " + fb.other : ""));
  if (failed.length) lines.push("", "### 실패 (위치 · 첫 줄 오류)", ...failed.slice(0, 30));
  if (flaky.length) lines.push("", "### 불안정: 처음에 실패하고 다시 해서 통과", ...flaky);
  if (notBuilt.size) lines.push("", "### 미실행: 아직 만들지 않은 기능 (기기 크기마다 1개씩)", ...[...notBuilt].map((x) => "- " + x));
  if (notRun.length) lines.push("", "### 미실행: 중단·시간 초과", ...notRun.slice(0, 30));
  lines.push("", "### 화면 크기(프로젝트)별", "", "| 프로젝트 | 통과 | 실패 | 불안정 | 건너뜀 | 미실행 | 시험 시간 합(초) |", "| --- | --- | --- | --- | --- | --- | --- |",
    ...[...byProject].map(([p, x]) => "| " + [p, x.passed, x.failed, x.flaky, x.skipped, x.notRun, sec(x.ms)].join(" | ") + " |"));
  // 시험 시간 합은 여러 시험이 동시에 돈 시간을 더한 값이라 ‘걸린 시간’보다 커요. 어느 파일이 시간을 많이 쓰는지 보는 데 써요
  const slow = [...byFile].sort((a, b) => b[1] - a[1]).slice(0, 10);
  lines.push("", "### 오래 걸린 시험 파일 (모든 화면 크기의 시험 시간 합, 위 10개)", "", "| 파일 | 초 |", "| --- | --- |",
    ...slow.map(([f, ms]) => "| `" + f + "` | " + sec(ms) + " |"));
}
if (expect.length) lines.push("", problems.length ? "### 예상과 다름 — 이 단계는 실패로 끝나요" : "예상한 프로젝트(" + expect.join(" · ") + ")가 모두 실제로 돌았어요.", ...problems.map((x) => "- " + x));
const text = lines.join("\n") + "\n";
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
if (problems.length) { console.log("::error::예상과 다름: " + problems.join(" / ")); process.exit(1); }
