// 저장하는 도중 연결이 끊긴 때: 버리지 않고 기다렸다가, 이어지면 차례대로 다시 보낸다(js/tree.js의 tqRun)
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

const HOME = "# 대문\n\n- [[하나]]\n- [[둘]]\n- [ ] 할 일\n\n| 가 | 나 |\n| --- | --- |\n| 1 | 2 |\n";
const BASE = { "대문.md": HOME, "대문/하나.md": "- 하나의 글 [[둘]]\n", "대문/둘.md": "- 둘의 글 [[하나]]\n", "셋.md": "- 셋 [[하나]]\n" };
const added = (v, n0) => v.log().slice(0, v.log().length - n0).reverse();
const waiting = (v, re) => v.page.waitForFunction(s => { const b = document.querySelector("#bStat"); return !b.hidden && new RegExp(s).test(b.textContent); }, re.source);

it("끊긴 사이에 한 동작들은 줄을 섰다가, 이어지면 차례대로 저장된다", BASE, async v => {
  const { page } = v;
  await v.open("대문"); const n0 = v.log().length;
  await v.offline(true);
  v.answer("끊긴 새 페이지"); await page.click("#tree [data-newtop]");
  await page.click('#tree a.row[data-doc-f="대문"]'); await page.waitForFunction(() => cur.f === "대문");
  v.answer("하나 둘째"); await v.menu("대문/하나", "이름 바꾸기");
  await page.click("#noteBody input.cb");
  await waiting(v, /^연결이 끊겼어요.*3개/);
  await page.waitForTimeout(2500);   // 한 번은 다시 보내 보고도 그대로여야 한다
  assert.equal(v.reloads(), 0, "새로 고쳐지지 않는다");
  assert.ok(await page.evaluate(() => BY_F.has("끊긴 새 페이지") && BY_F.has("대문/하나 둘째") && !BY_F.has("대문/하나") && TQ.length === 3), "화면에는 세 동작이 그대로");
  assert.equal(v.log().length, n0, "저장소에는 아직 아무것도 없다");
  await v.offline(false); await v.idle();
  assert.deepEqual(added(v, n0), ["만듦: 끊긴 새 페이지", "이름 바꿈: 대문/하나 → 대문/하나 둘째", "편집: 대문"]);
  assert.equal(v.show("대문.md"), HOME.replace("[[하나]]", "[[하나 둘째]]").replace("- [ ] 할 일", "- [x] 할 일"));
  assert.equal(v.show("셋.md"), "- 셋 [[하나 둘째]]\n");
  assert.equal(await v.toast(), "연결이 이어져 저장했어요");
  assert.equal(v.reloads(), 0);
});

it("끊긴 사이의 편집 저장: 창은 닫히고 초안은 남았다가, 이어지면 저장된다", BASE, async v => {
  const { page } = v;
  await v.open("셋");
  await v.edit("- 셋 [[하나]]\n- 끊긴 사이에 쓴 줄");
  await v.offline(true); await page.click("#eSave");
  await waiting(v, /^연결이 끊겼어요/);
  assert.ok(await page.evaluate(() => document.querySelector("#edit").hidden && Object.keys(localStorage).some(k => k.startsWith("mdv:draft:셋"))));
  assert.ok((await page.innerText("#noteBody")).includes("끊긴 사이에 쓴 줄"));
  await v.offline(false); await v.idle();
  assert.equal(v.show("셋.md"), "- 셋 [[하나]]\n- 끊긴 사이에 쓴 줄\n");
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith("mdv:draft:셋"))), false, "저장되면 초안을 지운다");
  assert.equal(v.reloads(), 0);
});

it("끊긴 사이의 표 칸 고치기", BASE, async v => {
  const { page } = v;
  await v.open("대문");
  await v.offline(true);
  await page.click("#noteBody .tblwrap td", { button: "right" });
  await page.getByRole("menuitem", { name: "이 칸 고치기", exact: true }).click();
  await page.waitForSelector("#noteBody .tblwrap td.ed");
  await page.keyboard.press("Control+A"); await page.keyboard.type("고친 칸"); await page.click("#crumb");
  await waiting(v, /^연결이 끊겼어요/);
  assert.ok((await page.innerText("#noteBody .tblwrap")).includes("고친 칸"));
  await v.offline(false); await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("| 1 | 2 |", "| 고친 칸 | 2 |"));
  assert.equal(v.reloads(), 0);
});

// 요청은 GitHub에 닿아 저장됐는데 대답이 오기 전에 끊긴 때: 다시 보내도 두 번 저장되거나 '그 사이 바뀜'으로 잘못 읽히지 않는다
it("대답만 못 받은 새 페이지: 커밋은 하나", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  const sent = await v.loseReply("**/contents/**", "PUT");
  v.answer("대답 잃은 페이지"); await v.page.click("#tree [data-newtop]"); await v.idle();
  assert.ok(sent() >= 2, "다시 보냈다");
  assert.deepEqual(added(v, n0), ["만듦: 대답 잃은 페이지"]);
  assert.equal(v.show("대답 잃은 페이지.md"), "- \n");
  assert.equal(v.reloads(), 0);
});

it("대답만 못 받은 이름 바꾸기: 커밋은 하나, 뒤에 줄 선 동작도 저장된다", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  await v.loseReply("**/git/refs/**", "PATCH");
  v.answer("둘 둘째"); await v.menu("대문/둘", "이름 바꾸기");
  v.answer("그 뒤의 페이지"); await v.page.click("#tree [data-newtop]");
  await v.idle();
  assert.deepEqual(added(v, n0), ["이름 바꿈: 대문/둘 → 대문/둘 둘째", "만듦: 그 뒤의 페이지"]);
  assert.equal(v.show("대문/둘.md"), null);
  assert.equal(v.show("대문/둘 둘째.md"), "- 둘의 글 [[하나]]\n");
  assert.equal(v.show("대문.md"), HOME.replace("[[둘]]", "[[둘 둘째]]"));
  assert.equal(v.reloads(), 0);
});

it("대답만 못 받은 체크박스: 커밋은 하나, 체크는 누른 대로", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  await v.loseReply("**/contents/**", "PUT");
  await v.page.click("#noteBody input.cb"); await v.idle();
  assert.deepEqual(added(v, n0), ["편집: 대문"]);
  assert.equal(v.show("대문.md"), HOME.replace("- [ ] 할 일", "- [x] 할 일"));
  assert.equal(await v.page.evaluate(() => document.querySelector("#noteBody input.cb").checked), true);
  assert.equal(v.reloads(), 0);
});

it("GitHub가 거절한 때는 기다리지 않고 되돌린다", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  await v.put("부딪치는 페이지.md", "- 다른 기기가 먼저 쓴 글\n");
  const reloaded = v.page.waitForEvent("load");
  v.answer("부딪치는 페이지"); await v.page.click("#tree [data-newtop]");
  await waiting(v, /저장되지 않은 변경을 되돌립니다/);
  await reloaded; await v.ready();
  assert.equal(v.show("부딪치는 페이지.md"), "- 다른 기기가 먼저 쓴 글\n");
  assert.deepEqual(added(v, n0), ["seed"]);
});
