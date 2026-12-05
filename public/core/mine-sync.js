// 수업 내비 — 화면과 상관없는 로직: 내 수업 저장의 판 확인 · 이 브라우저의 임시 판(복구용) (2026-12-02, docs/DATA-SAFETY.md)
// 화면(DOM) · 전역 상태 · Firebase · 저장소를 쓰지 않아요. 저장소 읽기 · 쓰기는 index.html이 하고, 여기서는 값만 만들고 판정해요.
// 브라우저: index.html이 이 파일을 먼저 불러 window.NaviCore에서 꺼내 써요. 단위 시험: test-unit/mine-sync.test.js
(function (root) {
  "use strict";
  // ---------- 같은 내용인지 ----------
  // 칸 순서와 상관없이 같은 글자로(배열 순서는 그대로 봐요). undefined 칸은 없는 것과 같아요(Firestore도 버려요)
  function stableJson(v) {
    if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : stableJson(x))).join(",") + "]";
    if (v && typeof v === "object") {
      return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stableJson(v[k])).join(",") + "}";
    }
    return JSON.stringify(v === undefined ? null : v);
  }
  // 서버 문서에서 수업 내용만(고친 시각 at · 만든 시각 made는 판 정보라 뺌)
  const bodyOf = (doc) => { if (!doc) return null; const o = {}; Object.keys(doc).forEach((k) => { if (k !== "at" && k !== "made") o[k] = doc[k]; }); return o; };
  // 내용 지문: 53비트 해시(같은 내용이면 같은 값). 임시 판에 서버 판의 내용을 통째로 다시 적지 않으려고 지문만 둬요
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ":" + str.length.toString(36);
  }
  const bodyHash = (body) => hash(stableJson(body || {}));
  const sameBody = (a, b) => stableJson(a || {}) === stableJson(b || {});
  // 판 하나: 서버 문서의 고친 시각(at, 없으면 0)과 내용 지문
  const verOf = (doc) => ({ at: Number(doc && doc.at) || 0, h: bodyHash(bodyOf(doc)) });

  // ---------- 저장 판정 ----------
  // server: 지금 서버 문서(at · made 포함) 또는 null(없음)
  // mine: 이번에 보낼 수업 내용(at · made 없이)
  // known: 이 브라우저가 아는 판들 — 이 창이 마지막으로 확인한 서버 판 + 보냈지만 답을 못 받은 판. [{ at, h }]
  // isNew: 서버에 아직 없어야 하는 새 수업
  // 돌려주는 값
  //   "done"     서버가 이미 이 내용(앞 저장이 들어갔는데 답만 못 받은 경우 포함) → 다시 쓰지 않아요(중복 저장 없음)
  //   "write"    서버가 이 브라우저가 아는 판 그대로 → 써도 돼요(거래 안에서 판정해 원자적)
  //   "conflict" 서버가 모르는 판(다른 창 · 기기 · 옛 앱이 고침) → 쓰지 않고 교사에게 물어요
  //   "deleted"  있어야 할 수업이 서버에 없음(다른 창에서 지움) → 쓰지 않고 물어요
  // 판은 at과 내용 지문을 함께 봐요: 기기마다 시계가 달라도(같은지만 보고 크기는 비교하지 않아요),
  // 두 곳이 같은 밀리초에 저장해도(내용이 다르면 지문이 달라요) 남의 판을 내 판으로 잘못 보지 않아요
  function decide(server, mine, known, isNew) {
    if (!server) return isNew ? "write" : "deleted";
    const v = verOf(server);
    if (v.h === bodyHash(mine)) return "done";
    if ((known || []).some((k) => k && k.at === v.at && k.h === v.h)) return "write";
    return "conflict";
  }
  // 지워도 되는지(2026-12-04, 거래 안에서 서버 문서를 읽고 판정): 교사가 지울지 물을 때 본 판(또는 이 창이 저장한 판)일 때만 지워요.
  // 없으면 이미 지워졌거나 아직 저장되지 않은 수업 → 'gone'(지울 것이 없음), 그 밖(다른 창 · 기기가 그 뒤에 고침) → 'changed'(지우지 않고 다시 물음)
  function decideDel(server, seen) {
    if (!server) return "gone";
    const v = verOf(server);
    return (seen || []).some((k) => k && k.at === v.at && k.h === v.h) ? "delete" : "changed";
  }
  // 이번에 쓸 판(at): 지금 시각, 단 아는 판과 같은 값은 피해요(같은 창에서 같은 밀리초에 두 번 저장할 때)
  function nextAt(now, known) {
    let t = Math.max(1, Math.floor(Number(now) || 0));
    const used = new Set((known || []).map((k) => k && k.at));
    while (used.has(t)) t++;
    return t;
  }

  // ---------- 이 브라우저의 임시 판(복구용) ----------
  // 계정마다 다른 열쇠(로그인 전은 열쇠 끝이 없음). 계정 id는 열쇠에만 있고 값에는 넣지 않아요
  const PENDING = "navi-mine-pending";
  const pendingKey = (owner) => PENDING + (owner ? "-" + owner : "");
  // 열쇠 하나 = 열린 페이지 하나(페이지를 열 때마다 새 id): 그 열쇠에 쓰는 것은 그 페이지뿐이에요.
  // localStorage의 ‘읽고 → 고치고 → 쓰기’는 탭 사이에 원자적이지 않아요(동기 API여도 탭마다 따로 읽고 써서, 두 탭이 한 열쇠를
  // 함께 고치면 한쪽 쓰기를 잃어요 — docs/DATA-SAFETY.md 2-1). 그래서 여러 탭이 한 열쇠를 나눠 쓰지 않아요
  const journalKey = (owner, page) => pendingKey(owner) + "~" + String(page);
  // 이 계정의 임시 판 열쇠면 그 페이지 id, 아니면 ""(다른 계정 · 로그인 전 · 이름이 겹치는 계정의 열쇠는 알아보지 않아요)
  const pageOfKey = (owner, key) => {
    const p = pendingKey(owner) + "~";
    if (typeof key !== "string" || key.indexOf(p) !== 0) return "";
    const page = key.slice(p.length);
    return page && page.indexOf("~") < 0 ? page : "";
  };
  // 한 항목 = 한 페이지(편집본) × 한 수업. 같은 브라우저의 두 탭이 같은 수업을 고쳐도 서로의 임시 판을 덮지 않아요
  const entryKey = (tab, id) => String(tab) + ":" + String(id);
  const KEEP_DAYS = 30;
  // 읽기: 모양이 틀린 값은 버리지 않고 빈 것으로 봐요(원래 글자는 저장소에 그대로 남아요)
  function readJournal(raw) {
    let j = null;
    try { j = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { j = null; }
    if (!j || j.v !== 1 || !j.items || typeof j.items !== "object") return { v: 1, items: {} };
    const items = {};
    Object.keys(j.items).forEach((k) => {
      const e = j.items[k];
      if (e && typeof e.id === "string" && e.body && typeof e.body === "object" && Array.isArray(e.known)) items[k] = e;
    });
    return { v: 1, items };
  }
  // 고칠 때마다: 그 창 · 그 수업의 항목을 지금 내용과 고친 시각(at)으로. 아는 판 목록(known: 이 창이 확인한 서버 판들)은
  // 항목이 이미 있으면 그것을 이어 가고(보냈지만 답을 못 받은 판이 들어 있어요), 처음이면 넘겨준 목록으로 시작해요
  function putEntry(j, tab, id, body, known, isNew, now, title) {
    const k = entryKey(tab, id), had = j.items[k];
    const e = { id, tab: String(tab), body, known: had ? had.known : (known || []).filter(Boolean), isNew: had ? had.isNew : !!isNew,
      at: Number(now) || 0, title: String(title || "").slice(0, 80) };
    return { v: 1, items: Object.assign({}, j.items, { [k]: e }) };
  }
  // 보내기 직전: 이번에 쓸 판을 ‘보냈지만 답 없음’으로 더해 둬요(답을 잃어도 다음에 내 판으로 알아봐요)
  function markSent(j, tab, id, ver) {
    const k = entryKey(tab, id), e = j.items[k];
    if (!e) return j;
    const known = e.known.filter((x) => !(x.at === ver.at && x.h === ver.h)).concat([ver]).slice(-6);
    return { v: 1, items: Object.assign({}, j.items, { [k]: Object.assign({}, e, { known }) }) };
  }
  // 서버가 저장을 확인했을 때(sentAt = 보낸 내용을 고친 시각):
  // - 항목이 보낸 내용 그대로이거나 그보다 먼저 고친 것이면 지워요(서버가 이미 그 이후 판을 가졌어요).
  //   저장 공간이 모자라 새 임시 판을 적지 못해 예전 판이 남아 있던 경우도 여기서 지워져, 나중에 그 예전 판으로 덮는 일이 없어요
  // - 보낸 뒤에 더 고쳤으면(항목이 더 나중) 남겨 두되, 확인된 판을 아는 판으로 삼아요
  // 서버 저장이 확인되기 전에는 이 함수를 부르지 않아요(그 전에는 지우지 않아요)
  function settle(j, tab, id, sentBody, ver, sentAt) {
    const k = entryKey(tab, id), e = j.items[k];
    if (!e) return j;
    const items = Object.assign({}, j.items);
    const older = typeof sentAt === "number" && (Number(e.at) || 0) <= sentAt;
    if (older || sameBody(e.body, sentBody)) delete items[k];
    else items[k] = Object.assign({}, e, { known: [ver], isNew: false });
    return { v: 1, items };
  }
  const dropEntry = (j, key) => { const items = Object.assign({}, j.items); delete items[key]; return { v: 1, items }; };
  // 닫힌 페이지의 임시 판을 이 페이지(self)의 것으로 옮겨요(새로고침 · 다시 연 창이 이어서 고치고 저장해요).
  // 이 페이지에 같은 수업 항목이 이미 있거나, 이 페이지가 그 수업을 이미 화면에 열어 두었으면(hold: 수업 id 목록) 덮지 않고
  // 원래 열쇠 그대로 둬요(따로 저장 · 판 확인을 거쳐요). 아무것도 버리지 않아요
  function adoptJournal(mine, theirs, self, hold) {
    const items = Object.assign({}, mine.items), held = new Set(hold || []);
    Object.keys(theirs.items).forEach((k) => {
      const e = theirs.items[k], k2 = entryKey(self, e.id);
      if (!items[k2] && !held.has(e.id)) { items[k2] = Object.assign({}, e, { tab: String(self) }); return; }
      const had = items[k];
      if (!had || (Number(e.at) || 0) > (Number(had.at) || 0)) items[k] = e;
    });
    return { v: 1, items };
  }
  // 오래된 임시 판(30일): 저절로 지우지 않고 교사에게 고르게 해요
  const isOld = (e, now) => (Number(now) || 0) - (Number(e && e.at) || 0) > KEEP_DAYS * 24 * 3600 * 1000;

  root.NaviCore = Object.assign(root.NaviCore || {}, {
    stableJson, bodyOf, bodyHash, sameBody, verOf, decide, decideDel, nextAt,
    PENDING, pendingKey, journalKey, pageOfKey, entryKey, KEEP_DAYS, readJournal, putEntry, markSent, settle, dropEntry, adoptJournal, isOld
  });
})(globalThis);
