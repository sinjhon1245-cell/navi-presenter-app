// 내 수업 저장의 데이터 안정성(2026-12-02, docs/DATA-SAFETY.md 3절 S1–S33). Firebase 에뮬레이터(가짜 프로젝트 demo-navi)에서만 돌아요.
// A: 저장이 끝나기 전에 탭 · 브라우저를 닫거나 새로고침해도 수정이 남아야 해요(이 브라우저의 임시 판 → 다시 열면 계정에 저장)
// B: 여러 탭 · 기기에서 같은 수업을 고쳐도 조용히 덮지 않아야 해요(거래 안에서 판을 확인하고 저장, 부딪히면 둘 다 남기고 묻기)
// 고치기 전 앱에서 실패하는 것을 먼저 확인했어요(결과는 PR 설명). 실제 교사 계정 · 운영 데이터는 쓰지 않아요
import { test, expect } from "@playwright/test";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { watch, fixture, lesson, copyLesson, rowAction, openMore, startFromPrep } from "./helpers.js";
import { EMU, PROJECT, PC, PHONE, needEmulator, email, device, lastingDevice, signIn, pcLinked, uidAfterSignIn } from "./firebase-helpers.js";

needEmulator();
test.describe.configure({ timeout: 180000 });

const ADMIN = { Authorization: "Bearer owner" };
const docUrl = (p) => "http://" + EMU + "/v1/projects/" + PROJECT + "/databases/(default)/documents/" + p;
const val = (d, k) => { const v = d && d.fields && d.fields[k]; return v ? Object.values(v)[0] : undefined; };
const nPages = (d) => (((d.fields.pages || {}).arrayValue || {}).values || []).length;
// 관리자 권한(에뮬레이터만)으로 그 교사의 내 수업을 ‘제목:장면 수’로, 제목 순서대로
async function decks(uid) {
  const r = await fetch(docUrl("teachers/" + uid + "/decks") + "?pageSize=300", { headers: ADMIN });
  const j = r.ok ? await r.json() : {};
  return (j.documents || []).map((d) => val(d, "title") + ":" + nPages(d)).sort();
}
async function deckIdOf(uid, title) {
  const r = await fetch(docUrl("teachers/" + uid + "/decks") + "?pageSize=300", { headers: ADMIN });
  const j = r.ok ? await r.json() : {};
  const d = (j.documents || []).find((x) => val(x, "title") === title);
  return d ? d.name.split("/").pop() : "";
}
const real = (errors) => errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|net::|permission-denied|Missing or insufficient permissions|Failed to fetch|unavailable|Could not reach Cloud Firestore|WebChannel|transport errored|Load failed/i.test(e));
const rows = (page) => page.locator(".mylib .mrow");
const save = (page) => page.locator(".sbar .save");
const conflictPop = (page) => page.locator('.pop[aria-label="저장 충돌"]');
const addScene = (page) => page.getByRole("button", { name: "+ 장면 추가" }).click();
async function setTitle(page, t) { await page.locator("#ls-title").fill(t); await page.locator("#ls-title").blur(); await expect(page.locator(".sbar-title b")).toHaveText(t); }
async function newLesson(page, title) {
  await page.getByRole("tab", { name: "내 수업" }).click();
  await page.getByRole("button", { name: "새 수업 만들기" }).click();
  await expect(page.locator(".flow3")).toBeVisible();
  await setTitle(page, title);
}
async function openLesson(page, title) {
  await page.getByRole("tab", { name: "내 수업" }).click();
  await rows(page).filter({ hasText: title }).locator(".m-open").click();
  await expect(page.locator(".sbar-title b")).toHaveText(title);
}
async function teacher(browser, errors, who) {
  const pc = await device(browser, PC, errors);
  await pc.page.goto("/");
  await signIn(pc.page, who);
  await pcLinked(pc.page);
  pc.uid = await uidAfterSignIn(pc.page);
  return pc;
}
// 같은 브라우저(같은 로그인 · 같은 이 브라우저 저장소)의 새 탭
async function newTab(ctx, errors) { const p = await ctx.newPage(); watch(p, errors); await p.goto("/"); return p; }
// 그 페이지의 Firestore 쓰기를 막아요: 고치기 전 앱의 setDoc(WebChannel Write)과 고친 뒤의 거래 커밋(documents:commit)
const holdWrites = (page) => page.route(/google\.firestore\.v1\.Firestore\/Write|documents:commit/, (r) => r.abort());
const settled = (page) => expect.poll(async () => (await save(page).textContent()) || "", { timeout: 30000 }).not.toMatch(/저장하는 중|기다리는 중/);
const pendingItems = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf("navi-mine-pending") === 0)
  .reduce((n, k) => { try { return n + Object.keys(JSON.parse(localStorage.getItem(k)).items || {}).length; } catch (e) { return n; } }, 0));

test("S1 정상 저장: 고치면 계정에 저장되고, 서버가 확인한 뒤 이 브라우저의 임시 판은 남지 않아요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s1"));
  await newLesson(a.page, "S1 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S1 수업:1"]);
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S1 수업:2"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await expect.poll(() => pendingItems(a.page)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S2 저장이 끝나기 전에 탭을 닫아도: 같은 브라우저의 새 탭이 남은 수정을 계정에 저장해요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s2"));
  await newLesson(a.page, "S2 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S2 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await holdWrites(a.page);
  await addScene(a.page);
  await a.page.waitForTimeout(1000);
  expect(await decks(a.uid)).toEqual(["S2 수업:1"]);
  await a.page.close();
  const b = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S2 수업:2"]);
  await expect.poll(() => pendingItems(b)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S3 브라우저를 껐다 켜도(같은 프로필): 남은 수정을 계정에 저장해요", async () => {
  const errors = [], who = email("s3"), dir = mkdtempSync(join(tmpdir(), "navi-s3-"));
  try {
    let a = await lastingDevice(dir, PC, errors);
    await a.page.goto("/");
    await signIn(a.page, who);
    await pcLinked(a.page);
    const uid = await uidAfterSignIn(a.page);
    await newLesson(a.page, "S3 수업");
    await expect.poll(() => decks(uid), { timeout: 15000 }).toEqual(["S3 수업:1"]);
    await expect(save(a.page)).toHaveText("계정에 저장");
    await holdWrites(a.page);
    await addScene(a.page);
    await a.page.waitForTimeout(1000);
    expect(await decks(uid)).toEqual(["S3 수업:1"]);
    const pins = a.pins;
    await a.ctx.close();
    a = await lastingDevice(dir, PC, errors, pins);
    await a.page.goto("/");
    await expect.poll(() => decks(uid), { timeout: 30000 }).toEqual(["S3 수업:2"]);
    await a.ctx.close();
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  expect(real(errors)).toEqual([]);
});

test("S4 인터넷이 끊긴 채 고치고 창을 닫아도: 다시 이어진 뒤 연 창이 계정에 저장해요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s4"));
  await newLesson(a.page, "S4 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S4 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await a.ctx.setOffline(true);
  await addScene(a.page);
  await expect(save(a.page)).toHaveText("저장 기다리는 중");
  await a.page.close();
  await a.ctx.setOffline(false);
  const b = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S4 수업:2"]);
  await expect.poll(() => pendingItems(b)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S5 두 PC: 끊긴 PC에서 고친 것이 다른 PC의 저장을 덮지 않고, 충돌을 알리며 내 수정은 새 수업으로 남겨요", async ({ browser }) => {
  const errors = [], who = email("s5");
  const a = await teacher(browser, errors, who);
  await newLesson(a.page, "S5 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S5 수업:1"]);
  const b = await teacher(browser, errors, who);
  await openLesson(b.page, "S5 수업");
  await b.ctx.setOffline(true);
  await setTitle(b.page, "S5 B가 고침");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S5 수업:2"]);
  await b.ctx.setOffline(false);
  await settled(b.page);
  // A의 장면이 그대로여야 해요(고치기 전 앱: B의 저장이 수업 전체를 덮어 ‘S5 B가 고침:1’)
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S5 수업:2"]);
  await expect(conflictPop(b.page)).toBeVisible();
  await conflictPop(b.page).getByRole("button", { name: "내 수정을 새 수업으로 저장" }).click();
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S5 B가 고침 (내 수정본):1", "S5 수업:2"]);
  await expect.poll(() => pendingItems(b.page)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S6 같은 브라우저의 두 탭: 앞 탭이 저장한 뒤 뒤 탭에서 고쳐도 앞 탭의 수정이 사라지지 않아요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s6"));
  await newLesson(a.page, "S6 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S6 수업:1"]);
  const t2 = await newTab(a.ctx, errors);
  await openLesson(t2, "S6 수업");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S6 수업:2"]);
  await setTitle(t2, "S6 둘째 탭");
  await settled(t2);
  // 둘 다 남아야 해요: 둘째 탭이 새 판을 따라왔으면 서버에 둘 다, 따라오기 전이었으면 충돌을 묻고 서버는 앞 탭 것 그대로
  if (await conflictPop(t2).isVisible()) {
    await expect.poll(() => decks(a.uid)).toEqual(["S6 수업:2"]);
    await conflictPop(t2).getByRole("button", { name: "내 수정을 새 수업으로 저장" }).click();
    await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S6 둘째 탭 (내 수정본):1", "S6 수업:2"]);
  } else {
    await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S6 둘째 탭:2"]);
  }
  expect(real(errors)).toEqual([]);
});

test("S14 탭 복제(같은 탭 id를 가진 채 열림): 복제한 탭과 원래 탭이 같은 수업을 고쳐도 서로의 수정을 덮거나 임시 판을 섞지 않아요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s14"));
  await newLesson(a.page, "S14 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S14 수업:1"]);
  // Chrome의 ‘탭 복제’처럼 sessionStorage(탭 id)를 그대로 가진 새 탭
  const tab = await a.page.evaluate(() => sessionStorage.getItem("navi-tab"));
  const dup = await a.ctx.newPage();
  watch(dup, errors);
  await dup.addInitScript((t) => { if (!sessionStorage.getItem("navi-tab")) sessionStorage.setItem("navi-tab", t); }, tab);
  await dup.goto("/");
  await expect.poll(() => dup.evaluate(() => sessionStorage.getItem("navi-tab"))).not.toBe(tab);
  await openLesson(dup, "S14 수업");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S14 수업:2"]);
  await setTitle(dup, "S14 복제 탭");
  await settled(dup);
  if (await conflictPop(dup).isVisible()) {
    await expect.poll(() => decks(a.uid)).toEqual(["S14 수업:2"]);
    await conflictPop(dup).getByRole("button", { name: "내 수정을 새 수업으로 저장" }).click();
    await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S14 복제 탭 (내 수정본):1", "S14 수업:2"]);
  } else {
    await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S14 복제 탭:2"]);
  }
  expect(real(errors)).toEqual([]);
});

test("S7 저장은 서버에 들어갔는데 답만 잃어도: 다시 보낼 때 이미 저장된 것으로 보고 두 번 쓰거나 충돌로 묻지 않아요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s7"));
  await newLesson(a.page, "S7 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S7 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  // 내 수업 문서(decks/)를 쓰는 거래 커밋만 한 번, 서버에는 보내고(적용됨) 답은 끊어요. 수업을 맡은 PC의 다른 거래(lessons/deck · hub 등)는 그대로
  let lost = 0;
  await a.page.route(/documents:commit/, async (r) => {
    if (lost === 0 && /\/decks\//.test(r.request().postData() || "")) { lost++; await r.fetch().catch(() => {}); await r.abort(); return; }
    await r.continue().catch(() => {});
  });
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S7 수업:2"]);
  await settled(a.page);
  await expect(conflictPop(a.page)).toHaveCount(0);
  expect(await decks(a.uid)).toEqual(["S7 수업:2"]);
  await expect.poll(() => pendingItems(a.page)).toBe(0);
  // 고친 뒤의 저장(거래)이 실제로 ‘들어갔는데 답을 잃은’ 길을 지났는지(고치기 전 앱은 거래를 쓰지 않아 이 길이 없어요 — 그때 같은 문서를
  // 다시 써도 결과가 같아 중복 저장 결함은 없었어요. 이 시험은 새 저장 길을 지켜요)
  expect(lost, "저장 거래의 답을 한 번 잃게 하지 못했어요(시험 조건)").toBe(1);
  expect(real(errors)).toEqual([]);
});

test("S8 저장 거래 사이에 다른 PC가 끼어들면: 확인과 저장이 한 거래라 끼어든 저장을 덮지 않아요", async ({ browser }) => {
  const errors = [], who = email("s8");
  const a = await teacher(browser, errors, who);
  await newLesson(a.page, "S8 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S8 수업:1"]);
  const b = await teacher(browser, errors, who);
  await openLesson(b.page, "S8 수업");
  // B의 저장 커밋을 2초 늦춰요: B가 서버를 읽은 뒤 커밋하기 전에 A가 저장해요
  let held = 0;
  await b.page.route(/documents:commit|google\.firestore\.v1\.Firestore\/Write/, async (r) => {
    if (held === 0) { held++; await new Promise((res) => setTimeout(res, 2500)); }
    await r.continue().catch(() => {});
  });
  await setTitle(b.page, "S8 B가 고침");
  await b.page.waitForTimeout(700);
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toContain("S8 수업:2");
  await settled(b.page);
  await b.page.waitForTimeout(1000);
  // A의 장면이 그대로여야 해요(고치기 전 앱: B의 늦은 저장이 ‘S8 B가 고침:1’로 덮음)
  expect(await decks(a.uid)).toEqual(["S8 수업:2"]);
  await expect(conflictPop(b.page)).toBeVisible();
  expect(real(errors)).toEqual([]);
});

test("S9 로그아웃 · 계정 바꾸기: 저장 못 한 수정은 그 계정에만 남고, 다른 계정에는 보이거나 보내지지 않아요", async ({ browser }) => {
  const errors = [], x = email("s9x"), y = email("s9y");
  const a = await teacher(browser, errors, x);
  const uidX = a.uid;
  await newLesson(a.page, "S9 수업");
  await expect.poll(() => decks(uidX), { timeout: 15000 }).toEqual(["S9 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await holdWrites(a.page);
  await addScene(a.page);
  await a.page.waitForTimeout(1000);
  await a.page.getByRole("tab", { name: "발표 설정" }).click();
  // 저장 못 한 수정이 있으면 바로 로그아웃하지 않고 물어요(고치기 전 앱은 묻지 않고 바로 로그아웃: 그 경우도 아래 데이터 확인으로 이어가요)
  const ask = a.page.locator('.pop[aria-label="저장하지 못한 수정"]');
  const out = a.page.waitForEvent("load", { timeout: 20000 });
  await a.page.locator(".set-layout").getByRole("button", { name: "로그아웃" }).click();
  const asked = await ask.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false);
  if (asked) await ask.getByRole("button", { name: "남기고 로그아웃" }).click();
  await out;
  await a.page.unroute(/google\.firestore\.v1\.Firestore\/Write|documents:commit/);
  // 다른 계정: 앞 계정의 수정이 보이지도, 이 계정으로 보내지지도 않아요
  await signIn(a.page, y);
  await pcLinked(a.page);
  const uidY = await uidAfterSignIn(a.page);
  await a.page.waitForTimeout(2000);
  expect(await decks(uidY)).toEqual([]);
  expect(await decks(uidX)).toEqual(["S9 수업:1"]);
  await expect(conflictPop(a.page)).toHaveCount(0);
  // 앞 계정으로 다시 로그인하면 그 수정을 계정에 저장해요
  await a.page.getByRole("tab", { name: "발표 설정" }).click();
  await Promise.all([a.page.waitForEvent("load"), a.page.locator(".set-layout").getByRole("button", { name: "로그아웃" }).click()]);
  await signIn(a.page, x);
  await pcLinked(a.page);
  await expect.poll(() => decks(uidX), { timeout: 30000 }).toEqual(["S9 수업:2"]);
  // 고친 뒤: 로그아웃 전에 물었어야 해요(위 데이터 확인을 먼저 둬서, 고치기 전 앱에서는 수정이 사라진 것으로 실패해요)
  expect(asked, "저장하지 못한 수정이 있는데 묻지 않고 로그아웃했어요").toBe(true);
  expect(real(errors)).toEqual([]);
});

test("S10 이 브라우저의 저장 공간이 모자라면: 임시로 적지 못했다고 말하고, 계정 저장은 그대로 해요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s10"));
  await a.page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (String(k).indexOf("navi-mine-pending") === 0) throw new DOMException("가득 참", "QuotaExceededError");
      return put.call(this, k, v);
    };
  });
  await a.page.reload();
  await pcLinked(a.page);
  await newLesson(a.page, "S10 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S10 수업:1"]);
  await addScene(a.page);
  // 계정 저장은 그대로 돼요(고치기 전에도 돼요). 그리고 임시 판을 못 적었다고 말해요(고치기 전 앱에는 임시 판이 없어 해당 없음)
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S10 수업:2"]);
  await expect(a.page.getByText("이 브라우저에 임시로 적지 못했어요")).toBeVisible();
  expect(real(errors)).toEqual([]);
});

// 이 브라우저의 임시 판에 적힌 수업 제목들(계정 열쇠 · 창과 상관없이)
const pendingTitles = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf("navi-mine-pending") === 0)
  .flatMap((k) => { try { const j = JSON.parse(localStorage.getItem(k)); return Object.values(j.items || {}).map((e) => e.body && e.body.title); } catch (e) { return []; } }).sort());

test("S15 입력하는 중(칸을 벗어나기 전)에 새로고침하거나 탭을 닫아도: 입력한 글자가 남아 계정에 저장돼요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s15"));
  await newLesson(a.page, "S15 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S15 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  // 1) 입력하는 중에 새로고침(칸을 벗어나지 않아 change는 오지 않아요)
  await a.page.locator("#ls-title").fill("S15 입력 중 새로고침");
  await a.page.reload();
  await pcLinked(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S15 입력 중 새로고침:1"]);
  // 2) 입력하는 중에 탭 닫기
  await openLesson(a.page, "S15 입력 중 새로고침");
  await a.page.locator("#ls-title").fill("S15 입력 중 닫기");
  await a.page.close();
  const b = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S15 입력 중 닫기:1"]);
  await expect.poll(() => pendingItems(b)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S16 저장 공간이 모자라도: 이미 적어 둔 임시 판은 그대로 남고 못 적었다고 알리며, 저장이 확인되면 예전 임시 판은 지워져요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s16"));
  await newLesson(a.page, "S16 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S16 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  // 계정 저장을 막아(서버 확인 전에는 임시 판을 지우지 않아요) 첫 수정을 임시 판에 남겨요
  await holdWrites(a.page);
  await setTitle(a.page, "S16 첫 수정");
  await expect.poll(() => pendingTitles(a.page)).toEqual(["S16 첫 수정"]);
  // 이제 이 브라우저 저장 공간이 가득 차요: 다음 임시 판은 못 적어요
  await a.page.evaluate(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (String(k).indexOf("navi-mine-pending") === 0) throw new DOMException("가득 참", "QuotaExceededError");
      return put.call(this, k, v);
    };
  });
  await setTitle(a.page, "S16 둘째 수정");
  await expect(a.page.getByText("이 브라우저에 임시로 적지 못했어요")).toBeVisible();
  // 이미 적어 둔 첫 수정은 지우거나 바꾸지 않아요
  expect(await pendingTitles(a.page)).toEqual(["S16 첫 수정"]);
  // 계정 저장이 다시 되면 둘째 수정이 저장되고, 그보다 예전인 임시 판은 지워져요(나중에 예전 판으로 덮지 않게)
  await a.page.unroute(/google\.firestore\.v1\.Firestore\/Write|documents:commit/);
  await expect.poll(() => decks(a.uid), { timeout: 40000 }).toEqual(["S16 둘째 수정:1"]);
  await expect.poll(() => pendingTitles(a.page), { timeout: 15000 }).toEqual([]);
  expect(real(errors)).toEqual([]);
});

test("S11 이 변경 전 앱(판 확인 없이 덮음)이 바꾼 뒤에 고쳐도: 그 판을 덮지 않고 물어요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s11"));
  await newLesson(a.page, "S11 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S11 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  const id = await deckIdOf(a.uid, "S11 수업");
  // 옛 앱처럼 판 확인 없이 문서의 제목 · 고친 시각을 바꿔요(관리자 권한, 에뮬레이터만)
  const r = await fetch(docUrl("teachers/" + a.uid + "/decks/" + id) + "?updateMask.fieldPaths=title&updateMask.fieldPaths=at", {
    method: "PATCH", headers: Object.assign({ "Content-Type": "application/json" }, ADMIN),
    body: JSON.stringify({ fields: { title: { stringValue: "S11 옛 앱이 고침" }, at: { integerValue: String(Date.now()) } } })
  });
  expect(r.ok).toBe(true);
  await a.page.waitForTimeout(1500);
  await addScene(a.page);
  await settled(a.page);
  await a.page.waitForTimeout(1000);
  expect(await decks(a.uid)).toEqual(["S11 옛 앱이 고침:1"]);
  await expect(conflictPop(a.page)).toBeVisible();
  expect(real(errors)).toEqual([]);
});

test("S12 지금 앱이 만든 모양의 수업도 그대로 열고 고쳐 저장해요(호환)", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s12"));
  const id = "m-00112233aabbccdd", at = Date.now() - 60000;
  const page = (i) => ({ mapValue: { fields: { id: { stringValue: "p" + i }, n: { integerValue: String(i) }, label: { stringValue: "장면 " + i }, min: { integerValue: "3" },
    layout: { stringValue: "question" }, eye: { stringValue: "" }, title: { stringValue: "장면 " + i }, sub: { stringValue: "" }, notes: { stringValue: "" },
    concepts: { arrayValue: {} }, say: { arrayValue: {} }, rec: { arrayValue: {} }, want: { stringValue: "" } } } });
  const r = await fetch(docUrl("teachers/" + a.uid + "/decks?documentId=" + id), {
    method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, ADMIN),
    body: JSON.stringify({ fields: { v: { integerValue: "1" }, kind: { stringValue: "mine" }, myId: { stringValue: id }, key: { stringValue: "mine:" + id },
      title: { stringValue: "S12 옛 수업" }, tag: { stringValue: "" }, grade: { nullValue: null }, subject: { stringValue: "" }, total: { integerValue: "40" },
      pages: { arrayValue: { values: [page(1)] } }, res: { arrayValue: {} }, at: { integerValue: String(at) }, made: { integerValue: String(at) } } })
  });
  expect(r.ok).toBe(true);
  await a.page.reload();
  await pcLinked(a.page);
  await openLesson(a.page, "S12 옛 수업");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S12 옛 수업:2"]);
  await settled(a.page);
  await expect(conflictPop(a.page)).toHaveCount(0);
  expect(real(errors)).toEqual([]);
});

test("S13 로그인하지 않은 두 탭: 이 브라우저에 저장하는 수업도 앞 탭의 수정을 조용히 덮지 않아요", async ({ browser }) => {
  const errors = [];
  const t1 = await device(browser, PC, errors);
  await t1.page.goto("/");
  await newLesson(t1.page, "S13 수업");
  await expect(save(t1.page)).toHaveText("이 브라우저에 저장");
  const t2 = await newTab(t1.ctx, errors);
  await openLesson(t2, "S13 수업");
  await addScene(t1.page);
  await expect(save(t1.page)).toHaveText("이 브라우저에 저장");
  await setTitle(t2, "S13 둘째 탭");
  await settled(t2);
  await t2.waitForTimeout(800);
  // 이 브라우저(IndexedDB)의 수업을 직접 읽어요
  const stored = await t1.page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("navi-local");
    r.onsuccess = () => { const g = r.result.transaction("lessons").objectStore("lessons").getAll(); g.onsuccess = () => res(g.result.filter((x) => x.kind === "mine").map((x) => x.title + ":" + ((x.deck && x.deck.pages) || []).length).sort()); };
    r.onerror = () => res(["열 수 없음"]);
  }));
  if (await conflictPop(t2).isVisible()) expect(stored).toEqual(["S13 수업:2"]);
  else expect(stored).toEqual(["S13 둘째 탭:2"]);
  expect(real(errors)).toEqual([]);
});

test("S17 충돌에서 ‘내 수정으로 바꾸기’: 다른 판은 새 수업으로 먼저 남기고, 내 수정으로 바꿔요(둘 다 남아요)", async ({ browser }) => {
  const errors = [], who = email("s17");
  const a = await teacher(browser, errors, who);
  await newLesson(a.page, "S17 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S17 수업:1"]);
  const b = await teacher(browser, errors, who);
  await openLesson(b.page, "S17 수업");
  await b.ctx.setOffline(true);
  await setTitle(b.page, "S17 B가 고침");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S17 수업:2"]);
  await b.ctx.setOffline(false);
  await settled(b.page);
  await expect(conflictPop(b.page)).toBeVisible();
  expect(await decks(a.uid)).toEqual(["S17 수업:2"]);
  await conflictPop(b.page).getByRole("button", { name: "내 수정으로 바꾸기(다른 판은 새 수업으로)" }).click();
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S17 B가 고침:1", "S17 수업 (다른 창 판):2"]);
  await expect(conflictPop(b.page)).toHaveCount(0);
  await expect.poll(() => pendingItems(b.page)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S18 로그아웃 때 ‘이 브라우저에서 지우고 로그아웃’: 한 번 더 물은 뒤에만 지우고, 다시 로그인해도 보내지 않아요", async ({ browser }) => {
  const errors = [], who = email("s18");
  const a = await teacher(browser, errors, who);
  const uid = a.uid;
  await newLesson(a.page, "S18 수업");
  await expect.poll(() => decks(uid), { timeout: 15000 }).toEqual(["S18 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await holdWrites(a.page);
  await addScene(a.page);
  await a.page.waitForTimeout(1000);
  await a.page.getByRole("tab", { name: "발표 설정" }).click();
  await a.page.locator(".set-layout").getByRole("button", { name: "로그아웃" }).click();
  const ask = a.page.locator('.pop[aria-label="저장하지 못한 수정"]');
  await expect(ask).toBeVisible({ timeout: 8000 });
  // 첫 단추는 묻기만 해요(아직 지우지 않음)
  await ask.getByRole("button", { name: "이 브라우저에서 지우고 로그아웃" }).click();
  await expect(ask.getByText("되돌릴 수 없어요")).toBeVisible();
  expect(await pendingItems(a.page)).toBe(1);
  // 취소하면 그대로 남고 로그인도 그대로
  await ask.getByRole("button", { name: "취소" }).click();
  await expect(ask.getByRole("button", { name: "남기고 로그아웃" })).toBeVisible();
  expect(await pendingItems(a.page)).toBe(1);
  await ask.getByRole("button", { name: "이 브라우저에서 지우고 로그아웃" }).click();
  await Promise.all([a.page.waitForEvent("load", { timeout: 20000 }), ask.getByRole("button", { name: "지우기 · 로그아웃" }).click()]);
  await a.page.unroute(/google\.firestore\.v1\.Firestore\/Write|documents:commit/);
  expect(await pendingItems(a.page)).toBe(0);
  await signIn(a.page, who);
  await pcLinked(a.page);
  await a.page.waitForTimeout(2000);
  expect(await decks(uid)).toEqual(["S18 수업:1"]);
  expect(real(errors)).toEqual([]);
});

test("S19 충돌에서 ‘나중에’는 아무것도 지우지 않고 남겨 두며, ‘버리기’는 한 번 더 물은 뒤에만 내 수정을 버려요", async ({ browser }) => {
  const errors = [], who = email("s19");
  const a = await teacher(browser, errors, who);
  await newLesson(a.page, "S19 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S19 수업:1"]);
  const b = await teacher(browser, errors, who);
  await openLesson(b.page, "S19 수업");
  await b.ctx.setOffline(true);
  await setTitle(b.page, "S19 B가 고침");
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S19 수업:2"]);
  await b.ctx.setOffline(false);
  await settled(b.page);
  await expect(conflictPop(b.page)).toBeVisible();
  // 나중에: 창만 닫히고 내 수정은 이 브라우저에 그대로, 서버도 그대로
  await conflictPop(b.page).getByRole("button", { name: "나중에" }).click();
  await expect(conflictPop(b.page)).toHaveCount(0);
  await expect(b.page.getByText("저장하지 못한 수정이 1개 있어요")).toBeVisible();
  expect(await pendingItems(b.page)).toBe(1);
  expect(await decks(a.uid)).toEqual(["S19 수업:2"]);
  // 보기 → 버리기… → 취소(아직 그대로) → 버리기… → 버리기
  await b.page.getByRole("button", { name: "보기", exact: true }).click();
  await conflictPop(b.page).getByRole("button", { name: "버리기…" }).click();
  await expect(conflictPop(b.page).getByText("되돌릴 수 없어요")).toBeVisible();
  await conflictPop(b.page).getByRole("button", { name: "취소" }).click();
  expect(await pendingItems(b.page)).toBe(1);
  await conflictPop(b.page).getByRole("button", { name: "버리기…" }).click();
  await conflictPop(b.page).getByRole("button", { name: "버리기", exact: true }).click();
  await expect(conflictPop(b.page)).toHaveCount(0);
  await expect.poll(() => pendingItems(b.page)).toBe(0);
  // 화면은 계정에 있는 판으로 돌아가고, 계정은 그대로
  await expect(b.page.locator(".sbar-title b")).toHaveText("S19 수업");
  await b.page.waitForTimeout(1000);
  expect(await decks(a.uid)).toEqual(["S19 수업:2"]);
  expect(real(errors)).toEqual([]);
});

// 관리자 권한(에뮬레이터만)으로 그 수업 문서를 값만 꺼내요
const plain = (v) => {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(plain);
  if ("mapValue" in v) { const o = {}; for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = plain(x); return o; }
  return undefined;
};
async function deckOf(uid, id) {
  const r = await fetch(docUrl("teachers/" + uid + "/decks/" + id), { headers: ADMIN });
  return r.ok ? plain({ mapValue: { fields: (await r.json()).fields } }) : null;
}
// 이 브라우저의 임시 판(모든 페이지 열쇠)에서 그 수업 항목들의 내용 · 한 계정 열쇠의 항목 수
const pendingBodies = (page, id) => page.evaluate((id) => Object.keys(localStorage).filter((k) => k.indexOf("navi-mine-pending") === 0)
  .flatMap((k) => { try { return Object.values(JSON.parse(localStorage.getItem(k)).items || {}); } catch (e) { return []; } })
  .filter((e) => e.id === id).map((e) => e.body), id);
// (그 계정의 열쇠: 페이지마다 `navi-mine-pending-{UID}~{페이지}`, 이 PR의 앞 판은 `navi-mine-pending-{UID}` 하나)
const pendingOf = (page, uid) => page.evaluate((p) => Object.keys(localStorage).filter((k) => k === p || k.indexOf(p + "~") === 0)
  .reduce((n, k) => { try { return n + Object.keys(JSON.parse(localStorage.getItem(k)).items || {}).length; } catch (e) { return n; } }, 0), "navi-mine-pending-" + uid);

test("S20 수업 칸마다: 입력하자마자(칸을 벗어나기 전) 이 브라우저에 적히고, 칸을 벗어나기 전에 저장을 다시 시도해도 그 글자를 덮지 않아요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s20")), p = a.page;
  await newLesson(p, "S20 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S20 수업:1"]);
  await expect(save(p)).toHaveText("계정에 저장");
  const id = await deckIdOf(a.uid, "S20 수업");
  await holdWrites(p);
  // 하나만 있어야 할 이 수업의 임시 항목을 기다리지 않고 바로 읽어요(입력 이벤트에서 동기로 적었는지)
  const now = async (pick, v, what) => {
    const bodies = await pendingBodies(p, id);
    expect(bodies.length, what + ": 임시 판 항목 수").toBe(1);
    expect(pick(bodies[0]), what).toBe(v);
  };
  // 수업 시간(내 수업 목록의 ‘파일 옵션’ 안): 화면에 연 수업의 시간이에요
  await p.getByRole("tab", { name: "내 수업" }).click();
  await p.locator("#up-box > summary").click();
  await p.locator("#total-min").fill("45");
  await now((b) => String(b.total), "45", "수업 시간");
  await openLesson(p, "S20 수업");
  const more = p.locator("#sp-more");
  if (!(await more.evaluate((d) => d.open))) await more.locator("summary").click();
  const sid = await p.locator(".sp-title").getAttribute("data-page");
  const f = (k) => p.locator("#pg-" + sid + "-" + k);
  const steps = [
    ["수업 이름", p.locator("#ls-title"), "fill", "S20 제목", (b) => b.title],
    ["교과", p.locator("#ls-subject"), "fill", "과학", (b) => b.subject],
    ["학년", p.locator("#ls-grade"), "select", "4", (b) => String(b.grade)],
    ["장면 이름", f("label"), "fill", "S20 장면", (b) => b.pages[0].label],
    ["슬라이드 제목", f("title"), "fill", "S20 슬라이드", (b) => b.pages[0].title],
    ["핵심 발화", f("say"), "fill", "첫 줄\n둘째 줄", (b) => b.pages[0].say.join("\n")],
    ["핵심 개념", f("concepts"), "fill", "증발, 끓음", (b) => b.pages[0].concepts.join(", ")],
    ["단계", f("stage"), "select", "정리", (b) => b.pages[0].stage],
    ["예상 시간", f("min"), "fill", "7", (b) => String(b.pages[0].min)],
    ["장면 영상", f("video"), "fill", "https://youtu.be/S20abcdefgh", (b) => b.pages[0].video],
    ["교사 노트", f("notes"), "fill", "S20 노트(칸을 벗어나지 않음)", (b) => b.pages[0].notes],
  ];
  // 교사처럼 마우스로 칸을 눌러 옮겨요. (Tab으로 옮기면 앞 칸을 벗어날 때 화면을 다시 그려 다음 칸이 포커스를 받지 못해요 — main부터 있던
  // 키보드 문제로 이 PR 밖, docs/DATA-SAFETY.md 4절. Playwright의 fill만 쓰면 그 길을 타서 입력이 어느 칸에도 들어가지 않아요)
  for (const [what, el, how, v, pick] of steps) {
    if (how === "select") await el.selectOption(v); else { await el.click(); await el.fill(v); }
    await now(pick, v, what);
    // 앞 칸을 벗어나며 잡힌 0.4초 뒤 저장이 이 칸을 벗어나기 전에 지나가도, 이 칸의 글자를 임시 판에서 지우면 안 돼요
    await p.waitForTimeout(700);
    await now(pick, v, what + "(0.4초 저장이 지나간 뒤)");
  }
  // 앞 칸들을 벗어날 때마다 저장을 시도했지만 쓰기가 막혀 실패했어요(‘저장 안 됨’, 2 · 4 · 8 · 15초마다 다시 시도. ‘저장 기다리는 중’은
  // 인터넷이 끊겼을 때의 표시예요). 교사 노트는 아직 벗어나지 않았어요
  await expect(save(p)).toHaveText("저장 안 됨", { timeout: 30000 });
  await expect(f("notes")).toBeFocused();
  // 인터넷이 돌아왔다는 신호 → 1초 뒤 저장을 다시 시도해요. 그때 임시 판이 칸을 벗어나기 전의 노트(빈 칸)로 덮이면 안 돼요
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForTimeout(2500);
  await expect(f("notes")).toBeFocused();
  await now((b) => b.pages[0].notes, "S20 노트(칸을 벗어나지 않음)", "다시 시도한 뒤의 교사 노트");
  // 칸을 벗어나지 않은 채 탭을 닫아요 → 같은 브라우저의 새 탭이 모든 칸을 계정에 저장해요
  await p.close();
  const b = await newTab(a.ctx, errors);
  await expect.poll(async () => { const d = await deckOf(a.uid, id); return d && d.pages && d.pages[0].notes; }, { timeout: 30000 }).toBe("S20 노트(칸을 벗어나지 않음)");
  const d = await deckOf(a.uid, id), pg = d.pages[0];
  expect({ title: d.title, subject: d.subject, grade: d.grade, total: d.total }).toEqual({ title: "S20 제목", subject: "과학", grade: 4, total: 45 });
  expect({ label: pg.label, title: pg.title, say: pg.say, concepts: pg.concepts, stage: pg.stage, min: pg.min, video: pg.video })
    .toEqual({ label: "S20 장면", title: "S20 슬라이드", say: ["첫 줄", "둘째 줄"], concepts: ["증발", "끓음"], stage: "정리", min: 7, video: "https://youtu.be/S20abcdefgh" });
  await expect.poll(() => pendingItems(b)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S21 같은 브라우저의 두 탭이 동시에 입력해도: 임시 판이 서로의 쓰기를 잃지 않고, 두 탭을 닫으면 새 탭이 둘 다 저장해요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s21"));
  await newLesson(a.page, "S21 첫 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S21 첫 수업:1"]);
  const t2 = await newTab(a.ctx, errors);
  await newLesson(t2, "S21 둘째 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S21 둘째 수업:1", "S21 첫 수업:1"]);
  await settled(a.page); await settled(t2);
  const id1 = await deckIdOf(a.uid, "S21 첫 수업"), id2 = await deckIdOf(a.uid, "S21 둘째 수업");
  await holdWrites(a.page); await holdWrites(t2);
  // 두 탭이 같은 때에 300번씩 입력해요(입력 이벤트마다 임시 판을 읽고 → 고치고 → 써요). 사이사이 다른 탭에 차례를 넘겨요
  const typeIn = (page, title) => page.evaluate(async (title) => {
    const el = document.getElementById("ls-title");
    for (let i = 1; i <= 300; i++) {
      el.value = title + " " + i;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  }, title);
  await Promise.all([typeIn(a.page, "S21 A"), typeIn(t2, "S21 B")]);
  // 두 탭의 마지막 입력이 모두 임시 판에 있어야 해요(한 열쇠를 함께 쓰면 늦게 쓴 탭이 먼저 읽은 값으로 다른 탭의 것을 덮어요)
  const titles = async (page, id) => (await pendingBodies(page, id)).map((x) => x.title);
  expect(await titles(a.page, id1)).toEqual(["S21 A 300"]);
  expect(await titles(a.page, id2)).toEqual(["S21 B 300"]);
  await a.page.close(); await t2.close();
  const c = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S21 A 300:1", "S21 B 300:1"]);
  await expect.poll(() => pendingItems(c)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S22 브라우저를 다시 켠 뒤 다른 계정으로 바꿔도: 앞 계정의 임시 판은 보이거나 보내지지 않고 그대로 남으며, 그 계정으로 돌아오면 저장해요", async () => {
  const errors = [], x = email("s22x"), y = email("s22y"), dir = mkdtempSync(join(tmpdir(), "navi-s22-"));
  const block = /google\.firestore\.v1\.Firestore\/Write|documents:commit/;
  try {
    let a = await lastingDevice(dir, PC, errors);
    await a.page.goto("/");
    await signIn(a.page, x);
    await pcLinked(a.page);
    const uidX = await uidAfterSignIn(a.page);
    await newLesson(a.page, "S22 수업");
    await expect.poll(() => decks(uidX), { timeout: 15000 }).toEqual(["S22 수업:1"]);
    await expect(save(a.page)).toHaveText("계정에 저장");
    await holdWrites(a.page);
    await addScene(a.page);
    await a.page.waitForTimeout(1000);
    expect(await pendingOf(a.page, uidX)).toBe(1);
    const pins = a.pins;
    await a.ctx.close();
    // 다시 켜요(로그인 유지라 X로 열려요). 이번에도 쓰기를 막아 X의 수정이 아직 계정에 가지 못한 채로 둬요
    a = await lastingDevice(dir, PC, errors, pins);
    await a.ctx.route(block, (r) => r.abort());
    await a.page.goto("/");
    await pcLinked(a.page);
    await a.page.waitForTimeout(1500);
    expect(await decks(uidX)).toEqual(["S22 수업:1"]);
    expect(await pendingOf(a.page, uidX)).toBe(1);
    await a.page.getByRole("tab", { name: "발표 설정" }).click();
    const ask = a.page.locator('.pop[aria-label="저장하지 못한 수정"]');
    await a.page.locator(".set-layout").getByRole("button", { name: "로그아웃" }).click();
    await expect(ask).toBeVisible({ timeout: 8000 });
    await Promise.all([a.page.waitForEvent("load", { timeout: 20000 }), ask.getByRole("button", { name: "남기고 로그아웃" }).click()]);
    await a.ctx.unroute(block);
    // 다른 계정 Y: X의 수정은 보이지도, Y의 계정으로 보내지지도 않고, 이 브라우저의 X 열쇠에 그대로 남아요
    await signIn(a.page, y);
    await pcLinked(a.page);
    const uidY = await uidAfterSignIn(a.page);
    await a.page.waitForTimeout(2000);
    expect(await decks(uidY)).toEqual([]);
    expect(await decks(uidX)).toEqual(["S22 수업:1"]);
    expect(await pendingOf(a.page, uidX)).toBe(1);
    expect(await pendingOf(a.page, uidY)).toBe(0);
    await expect(conflictPop(a.page)).toHaveCount(0);
    await expect(a.page.getByText("저장하지 못한 수정이")).toHaveCount(0);
    // Y는 남은 수정이 없어 묻지 않고 로그아웃해요. X로 돌아오면 그 수정을 X의 계정에 저장해요
    await a.page.getByRole("tab", { name: "발표 설정" }).click();
    await Promise.all([a.page.waitForEvent("load", { timeout: 20000 }), a.page.locator(".set-layout").getByRole("button", { name: "로그아웃" }).click()]);
    await signIn(a.page, x);
    await pcLinked(a.page);
    await expect.poll(() => decks(uidX), { timeout: 30000 }).toEqual(["S22 수업:2"]);
    await expect.poll(() => pendingOf(a.page, uidX)).toBe(0);
    expect(await decks(uidY)).toEqual([]);
    await a.ctx.close();
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  expect(real(errors)).toEqual([]);
});

// 새 수업을 만드는 길(2026-12-03): 만든 수업 id는 모두 첫 저장에서 ‘서버에 아직 없는 새 수업’이어야 해요.
// 예전에는 파일(PDF · PPTX · 둘을 함께)로 만든 수업만 이 표시가 빠져, 첫 저장을 ‘다른 곳에서 지운 수업’으로 보고 저장하지 않았어요
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const named = (file, name) => ({ name, mimeType: /\.pdf$/i.test(name) ? "application/pdf" : PPTX_TYPE, buffer: readFileSync(fixture(file)) });
// 내 수업의 ‘PDF · PPTX로 시작하기’로 파일을 골라요(둘을 함께 고르면 수업 하나). 새 수업이 열리고 안내가 떠야 해요
async function importAs(page, files, title, said) {
  await page.getByRole("tab", { name: "내 수업" }).click();
  await page.locator("#pdf-in").setInputFiles(files);
  await expect(page.locator(".sbar-title b")).toHaveText(title, { timeout: 30000 });
  await expect(page.getByText(said)).toBeVisible();
}
// 내 수업 목록에서 제목이 꼭 같은 줄(‘(복사본)’이 붙은 줄과 섞이지 않게)
const rowOf = (page, title) => rows(page).filter({ has: page.locator(".m-text b").getByText(title, { exact: true }) });
async function reopen(page, title, n) {
  await page.getByRole("tab", { name: "내 수업" }).click();
  await rowOf(page, title).locator(".m-open").click();
  await expect(page.locator(".sbar-title b")).toHaveText(title);
  await expect(page.locator(".srow")).toHaveCount(n);
}

test("S23 새 수업을 만드는 길마다(빈 수업 · 예시 복제 · 내 수업 복제 · PDF · PPTX · PDF+PPTX · PPTX 수업에 PDF 넣기): 새 수업으로 저장되고, 충돌로 묻거나 다른 수업을 덮지 않으며, 새로고침 뒤 목록에서 다시 열려요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s23")), p = a.page;
  const ex = lesson("ex-s4-boiling"), want = [];
  // 계정에 이 목록 그대로 · 이 브라우저에 보낼 것이 남지 않음 · 충돌 줄 없음. 수업을 연 화면이면 ‘계정에 저장’(내 수업 목록에는 저장 표시가 없어요)
  const saved = async (...more) => {
    want.push(...more);
    await expect.poll(() => decks(a.uid), { timeout: 20000 }).toEqual([...want].sort());
    await expect.poll(() => pendingItems(p), { timeout: 20000 }).toBe(0);
    await expect(conflictPop(p)).toHaveCount(0);
    if (await p.locator(".sbar").count()) await expect(save(p)).toHaveText("계정에 저장");
  };
  await newLesson(p, "S23 빈 수업");
  await saved("S23 빈 수업:1");
  await copyLesson(p, "ex-s4-boiling");
  await expect(p.locator(".sbar-title b")).toHaveText(ex.title);
  await saved(ex.title + ":" + ex.pages.length);
  await p.getByRole("tab", { name: "내 수업" }).click();
  await rowAction(rowOf(p, "S23 빈 수업"), "복제");
  await saved("S23 빈 수업 (복사본):1");
  await importAs(p, [named("lesson.pdf", "S23 PDF.pdf")], "S23 PDF", "3장을 올렸어요");
  await saved("S23 PDF:3");
  await importAs(p, [named("lesson.pptx", "S23 PPTX.pptx")], "S23 PPTX", "3장을 가져왔어요");
  await saved("S23 PPTX:3");
  // PPTX 수업에 같은 자료의 PDF 넣기(Google 변환도 마지막에 이 길로 PDF를 넣어요): 새 수업이 생기지 않고 그 수업이 원래 모양으로 바뀌어요
  const pptxId = await deckIdOf(a.uid, "S23 PPTX");
  await p.locator("#pair-in").setInputFiles(named("lesson.pdf", "S23 PPTX.pdf"));
  await expect(p.getByText("원래 모양(PDF 3장)을 넣었어요")).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => (((await deckOf(a.uid, pptxId)) || {}).file || {}).kind, { timeout: 20000 }).toBe("pdf");
  await saved();
  await importAs(p, [named("lesson.pdf", "S23 함께.pdf"), named("lesson.pptx", "S23 함께.pptx")], "S23 함께", "3장을 올렸어요");
  await saved("S23 함께:3");
  // 새로고침 뒤: 목록에 모두 있고, 하나씩 다시 열어도 그대로이며 여는 것만으로는 아무것도 바꾸지 않아요
  await p.reload();
  await pcLinked(p);
  await p.getByRole("tab", { name: "내 수업" }).click();
  await expect(rows(p)).toHaveCount(want.length);
  for (const x of want) { const i = x.lastIndexOf(":"); await reopen(p, x.slice(0, i), Number(x.slice(i + 1))); }
  await p.waitForTimeout(1500);
  expect(await decks(a.uid)).toEqual([...want].sort());
  await expect(conflictPop(p)).toHaveCount(0);
  expect(await pendingItems(p)).toBe(0);
  expect(real(errors)).toEqual([]);
});

test("S24 새 수업이 계정에 닿기 전에(쓰기가 막히거나 인터넷이 끊긴 채) 새로고침하거나 탭을 닫아도: 목록에 남아 다시 열리고, 이어지면 새 수업으로 저장돼요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s24")), block = /google\.firestore\.v1\.Firestore\/Write|documents:commit/;
  let p = a.page;
  // 1) 쓰기가 서버에 닿지 않는 채로 빈 수업 · PDF 수업을 만들고 새로고침해요(막힌 채로)
  await p.route(block, (r) => r.abort());
  await newLesson(p, "S24 빈 수업");
  await importAs(p, [named("lesson.pdf", "S24 PDF.pdf")], "S24 PDF", "3장을 올렸어요");
  await expect.poll(() => pendingItems(p)).toBe(2);
  expect(await decks(a.uid)).toEqual([]);
  await p.reload();
  await pcLinked(p);
  await p.getByRole("tab", { name: "내 수업" }).click();
  await expect(rows(p)).toHaveCount(2);
  await reopen(p, "S24 빈 수업", 1);
  await reopen(p, "S24 PDF", 3);
  await p.waitForTimeout(1000);
  expect(await decks(a.uid)).toEqual([]);
  await expect(conflictPop(p)).toHaveCount(0);
  // 다시 이어지면 둘 다 새 수업으로 저장돼요
  await p.unroute(block);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S24 PDF:3", "S24 빈 수업:1"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  await expect(conflictPop(p)).toHaveCount(0);
  // 2) 막힌 채로 PPTX 수업을 만들고 탭을 닫아요: 같은 브라우저의 새 탭이 새 수업으로 저장해요
  await p.route(block, (r) => r.abort());
  await importAs(p, [named("lesson.pptx", "S24 PPTX.pptx")], "S24 PPTX", "3장을 가져왔어요");
  await expect.poll(() => pendingItems(p)).toBe(1);
  await p.close();
  p = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S24 PDF:3", "S24 PPTX:3", "S24 빈 수업:1"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  // 3) 인터넷이 끊긴 채 빈 수업을 만들고 내 수업을 복제해요. 다시 이어지면 저장돼요(앞의 수업은 그대로)
  await a.ctx.setOffline(true);
  await newLesson(p, "S24 끊김 수업");
  await p.getByRole("tab", { name: "내 수업" }).click();
  await rowAction(rowOf(p, "S24 PDF"), "복제");
  await expect(rowOf(p, "S24 PDF (복사본)")).toHaveCount(1);
  await expect.poll(() => pendingItems(p)).toBe(2);
  await a.ctx.setOffline(false);
  const all = ["S24 PDF (복사본):3", "S24 PDF:3", "S24 PPTX:3", "S24 끊김 수업:1", "S24 빈 수업:1"].sort();
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(all);
  await expect.poll(() => pendingItems(p)).toBe(0);
  await expect(conflictPop(p)).toHaveCount(0);
  expect(await decks(a.uid)).toEqual(all);
  expect(real(errors)).toEqual([]);
});

test("S25 닫히는 탭의 잠금이 아직 풀리지 않았을 때 새 탭이 열려도: 조금 뒤 다시 봐서 그 탭에 남은 수정을 계정에 저장해요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s25"));
  await newLesson(a.page, "S25 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S25 수업:1"]);
  await expect(save(a.page)).toHaveText("계정에 저장");
  await holdWrites(a.page);
  await addScene(a.page);
  await a.page.waitForTimeout(1000);
  expect(await decks(a.uid)).toEqual(["S25 수업:1"]);
  // 바쁜 PC에서 닫히는 탭처럼: a가 닫힌 뒤에도 a의 잠금을 다른 문서(c, 앱이 아닌 같은 주소의 파일)가 이어받아 8초 더 쥐어요
  const name = "navi-mine~" + (await a.page.evaluate(() => Object.keys(localStorage).find((k) => /^navi-mine-pending-.+~/.test(k)))).split("~").pop();
  const c = await a.ctx.newPage();
  await c.goto("/lessons.js");
  await c.evaluate((name) => { window.__got = new Promise((r) => navigator.locks.request(name, () => { r(true); return new Promise((done) => setTimeout(done, 8000)); })); }, name);
  await a.page.close();
  expect(await c.evaluate(() => window.__got)).toBe(true);
  // 새 탭이 처음 볼 때는 잠금이 잡혀 있어 넘겨받지 못하지만, 조금 뒤 다시 봐서 저장해요
  const b = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 45000 }).toEqual(["S25 수업:2"]);
  await expect.poll(() => pendingItems(b)).toBe(0);
  await expect(conflictPop(b)).toHaveCount(0);
  expect(real(errors)).toEqual([]);
});

// 수업 지우기(2026-12-04 최종 검토 B): 지울지 묻는 줄을 연 뒤나 끊긴 채 본 목록에서 지울 때, 그 사이 다른 기기 · 창이 고친 수업을
// 묻지 않고 지우면 안 돼요. 고치기 전에는 판 확인 없이 지워(끊긴 휴대폰의 지우기는 이어진 뒤 서버에 닿아) 다른 기기의 최신 수정이 함께 사라졌어요
const delPop = (page) => page.locator('.pop[aria-label="수업 지우기"]');
const block = /google\.firestore\.v1\.Firestore\/Write|documents:commit/;
const delYes = (page) => delPop(page).getByRole("button", { name: "지우기", exact: true }).click();
// 같은 계정으로 로그인한 휴대폰(교사 PC와 같은 주소, 모바일 리모컨이 아닌 수업 준비 화면)의 내 수업 목록
async function phoneList(browser, errors, who) {
  const ph = await device(browser, PHONE, errors);
  await ph.page.goto("/");
  await signIn(ph.page, who);
  await ph.page.getByRole("tab", { name: "내 수업" }).click();
  return ph;
}
test("S26 휴대폰이 지울지 묻는 줄을 연 사이 PC가 고쳐 저장하면: ‘지우기’를 눌러도 바로 지우지 않고 다른 곳에서 고쳤다고 물어요", async ({ browser }) => {
  const errors = [], who = email("s26"), a = await teacher(browser, errors, who);
  await newLesson(a.page, "S26 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S26 수업:1"]);
  const ph = await phoneList(browser, errors, who), p = ph.page;
  await expect(rowOf(p, "S26 수업")).toContainText("1장면", { timeout: 15000 });
  await rowAction(rowOf(p, "S26 수업"), "삭제");
  await expect(delPop(p)).toBeVisible();
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S26 수업:2"]);
  // 휴대폰 목록이 새 판을 받은 뒤에 누른 ‘지우기’(묻는 줄은 그 전에 열었어요)
  await expect(rowOf(p, "S26 수업")).toContainText("2장면", { timeout: 15000 });
  await delYes(p);
  await p.waitForTimeout(1500);
  expect(await decks(a.uid), "PC가 저장한 최신 수업이 남아야 해요").toEqual(["S26 수업:2"]);
  await expect(delPop(p)).toContainText("다른 기기나 창에서 고친 수업이에요");
  // 본 뒤에 고른 ‘그래도 지우기’만 지워요
  await delPop(p).getByRole("button", { name: "그래도 지우기" }).click();
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual([]);
  await expect(rowOf(p, "S26 수업")).toHaveCount(0);
  expect(real(errors)).toEqual([]);
});

test("S27 끊긴 휴대폰의 예전 목록에서 지우면: 서버에 닿지 않으면 지우지 못했다고 말하고, 이어진 뒤에도 PC의 최신 수정은 그대로예요", async ({ browser }) => {
  const errors = [], who = email("s27"), a = await teacher(browser, errors, who);
  await newLesson(a.page, "S27 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S27 수업:1"]);
  const ph = await phoneList(browser, errors, who), p = ph.page;
  await expect(rowOf(p, "S27 수업")).toContainText("1장면", { timeout: 15000 });
  await ph.ctx.setOffline(true);
  await addScene(a.page);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S27 수업:2"]);
  await rowAction(rowOf(p, "S27 수업"), "삭제");
  await delYes(p);
  // 끊긴 동안: 지웠다고 하지 않고 지우지 못했다고 말하며, 목록에 남아요
  await expect(p.getByText("‘S27 수업’을 지우지 못했어요. 인터넷 연결을 확인한 뒤 다시 지워 주세요.")).toBeVisible({ timeout: 40000 });
  await expect(rowOf(p, "S27 수업")).toHaveCount(1);
  await expect(p.getByText("‘S27 수업’을 지웠어요")).toHaveCount(0);
  await ph.ctx.setOffline(false);
  await p.waitForTimeout(5000);
  expect(await decks(a.uid), "끊긴 동안 누른 지우기가 이어진 뒤 PC의 최신 수업을 지우면 안 돼요").toEqual(["S27 수업:2"]);
  await expect(rowOf(p, "S27 수업")).toContainText("2장면", { timeout: 20000 });
  // 새 판을 본 휴대폰이 다시 고른 지우기는 그대로 지워요
  await rowAction(rowOf(p, "S27 수업"), "삭제");
  await delYes(p);
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual([]);
  await expect(rowOf(p, "S27 수업")).toHaveCount(0);
  expect(real(errors)).toEqual([]);
});

test("S28 로그인하지 않은 두 탭(이 브라우저에 저장): 앞 탭이 고친 뒤 예전 목록의 탭에서 지워도 묻지 않고 지우지 않아요", async ({ browser }) => {
  const errors = [], t1 = await device(browser, PC, errors);
  await t1.page.goto("/");
  await newLesson(t1.page, "S28 수업");
  await expect(save(t1.page)).toHaveText("이 브라우저에 저장");
  const t2 = await newTab(t1.ctx, errors);
  await t2.getByRole("tab", { name: "내 수업" }).click();
  await expect(rowOf(t2, "S28 수업")).toContainText("1장면");
  await addScene(t1.page);
  await expect(save(t1.page)).toHaveText("이 브라우저에 저장");
  const stored = () => t1.page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("navi-local");
    r.onsuccess = () => { const g = r.result.transaction("lessons").objectStore("lessons").getAll(); g.onsuccess = () => res(g.result.filter((x) => x.kind === "mine").map((x) => x.title + ":" + ((x.deck && x.deck.pages) || []).length).sort()); };
    r.onerror = () => res(["열 수 없음"]);
  }));
  await expect.poll(stored).toEqual(["S28 수업:2"]);
  await rowAction(rowOf(t2, "S28 수업"), "삭제");
  await delYes(t2);
  await t2.waitForTimeout(1000);
  expect(await stored(), "앞 탭이 고친 수업이 남아야 해요").toEqual(["S28 수업:2"]);
  await expect(delPop(t2)).toContainText("다른 기기나 창에서 고친 수업이에요");
  await delPop(t2).getByRole("button", { name: "그래도 지우기" }).click();
  await expect.poll(stored).toEqual([]);
  expect(real(errors)).toEqual([]);
});

test("S33 이 창에서 고친 직후(그 저장이 아직 가는 중) 지워도: 이 창의 저장으로 보고 묻지 않고 지워요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s33")), p = a.page;
  await newLesson(p, "S33 수업");
  await expect.poll(() => decks(a.uid), { timeout: 15000 }).toEqual(["S33 수업:1"]);
  await expect(save(p)).toHaveText("계정에 저장");
  // 0.4초 뒤 나간 저장 거래가 서버 문서를 읽는 요청을 붙잡아 두고(저장이 가는 중), 그 사이에 지우기를 누른 뒤 놓아 줘요
  let sent = 0, release;
  const gate = new Promise((r) => { release = r; });
  await p.route(/documents:batchGet/, async (r) => { sent++; await gate; await r.continue().catch(() => {}); });
  await addScene(p);
  // 0.4초 뒤 저장이 나가 서버 문서를 읽으려다 붙잡혀 있어요(아직 ‘저장하는 중’)
  await p.waitForTimeout(1000);
  await expect.poll(() => sent).toBeGreaterThan(0);
  await expect(save(p)).toHaveText("저장하는 중");
  await p.getByRole("tab", { name: "내 수업" }).click();
  await rowAction(rowOf(p, "S33 수업"), "삭제");
  await delYes(p);
  release();
  // 붙잡았던 저장이 서버에 닿은 뒤에 지우기가 가요(한 줄로 차례대로)
  await expect.poll(() => decks(a.uid), { timeout: 20000 }).toEqual([]);
  await expect(p.getByText("‘S33 수업’을 지웠어요")).toBeVisible();
  await expect(delPop(p)).toHaveCount(0);
  await expect(conflictPop(p)).toHaveCount(0);
  await expect.poll(() => pendingItems(p)).toBe(0);
  expect(real(errors)).toEqual([]);
});

// 올린 파일로 만든 수업의 실제 자료 복구(2026-12-04 최종 검토 C). 임시 판에는 수업 글자(파일 id · 쪽 번호 포함)만 있고 파일 원본 · 쪽 그림은
// 올릴 때 이 브라우저(navi-files-{교사})에 먼저 저장돼요. 제목 · 장면 수만이 아니라 장면마다 그림(파일 내용의 지문) · 순서 · 노트 · 자료,
// 수업 화면에 실제로 그려지는지까지 같은지 봐요
const drawnImg = (img) => expect.poll(() => img.evaluate((i) => (i.src.indexOf("blob:") === 0 && i.complete ? i.naturalWidth : 0)).catch(() => 0), { timeout: 20000 }).toBeGreaterThan(0);
const picHash = (img) => img.evaluate(async (i) => {
  const b = await (await fetch(i.src)).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)), (x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
});
// 수업 준비 화면의 장면마다: 이름 · 노트 · 슬라이드 그림 지문(pics[i]가 false면 그림 없는 장면, '') · 그 장면의 자료(이름) · 파일이 없다는 자료 수
async function look(page, pics) {
  const out = [], n = await page.locator(".srow").count();
  for (let i = 0; i < n; i++) {
    await page.locator(".srow").nth(i).click();
    const img = page.locator(".sp-slide .slide.img img");
    let pic = "";
    if (pics[i]) { await drawnImg(img); pic = await picHash(img); }
    else await expect(img).toHaveCount(0);
    out.push({
      label: ((await page.locator(".srow").nth(i).locator(".t").textContent()) || "").trim(),
      notes: await page.locator('textarea[data-k="notes"]').inputValue(),
      pic,
      res: (await page.locator(".res-pane .res-row b").allTextContents()).map((s) => s.trim()),
      gone: await page.locator(".res-pane .file-gone").count()
    });
  }
  return out;
}
// 수업 화면(교사 PC가 연 창)에서 장면마다 그려진 그림의 지문(그림 없는 장면은 '', 그 장면의 글자가 보이는지도)
async function onStage(page, want, errors) {
  await page.locator(".srow").first().click();
  const stage = await startFromPrep(page);
  watch(stage, errors);
  const img = stage.locator(".stage .slide.img img");
  for (let i = 0; i < want.length; i++) {
    if (i) await page.locator('[data-act="next"]').first().click();
    await expect(page.locator(".js-cur-label").first()).toHaveText(want[i].label);
    if (want[i].pic) { await drawnImg(img); await expect.poll(() => picHash(img)).toBe(want[i].pic); }
    else { await expect(img).toHaveCount(0); await expect(stage.locator(".stage")).toContainText(want[i].label); }
  }
  return stage;
}
async function addPictureTo(page, k) {
  await page.locator(".srow").nth(k).click();
  await openMore(page);
  if (!(await page.locator(".add-form").count())) await page.getByRole("button", { name: "+ 자료" }).click();
  await page.locator("#res-file").setInputFiles(fixture("picture.png"));
  await expect(page.locator(".res-pane")).toContainText("picture");
}
async function typeNotes(page, k, text) {
  await page.locator(".srow").nth(k).click();
  const t = page.locator('textarea[data-k="notes"]');
  await t.click();
  await t.fill(text);
  await t.blur();
}
const PPTX_LABELS = ["식물의 한살이", "씨앗은 어떻게 싹이 틀까요?", "오늘 배운 것 정리"];

test("S29 PDF로 만든 수업을 첫 저장 전에 새로고침해도: 장면마다 같은 쪽 그림 · 순서 · 노트 · 자료가 돌아오고 계정에 저장되며, 수업 화면에도 같은 그림이 떠요. 파일이 없는 다른 PC에서는 그렇다고 말해요", async ({ browser }) => {
  const errors = [], who = email("s29"), a = await teacher(browser, errors, who), p = a.page;
  await p.route(block, (r) => r.abort());
  await importAs(p, [named("lesson.pdf", "S29 PDF.pdf")], "S29 PDF", "3장을 올렸어요");
  await typeNotes(p, 1, "둘째 장 노트");
  await addPictureTo(p, 0);
  const pics = [true, true, true], before = await look(p, pics);
  expect(new Set(before.map((x) => x.pic)).size, "쪽마다 다른 그림").toBe(3);
  expect(before.map((x) => [x.notes, x.res.join(), x.gone])).toEqual([["", "picture", 0], ["둘째 장 노트", "", 0], ["", "", 0]]);
  await expect(save(p)).toHaveText("저장 안 됨", { timeout: 20000 });
  expect(await decks(a.uid)).toEqual([]);
  // 막힌 채 새로고침: 목록에서 다시 열면 그대로예요(아직 계정에는 없어요)
  await p.reload();
  await pcLinked(p);
  await reopen(p, "S29 PDF", 3);
  expect(await look(p, pics)).toEqual(before);
  expect(await decks(a.uid)).toEqual([]);
  // 이어지면 계정에 저장: 쪽 그림은 파일 id · 쪽 번호로(blob 주소 없이), 노트 · 자료도 그대로
  await p.unroute(block);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S29 PDF:3"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  const d = await deckOf(a.uid, await deckIdOf(a.uid, "S29 PDF"));
  const fid = d.file.fid;
  expect(d.file.kind).toBe("pdf");
  expect(d.pages.map((x) => [x.fid === fid, x.pg, x.notes || ""])).toEqual([[true, 1, ""], [true, 2, "둘째 장 노트"], [true, 3, ""]]);
  expect(d.res.map((r) => [r.title, r.mt, /^f-/.test(r.fid), r.scene === d.pages[0].id])).toEqual([["picture", "image", true, true]]);
  expect(JSON.stringify(d)).not.toContain("blob:");
  // 계정에서 다시 읽어도 같고, 수업 화면에도 장면마다 같은 그림이 그려져요. 그림 자료도 수업 화면에 떠요
  await p.reload();
  await pcLinked(p);
  await reopen(p, "S29 PDF", 3);
  expect(await look(p, pics)).toEqual(before);
  const stage = await onStage(p, before, errors);
  await p.locator('[data-act="prev"]').first().click();
  await p.locator('[data-act="prev"]').first().click();
  await expect(p.locator(".js-cur-label").first()).toHaveText(before[0].label);
  await p.keyboard.press("m");
  const item = p.locator(".pv-right .item").filter({ hasText: "picture" });
  await expect(item).toContainText("수업 화면: 그림");
  await item.getByRole("button", { name: "수업 화면에 띄우기" }).click();
  await drawnImg(stage.locator(".stage .slide.media img"));
  // 파일이 없는 다른 PC(같은 계정): 수업 글자는 오지만 그림 · 파일 자료는 없다고 말해요(되는 것처럼 보이지 않게)
  const b = await teacher(browser, errors, who);
  await b.page.getByRole("tab", { name: "내 수업" }).click();
  await expect(rowOf(b.page, "S29 PDF")).toContainText("PDF 원본은 처음 올린 PC에", { timeout: 20000 });
  await reopen(b.page, "S29 PDF", 3);
  await expect(b.page.locator(".sp-slide")).toContainText("이 브라우저에 파일이 없어요. 파일을 다시 넣어 주세요.");
  await expect(b.page.locator(".sp-slide .slide.img img")).toHaveCount(0);
  await expect(b.page.locator(".res-pane .file-gone")).toHaveCount(1);
  expect(real(errors)).toEqual([]);
});

test("S30 PPTX로 만든 수업을 첫 저장 전에 탭을 닫아도: 새 탭이 계정에 저장하고, 장면 순서 · 노트 · ‘글자 화면’ 안내가 그대로이며 수업 화면에 그 장면 글자가 떠요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s30"));
  await a.page.route(block, (r) => r.abort());
  await importAs(a.page, [named("lesson.pptx", "S30 PPTX.pptx")], "S30 PPTX", "3장을 가져왔어요");
  const pics = [false, false, false], before = await look(a.page, pics);
  expect(before.map((x) => x.label)).toEqual(PPTX_LABELS);
  expect(before[0].notes).toBe("씨앗을 직접 보여 주며 시작해요.");
  await expect(a.page.locator(".words-only")).toContainText("글자 화면 · 원본 디자인 아님");
  await expect.poll(() => pendingItems(a.page)).toBe(1);
  await a.page.close();
  const p = await newTab(a.ctx, errors);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S30 PPTX:3"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  await p.getByRole("tab", { name: "내 수업" }).click();
  await expect(rowOf(p, "S30 PPTX")).toContainText("PPTX 글자만");
  await reopen(p, "S30 PPTX", 3);
  expect(await look(p, pics)).toEqual(before);
  // 가져오지 않은 것(그림 · 도형 · 글꼴 · 배치)은 계속 그렇다고 말해요
  await expect(p.locator(".words-only")).toContainText("글자 화면 · 원본 디자인 아님");
  const d = await deckOf(a.uid, await deckIdOf(a.uid, "S30 PPTX"));
  expect(d.file.kind).toBe("pptx");
  expect(d.pages.map((x) => x.label)).toEqual(PPTX_LABELS);
  await onStage(p, before, errors);
  expect(real(errors)).toEqual([]);
});

test("S31 PDF+PPTX를 가져오는 중에 인터넷이 끊겨도: 가져오기는 끝나고 ‘저장 기다리는 중’이라고 말하며, 이어지면 저장되고 쪽 그림 · 순서 · PPTX 노트 · 수업 화면이 그대로예요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s31")), p = a.page;
  await p.getByRole("tab", { name: "내 수업" }).click();
  await p.locator("#pdf-in").setInputFiles([named("lesson.pdf", "S31 함께.pdf"), named("lesson.pptx", "S31 함께.pptx")]);
  // 읽기 도구(PDF · PPTX)를 받은 뒤, 가져오는 중에 끊겨요
  await p.waitForFunction(() => !!(window.pdfjsLib && window.JSZip), null, { timeout: 30000 });
  await a.ctx.setOffline(true);
  await expect(p.locator(".sbar-title b")).toHaveText("S31 함께", { timeout: 30000 });
  await expect(p.getByText("PPTX의 발표자 노트를 장마다 붙였어요")).toBeVisible();
  await expect(save(p)).toHaveText("저장 기다리는 중", { timeout: 20000 });
  const pics = [true, true, true], before = await look(p, pics);
  expect(before.map((x) => x.label)).toEqual(PPTX_LABELS);
  expect(before[0].notes).toBe("씨앗을 직접 보여 주며 시작해요.");
  expect(new Set(before.map((x) => x.pic)).size).toBe(3);
  expect(await decks(a.uid)).toEqual([]);
  await a.ctx.setOffline(false);
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S31 함께:3"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  await expect(save(p)).toHaveText("계정에 저장");
  await p.reload();
  await pcLinked(p);
  await reopen(p, "S31 함께", 3);
  expect(await look(p, pics)).toEqual(before);
  await onStage(p, before, errors);
  expect(real(errors)).toEqual([]);
});

test("S32 저장된 수업에 PDF로 장면을 더한 뒤 저장이 실패하고 새로고침해도: 원래 장면 · 노트 · 자료와 더한 쪽 그림 · 순서가 돌아오고, 이어지면 저장되며 수업 화면에 그려져요", async ({ browser }) => {
  const errors = [], a = await teacher(browser, errors, email("s32")), p = a.page;
  await newLesson(p, "S32 기존");
  await typeNotes(p, 0, "첫 장면 노트");
  await addPictureTo(p, 0);
  await expect.poll(async () => { const d = await deckOf(a.uid, await deckIdOf(a.uid, "S32 기존")); return d ? [d.pages[0].notes, d.res.length] : null; }, { timeout: 20000 }).toEqual(["첫 장면 노트", 1]);
  await expect(save(p)).toHaveText("계정에 저장");
  await p.route(block, (r) => r.abort());
  await p.locator("#pdf-add").setInputFiles(named("lesson.pdf", "S32 더함.pdf"));
  await expect(p.getByText("3장을 장면으로 더했어요")).toBeVisible({ timeout: 30000 });
  await expect(save(p)).toHaveText("저장 안 됨", { timeout: 20000 });
  const pics = [false, true, true, true], before = await look(p, pics);
  expect(before.map((x) => [x.notes, x.res.join()])).toEqual([["첫 장면 노트", "picture"], ["", ""], ["", ""], ["", ""]]);
  expect(await decks(a.uid)).toEqual(["S32 기존:1"]);
  await p.reload();
  await pcLinked(p);
  await reopen(p, "S32 기존", 4);
  expect(await look(p, pics)).toEqual(before);
  expect(await decks(a.uid)).toEqual(["S32 기존:1"]);
  await p.unroute(block);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => decks(a.uid), { timeout: 30000 }).toEqual(["S32 기존:4"]);
  await expect.poll(() => pendingItems(p)).toBe(0);
  await expect(conflictPop(p)).toHaveCount(0);
  const d = await deckOf(a.uid, await deckIdOf(a.uid, "S32 기존"));
  expect(d.pages.map((x) => [!!x.fid, x.pg || 0, x.notes || ""])).toEqual([[false, 0, "첫 장면 노트"], [true, 1, ""], [true, 2, ""], [true, 3, ""]]);
  await onStage(p, before, errors);
  expect(real(errors)).toEqual([]);
});
