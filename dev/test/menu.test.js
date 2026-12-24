// 우클릭 메뉴(js/menu.js): 앱 안 어디서든 브라우저의 메뉴 대신 그 자리의 메뉴. 섹션·불릿 지우기와 복제(js/drag.js), 폰의 꾹 누르기
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

const T = (...l) => l.join("\n") + "\n";
const DOC = T("# 대문", "", "머리말 문단", "", "- [[하나]]", "", "## 가", "", "- 가 글", "  - 딸린 하나", "  - 딸린 둘", "- [ ] 가 둘째", "", "## 나", "", "나 문단", "", "```", "코드", "```", "", "[바깥](https://example.com/x)", "", "## 다", "", "- 다 글");
const FILES = { "대문.md": DOC, "대문/하나.md": "- 하나 글\n", "대문/둘.md": "- 둘 글\n" };
// 우클릭한 뒤의 메뉴: { pd = 브라우저의 메뉴를 막았는가, title, items(줄은 "|") }. 메뉴가 없으면 items = null
const seen = page => page.evaluate(() => { const m = document.querySelector("#cMenu"), s = m.querySelector("small"); return { pd: CMPD.splice(0).join(), title: m.hidden ? null : s ? s.textContent : "", items: m.hidden ? null : [...m.children].filter(x => x !== s).map(b => b.tagName === "HR" ? "|" : b.querySelector("span").textContent) }; });
async function prep(v, doc = "대문") {
  await v.open(doc);
  await v.page.evaluate(() => { window.CMPD = []; addEventListener("contextmenu", e => CMPD.push(e.defaultPrevented)); window.COPIED = []; navigator.clipboard.writeText = t => { COPIED.push(t); return Promise.resolve(); }; toggleAllFolds(); });
  await v.page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
}
// 그 자리를 우클릭한다. 보이는 데로 먼저 옮겨 둔다(누른 뒤에 화면이 굴러가면 메뉴가 닫힌다)
const rc = async (page, sel, opt = {}) => { await page.keyboard.press("Escape"); await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(120); await page.click(sel, { button: "right", ...opt }); return seen(page); };
const pick = (page, name) => page.getByRole("menuitem", { name, exact: true }).click();
const PAGE = ["새 탭에서 열기", "|", "링크 복사", "주소 복사", "|", "모두 접기", "|", "원문 편집", "하위 페이지 추가", "|", "이름 바꾸기", "옮기기…", "삭제", "|", "새로고침"];

it("앱 안의 우클릭은 어디서든 그 자리의 메뉴를 띄운다. 글 쓰는 칸과 Shift+우클릭은 브라우저의 메뉴 그대로", FILES, async v => {
  const { page } = v;
  await prep(v);
  assert.deepEqual(await rc(page, '#noteBody [data-raw-h="가"] .ht'), { pd: "true", title: "가", items: ["섹션 접기", "이 섹션 원문 편집", "|", "아래로 옮기기", "섹션 복제", "|", "섹션 글 복사", "섹션 링크 복사", "|", "섹션 삭제"] });
  assert.deepEqual(await rc(page, '#noteBody li[data-line="8"]', { position: { x: 30, y: 8 } }), { pd: "true", title: "가 글", items: ["하위 불릿 접기", "줄 복사", "|", "이 페이지 원문 편집", "|", "불릿 삭제 · 딸린 2줄도"] });
  assert.deepEqual(await rc(page, '#noteBody p[data-line="15"]'), { pd: "true", title: "나 문단", items: ["줄 복사", "|", "이 페이지 원문 편집", "|", "문단 삭제"] });
  assert.deepEqual(await rc(page, "#noteBody pre"), { pd: "true", title: "코드", items: ["코드 복사"] });
  assert.deepEqual(await rc(page, '#noteBody a[href^="https"]'), { pd: "true", title: "바깥", items: ["새 탭에서 열기", "주소 복사"] });
  // 페이지로 가는 것들(본문의 페이지 줄 · 하위 페이지 줄 · 목록의 줄)은 같은 페이지 메뉴
  const DOCM = ["열기", "새 탭에서 열기", "|", "링크 복사", "주소 복사", "|", "원문 편집", "하위 페이지 추가", "|"];
  assert.deepEqual(await rc(page, "#noteBody .wl.pg"), { pd: "true", title: "하나", items: [...DOCM, "아래로", "이름 바꾸기", "옮기기…", "삭제"] });
  assert.deepEqual(await rc(page, "#pageFoot .sp-item"), { pd: "true", title: "둘", items: [...DOCM, "위로", "이름 바꾸기", "옮기기…", "삭제"] });
  assert.deepEqual(await rc(page, '#tree a.row[data-doc-f="대문/하나"]'), { pd: "true", title: "하나", items: [...DOCM, "아래로", "이름 바꾸기", "옮기기…", "삭제", "|", "모두 접기"] });
  // 빈 데 · 문서의 제목 · 맨 위 줄 · 아래 단추 줄: 지금 페이지의 메뉴
  for (const [sel, opt] of [["#noteBody", { position: { x: 5, y: 5 } }], ['#noteBody [data-raw-h="대문"] .ht'], ["#crumb"], ["#pnav", { position: { x: 5, y: 5 } }], ["#moreBtn"]])
    assert.deepEqual(await rc(page, sel, opt), { pd: "true", title: "대문", items: PAGE }, sel);
  assert.deepEqual(await rc(page, "#side", { position: { x: 100, y: 700 } }), { pd: "true", title: "", items: ["새 페이지", "검색", "|", "모두 접기", "|", "새로고침", "볼트 설정"] });
  // 고른 글이 있으면 맨 앞에 복사가 붙는다
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#noteBody p[data-line="2"]')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  assert.deepEqual((await rc(page, '#noteBody p[data-line="2"]')).items.slice(0, 3), ["고른 글 복사", "|", "줄 복사"]);
  await page.click("#cMenu button"); assert.deepEqual(await page.evaluate(() => COPIED.splice(0)), ["머리말 문단"]);
  // 브라우저의 메뉴 그대로인 곳
  assert.deepEqual(await rc(page, '#noteBody [data-raw-h="가"] .ht', { modifiers: ["Shift"] }), { pd: "false", title: null, items: null });
  await page.keyboard.press("Escape"); await page.click("#editBtn"); await page.waitForSelector("#eText:not([disabled])");
  await page.click("#eText", { button: "right" }); assert.deepEqual(await seen(page), { pd: "false", title: null, items: null });
  await page.click("#eTitle", { button: "right" }); assert.deepEqual(await seen(page), { pd: "true", title: null, items: null }, "창의 단추 줄: 브라우저의 메뉴도 우리 메뉴도 없다");
  await page.click("#eClose");
  // 빈 데의 메뉴로도 고친다
  await rc(page, "#noteBody", { position: { x: 5, y: 5 } }); await pick(page, "원문 편집"); await page.waitForSelector("#eText:not([disabled])");
  assert.equal((await page.inputValue("#eText")).trim(), DOC.trim()); await page.click("#eClose");
  assert.deepEqual(v.log(), ["seed"]);
});

it("섹션 메뉴: 복제 · 삭제 · 되돌리기, 글과 링크 복사", FILES, async v => {
  const { page } = v;
  await prep(v);
  const GA = ["## 가", "", "- 가 글", "  - 딸린 하나", "  - 딸린 둘", "- [ ] 가 둘째"], NA = ["## 나", "", "나 문단", "", "```", "코드", "```", "", "[바깥](https://example.com/x)"], HEAD = ["# 대문", "", "머리말 문단", "", "- [[하나]]"];
  await rc(page, '#noteBody [data-raw-h="가"] .ht'); await pick(page, "섹션 글 복사");
  await rc(page, '#noteBody [data-raw-h="가"] .ht'); await pick(page, "섹션 링크 복사");
  assert.deepEqual(await page.evaluate(() => COPIED.splice(0)), [GA.join("\n"), "[[대문#가]]"]);
  // 삭제: 그 제목부터 다음 같은 높이의 제목 앞까지
  await rc(page, '#noteBody [data-raw-h="나"] .ht'); await pick(page, "섹션 삭제"); await v.idle();
  assert.equal(v.show("대문.md"), T(...HEAD, "", ...GA, "", "## 다", "", "- 다 글"));
  assert.equal(await v.toast(), "섹션을 지웠어요되돌리기");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#noteBody [data-lv]")].map(h => h.dataset.rawH)), ["대문", "가", "다"]);
  await page.click("#bStat .undo"); await v.idle();
  assert.equal(v.show("대문.md"), DOC);
  // 복제: 바로 뒤에 한 벌 더
  await rc(page, '#noteBody [data-raw-h="가"] .ht'); await pick(page, "섹션 복제"); await v.idle();
  assert.equal(v.show("대문.md"), T(...HEAD, "", ...GA, "", ...GA, "", ...NA, "", "## 다", "", "- 다 글"));
  assert.equal(await v.toast(), "섹션을 복제했어요되돌리기");
  // 마지막 섹션을 지우면 글은 줄바꿈 하나로 끝난다
  await rc(page, '#noteBody [data-raw-h="다"] .ht'); await pick(page, "섹션 삭제"); await v.idle();
  assert.equal(v.show("대문.md"), T(...HEAD, "", ...GA, "", ...GA, "", ...NA));
  assert.deepEqual(v.log(), ["편집: 대문", "편집: 대문", "편집: 대문", "편집: 대문", "seed"]);
  // 알림이 사라진 뒤에도: Ctrl+Z, 그리고 페이지 메뉴의 '되돌리기'
  await page.evaluate(() => { document.querySelector("#bStat").hidden = true; });
  await page.keyboard.press("Control+z"); await page.waitForFunction(() => /되돌렸어요/.test(document.querySelector("#bStat").textContent)); await v.idle();
  assert.equal(v.show("대문.md"), T(...HEAD, "", ...GA, "", ...GA, "", ...NA, "", "## 다", "", "- 다 글"));
  assert.equal((await rc(page, "#noteBody", { position: { x: 5, y: 5 } })).items.includes("되돌리기"), true);
  await page.click('#cMenu button:has-text("되돌리기")'); await page.waitForFunction(() => /되돌렸어요/.test(document.querySelector("#bStat").textContent) && !document.querySelector("#bStat").hidden); await v.idle();
  assert.equal(v.show("대문.md"), DOC);   // 복제한 것까지 물렀다(알림에서 이미 무른 첫 삭제는 다시 무르지 않는다)
});

it("불릿은 딸린 불릿까지, 문단은 그 줄만 지운다. 되돌릴 수 있다", FILES, async v => {
  const { page } = v;
  await prep(v);
  await rc(page, '#noteBody li[data-line="8"]', { position: { x: 30, y: 8 } }); await pick(page, "불릿 삭제 · 딸린 2줄도"); await v.idle();
  assert.equal(v.show("대문.md"), DOC.replace("- 가 글\n  - 딸린 하나\n  - 딸린 둘\n", ""));
  assert.equal(await v.toast(), "불릿을 지웠어요되돌리기");
  await page.click("#bStat .undo"); await v.idle();
  assert.equal(v.show("대문.md"), DOC);
  // 딸린 불릿 하나만, 체크박스 줄(체크박스 위에서 눌러도)
  await rc(page, '#noteBody li[data-line="10"]'); await pick(page, "불릿 삭제"); await v.idle();
  assert.equal((await rc(page, "#noteBody input.cb")).title, "가 둘째"); await pick(page, "불릿 삭제"); await v.idle();
  assert.equal(v.show("대문.md"), DOC.replace("  - 딸린 둘\n- [ ] 가 둘째\n", ""));
  // 문단: 앞뒤의 빈 줄은 하나만 남는다
  await rc(page, '#noteBody p[data-line="2"]'); await pick(page, "문단 삭제"); await v.idle();
  assert.equal(v.show("대문.md"), DOC.replace("  - 딸린 둘\n- [ ] 가 둘째\n", "").replace("머리말 문단\n\n", ""));
  assert.equal(await v.toast(), "문단을 지웠어요되돌리기");
});

it("페이지 줄의 메뉴로 그 페이지의 이름을 바꾸고 지운다", FILES, async v => {
  const { page } = v;
  await prep(v);
  v.answer("하나 둘째"); await rc(page, "#noteBody .wl.pg"); await pick(page, "이름 바꾸기"); await v.idle();
  assert.equal(v.show("대문/하나 둘째.md"), "- 하나 글\n"); assert.match(v.show("대문.md"), /^- \[\[하나 둘째\]\]$/m);
  await rc(page, "#pageFoot .sp-item"); await pick(page, "삭제"); await v.idle();
  assert.equal(v.show("대문/둘.md"), null);
  assert.equal(await page.evaluate(() => cur.t), "대문");
  await rc(page, "#noteBody .wl.pg"); await pick(page, "열기"); await page.waitForFunction(() => cur.t === "하나 둘째");
});

it("읽기만일 때는 고치는 항목이 없다", FILES, async v => {
  const { page } = v;
  await prep(v);
  await page.evaluate(() => { READONLY = true; });
  assert.deepEqual((await rc(page, '#noteBody [data-raw-h="가"] .ht')).items, ["섹션 접기", "|", "섹션 글 복사", "섹션 링크 복사"]);
  assert.deepEqual((await rc(page, '#noteBody li[data-line="8"]', { position: { x: 30, y: 8 } })).items, ["하위 불릿 접기", "줄 복사"]);
  assert.deepEqual((await rc(page, "#noteBody", { position: { x: 5, y: 5 } })).items, ["새 탭에서 열기", "|", "링크 복사", "주소 복사", "|", "모두 접기", "|", "새로고침"]);
  assert.deepEqual((await rc(page, "#side", { position: { x: 100, y: 700 } })).items, ["검색", "|", "모두 접기", "|", "새로고침", "볼트 설정"]);
});

it("지우는 사이 다른 곳에서 글이 바뀌어 있으면 합치고, 지우는 곳이 바뀌었으면 지우지 않고 지금 글을 보인다", FILES, async v => {
  const { page } = v;
  await prep(v);
  const theirs = DOC.replace("- 다 글", "- 다 글을 다른 곳에서 고침");
  await v.put("대문.md", theirs);
  await rc(page, '#noteBody [data-raw-h="나"] .ht'); await pick(page, "섹션 삭제"); await v.idle();
  const merged = theirs.replace(/## 나\n[\s\S]*?(?=## 다)/, "");
  assert.equal(v.show("대문.md"), merged);
  assert.match(await v.toast(), /^섹션을 지웠어요 · 다른 곳에서 고친 것과 합쳤어요/);
  const far = merged.replace("- 가 글", "- 가 글이 그 사이 바뀜");
  await v.put("대문.md", far);
  await rc(page, '#noteBody [data-raw-h="가"] .ht'); await pick(page, "섹션 삭제"); await v.idle();
  assert.equal(v.show("대문.md"), far);
  assert.match(await v.toast(), /그 사이 그 부분이 바뀌어 저장하지 못했어요/);
  assert.equal(await page.evaluate(() => FILES[cur.f]), far);
});

// 손가락: 꾹 누르면(0.45초) 같은 메뉴. 뗄 때 누른 링크로 가지 않고, 쓸거나 빈 데를 누르고 있으면 뜨지 않는다
it("폰에서는 꾹 누르면 같은 메뉴가 뜬다", { ...FILES, "대문.md": DOC + "\n" + Array.from({ length: 30 }, (_, i) => "## 제목 " + i + "\n\n- 글\n\n").join("") }, async v => {
  const { page } = v;
  await page.setViewportSize({ width: 420, height: 700 });
  await prep(v);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
  const at = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(150); const b = await page.locator(sel).first().boundingBox(); return [b.x + Math.min(60, b.width / 2), b.y + Math.min(12, b.height / 2)]; };   // 그 줄의 첫 줄 위
  const tap = async sel => { const b = await page.locator(sel).first().boundingBox(); await touch("touchStart", b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(40); await touch("touchEnd"); };
  const hold = async sel => { const [x, y] = await at(sel); await touch("touchStart", x, y); await page.waitForTimeout(600); return [x, y]; };
  const state = () => page.evaluate(() => { const m = document.querySelector("#cMenu"); return [m.hidden ? null : m.querySelector("small").textContent, cur.t, document.documentElement.classList.contains("lphold")]; });
  // 불릿: 꾹 누르면 메뉴. 손을 떼기 전에 움직여도 화면은 그대로이고 메뉴도 남는다
  let [x, y] = await hold('#noteBody li[data-line="8"]');
  assert.deepEqual(await state(), ["가 글", "대문", true]);
  const y0 = await page.evaluate(() => scrollY);
  await touch("touchMove", x, y - 40); await touch("touchMove", x, y - 90); await page.waitForTimeout(100);
  assert.deepEqual([await page.evaluate(() => scrollY), (await state())[0]], [y0, "가 글"]);
  await touch("touchEnd"); await page.waitForTimeout(150);
  assert.deepEqual(await state(), ["가 글", "대문", false]);
  await tap("#cMenu .danger"); await v.idle();
  assert.equal(v.show("대문.md").includes("- 가 글"), false);
  // 페이지 줄: 메뉴가 뜨고, 손을 떼어도 그 페이지로 가지 않는다. 메뉴 밖을 누르면 닫히기만 한다
  await hold("#noteBody .wl.pg"); await touch("touchEnd"); await page.waitForTimeout(300);
  assert.deepEqual(await state(), ["하나", "대문", false]);
  await tap("#crumb"); await page.waitForTimeout(300);   // 맨 위 줄은 누르면 목록이 열리는 곳이다
  assert.deepEqual([...await state(), await page.evaluate(() => document.querySelector("#side").classList.contains("open"))], [null, "대문", false, false]);
  // 빈 데 · 단추 줄: 뜨지 않는다
  { const b = await page.locator("#pnav").boundingBox(); await touch("touchStart", b.x + 4, b.y + 4); await page.waitForTimeout(600); assert.equal((await state())[0], null); await touch("touchEnd"); }
  // 쓸면 굴러갈 뿐이다
  [x, y] = await at('#noteBody [data-raw-h="제목 3"]');
  const y1 = await page.evaluate(() => scrollY);
  await touch("touchStart", x, y); for (let i = 1; i <= 6; i++) await touch("touchMove", x, y - i * 25); await page.waitForTimeout(500); await touch("touchEnd");
  await page.waitForFunction(y1 => scrollY > y1 + 50, y1); assert.equal((await state())[0], null);
  // 목록의 줄
  await tap("#sideBtn"); await page.waitForSelector('#tree a.row[data-doc-f="대문/둘"]'); await page.waitForTimeout(300);
  await hold('#tree a.row[data-doc-f="대문/둘"]'); await touch("touchEnd"); await page.waitForTimeout(300);
  assert.deepEqual(await state(), ["둘", "대문", false]);
});
