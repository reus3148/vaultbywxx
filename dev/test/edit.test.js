// 고치기: 화면에서 한 동작이 저장소에 어떤 커밋으로 남는지
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

const HOME = "# 대문\n\n- [[하나]]\n- [[둘]]\n- [ ] 할 일\n\n| 가 | 나 |\n| --- | --- |\n| 1 | 2 |\n\n## 섹션 A\n\n- 글 A\n\n## 섹션 B\n\n- 글 B\n";
const BASE = {
  "대문.md": HOME,
  "대문/하나.md": "- 하나의 글 [[둘]]\n",
  "대문/둘.md": "- 둘의 글 [[하나]]\n",
  "셋.md": "- 셋 [[하나]] [[대문/하나]]\n",
};
const added = (v, n0) => v.log().slice(0, v.log().length - n0).reverse();   // 그 뒤로 생긴 커밋(옛 것부터)

it("편집: 저장하면 커밋 하나, 바뀐 것이 없으면 커밋 없음", BASE, async v => {
  await v.open("셋"); const n0 = v.log().length;
  await v.edit("- 셋 [[하나]] [[대문/하나]]\n- 더한 줄"); await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("셋.md"), "- 셋 [[하나]] [[대문/하나]]\n- 더한 줄\n");
  assert.equal(await v.toast(), "저장됨");
  assert.ok((await v.page.innerText("#noteBody")).includes("더한 줄"));
  await v.edit(); await v.page.click("#eSave"); await v.idle();
  assert.deepEqual(added(v, n0), ["편집: 셋"]);
});

it("편집: 섹션만 열어 고치면 그 섹션만 바뀐다", BASE, async v => {
  await v.open("대문");
  await v.edit(null, "섹션 A");
  assert.equal(await v.page.inputValue("#eText"), "## 섹션 A\n\n- 글 A");
  await v.page.fill("#eText", "## 섹션 A\n\n- 고친 A\n- 한 줄 더"); await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("- 글 A\n", "- 고친 A\n- 한 줄 더\n"));
});

it("편집: 다른 곳에서 먼저 바뀐 파일은 덮어쓰지 않고, 쓰던 글을 되살린다", BASE, async v => {
  await v.open("셋"); const n0 = v.log().length;
  await v.edit("- 내가 쓴 글");
  await v.put("셋.md", "- 다른 기기가 먼저 쓴 글\n");
  await v.page.click("#eSave"); await v.idle();
  await v.page.waitForSelector("#eText:not([disabled])");   // 편집 창이 다시 열린다
  assert.equal(await v.page.inputValue("#eText"), "- 내가 쓴 글");
  assert.match(await v.page.innerText("#eStat"), /되살렸어요/);
  assert.equal(v.show("셋.md"), "- 다른 기기가 먼저 쓴 글\n");
  assert.deepEqual(added(v, n0), ["seed"]);
  assert.equal(v.reloads(), 0);
});

it("새 페이지 · 하위 페이지 · 쓸 수 없는 이름", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  v.answer("새 것"); await v.page.click("#tree [data-newtop]"); await v.idle();
  assert.equal(v.show("새 것.md"), "- \n");
  await v.page.waitForSelector("#eText:not([disabled])"); await v.closeEditor();   // 만들면 바로 편집 창이 열린다
  v.answer("셋째"); await v.menu("대문", "하위 페이지 추가"); await v.idle();
  assert.equal(v.show("대문/셋째.md"), "- \n");
  await v.closeEditor();
  v.answer("안/되는 이름"); await v.page.click("#tree [data-newtop]");
  assert.match(await v.toast(), /쓸 수 없는 글자/);
  assert.deepEqual(added(v, n0), ["만듦: 새 것", "만듦: 대문/셋째"]);
});

it("빈 저장소에서 첫 페이지를 만든다", {}, async v => {
  await v.page.goto(v.url + "/"); await v.page.waitForSelector("#firstPage");
  v.answer("첫 페이지"); await v.page.click("#firstPage"); await v.idle();
  assert.equal(v.show("첫 페이지.md"), "- \n");
  assert.deepEqual(v.log(), ["만듦: 첫 페이지"]);
});

it("체크박스는 그 줄만 고친다", BASE, async v => {
  await v.open("대문");
  await v.page.click("#noteBody input.cb"); await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("- [ ] 할 일", "- [x] 할 일"));
  await v.page.click("#noteBody input.cb"); await v.idle();
  assert.equal(v.show("대문.md"), HOME);
});

it("표: 칸을 바로 고치면 그 줄만 바뀐다", BASE, async v => {
  await v.open("대문");
  await v.page.click("#noteBody .tblwrap td", { button: "right" });
  await v.page.getByRole("menuitem", { name: "이 칸 고치기", exact: true }).click();
  await v.page.waitForSelector("#noteBody .tblwrap td.ed");
  await v.page.keyboard.press("Control+A"); await v.page.keyboard.type("고친 칸");
  await v.page.click("#crumb");   // 표를 떠나면 저장한다
  await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("| 1 | 2 |", "| 고친 칸 | 2 |"));
  assert.equal(v.log()[0], "편집: 대문");
});

it("이름 바꾸기: 그 페이지로 가던 링크를 같은 커밋에서 고친다", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  v.answer("하나 둘째"); await v.menu("대문/하나", "이름 바꾸기"); await v.idle();
  assert.deepEqual(added(v, n0), ["이름 바꿈: 대문/하나 → 대문/하나 둘째"]);
  assert.equal(v.show("대문/하나.md"), null);
  assert.equal(v.show("대문/하나 둘째.md"), "- 하나의 글 [[둘]]\n");
  assert.equal(v.show("대문.md"), HOME.replace("[[하나]]", "[[하나 둘째]]"));
  assert.equal(v.show("대문/둘.md"), "- 둘의 글 [[하나 둘째]]\n");
  assert.equal(v.show("셋.md"), "- 셋 [[하나 둘째]] [[대문/하나 둘째]]\n");   // 이름으로 건 링크는 이름으로, 경로로 건 링크는 경로로
  assert.match(await v.toast(), /링크 3곳 고침/);
});

it("옮기기: 하위 페이지를 데리고 옮기고, 경로로 건 링크만 고친다", { ...BASE, "대문/하나/손자.md": "- 손자\n" }, async v => {
  await v.open("대문"); const n0 = v.log().length;
  await v.menu("대문/하나", "옮기기…");
  await v.page.fill(".mvv input", "셋"); await v.page.click('.mvv button[data-f="셋"]'); await v.idle();
  assert.deepEqual(added(v, n0), ["옮김: 대문/하나 → 셋/하나"]);
  assert.equal(v.show("대문/하나.md"), null); assert.equal(v.show("대문/하나/손자.md"), null);
  assert.equal(v.show("셋/하나.md"), "- 하나의 글 [[둘]]\n");
  assert.equal(v.show("셋/하나/손자.md"), "- 손자\n");
  assert.equal(v.show("셋.md"), "- 셋 [[하나]] [[셋/하나]]\n");
  assert.equal(v.show("대문.md"), HOME);
});

it("삭제: 윗 페이지의 링크 줄도 빼고, 되돌리기로 모두 돌아온다", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  await v.menu("대문/둘", "삭제"); await v.idle();
  assert.equal(v.show("대문/둘.md"), null);
  assert.equal(v.show("대문.md"), HOME.replace("- [[둘]]\n", ""));
  assert.equal(v.show("대문/하나.md"), "- 하나의 글 [[둘]]\n");   // 글 속의 링크는 글자로 남는다
  const reloaded = v.page.waitForEvent("load");   // 되돌리면 새로 고친다
  await v.page.click("#bStat .undo"); await reloaded; await v.ready();
  assert.deepEqual(added(v, n0), ["지움: 대문/둘", "되돌림: 지움: 대문/둘"]);
  assert.equal(v.show("대문/둘.md"), "- 둘의 글 [[하나]]\n");
  assert.equal(v.show("대문.md"), HOME);
});

it("순서 바꾸기는 윗 페이지의 링크 줄을 옮긴다", BASE, async v => {
  await v.open("대문");
  await v.menu("대문/둘", "위로"); await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("- [[하나]]\n- [[둘]]\n", "- [[둘]]\n- [[하나]]\n"));
  assert.equal(v.log()[0], "순서 바꿈: 대문");
  assert.deepEqual(await v.page.evaluate(() => [...document.querySelectorAll('#tree a.row[data-doc-f^="대문/"]')].map(a => a.dataset.docF)), ["대문/둘", "대문/하나"]);
});

it("보던 맨 위 페이지를 지우면 첫 페이지로, 마지막 페이지를 지우면 빈 화면으로", { "가.md": "- 가\n", "나.md": "- 나\n" }, async v => {
  await v.open("나");
  await v.menu("나", "삭제"); await v.idle();
  assert.equal(v.log()[0], "지움: 나");
  assert.equal(await v.page.evaluate(() => cur.f), "가");
  await v.menu("가", "삭제"); await v.idle();
  assert.equal(v.log()[0], "지움: 가");
  assert.match(await v.page.innerText("#noteBody"), /아직 페이지가 없어요/);
  v.answer("다시 첫 페이지"); await v.page.click("#firstPage"); await v.idle();
  assert.equal(v.show("다시 첫 페이지.md"), "- \n");
  assert.equal(await v.page.evaluate(() => document.querySelector("#pnav").hidden), false);
});
