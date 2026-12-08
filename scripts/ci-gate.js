// main 보호 규칙이 기다리는 필수 검사(playwright)의 판정이에요(2026-12-02).
// 필요한 작업(단위 시험 unit · 화면/Firebase 시험 browser)이 모두 'success'일 때만 통과하고,
// 하나라도 실패 · 취소 · 건너뜀 · 결과 없음(예상과 달리 돌지 않음)이면 통과하지 않아요(닫힌 쪽으로 판정).
// GitHub Actions: env NEEDS = ${{ toJSON(needs) }}, REQUIRED = "unit,browser". 단위 시험: test-unit/ci-gate.test.js
import { pathToFileURL } from "node:url";

const NAME = { unit: "단위 시험(node:test)", browser: "화면 · Firebase 시험(Playwright)" };

export function gate(needs, required) {
  const lines = [];
  let ok = required.length > 0;
  for (const job of required) {
    const result = needs && needs[job] && typeof needs[job].result === "string" ? needs[job].result : "(없음)";
    const pass = result === "success";
    if (!pass) ok = false;
    lines.push("| " + (NAME[job] || job) + " | `" + job + "` | " + result + " | " + (pass ? "통과" : "**통과 못 함**") + " |");
  }
  return { ok, lines };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let needs = null;
  try { needs = JSON.parse(process.env.NEEDS || "null"); } catch (e) { needs = null; }
  const required = String(process.env.REQUIRED || "").split(",").map((s) => s.trim()).filter(Boolean);
  const { ok, lines } = gate(needs, required);
  const text = ["## 필수 검사(playwright)", "", "| 시험 | 작업 | 결과 | 판정 |", "| --- | --- | --- | --- |", ...lines, "",
    ok ? "모든 시험이 통과했어요." : "하나라도 통과하지 않아 필수 검사가 실패해요. 각 시험의 요약을 보세요."].join("\n") + "\n";
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) { const { appendFileSync } = await import("node:fs"); appendFileSync(process.env.GITHUB_STEP_SUMMARY, text); }
  if (!ok) { console.log("::error::필수 검사 실패: 통과하지 않은 시험이 있어요"); process.exit(1); }
}
