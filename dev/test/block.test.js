// 블록(js/block.js): 줄을 옮기는 셈(브라우저 없이), 손잡이·꾹 눌러 끌기, 긁어 고르기와 고른 것 옮기기·지우기, 페이지 줄의 순서, 손가락
"use strict";
const { test } = require("node:test");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { suite, assert } = require("./helpers");
const it = suite();

// ---- 원문을 고치는 셈: 그 파일만 불러 본다 ----
const ctx = { clean: raw => String(raw ?? "").replace(/\r\n/g, "\n") };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "js", "block.js"), "utf8") + "\nthis.blkEditText = blkEditText; this.blkMoveText = blkMoveText; this.blkDentText = blkDentText; this.blkLines = blkLines;", ctx);
const T = (...l) => l.join("\n") + "\n";
const R = (...ab) => { const out = []; for (let i = 0; i < ab.length; i += 2) out.push({ a: ab[i], b: ab[i + 1] }); return out; };
const mv = (t, r, at, ind = null) => { const x = ctx.blkMoveText(t, r, at, ind); return x && [x.text, x.line, x.n]; };
const LIST = T("- 하나", "\t- 하나의 아래", "- 둘", "- 셋");

test("불릿을 옮긴다: 목록 안에서는 붙여 넣고, 딸린 줄은 따라간다. 들여쓰기는 놓인 자리에 맞춘다", () => {
  assert.deepEqual(mv(LIST, R(3, 4), 0, ""), [T("- 셋", "- 하나", "\t- 하나의 아래", "- 둘"), 0, 1]);
  assert.deepEqual(mv(LIST, R(0, 2), 4, ""), [T("- 둘", "- 셋", "- 하나", "\t- 하나의 아래"), 2, 2]);
  // 다른 불릿 아래로(한 단계 깊이), 다시 밖으로
  assert.deepEqual(mv(LIST, R(3, 4), 2, "\t"), [T("- 하나", "\t- 하나의 아래", "\t- 셋", "- 둘"), 2, 1]);
  assert.deepEqual(mv(LIST, R(0, 2), 3, "\t"), [T("- 둘", "\t- 하나", "\t\t- 하나의 아래", "- 셋"), 1, 2]);
  assert.deepEqual(mv(LIST, R(1, 2), 4, ""), [T("- 하나", "- 둘", "- 셋", "- 하나의 아래"), 3, 1]);
  // 제자리에서 깊이만 바꾼다(끌어서 들여 쓰기)
  assert.deepEqual(mv(LIST, R(2, 3), 2, "\t"), [T("- 하나", "\t- 하나의 아래", "\t- 둘", "- 셋"), 2, 1]);
  // 제자리 · 제 안으로는 바뀌는 것이 없다
  assert.equal(mv(LIST, R(2, 3), 2, ""), null);
  assert.equal(mv(LIST, R(2, 3), 3, ""), null);
  assert.equal(mv(LIST, R(0, 2), 1, ""), null);
});

test("문단과 불릿 사이는 빈 줄로 떼고, 뺀 자리의 겹친 빈 줄은 하나로 줄인다", () => {
  const D = T("첫 문단", "", "- 하나", "- 둘", "", "둘째 문단", "", "## 제목", "", "- 글");
  assert.deepEqual(mv(D, R(5, 6), 0, ""), [T("둘째 문단", "", "첫 문단", "", "- 하나", "- 둘", "", "## 제목", "", "- 글"), 0, 1]);
  assert.deepEqual(mv(D, R(2, 3), 6, ""), [T("첫 문단", "", "- 둘", "", "둘째 문단", "", "- 하나", "", "## 제목", "", "- 글"), 6, 1]);   // 불릿을 문단 뒤로: 앞뒤를 뗀다
  assert.deepEqual(mv(D, R(0, 1), 3, ""), [T("- 하나", "", "첫 문단", "", "- 둘", "", "둘째 문단", "", "## 제목", "", "- 글"), 2, 1]);   // 문단을 목록 가운데로
  assert.deepEqual(mv(D, R(5, 6), 8, ""), [T("첫 문단", "", "- 하나", "- 둘", "", "## 제목", "", "둘째 문단", "", "- 글"), 7, 1]);   // 제목 바로 아래로
  // 빈 줄만 사이에 둔 바로 앞·뒤에 놓는 것은 제자리다(목록이 쪼개지지 않는다)
  assert.equal(mv(D, R(2, 3), 1, ""), null);
  assert.equal(mv(D, R(5, 6), 4, ""), null);
  assert.equal(mv(D, R(5, 6), 7, ""), null);
  // 붙여 쓴 문단들 사이에는 붙여 넣는다
  assert.deepEqual(mv("가\n나\n다\n\n라\n", R(4, 5), 1, ""), ["가\n라\n나\n다\n", 1, 1]);
  // 코드 블록은 줄을 그대로(안의 들여쓰기·빈 줄) 옮긴다
  assert.deepEqual(mv("글\n\n```\n  a\n\n  b\n```\n\n끝\n", R(2, 7), 9, null), ["글\n\n끝\n\n```\n  a\n\n  b\n```\n", 4, 5]);
});

test("여럿을 한꺼번에 옮기고·지우고·복제한다", () => {
  const D = T("- 하나", "- 둘", "- 셋", "- 넷", "", "문단");
  assert.deepEqual(mv(D, R(0, 1, 2, 3), 4, ""), [T("- 둘", "- 넷", "- 하나", "- 셋", "", "문단"), 2, 2]);
  assert.deepEqual(mv(D, R(1, 2, 5, 6), 0, ""), [T("- 둘", "", "문단", "", "- 하나", "- 셋", "- 넷"), 0, 3]);   // 불릿과 문단을 함께: 사이를 뗀다
  assert.deepEqual(mv(D, R(0, 1, 2, 3), 0, ""), [T("- 하나", "- 셋", "- 둘", "- 넷", "", "문단"), 0, 2]);        // 떨어진 것을 첫 것의 자리로 모은다
  const cut = (t, r) => { const x = ctx.blkEditText(t, r, null, -1); return x && x.text; };
  assert.equal(cut(D, R(1, 3)), T("- 하나", "- 넷", "", "문단"));
  assert.equal(cut(D, R(0, 4)), "문단\n");
  assert.equal(cut(D, R(3, 4, 5, 6)), T("- 하나", "- 둘", "- 셋"));
  assert.equal(cut(D, R(0, 4, 5, 6)), "");
  const dup = (t, r) => { const L = t.replace(/\n+$/, "").split("\n"), x = ctx.blkEditText(t, [], ctx.blkLines(L, r, null), r[r.length - 1].b); return x && [x.text, x.line]; };
  assert.deepEqual(dup(D, R(1, 3)), [T("- 하나", "- 둘", "- 셋", "- 둘", "- 셋", "- 넷", "", "문단"), 3]);
  assert.deepEqual(dup(D, R(5, 6)), [T("- 하나", "- 둘", "- 셋", "- 넷", "", "문단", "", "문단"), 7]);
});

test("들여쓰기·내어쓰기: 딸린 줄까지 한 단계. 들여 쓸 윗 불릿이 없으면 하지 않는다", () => {
  const dent = (t, r, dir, unit = "\t") => { const x = ctx.blkDentText(t, r, dir, unit); return x && x.text; };
  assert.equal(dent(LIST, R(2, 3), 1), T("- 하나", "\t- 하나의 아래", "\t- 둘", "- 셋"));
  assert.equal(dent(LIST, R(2, 3, 3, 4), 1), T("- 하나", "\t- 하나의 아래", "\t- 둘", "\t- 셋"));
  assert.equal(dent(LIST, R(0, 2), 1), null);                 // 맨 위 불릿
  assert.equal(dent(LIST, R(1, 2), 1), null);                 // 이미 윗 불릿의 첫 딸린 불릿
  assert.equal(dent(LIST, R(1, 2), -1), T("- 하나", "- 하나의 아래", "- 둘", "- 셋"));
  assert.equal(dent(LIST, R(2, 3), -1), null);
  assert.equal(dent("- 가\n  - 나\n    - 다\n", R(1, 3), -1, "  "), "- 가\n- 나\n  - 다\n");
  assert.equal(dent("문단\n", R(0, 1), 1), null);
});

// ---- 화면 ----
const PAGE = T("# 노트", "", "첫 문단", "", "- 하나", "\t- 하나의 아래", "- 둘", "- 셋", "", "둘째 문단", "", "```", "코드", "```", "", "## 가", "", "- 가 글", "", "## 나", "", "- 나 글");
const L = n => `#noteBody [data-line="${n}"]`;
const box = async (page, sel) => { await page.locator(sel).first().scrollIntoViewIfNeeded(); return page.locator(sel).first().boundingBox(); };
const sel = page => page.evaluate(() => [...BS].map(el => +(el.dataset.line ?? el.dataset.tline)).sort((a, b) => a - b));
const bar = page => page.evaluate(() => { const b = document.querySelector("#bsBar"); return b.hidden ? null : b.querySelector("b").textContent; });
const open = async v => { await v.open("노트"); await v.page.evaluate(() => { toggleAllFolds(); window.COPIED = []; navigator.clipboard.writeText = t => { COPIED.push(t); return Promise.resolve(); }; }); await v.page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished))); };
// 그 줄을 가리켜 손잡이를 띄우고, 손잡이를 끌어 to 줄의 fy 높이(0 = 위 끝, 1 = 아래 끝)에 dx만큼 오른쪽으로 가져간다
async function grab(page, n) {   // n = 줄 번호나 고르는 글
  const s = typeof n === "number" ? L(n) : n, b = await box(page, s); await page.mouse.move(b.x + 40, b.y + 10); await page.mouse.move(b.x + 42, b.y + 11);
  await page.waitForFunction(s => !BH.hidden && BHEL === document.querySelector(s), s);
  const h = await page.locator("#bh").boundingBox(); await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
}
async function carry(page, to, fy, dx = 0) { const b = await box(page, L(to)); await page.mouse.move(b.x + 10 + dx, b.y + b.height * fy, { steps: 8 }); }
async function drop(v) { await v.page.mouse.up(); await v.idle(); }

it("줄 왼쪽의 손잡이를 끌면 그 블록이 옮겨진다: 불릿은 딸린 불릿까지, 오른쪽으로 밀어 놓으면 그 아래로. 되돌릴 수 있다", { "노트.md": PAGE }, async v => {
  const { page } = v;
  await open(v);
  await grab(page, 7); await carry(page, 4, 0.02);
  assert.deepEqual(await page.evaluate(() => [!!SD, document.querySelector(".secghost").textContent, document.querySelector(".secline").hidden, document.querySelector('#noteBody [data-line="7"]').classList.contains("secsrc")]), [true, "셋", false, true]);
  await drop(v);
  assert.equal(v.show("노트.md"), PAGE.replace("- 하나\n\t- 하나의 아래\n- 둘\n- 셋\n", "- 셋\n- 하나\n\t- 하나의 아래\n- 둘\n"));
  assert.equal(await v.toast(), "블록을 옮겼어요되돌리기");
  assert.deepEqual(await page.evaluate(() => [!!SD, document.querySelectorAll(".secline, .secghost, .secsrc").length]), [false, 0]);
  await page.click("#bStat .undo"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE);
  // 딸린 불릿이 있는 불릿을 목록의 끝으로
  await grab(page, 4); await carry(page, 7, 0.98); await drop(v);
  assert.equal(v.show("노트.md"), PAGE.replace("- 하나\n\t- 하나의 아래\n- 둘\n- 셋\n", "- 둘\n- 셋\n- 하나\n\t- 하나의 아래\n"));
  await page.keyboard.press("Control+z"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE);
  // 둘의 아래 끝에서 오른쪽으로 밀어 놓으면 둘의 딸린 불릿이 된다
  await grab(page, 7); await carry(page, 6, 0.95, 60);
  assert.deepEqual(await page.evaluate(() => [SD.slot.at, SD.slot.ind]), [7, "\t"]);
  await drop(v);
  assert.equal(v.show("노트.md"), PAGE.replace("- 셋", "\t- 셋"));
  // 딸린 불릿을 밖으로: 문단의 앞
  await grab(page, 5); await carry(page, 2, 0.02); await drop(v);
  assert.equal(v.show("노트.md"), PAGE.replace("- 셋", "\t- 셋").replace("\t- 하나의 아래\n", "").replace("첫 문단", "- 하나의 아래\n\n첫 문단"));
  // 문단과 코드 블록도 블록이다: 코드를 접힌 제목 '가'의 아래(그 섹션의 끝)로
  await page.click('#noteBody [data-raw-h="가"] .ht');
  await grab(page, "#noteBody pre"); const h = await box(page, '#noteBody [data-raw-h="가"]'); await page.mouse.move(h.x + 60, h.y + h.height, { steps: 8 }); await drop(v);
  assert.equal(v.show("노트.md").endsWith("둘째 문단\n\n## 가\n\n- 가 글\n\n```\n코드\n```\n\n## 나\n\n- 나 글\n"), true);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#noteBody [data-raw-h="가"]').getAttribute("aria-expanded"), !!document.querySelector("#noteBody pre").offsetHeight]), ["true", true]);   // 접힌 곳에 놓아도 펴서 보여 준다
  assert.deepEqual(v.errors, []);
});

it("꾹 눌러(0.4초) 끌어도 옮겨진다. 짧게 누르거나 Esc를 누르면 그대로이고, 링크·체크박스·읽기만인 글은 들리지 않는다", { "노트.md": PAGE.replace("- 둘", "- [ ] 둘") }, async v => {
  const { page } = v;
  await open(v);
  const hold = async n => { const b = await box(page, L(n)); await page.mouse.move(b.x + 30, b.y + 10); await page.mouse.down(); await page.waitForTimeout(480); };
  await hold(9); assert.equal(await page.evaluate(() => !!SD && SD.els[0].dataset.line), "9");
  await carry(page, 2, 0.02); await drop(v);
  assert.equal(v.show("노트.md").startsWith("# 노트\n\n둘째 문단\n\n첫 문단\n\n- 하나\n\t- 하나의 아래\n- [ ] 둘\n- 셋\n\n```"), true);
  assert.deepEqual(v.log(), ["편집: 노트", "seed"]);
  // 들었다가 그 자리에서 놓기 · 끌다가 Esc
  await hold(7); await page.mouse.up(); assert.equal(await page.evaluate(() => !!SD), false);
  await hold(7); await carry(page, 4, 0.02); await page.keyboard.press("Escape"); assert.equal(await page.evaluate(() => !!SD), false); await page.mouse.up();
  // 체크박스 위에서는 들리지 않는다
  const cb = await box(page, "#noteBody input.cb"); await page.mouse.move(cb.x + 5, cb.y + 5); await page.mouse.down(); await page.waitForTimeout(480);
  assert.equal(await page.evaluate(() => !!SD), false); await page.mouse.up(); await v.idle();
  await page.click("#noteBody input.cb"); await v.idle();   // 위에서 한 번 눌린 것을 되돌린다
  assert.deepEqual(v.log().slice(2), ["편집: 노트", "seed"]);
});

it("빈 데서부터 긁으면 줄째 골라지고, 고른 것을 글쇠와 단추 줄로 옮기고·들여 쓰고·복제하고·지운다", { "노트.md": PAGE }, async v => {
  const { page } = v;
  await open(v);
  const nb = await page.locator("#noteBody").boundingBox(), a = await box(page, L(6)), b = await box(page, L(7));
  await page.mouse.move(nb.x + nb.width - 6, a.y + 4); await page.mouse.down(); await page.mouse.move(nb.x + 200, b.y + b.height - 4, { steps: 6 });   // 오른쪽 여백에서부터(왼쪽 여백에는 손잡이가 뜬다)
  assert.deepEqual([await sel(page), await page.evaluate(() => !document.querySelector(".bband").hidden)], [[6, 7], true]);
  await page.mouse.up();
  assert.deepEqual([await sel(page), await bar(page), await page.evaluate(() => document.querySelector(".bband").hidden)], [[6, 7], "블록 2개", true]);
  // Alt+↑: 둘을 한 칸 위로(하나의 앞). 고른 채로 남아 이어서 옮길 수 있다
  await page.keyboard.press("Alt+ArrowUp"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 하나\n\t- 하나의 아래\n- 둘\n- 셋\n", "- 둘\n- 셋\n- 하나\n\t- 하나의 아래\n"));
  assert.deepEqual(await sel(page), [4, 5]);
  await page.keyboard.press("Alt+ArrowDown"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE);
  // Tab: 둘 다 '하나' 아래로, Shift+Tab: 다시 밖으로
  await page.keyboard.press("Tab"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 둘\n- 셋", "\t- 둘\n\t- 셋"));
  await page.keyboard.press("Shift+Tab"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE);
  // Ctrl+C = 원문 복사, Ctrl+D = 복제(복제한 것이 골라진다), Delete = 삭제
  await page.keyboard.press("Control+c");
  assert.deepEqual(await page.evaluate(() => COPIED.splice(0)), ["- 둘\n- 셋"]);
  await page.keyboard.press("Control+d"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 둘\n- 셋\n", "- 둘\n- 셋\n- 둘\n- 셋\n"));
  assert.deepEqual(await sel(page), [8, 9]);
  await page.keyboard.press("Delete"); await v.idle();
  assert.deepEqual([v.show("노트.md"), await sel(page), await bar(page)], [PAGE, [], null]);
  assert.equal(await v.toast(), "블록 2개를 지웠어요되돌리기");
  // 단추 줄: 문단 하나를 골라(Ctrl+누르기) 아래로 → 코드 블록의 뒤
  await page.click(L(9), { modifiers: ["Control"] });
  assert.deepEqual([await sel(page), await bar(page)], [[9], "블록 1개"]);
  await page.click('#bsBar [data-b="dn"]'); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("둘째 문단\n\n```\n코드\n```\n", "```\n코드\n```\n\n둘째 문단\n"));
  await page.click('#bsBar [data-b="x"]');
  assert.deepEqual([await sel(page), await bar(page)], [[], null]);
});

it("글을 긁다가 다른 줄로 넘어가면 줄째 고르기로 바뀐다. Shift+누르기 = 거기까지, 그냥 누르거나 Esc = 풀기. 고른 것을 끌면 함께 옮겨진다", { "노트.md": PAGE }, async v => {
  const { page } = v;
  await open(v);
  const p = await box(page, L(2)), li = await box(page, L(6));
  // 한 줄 안에서 긁는 것은 글 고르기 그대로
  await page.mouse.move(p.x + 4, p.y + 12); await page.mouse.down(); await page.mouse.move(p.x + 50, p.y + 14, { steps: 4 }); await page.mouse.up();
  assert.deepEqual([await sel(page), await page.evaluate(() => String(getSelection()).length > 0)], [[], true]);
  // 줄을 넘어가면 블록 고르기(글 고르기는 사라진다)
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.mouse.move(p.x + 4, p.y + 12); await page.mouse.down(); await page.mouse.move(li.x + 30, li.y + 10, { steps: 6 });
  assert.deepEqual([await sel(page), await page.evaluate(() => String(getSelection()))], [[2, 4, 5, 6], ""]);
  await page.mouse.up();
  assert.equal(await bar(page), "블록 3개");   // 하나의 아래는 하나에 딸려 있다
  await page.keyboard.press("Escape"); assert.deepEqual(await sel(page), []);
  // Ctrl+누르기로 하나, Shift+누르기로 거기까지. 제목은 접히지 않는다
  await page.click(L(4), { modifiers: ["Control"], position: { x: 30, y: 8 } });
  await page.click(L(9), { modifiers: ["Shift"] });
  assert.deepEqual(await sel(page), [4, 5, 6, 7, 9]);
  await page.click('#noteBody [data-raw-h="가"] .ht', { modifiers: ["Shift"] });
  assert.deepEqual([(await sel(page)).length, await page.evaluate(() => document.querySelector('#noteBody [data-raw-h="가"]').getAttribute("aria-expanded"))], [7, "true"]);
  await page.click(L(2)); assert.deepEqual(await sel(page), []);
  // 둘·셋을 골라 그 위에서 끌면 함께 옮겨진다(첫 문단의 앞으로)
  await page.click(L(6), { modifiers: ["Control"] }); await page.click(L(7), { modifiers: ["Shift"] });
  const b = await box(page, L(7)); await page.mouse.move(b.x + 30, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 34, b.y + 2, { steps: 3 });
  assert.deepEqual(await page.evaluate(() => [!!SD, document.querySelector(".secghost").textContent]), [true, "블록 2개"]);
  await carry(page, 2, 0.02); await drop(v);
  assert.equal(v.show("노트.md"), PAGE.replace("- 둘\n- 셋\n", "").replace("첫 문단", "- 둘\n- 셋\n\n첫 문단"));
  assert.deepEqual([await sel(page), await v.toast()], [[2, 3], "블록 2개를 옮겼어요되돌리기"]);
  // ↑↓로 고른 줄을 옮기고, Ctrl+X로 잘라 그 줄 뒤에 Ctrl+V로 붙인다
  await page.keyboard.press("ArrowDown"); assert.deepEqual(await sel(page), [5]);
  await page.keyboard.press("Control+x"); await v.idle();
  assert.deepEqual(await page.evaluate(() => COPIED.splice(0)), ["첫 문단"]);
  await page.click(L(3), { modifiers: ["Control"] });
  await page.evaluate(() => { const e = new Event("paste", { bubbles: true, cancelable: true }); e.clipboardData = { getData: () => "첫 문단", files: [], items: [] }; document.dispatchEvent(e); }); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 둘\n- 셋\n", "").replace("첫 문단\n\n", "- 둘\n- 셋\n\n첫 문단\n\n"));
});

it("블록의 메뉴: 위로·아래로·들여쓰기·복제·고르기. 손잡이를 누르면 그 블록을 골라 메뉴를 띄우고, 여럿을 골랐으면 고른 것의 메뉴다", { "노트.md": PAGE + "\n> 인용 한 줄\n" }, async v => {
  const { page } = v;
  await open(v);
  const items = () => page.evaluate(() => [...document.querySelectorAll("#cMenu button span")].map(b => b.textContent));
  const pick = name => page.getByRole("menuitem", { name, exact: true }).click();
  await page.click(L(6), { button: "right" });
  assert.deepEqual(await items(), ["줄 복사", "위로 옮기기", "아래로 옮기기", "들여쓰기", "복제", "고르기", "이 페이지 원문 편집", "불릿 삭제"]);
  await pick("들여쓰기"); await v.idle();
  assert.equal(v.show("노트.md").includes("- 하나\n\t- 하나의 아래\n\t- 둘\n- 셋"), true);
  await page.click(L(6), { button: "right" }); assert.equal((await items()).includes("내어쓰기"), true);
  await pick("내어쓰기"); await v.idle();
  await page.click(L(7), { button: "right" }); await pick("위로 옮기기"); await v.idle();
  assert.equal(v.show("노트.md").includes("- 하나\n\t- 하나의 아래\n- 셋\n- 둘\n"), true);
  await page.click(L(6), { button: "right" }); await pick("복제"); await v.idle();
  assert.equal(v.show("노트.md").includes("- 셋\n- 셋\n- 둘\n"), true);
  // 인용: 그 밖의 블록의 메뉴
  await page.click("#noteBody blockquote", { button: "right" });
  assert.deepEqual(await items(), ["블록 복사", "위로 옮기기", "복제", "고르기", "블록 삭제"]);
  await pick("블록 삭제"); await v.idle();
  assert.equal(v.show("노트.md").includes("인용"), false);
  // 손잡이를 누르면: 그 블록이 골라지고 메뉴가 뜬다
  await grab(page, 2); await page.mouse.up();
  assert.deepEqual([await sel(page), (await items()).slice(0, 2)], [[2], ["줄 복사", "아래로 옮기기"]]);
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  // 여럿을 고른 뒤 그 위에서 우클릭
  await page.click(L(4), { modifiers: ["Control"], position: { x: 30, y: 8 } }); await page.click(L(7), { modifiers: ["Shift"] });
  await page.click(L(6), { button: "right" });
  assert.deepEqual([await page.evaluate(() => document.querySelector("#cMenu small").textContent), await items()], ["블록 3개", ["복사", "복제", "위로 옮기기", "아래로 옮기기", "삭제", "고르기 풀기"]]);
  await page.click("#cMenu .danger"); await v.idle();
  assert.equal(v.show("노트.md").startsWith("# 노트\n\n첫 문단\n\n- 둘\n\n둘째 문단"), true);
});

const KIDS = { "대문.md": T("# 대문", "", "소개 글", "", "- [[하나]]", "- [[둘]]"), "대문/하나.md": "- 하나 글\n", "대문/둘.md": "- 둘 글\n", "대문/셋.md": "- 셋 글\n" };
it("페이지 줄을 옮기면 목록의 하위 페이지 순서도 따라 바뀐다. 글 끝의 하위 페이지 줄을 본문으로 끌어다 놓으면 그 자리에 적힌다", KIDS, async v => {
  const { page } = v;
  await v.open("대문");
  const kids = () => page.evaluate(() => BY_F.get("대문").c.map(c => c.t));
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#tree a.row[data-doc-f^="대문/"]')].map(a => a.querySelector("span").textContent));
  assert.deepEqual([await kids(), await rows()], [["하나", "둘", "셋"], ["하나", "둘", "셋"]]);
  await grab(page, 5); await carry(page, 4, 0.02); await drop(v);
  assert.equal(v.show("대문.md"), T("# 대문", "", "소개 글", "", "- [[둘]]", "- [[하나]]"));
  assert.deepEqual([await kids(), await rows()], [["둘", "하나", "셋"], ["둘", "하나", "셋"]]);
  // 본문에 적지 않은 '셋'(글 끝의 줄)을 맨 위 페이지 줄의 앞으로
  const sp = await box(page, "#pageFoot .sp-item"); await page.mouse.move(sp.x + 40, sp.y + 10); await page.mouse.down(); await page.mouse.move(sp.x + 44, sp.y - 6, { steps: 3 });
  assert.deepEqual(await page.evaluate(() => [!!SD, document.querySelector(".secghost").textContent]), [true, "셋"]);
  await carry(page, 4, 0.02); await drop(v);
  assert.equal(v.show("대문.md"), T("# 대문", "", "소개 글", "", "- [[셋]]", "- [[둘]]", "- [[하나]]"));
  assert.deepEqual([await kids(), await rows(), await page.evaluate(() => [cur.t, document.querySelectorAll("#pageFoot .sp-item").length])], [["셋", "둘", "하나"], ["셋", "둘", "하나"], ["대문", 0]]);
  assert.equal(await v.toast(), "페이지 줄을 본문에 넣었어요되돌리기");
});

it("손가락: 줄을 꾹 눌러 끌어 옮기고, 메뉴의 '고르기' 뒤에는 줄을 눌러 넣고 뺀다", { "노트.md": PAGE }, async v => {
  const { page } = v;
  await page.setViewportSize({ width: 420, height: 760 });
  await open(v);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
  const tap = async s => { const b = await box(page, s); await touch("touchStart", b.x + Math.min(40, b.width / 2), b.y + Math.min(10, b.height / 2)); await page.waitForTimeout(40); await touch("touchEnd"); await page.waitForTimeout(350); };
  const a = await box(page, L(7)), to = await box(page, L(4)), y0 = await page.evaluate(() => scrollY);
  await touch("touchStart", a.x + 40, a.y + 10); await page.waitForTimeout(520);
  assert.equal(await page.evaluate(() => !!SD), true);
  for (let i = 1; i <= 6; i++) await touch("touchMove", a.x + 40, a.y + 10 + (to.y + 1 - a.y - 10) * i / 6);
  assert.deepEqual(await page.evaluate(y0 => [scrollY, y0, !!SD.slot], y0), [y0, y0, true]);   // 끄는 동안 화면은 손가락을 따라 굴러가지 않는다
  await touch("touchEnd"); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 하나\n\t- 하나의 아래\n- 둘\n- 셋\n", "- 셋\n- 하나\n\t- 하나의 아래\n- 둘\n"));
  // 꾹 눌렀다 그 자리에서 떼면 메뉴: '고르기'
  await page.waitForTimeout(500);
  const b = await box(page, L(4)); await touch("touchStart", b.x + 40, b.y + 10); await page.waitForTimeout(520); await touch("touchEnd"); await page.waitForTimeout(200);
  await tap('#cMenu button:has(span:text-is("고르기"))');
  assert.deepEqual([await sel(page), await bar(page)], [[4], "블록 1개"]);
  await tap(L(7)); assert.deepEqual(await sel(page), [4, 7]);
  await tap(L(2)); await tap(L(2)); assert.deepEqual(await sel(page), [4, 7]);
  await tap('#bsBar [data-b="del"]'); await v.idle();
  assert.equal(v.show("노트.md"), PAGE.replace("- 하나\n\t- 하나의 아래\n- 둘\n- 셋\n", "- 하나\n\t- 하나의 아래\n"));
});
