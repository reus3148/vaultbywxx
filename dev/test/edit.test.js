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

// 저장하려는데 그 사이 다른 곳에서 파일이 바뀌어 있을 때(js/edit.js의 edSave, js/merge.js)
const drafts = v => v.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("mdv:draft:")));
const editor = v => v.page.evaluate(() => { const t = document.querySelector("#eText"); return { open: !document.querySelector("#edit").hidden, text: t.value, picked: t.value.slice(t.selectionStart, t.selectionEnd), top: t.scrollTop, stat: document.querySelector("#eStat").textContent }; });

it("편집: 그 사이 다른 곳에서 다른 데를 고쳤으면 두 쪽을 합쳐 저장한다(파일 전체 · 섹션)", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  // 파일 전체를 열어 섹션 A의 글을 고치는 사이, 다른 기기가 섹션 B의 글을 고치고 맨 위 목록에 한 줄을 넣었다
  await v.edit(HOME.replace("- 글 A", "- 내가 고친 A"));
  const THEIRS = HOME.replace("- 글 B", "- 그쪽이 고친 B").replace("- [[둘]]\n", "- [[둘]]\n- 그쪽이 넣은 줄\n"), BOTH = THEIRS.replace("- 글 A", "- 내가 고친 A");
  await v.put("대문.md", THEIRS);
  await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("대문.md"), BOTH);
  assert.deepEqual(added(v, n0), ["seed", "편집: 대문"]);
  assert.match(await v.toast(), /다른 곳에서 고친 것과 합쳤어요/);
  assert.equal((await editor(v)).open, false);
  assert.deepEqual(await drafts(v), []);
  assert.equal(await v.page.evaluate(() => FILES["대문"]), BOTH);
  assert.match(await v.page.evaluate(() => document.querySelector("#noteBody").textContent), /그쪽이 넣은 줄/);   // 화면에도 그쪽에서 고친 것이 보인다

  // 섹션 A만 열어 고치는 사이, 다른 기기가 위에 줄을 넣고(섹션이 아래로 밀린다) 섹션 B를 또 고쳤다
  await v.edit("## 섹션 A\n\n- 다시 고친 A\n- 한 줄 더", "섹션 A");
  const THEIRS2 = BOTH.replace("- [[하나]]", "- 맨 위에 넣은 줄\n- [[하나]]").replace("- 그쪽이 고친 B", "- 그쪽이 또 고친 B");
  await v.put("대문.md", THEIRS2);
  await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("대문.md"), THEIRS2.replace("- 내가 고친 A\n", "- 다시 고친 A\n- 한 줄 더\n"));
  assert.deepEqual(added(v, n0), ["seed", "편집: 대문", "seed", "편집: 대문"]);
  assert.equal(v.reloads(), 0);
});

it("편집: 같은 자리에 둘 다 줄을 더했으면 둘 다 둔다(다른 곳의 것 먼저)", BASE, async v => {
  await v.open("셋"); const n0 = v.log().length, SET = BASE["셋.md"];
  await v.edit(SET + "- 내가 더한 줄");
  await v.put("셋.md", SET + "- 그쪽이 더한 줄\n");
  await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("셋.md"), SET + "- 그쪽이 더한 줄\n- 내가 더한 줄\n");
  assert.deepEqual(added(v, n0), ["seed", "편집: 셋"]);
  assert.equal((await editor(v)).open, false);
});

const LONG = "# 긴 글\n\n" + Array.from({ length: 300 }, (_, i) => "- 줄 " + i + "\n").join("");
it("편집: 같은 줄을 다른 곳에서도 고쳤으면 덮어쓰지 않고, 두 글을 다 넣어 편집 창을 다시 연다", { ...BASE, "긴 글.md": LONG }, async v => {
  await v.open("긴 글"); const n0 = v.log().length;
  await v.edit(LONG.replace("- 줄 250\n", "- 내가 고친 250\n").replace("- 줄 10\n", "- 내가 고친 10\n"));
  const THEIRS = LONG.replace("- 줄 250\n", "- 그쪽이 고친 250\n").replace("- 줄 100\n", "- 그쪽이 고친 100\n");
  await v.put("긴 글.md", THEIRS);
  await v.page.click("#eSave"); await v.idle();
  await v.page.waitForSelector("#eText:not([disabled])");   // 편집 창이 다시 열린다
  // 합칠 수 있는 데(10번·100번 줄)는 합쳐져 있고, 부딪친 줄은 그쪽 것 아래에 내 것이 골라져 보인다
  const MIX = THEIRS.replace("- 줄 10\n", "- 내가 고친 10\n").replace("- 그쪽이 고친 250\n", "- 그쪽이 고친 250\n- 내가 고친 250\n");
  let e = await editor(v);
  assert.equal(e.text + "\n", MIX);
  assert.equal(e.picked, "- 내가 고친 250");
  assert.ok(e.top > 1000, "고른 데까지 글상자가 내려가 있다: " + e.top);
  assert.match(e.stat, /두 글을 다 넣었어요/);
  assert.equal(v.show("긴 글.md"), THEIRS);
  assert.deepEqual(added(v, n0), ["seed"]);

  await v.page.fill("#eText", MIX.replace("- 그쪽이 고친 250\n", "")); await v.page.click("#eSave"); await v.idle();   // 다듬어 저장한다
  assert.equal(v.show("긴 글.md"), MIX.replace("- 그쪽이 고친 250\n", ""));
  assert.deepEqual(added(v, n0), ["seed", "편집: 긴 글"]);
  assert.equal((await editor(v)).open, false);
  assert.deepEqual(await drafts(v), []);
  assert.equal(v.reloads(), 0);
});

it("편집: 쓰다 만 글(초안)을 되살릴 때 그 사이 원문이 바뀌어 있으면 합쳐서 보여 준다", BASE, async v => {
  const fresh = () => v.page.waitForFunction(() => typeof READONLY !== "undefined" && !READONLY && typeof WALLOK !== "undefined" && WALLOK && !!cur);
  await v.open("대문"); const n0 = v.log().length;
  await v.edit(HOME.replace("- 글 A", "- 쓰다 만 A"));   // 저장하지 않고 탭을 닫는다
  const THEIRS = HOME.replace("- 글 B", "- 그쪽이 고친 B");
  await v.put("대문.md", THEIRS);
  await v.open("대문"); await v.page.waitForTimeout(400); await fresh();
  await v.page.click("#editBtn"); await v.page.waitForSelector("#eText:not([disabled])");
  const e = await editor(v);
  assert.equal(e.text + "\n", THEIRS.replace("- 글 A", "- 쓰다 만 A"));
  assert.match(e.stat, /그 사이 바뀐 원문에 합쳤어요/);
  await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("대문.md"), THEIRS.replace("- 글 A", "- 쓰다 만 A"));
  assert.deepEqual(added(v, n0), ["seed", "편집: 대문"]);
});

it("편집: 합치는 도중에 연결이 끊기거나 대답을 못 받아도 한 번만 저장된다", BASE, async v => {
  await v.open("대문"); const n0 = v.log().length;
  const THEIRS = HOME.replace("- 글 B", "- 그쪽이 고친 B"), BOTH = THEIRS.replace("- 글 A", "- 내가 고친 A");
  // 새 원문을 받으러 가는 첫 요청이 닿지 못하고, 합친 글을 보낸 요청은 닿았지만 대답이 돌아오지 못한다
  let gets = 0, puts = 0, on = false;
  await v.page.route("**/contents/**", async (route, req) => {
    if (!on) return route.continue();
    if (req.method() === "GET" && !gets++) return route.abort("internetdisconnected");
    if (req.method() === "PUT" && ++puts === 3) { await route.fetch(); return route.abort("connectionreset"); }   // 1·2번째는 옛 판이라 거절된다(끊기기 전과 뒤)
    return route.continue();
  });
  await v.edit(HOME.replace("- 글 A", "- 내가 고친 A"));
  await v.put("대문.md", THEIRS);
  on = true; await v.page.click("#eSave"); await v.idle();
  assert.equal(v.show("대문.md"), BOTH);
  assert.deepEqual(added(v, n0), ["seed", "편집: 대문"]);
  assert.ok(puts >= 4, "대답을 못 받은 뒤 다시 보냈다: " + puts);
  assert.equal(await v.page.evaluate(() => FILES["대문"]), BOTH);
  assert.equal((await editor(v)).open, false);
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

// ---- 맨 위 페이지(대분류): 순서는 .mdvault.json에, 넣고 빼기는 옮기기 ----
const TOPS = { "가.md": "- 가\n", "나.md": "- 나 [[다]]\n", "다.md": "- 다\n", "다/속.md": "- 속\n" };
const tops = v => v.page.evaluate(() => [...document.querySelectorAll("#tree > ul > li > a.row[data-doc-f]")].map(a => a.dataset.docF));
const rowDrag = async (v, from, to, fy) => {   // 목록의 줄을 끌어 다른 줄의 세로 fy(0~1) 자리에 놓는다
  const a = v.page.locator(`#tree a.row[data-doc-f="${from}"]`), b = v.page.locator(`#tree a.row[data-doc-f="${to}"]`), box = await b.boundingBox();
  await a.dragTo(b, { targetPosition: { x: box.width / 2, y: Math.max(1, Math.min(box.height - 1, box.height * fy)) } }); await v.idle();
};

it("맨 위 페이지의 순서는 .mdvault.json에 적히고, 다시 열어도 그대로다", TOPS, async v => {
  await v.open("가"); const n0 = v.log().length;
  assert.deepEqual(await tops(v), ["가", "나", "다"]);
  await v.menu("다", "위로"); await v.idle();
  assert.deepEqual(await tops(v), ["가", "다", "나"]);
  assert.deepEqual(JSON.parse(v.show(".mdvault.json")).order, ["가", "다", "나"]);
  await v.menu("가", "아래로"); await v.idle();
  assert.deepEqual(JSON.parse(v.show(".mdvault.json")).order, ["다", "가", "나"]);
  assert.deepEqual(added(v, n0), ["순서 바꿈: 맨 위", "순서 바꿈: 맨 위"]);
  await v.page.reload(); await v.ready();
  assert.deepEqual(await tops(v), ["다", "가", "나"]);
  // 이름을 바꿔도 제 자리에 남는다(순서 파일도 같은 커밋에서 고친다)
  v.answer("새 가"); await v.menu("가", "이름 바꾸기"); await v.idle();
  assert.deepEqual(await tops(v), ["다", "새 가", "나"]);
  assert.deepEqual(JSON.parse(v.show(".mdvault.json")).order, ["다", "새 가", "나"]);
  assert.equal(v.log()[0], "이름 바꿈: 가 → 새 가");
  await v.page.reload(); await v.ready();
  assert.deepEqual(await tops(v), ["다", "새 가", "나"]);
  // 되돌리기: 순서 파일까지 그 전으로
  await v.menu("나", "위로"); await v.idle();
  const reloaded = v.page.waitForEvent("load");
  await v.page.click("#bStat .undo"); await reloaded; await v.ready();
  assert.deepEqual(await tops(v), ["다", "새 가", "나"]);
  assert.deepEqual(v.errors, []);
});

it("하위 페이지를 맨 위로 빼고, 맨 위 페이지를 다른 페이지 아래로 넣는다", TOPS, async v => {
  await v.open("가");
  await v.page.evaluate(() => { OPEN.add("다"); retree(); });
  await v.menu("다/속", "맨 위로 빼기"); await v.idle();
  assert.equal(v.log()[0], "옮김: 다/속 → 속");
  assert.equal(v.show("속.md"), "- 속\n");
  assert.deepEqual(await tops(v), ["가", "나", "다", "속"]);
  assert.equal(await v.toast(), "맨 위로 뺐어요되돌리기");
  // 넣기: 줄의 가운데에 놓으면 그 아래로
  await v.page.click('#tree a.row[data-doc-f="나"]'); await v.idle();
  await rowDrag(v, "다", "가", 0.5);
  assert.equal(v.log()[0], "옮김: 다 → 가/다");
  assert.equal(v.show("나.md"), "- 나 [[다]]\n");   // 이름만 적은 링크는 그대로 닿는다
  assert.deepEqual(await tops(v), ["가", "나", "속"]);
  assert.deepEqual(v.errors, []);
});

it("목록에서 끌기: 맨 위 줄의 가장자리에 놓으면 그 앞·뒤로 선다", TOPS, async v => {
  await v.open("가");
  await rowDrag(v, "다", "가", 0.1);   // 맨 위 페이지끼리: 순서만
  assert.deepEqual(await tops(v), ["다", "가", "나"]);
  assert.deepEqual(JSON.parse(v.show(".mdvault.json")).order, ["다", "가", "나"]);
  await v.page.evaluate(() => { OPEN.add("다"); retree(); });
  await rowDrag(v, "다/속", "나", 0.08);   // 하위 페이지를 맨 위 줄의 위쪽 가장자리로: 맨 위로 빼서 그 앞에
  assert.deepEqual(await tops(v), ["다", "가", "속", "나"]);
  assert.deepEqual(JSON.parse(v.show(".mdvault.json")).order, ["다", "가", "속", "나"]);
  assert.deepEqual(v.log().slice(0, 2), ["순서 바꿈: 맨 위", "옮김: 다/속 → 속"]);
  assert.deepEqual(v.errors, []);
});

it("편집 창: 들여 쓴 뒤 바로 글을 치면 들여쓰기가 남는다(줄이 긁힌 채로 남지 않는다)", { "가.md": "- 가\n" }, async v => {
  await v.open("가"); await v.edit("- ㅇ\n- ");
  await v.page.evaluate(() => { const t = document.querySelector("#eText"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
  await v.page.keyboard.press("Tab"); await v.page.keyboard.type("글");
  assert.equal(await v.page.inputValue("#eText"), "- ㅇ\n\t- 글");
  await v.page.click('#edit [data-t="in"]'); await v.page.keyboard.type("자");   // 단추로 들여 써도 같다
  assert.equal(await v.page.inputValue("#eText"), "- ㅇ\n\t\t- 글자");
  await v.page.keyboard.press("Shift+Tab"); await v.page.keyboard.type("!");
  assert.equal(await v.page.inputValue("#eText"), "- ㅇ\n\t- 글자!");
  // 여러 줄을 긁어 두고 들여 쓰면 긁힌 채로 남는다(이어서 또 들여 쓸 수 있게)
  await v.page.evaluate(() => { const t = document.querySelector("#eText"); t.setSelectionRange(0, t.value.length); });
  await v.page.keyboard.press("Tab"); await v.page.keyboard.press("Tab");
  assert.equal(await v.page.inputValue("#eText"), "\t\t- ㅇ\n\t\t\t- 글자!");
});

it("표를 우클릭하면 표 편집 모드: 단추 줄로 행·열을 넣고 지우고, 완료하면 한 번에 저장한다", { "표.md": "글\n\n| 가 | 나 |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |\n\n끝\n" }, async v => {
  const { page } = v; await v.open("표"); const n0 = v.log().length;
  const bar = k => page.click('#noteBody .tblwrap .tbar2 [data-tc="' + k + '"]');
  assert.equal(await page.locator("#noteBody .tbar2").isVisible(), false);
  await page.locator("#noteBody td", { hasText: "1" }).click({ button: "right" });
  await page.waitForSelector("#noteBody .tblwrap.live td.ed");
  assert.equal(await page.evaluate(() => document.querySelector("#cMenu").hidden), true);   // 메뉴는 뜨지 않는다
  assert.equal(await page.locator("#noteBody .tbar2").isVisible(), true);
  await bar("rowBelow"); await page.keyboard.type("새 행");
  await bar("colRight"); await page.keyboard.type("새 열");
  await page.locator("#noteBody td", { hasText: "3" }).click(); await bar("rowDel");
  await page.locator("#noteBody th", { hasText: "나" }).click(); await bar("colDel");
  if (process.env.SHOT) await page.screenshot({ path: "/tmp/claude-0/s/297445525390/scratchpad/tbl.png" });
  await bar("undo");   // 열 지우기를 무른다
  await bar("done"); await v.idle();
  assert.equal(v.show("표.md"), "글\n\n| 가 | 나 | |\n| :-- | --- | --: |\n| 1 | | 2 |\n| 새 행 | 새 열 | |\n\n끝\n".replace("| 가 | 나 | |", "| 가 |   | 나 |").replace("| 1 | | 2 |", "| 1 |   | 2 |").replace("| 새 행 | 새 열 | |", "| 새 행 | 새 열 |   |"));
  assert.equal(added(v, n0).length, 1);
  assert.equal(await page.locator("#noteBody .tbar2").isVisible(), false);
  // 편집 모드 안에서 다른 칸을 다시 우클릭하면 메뉴
  await page.locator("#noteBody td", { hasText: "새 행" }).click({ button: "right" }); await page.waitForSelector("#noteBody td.ed");
  await page.locator("#noteBody td", { hasText: "2" }).click({ button: "right" });
  assert.equal(await page.evaluate(() => !document.querySelector("#cMenu").hidden && [...document.querySelectorAll("#cMenu button")].some(b => b.textContent.includes("표 지우기"))), true);
  assert.deepEqual(v.errors, []);
});
