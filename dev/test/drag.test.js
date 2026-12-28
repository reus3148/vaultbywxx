// 토글(제목 섹션)을 꾹 눌러 끌어 옮기기(js/drag.js): 원문을 옮기는 셈(브라우저 없이), 그리고 화면에서 끌어 본 뒤 저장소에 남은 글
"use strict";
const { test } = require("node:test");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { suite, assert } = require("./helpers");
const it = suite();

// ---- 원문 옮기기(secMoveText): 그 파일만 불러 본다(화면에 거는 것은 빈 것으로 받는다) ----
const ctx = { $: () => ({ addEventListener() {} }), addEventListener() {}, clean: raw => String(raw ?? "").replace(/\r\n/g, "\n") };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "js", "drag.js"), "utf8") + "\nthis.secMoveText = secMoveText; this.secCutText = secCutText; this.secDupText = secDupText;", ctx);
const T = (...l) => l.join("\n") + "\n";
const heads = t => t.split("\n").map((l, i) => /^#{1,6}\s/.test(l) ? i : -1).filter(i => i >= 0);
const mv = (t, a, b, at, by = 0) => { const r = ctx.secMoveText(t, a, b, at, by, heads(t)); return r && [r.text, r.line]; };
const DOC = T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글", "", "## 다", "", "- 다 글");

test("섹션을 앞·뒤로 옮긴다: 빈 줄은 섹션 사이에 하나씩, 글의 끝은 줄바꿈 하나", () => {
  // 다(16~끝)를 나(8) 앞으로
  assert.deepEqual(mv(DOC, 16, 19, 8), [T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 다", "", "- 다 글", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글"), 8]);
  // 가(4~8)를 글의 끝으로
  assert.deepEqual(mv(DOC, 4, 8, 19), [T("# 대문", "", "머리말", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글", "", "## 다", "", "- 다 글", "", "## 가", "", "- 가 글"), 16]);
  // 나(딸린 제목까지, 8~16)를 가(4) 앞으로
  assert.deepEqual(mv(DOC, 8, 16, 4), [T("# 대문", "", "머리말", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글", "", "## 가", "", "- 가 글", "", "## 다", "", "- 다 글"), 4]);
});

test("다른 제목 아래로 옮기면 딸린 제목까지 높이를 맞춘다(코드 블록 속의 #은 그대로)", () => {
  // 나(8~16)를 가의 끝(8)에, 한 단계 깊이: 자리는 그대로이고 높이만 바뀐다
  assert.deepEqual(mv(DOC, 8, 16, 8, 1), [T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "### 나", "", "- 나 글", "", "#### 나의 아래", "", "- 아래 글", "", "## 다", "", "- 다 글"), 8]);
  // 나의 아래(12~16)를 밖으로(다 앞, 한 단계 위로)
  assert.deepEqual(mv(DOC, 12, 16, 16, -1), [T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 나", "", "- 나 글", "", "## 나의 아래", "", "- 아래 글", "", "## 다", "", "- 다 글"), 12]);
  const code = T("## 가", "", "```", "# 제목이 아니다", "```", "", "## 나", "", "- 글");
  assert.deepEqual(ctx.secMoveText(code, 0, 6, 9, 1, [0, 6]).text, T("## 나", "", "- 글", "", "### 가", "", "```", "# 제목이 아니다", "```"));
});

test("바뀌는 것이 없으면 null, 빈 줄 없이 붙여 쓴 글과 CRLF도 옮긴다", () => {
  assert.equal(mv(DOC, 8, 16, 8), null);    // 제자리(앞 섹션의 끝)
  assert.equal(mv(DOC, 8, 16, 16), null);   // 제자리(다음 섹션의 앞)
  assert.equal(mv(DOC, 8, 16, 12), null);   // 제 안으로는 못 넣는다
  assert.deepEqual(mv("## 가\n- 가 글\n## 나\n- 나 글\n## 다\n- 다 글", 4, 6, 0), ["## 다\n- 다 글\n\n## 가\n- 가 글\n## 나\n- 나 글\n", 0]);
  assert.deepEqual(mv("## 가\r\n\r\n- 글\r\n\r\n## 나\r\n", 4, 5, 0), ["## 나\n\n## 가\n\n- 글\n", 0]);
  // 앞 글과 빈 줄 없이 붙은 섹션을 떼어 내도, 다음 제목 앞의 빈 줄은 남는다
  assert.deepEqual(mv("## 가\n- 가 글\n## 나\n- 나 글\n\n## 다\n- 다 글\n", 2, 5, 7), ["## 가\n- 가 글\n\n## 다\n- 다 글\n\n## 나\n- 나 글\n", 6]);
});

test("섹션·불릿 빼기와 복제(메뉴): 뺀 자리의 빈 줄은 하나만 남기고, 글은 줄바꿈 하나로 끝난다", () => {
  const cut = (t, a, b) => ctx.secCutText(t, a, b), dup = (t, a, b) => { const r = ctx.secDupText(t, a, b); return r && [r.text, r.line]; };
  assert.equal(cut(DOC, 8, 16), T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 다", "", "- 다 글"));
  assert.equal(cut(DOC, 16, 19), T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글"));
  assert.equal(cut("- 하나\n  - 딸린\n- 둘\n", 0, 2), "- 둘\n");                       // 목록 가운데의 불릿: 빈 줄이 생기지 않는다
  assert.equal(cut("문단\n\n- 하나뿐\n\n다음 문단\n", 2, 3), "문단\n\n다음 문단\n");   // 홀로 있던 줄: 앞뒤의 빈 줄이 하나로
  assert.equal(cut("## 가\n- 글\n## 나\n- 글\n", 0, 2), "## 나\n- 글\n");               // 빈 줄 없이 붙여 쓴 글은 그대로 붙여 둔다
  assert.equal(cut("- 하나뿐\r\n", 0, 1), "");
  assert.equal(cut(DOC, 5, 5), null);
  assert.deepEqual(dup(DOC, 16, 19), [DOC + "\n## 다\n\n- 다 글\n", 20]);
  assert.deepEqual(dup(DOC, 4, 8), [T("# 대문", "", "머리말", "", "## 가", "", "- 가 글", "", "## 가", "", "- 가 글", "", "## 나", "", "- 나 글", "", "### 나의 아래", "", "- 아래 글", "", "## 다", "", "- 다 글"), 8]);
  assert.deepEqual(dup("## 가\n- 글\n## 나\n- 글", 0, 2), ["## 가\n- 글\n\n## 가\n- 글\n\n## 나\n- 글\n", 3]);
});

// ---- 화면에서 끌기 ----
const PAGE = T("# 의학", "", "머리말", "", "## 옆 폴더", "", "- 옆 글", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 임종평", "", "- 임 글", "", "## 필기", "", "- 필기 글");
const order = page => page.evaluate(() => [...document.querySelectorAll("#noteBody [data-lv]")].map(h => "#".repeat(+h.dataset.lv) + " " + h.dataset.rawH));
const at = async (page, h, fy = 0.5, dx = 90) => { const b = await page.locator(`#noteBody [data-raw-h="${h}"]`).boundingBox(); return [b.x + dx, b.y + b.height * fy]; };
const lifted = page => page.evaluate(() => !!SD);
// 꾹 눌러 든다(0.4초) → 그 제목의 그 높이(0 = 위 끝, 0.5 = 가운데, 1 = 아래 끝)로 끈다 → 놓는다
async function lift(page, h) { const [x, y] = await at(page, h); await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(480); }
async function dragTo(page, h, fy) { const [x, y] = await at(page, h, fy); await page.mouse.move(x, y, { steps: 8 }); }
async function drop(v) { await v.page.mouse.up(); await v.idle(); }

it("제목을 꾹 눌러 끌면 그 섹션이 옮겨지고, 되돌릴 수 있다", { "의학.md": PAGE }, async v => {
  const { page } = v;
  await v.open("의학");
  await lift(page, "필기"); assert.equal(await lifted(page), true);
  await dragTo(page, "함께 공부", 0.05);
  assert.deepEqual(await page.evaluate(() => [document.querySelector(".secline").hidden, document.querySelector(".secghost").textContent, document.querySelector('[data-raw-h="필기"]').classList.contains("secsrc")]), [false, "필기", true]);
  await drop(v);
  const moved = T("# 의학", "", "머리말", "", "## 옆 폴더", "", "- 옆 글", "", "## 필기", "", "- 필기 글", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 임종평", "", "- 임 글");
  assert.equal(v.show("의학.md"), moved);
  assert.deepEqual(v.log(), ["편집: 의학", "seed"]);
  assert.deepEqual(await order(page), ["# 의학", "## 옆 폴더", "## 필기", "## 함께 공부", "### 작은 것", "## 임종평"]);
  assert.deepEqual(await page.evaluate(() => [!!SD, document.querySelectorAll(".secline, .secghost, .secsrc, .secin").length, document.body.classList.contains("secdrag"), String(getSelection())]), [false, 0, false, ""]);
  assert.equal(await v.toast(), "섹션을 옮겼어요되돌리기");
  await page.click("#bStat .undo"); await v.idle();
  assert.equal(v.show("의학.md"), PAGE);
  assert.deepEqual(await order(page), ["# 의학", "## 옆 폴더", "## 함께 공부", "### 작은 것", "## 임종평", "## 필기"]);
  // 아래로: 옆 폴더를 임종평 뒤로(접힌 제목의 아래 끝)
  await lift(page, "옆 폴더"); await dragTo(page, "임종평", 0.98); await drop(v);
  assert.deepEqual(await order(page), ["# 의학", "## 함께 공부", "### 작은 것", "## 임종평", "## 옆 폴더", "## 필기"]);
  assert.equal(v.show("의학.md"), T("# 의학", "", "머리말", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 임종평", "", "- 임 글", "", "## 옆 폴더", "", "- 옆 글", "", "## 필기", "", "- 필기 글"));
});

it("제목 줄의 가운데에 놓으면 그 제목 아래로 들어가고(높이를 맞춘다), 다시 밖으로 꺼낼 수 있다", { "의학.md": PAGE }, async v => {
  const { page } = v;
  await v.open("의학");
  await lift(page, "함께 공부"); await dragTo(page, "임종평", 0.5);
  assert.deepEqual(await page.evaluate(() => [document.querySelector(".secline").hidden, document.querySelector('[data-raw-h="임종평"]').classList.contains("secin")]), [true, true]);
  await drop(v);
  assert.equal(v.show("의학.md"), T("# 의학", "", "머리말", "", "## 옆 폴더", "", "- 옆 글", "", "## 임종평", "", "- 임 글", "", "### 함께 공부", "", "- 함께 글", "", "#### 작은 것", "", "- 작은 글", "", "## 필기", "", "- 필기 글"));
  // 들어간 곳이 접혀 있었어도 펴서 보여 준다
  assert.deepEqual(await page.evaluate(() => { const h = document.querySelector('[data-raw-h="함께 공부"]'), r = h.getBoundingClientRect(); return [document.querySelector('[data-raw-h="임종평"]').getAttribute("aria-expanded"), r.height > 0 && r.top >= 0 && r.bottom <= innerHeight]; }), ["true", true]);
  // 펴 둔 섹션 안의 제목을 맨 위 높이의 제목 앞으로 꺼낸다
  await lift(page, "함께 공부"); await dragTo(page, "옆 폴더", 0.02); await drop(v);
  assert.equal(v.show("의학.md"), T("# 의학", "", "머리말", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 옆 폴더", "", "- 옆 글", "", "## 임종평", "", "- 임 글", "", "## 필기", "", "- 필기 글"));
  // 펴 둔 섹션의 맨 끝(그 안)에 놓으면 그 아래의 마지막으로
  await page.click('#noteBody [data-raw-h="함께 공부"] .ht');
  const end = await page.evaluate(() => { const r = document.querySelector('[data-raw-h="함께 공부"]')._sec.getBoundingClientRect(); return [r.left + 120, r.bottom - 8]; });
  await lift(page, "필기"); await page.mouse.move(end[0], end[1], { steps: 8 });
  assert.deepEqual(await page.evaluate(() => [SD.slot.lv, !!SD.slot.into]), [3, false]);
  await drop(v);
  assert.deepEqual(await order(page), ["# 의학", "## 함께 공부", "### 작은 것", "### 필기", "## 옆 폴더", "## 임종평"]);
  assert.deepEqual(v.log(), ["편집: 의학", "편집: 의학", "편집: 의학", "seed"]);
});

it("짧게 누르면 접고 펴기 그대로이고, 움직이며 누르거나 Esc를 누르면 옮기지 않는다. 하나뿐인 # 제목은 들리지 않는다", { "의학.md": PAGE }, async v => {
  const { page } = v;
  await v.open("의학");
  const open = h => page.evaluate(h => document.querySelector(`#noteBody [data-raw-h="${h}"]`).getAttribute("aria-expanded"), h);
  await page.click('#noteBody [data-raw-h="필기"] .ht'); assert.equal(await open("필기"), "true");
  await page.click('#noteBody [data-raw-h="필기"] .ht'); assert.equal(await open("필기"), "false");
  // 누르자마자 움직이면(글 고르기) 들리지 않는다
  const [x, y] = await at(page, "필기"); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y + 2, { steps: 4 }); await page.waitForTimeout(480);
  assert.equal(await lifted(page), false); await page.mouse.up();
  // 들었다가 그 자리에서 놓으면 그냥 누른 것이다
  const was = await open("필기"); await lift(page, "필기"); assert.equal(await lifted(page), true); await page.mouse.up();
  assert.deepEqual([await lifted(page), await open("필기") !== was], [false, true]);
  // 끌다가 Esc
  await lift(page, "필기"); await dragTo(page, "옆 폴더", 0.05); assert.equal(await page.evaluate(() => !!SD.slot), true);
  await page.keyboard.press("Escape"); assert.equal(await lifted(page), false); await page.mouse.up();
  // 문서의 제목(하나뿐인 #)은 들리지 않고, 그 위로도 놓이지 않는다(끝에 ##로 붙을 뿐)
  await lift(page, "의학"); assert.equal(await lifted(page), false); await page.mouse.up();
  await page.click('#noteBody [data-raw-h="의학"] .ht');   // 그냥 누른 것이 되어 접혔다: 다시 편다
  await lift(page, "옆 폴더"); await dragTo(page, "의학", 0.02);
  assert.deepEqual(await page.evaluate(() => [SD.slot.lv, SD.slot.at]), [2, 23]);
  await page.keyboard.press("Escape"); await page.mouse.up();
  // 링크·단추를 누른 것은 꾹 눌러도 들리지 않는다
  const eb = await page.locator('#noteBody [data-raw-h="옆 폴더"] .hedit').boundingBox();
  await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2); await page.mouse.down(); await page.waitForTimeout(480); assert.equal(await lifted(page), false); await page.mouse.up();
  await v.closeEditor(); await v.idle();
  assert.equal(v.show("의학.md"), PAGE);
  assert.deepEqual(v.log(), ["seed"]);
});

it("메뉴의 위로·아래로 옮기기: 같은 윗 제목 아래의 바로 앞·뒤 섹션과 자리를 바꾼다", { "의학.md": PAGE }, async v => {
  const { page } = v;
  await v.open("의학");
  const items = async h => { await page.click(`#noteBody [data-raw-h="${h}"] .ht`, { button: "right" }); const t = await page.evaluate(() => [...document.querySelectorAll("#cMenu button")].map(b => b.textContent)); await page.keyboard.press("Escape"); return t.filter(x => /^(위로|아래로) 옮기기$/.test(x)); };
  assert.deepEqual([await items("옆 폴더"), await items("임종평"), await items("필기"), await items("의학")], [["아래로 옮기기"], ["위로 옮기기", "아래로 옮기기"], ["위로 옮기기"], []]);
  await page.click('#noteBody [data-raw-h="임종평"] .ht', { button: "right" }); await page.getByRole("menuitem", { name: "위로 옮기기", exact: true }).click(); await v.idle();
  assert.deepEqual(await order(page), ["# 의학", "## 옆 폴더", "## 임종평", "## 함께 공부", "### 작은 것", "## 필기"]);
  await page.click('#noteBody [data-raw-h="옆 폴더"] .ht', { button: "right" }); await page.getByRole("menuitem", { name: "아래로 옮기기", exact: true }).click(); await v.idle();
  assert.equal(v.show("의학.md"), T("# 의학", "", "머리말", "", "## 임종평", "", "- 임 글", "", "## 옆 폴더", "", "- 옆 글", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 필기", "", "- 필기 글"));
  // 하나뿐인 아래 제목은 갈 곳이 없다
  await page.click('#noteBody [data-raw-h="함께 공부"] .ht');
  assert.deepEqual(await items("작은 것"), []);
});

it("그 사이 다른 곳에서 글이 바뀌어 있으면 합치고, 옮기는 섹션 안이 바뀌었으면 옮기지 않고 지금 글을 보인다", { "의학.md": PAGE }, async v => {
  const { page } = v;
  await v.open("의학");
  const theirs = PAGE.replace("- 옆 글", "- 옆 글을 다른 곳에서 고침");
  await v.put("의학.md", theirs);
  await lift(page, "필기"); await dragTo(page, "함께 공부", 0.05); await drop(v);
  assert.equal(v.show("의학.md"), T("# 의학", "", "머리말", "", "## 옆 폴더", "", "- 옆 글을 다른 곳에서 고침", "", "## 필기", "", "- 필기 글", "", "## 함께 공부", "", "- 함께 글", "", "### 작은 것", "", "- 작은 글", "", "## 임종평", "", "- 임 글"));
  assert.match(await v.toast(), /^섹션을 옮겼어요 · 다른 곳에서 고친 것과 합쳤어요/);
  await page.click('#noteBody [data-raw-h="옆 폴더"] .ht');
  assert.equal(await page.evaluate(() => document.querySelector('[data-raw-h="옆 폴더"]')._sec.textContent.trim()), "옆 글을 다른 곳에서 고침");   // 화면에도 그쪽에서 고친 것이 든다
  // 옮기는 섹션 안이 그 사이 바뀌었다
  const mine = v.show("의학.md"), far = mine.replace("- 임 글", "- 임 글이 그 사이 바뀜");
  await v.put("의학.md", far);
  await lift(page, "임종평"); await dragTo(page, "옆 폴더", 0.02); await drop(v);
  assert.equal(v.show("의학.md"), far);
  assert.match(await v.toast(), /그 사이 그 부분이 바뀌어 저장하지 못했어요/);
  assert.deepEqual(await order(page), ["# 의학", "## 옆 폴더", "## 필기", "## 함께 공부", "### 작은 것", "## 임종평"]);
  assert.equal(await page.evaluate(() => FILES[cur.f]), far);
});

// 긴 글: 화면 끝으로 끌면 굴러가고, 굴러간 곳에 놓는다
it("화면의 아래 끝으로 끌면 글이 굴러간다", { "긴 글.md": "## 처음\n\n- 글\n\n" + Array.from({ length: 30 }, (_, i) => "## 제목 " + i + "\n\n- 글\n\n").join("") + "## 끝\n\n- 글\n" }, async v => {
  const { page } = v;
  await page.setViewportSize({ width: 1000, height: 520 });
  await v.open("긴 글");
  await lift(page, "처음");
  await page.mouse.move(400, 440, { steps: 8 });
  await page.waitForFunction(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2, null, { timeout: 15000 });
  await dragTo(page, "끝", 0.98); await drop(v);
  assert.deepEqual((await order(page)).slice(-3), ["## 제목 29", "## 끝", "## 처음"]);
  assert.match(v.show("긴 글.md"), /## 끝\n\n- 글\n\n## 처음\n\n- 글\n$/);
});

// 손가락: 꾹 누르면 들리고, 끄는 동안 화면은 손가락을 따라 굴러가지 않는다. 그 자리에서 놓으면 그 제목의 메뉴가 뜬다
it("손가락으로 꾹 눌러 끌어 옮긴다", { "긴 글.md": "## 처음\n\n- 글\n\n" + Array.from({ length: 30 }, (_, i) => "## 제목 " + i + "\n\n- 글\n\n").join("") }, async v => {
  const { page } = v;
  await page.setViewportSize({ width: 420, height: 640 });
  await v.open("긴 글");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
  let x, y;
  // 꾹 눌러 든 뒤 아래로 끈다: 화면은 그대로이고, 놓은 자리로 옮겨진다
  [x, y] = await at(page, "제목 0");
  const [tx, ty] = await at(page, "제목 3", 0.98);
  await touch("touchStart", x, y); await page.waitForTimeout(480);
  assert.equal(await page.evaluate(() => SD && SD.type), "touch");
  for (let i = 1; i <= 8; i++) await touch("touchMove", x + (tx - x) * i / 8, y + (ty - y) * i / 8);
  assert.deepEqual(await page.evaluate(() => [scrollY, !!SD && !!SD.slot]), [0, true]);
  await touch("touchEnd"); await v.idle();
  assert.deepEqual((await order(page)).slice(0, 6), ["## 처음", "## 제목 1", "## 제목 2", "## 제목 3", "## 제목 0", "## 제목 4"]);
  assert.deepEqual(v.log(), ["편집: 긴 글", "seed"]);
  // 들었다가 그 자리에서 놓으면 메뉴
  [x, y] = await at(page, "제목 1");
  await touch("touchStart", x, y); await page.waitForTimeout(480); assert.equal(await lifted(page), true); await touch("touchEnd");
  await page.waitForFunction(() => !document.querySelector("#cMenu").hidden);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#cMenu button")].map(b => b.textContent)), ["섹션 펴기", "이 섹션 원문 편집", "위로 옮기기", "아래로 옮기기", "섹션 복제", "고르기", "섹션 글 복사", "섹션 링크 복사", "섹션 삭제"]);
  assert.equal(await page.evaluate(() => document.querySelector('[data-raw-h="제목 1"]').getAttribute("aria-expanded")), "false");   // 접히거나 펴지지 않았다
  // 그냥 쓸면 굴러간다(들리지 않는다)
  await page.keyboard.press("Escape");
  [x, y] = await at(page, "제목 5");
  await touch("touchStart", x, y); for (let i = 1; i <= 6; i++) await touch("touchMove", x, y - i * 25); await touch("touchEnd");
  await page.waitForFunction(() => scrollY > 50); assert.equal(await lifted(page), false);
});
