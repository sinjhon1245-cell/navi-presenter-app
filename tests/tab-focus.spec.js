// 키보드 Tab으로 칸을 옮기기(main부터 있던 결함, 2026-12-08): 고친 칸을 벗어날 때 화면을 다시 그려, Tab이 가려던 다음 칸이 포커스를 받지 못하고
// 그 뒤 친 글자가 어느 칸에도 들어가지 않았어요. 다시 그리기는 포커스가 옮겨 간 뒤에 하고, 그 칸에 포커스가 남아요
import { test, expect } from "@playwright/test";
import { isPc, watch } from "./helpers.js";

const focused = (page) => page.evaluate(() => { const e = document.activeElement; return { tag: e.tagName, id: e.id || "", val: "value" in e ? e.value : null }; });

test("Tab으로 칸 옮기기: 고친 칸을 벗어나도 다음 칸이 포커스를 받고, 친 글자가 그 칸에 들어가요", async ({ page }, info) => {
  test.skip(!isPc(info), "키보드는 교사 PC에서 봐요");
  const errors = watch(page, []);
  await page.goto("/");
  await page.getByRole("button", { name: "새 수업 만들기" }).first().click();
  const title = page.locator('input[id^="pg-"][id$="-title"]').first();
  await expect(title).toBeVisible();
  await title.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Tab 제목");
  await page.keyboard.press("Tab");
  // 다시 그린 뒤에도 포커스가 페이지(body)로 떨어지지 않고 다음 입력 칸에 있어요
  await expect.poll(async () => (await focused(page)).tag).not.toBe("BODY");
  const next = await focused(page);
  expect(next.id, "다음 칸(장면 입력 칸)").toMatch(/^pg-/);
  expect(next.id).not.toBe(await title.getAttribute("id"));
  expect(["INPUT", "TEXTAREA"]).toContain(next.tag);
  await page.keyboard.type("다음 칸");
  await expect(page.locator("#" + next.id)).toHaveValue(new RegExp("다음 칸"));
  await expect(title).toHaveValue("Tab 제목");
  expect(errors).toEqual([]);
});
