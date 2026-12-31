// 읽기: 본문이 브라우저에서 안전하게 그려지는지, 링크·백링크·검색·목록 순서
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

it("글 속의 주소가 태그의 속성으로 새지 않는다", {
  "주입.md": [
    "![x https://e/style=position:fixed;inset:0;z-index:99999//](https://a.invalid/b.png)",
    "![x https://e/onerror=window.PWNED=1//](https://a.invalid/c.png)",
    "- [[대상#x https://e/style=position:fixed;inset:0//]]",
    "- `**코드** [[대상]]`",
    "",
  ].join("\n"),
  "대상.md": "- 대상\n",
}, async v => {
  await v.open("주입");
  await v.page.waitForSelector("#noteBody img.pic", { state: "attached" });
  await v.page.waitForTimeout(300);   // 그림이 못 받아져 onerror가 돌 틈
  const got = await v.page.evaluate(() => ({
    // 본문에는 on… 속성도, 너비 말고 다른 style도 없어야 한다
    leaked: [...document.querySelectorAll("#noteBody *")].flatMap(el => [...el.attributes].filter(a => /^on/i.test(a.name) || (a.name === "style" && !/^width:\d+px$/.test(a.value))).map(a => el.tagName + " " + a.name + "=" + a.value)),
    imgs: [...document.querySelectorAll("#noteBody img.pic")].map(im => [...im.attributes].map(a => a.name).join(" ") + " / " + getComputedStyle(im).position),
    pwned: window.PWNED === 1,
    linkH: document.querySelector("#noteBody .wl").dataset.h,
    code: document.querySelector("#noteBody code").innerHTML,
  }));
  assert.deepEqual(got.leaked, []);
  assert.deepEqual(got.imgs, ["class src alt loading / static", "class src alt loading / static"]);
  assert.equal(got.pwned, false);
  assert.equal(got.linkH, "x https://e/style=position:fixed;inset:0//");
  assert.equal(got.code, "**코드** [[대상]]");
});

// 검색 결과·제목 링크·백링크·개요는 모두 '그 문서의 그 줄'로 간다(js/find.js의 jump): 접힌 제목을 펴고, 화면 안으로 옮기고, 잠깐 칠한다
const NA = "# 첫째 제목\n\n" + Array.from({ length: 80 }, (_, i) => "- 줄 " + i + "\n").join("") + "\n# 둘째 제목\n\n- 나의 글 찾을말\n";
const lineOf = (text, line) => text.split("\n").indexOf(line);

it("링크 · 제목 링크 · 백링크 · 검색 · 개요로 그 줄까지 간다", {
  "대문.md": "# 대문\n\n- [[나]]\n- [[가]]\n",
  "대문/가.md": "- 가의 글 [[나]]\n- 제목으로 [[나#둘째 제목]]\n",
  "대문/나.md": NA,
}, async v => {
  const { page } = v;
  const at = f => page.waitForFunction(f => cur.f === f, f);
  const lit = sel => page.waitForFunction(sel => {   // 그 줄이 칠해졌고, 보이고, 화면 안에 있다
    const el = document.querySelector(sel); if (!el || !el.classList.contains("hit") || !el.offsetParent) return false;
    const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight;
  }, sel);
  await v.open("대문");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#tree a.row[data-doc-f^="대문/"]')].map(a => a.dataset.docF)), ["대문/나", "대문/가"], "하위 페이지는 이름순(가, 나)이 아니라 윗 페이지의 링크 순서");

  await page.click('#noteBody .wl[data-f="대문/가"]'); await at("대문/가");
  await page.click('#noteBody .wl[data-h="둘째 제목"]'); await at("대문/나");   // [[나#둘째 제목]]
  await lit('#noteBody [data-raw-h="둘째 제목"]');

  // 백링크: 윗 페이지의 '링크 하나뿐인 줄'은 빼고, 글 속에서 건 줄만. 누르면 그 줄로
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#pageFoot .bl-hit")].map(a => a.dataset.blF + ":" + a.dataset.blI)), ["대문/가:0", "대문/가:1"]);
  await page.click("#pageFoot .backlinks summary");   // 처음에는 접혀 있다
  await page.click('#pageFoot .bl-hit[data-bl-i="1"]'); await at("대문/가");
  await lit('#noteBody li[data-line="1"]');

  await page.keyboard.press("Control+K"); await page.fill("#findIn", "찾을말");
  await page.waitForSelector("#findList a[data-k]"); await page.keyboard.press("Enter"); await at("대문/나");
  await lit(`#noteBody li[data-line="${lineOf(NA, "- 나의 글 찾을말")}"]`);

  await page.evaluate(() => scrollTo(0, 0));
  await page.click(`#tree a[data-ol="${lineOf(NA, "# 둘째 제목")}"]`);   // 목록에 딸린 개요
  await lit('#noteBody [data-raw-h="둘째 제목"]');
});

// 검색 결과를 방향키로 고른다(js/find.js의 findPick)
const MANY = "# 많은 글\n\n" + Array.from({ length: 40 }, (_, i) => "- 고를말 " + i + "\n").join("");
it("검색: ↑↓로 결과를 고르고 Enter로 그 줄에 간다", {
  "대문.md": "# 대문\n\n- [[하나]]\n- [[둘]]\n- [[많은 글]]\n\n" + Array.from({ length: 60 }, (_, i) => "- 대문 줄 " + i + "\n").join(""),
  "대문/하나.md": "- 하나의 찾을말\n- 과일 #사과\n",
  "대문/둘.md": "- 둘의 찾을말\n- 또 찾을말 둘째\n- 과일 #사과\n",
  "대문/많은 글.md": MANY,
}, async v => {
  const { page } = v, at = f => page.waitForFunction(f => typeof cur !== "undefined" && !!cur && cur.f === f, f);
  const sel = () => page.evaluate(() => {
    const list = document.querySelector("#findList"), on = list.querySelectorAll("a.on"), a = on[0], r = a && a.getBoundingClientRect(), L = list.getBoundingClientRect();
    return { n: on.length, k: a ? +a.dataset.k : -1, text: a ? a.textContent : "", seen: !!a && r.top >= L.top - 1 && r.bottom <= L.bottom + 1, active: document.querySelector("#findIn").getAttribute("aria-activedescendant"), aria: a ? a.getAttribute("aria-selected") : "" };
  });
  const hit = () => page.evaluate(() => { const el = document.querySelector("#noteBody .hit"); return el ? el.textContent : ""; });
  await v.open("대문", true);
  await page.evaluate(() => scrollTo(0, 400)); const y0 = await page.evaluate(() => scrollY);

  await page.keyboard.press("Control+K"); await page.fill("#findIn", "찾을말"); await page.waitForSelector("#findList a[data-k]");
  let s = await sel();
  assert.deepEqual([s.n, s.k, s.active, s.aria], [1, 0, "fh0", "true"]);   // 처음에는 첫 결과
  assert.match(s.text, /하나의 찾을말/);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); s = await sel();
  assert.deepEqual([s.n, s.k, s.active], [1, 2, "fh2"]); assert.match(s.text, /또 찾을말 둘째/);
  await page.keyboard.press("ArrowDown"); assert.equal((await sel()).k, 0);   // 끝에서 처음으로
  await page.keyboard.press("ArrowUp"); assert.equal((await sel()).k, 2);     // 처음에서 끝으로
  await page.keyboard.press("ArrowUp"); assert.equal((await sel()).k, 1);
  await page.keyboard.type(" "); assert.equal((await sel()).k, 1);            // 빈칸은 찾는 글을 바꾸지 않는다: 고른 줄 그대로
  assert.equal(await page.evaluate(() => { const b = document.querySelector("#findIn"); return document.activeElement === b && b.selectionStart === b.value.length; }), true);   // 방향키가 입력 칸의 커서를 옮기지 않는다
  assert.equal(await page.evaluate(() => scrollY), y0);                       // 뒤의 글이 굴러가지 않는다
  await page.keyboard.press("Enter"); await at("대문/둘");
  await page.waitForFunction(() => !!document.querySelector("#noteBody .hit"));
  assert.equal(await hit(), "둘의 찾을말");
  assert.equal(await page.evaluate(() => document.querySelector("#find").hidden), true);

  // 다시 열면 첫 결과부터. 글을 바꿔 찾으면 첫 결과로 돌아간다
  await page.keyboard.press("Control+K"); assert.equal((await sel()).k, 0);
  await page.keyboard.press("ArrowDown"); assert.equal((await sel()).k, 1);
  await page.fill("#findIn", "고를말"); await page.waitForFunction(() => document.querySelectorAll("#findList a[data-k]").length === 40);
  s = await sel(); assert.deepEqual([s.n, s.k, s.seen], [1, 0, true]);
  // 결과가 길면 고른 줄이 보이게 목록이 따라 굴러간다
  await page.keyboard.press("ArrowUp"); s = await sel();
  assert.deepEqual([s.k, s.seen], [39, true]); assert.ok(await page.evaluate(() => document.querySelector("#findList").scrollTop) > 200);
  await page.keyboard.press("ArrowDown"); s = await sel(); assert.deepEqual([s.k, s.seen], [0, true]);
  assert.equal(await page.evaluate(() => document.querySelector("#findList").scrollTop), 0);
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  s = await sel(); assert.deepEqual([s.k, s.seen], [25, true]);
  // 마우스를 올린 줄이 고른 줄이 된다(하나만 고른다). 가만히 둔 마우스 밑으로 목록이 굴러가거나 새로 나타나도 고른 줄을 빼앗지 않는다
  const box = await page.locator("#findList a[data-k='24']").boundingBox(), mx = Math.round(box.x + box.width / 2), my = Math.round(box.y + box.height / 2);
  await page.mouse.move(mx, my); s = await sel(); assert.deepEqual([s.n, s.k], [1, 24]);
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowDown");
  await page.mouse.move(mx, my);   // 같은 자리의 mousemove(목록이 굴러가면 브라우저가 낸다): 그 밑에는 이제 다른 줄이 있다
  await page.waitForTimeout(300); s = await sel(); assert.deepEqual([s.n, s.k, s.seen], [1, 33, true]);
  await page.fill("#findIn", "고를말 1"); await page.waitForFunction(() => document.querySelectorAll("#findList a[data-k]").length === 11);
  await page.waitForTimeout(300); s = await sel(); assert.deepEqual([s.n, s.k], [1, 0]);
  assert.equal(await page.evaluate(() => document.querySelector("#findIn").getAttribute("aria-expanded")), "true");
  await page.fill("#findIn", "고를말"); await page.waitForFunction(() => document.querySelectorAll("#findList a[data-k]").length === 40);
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter"); await at("대문/많은 글");
  await page.waitForFunction(() => !!document.querySelector("#noteBody .hit"));
  assert.equal(await hit(), "고를말 25");

  // 결과가 없으면 방향키·Enter는 아무것도 하지 않는다
  await page.keyboard.press("Control+K"); await page.fill("#findIn", "없는말없는말");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => [document.querySelector("#find").hidden, document.querySelector("#findList").textContent, document.querySelector("#findIn").hasAttribute("aria-activedescendant")].join()), "false,결과 없음,false");
  await page.keyboard.press("Escape");

  assert.deepEqual(v.errors, []);
});

// 페이지 줄(노션의 페이지 블록): 그 링크만 적은 줄과, 본문에 적지 않아 글 끝에 이어 붙는 하위 페이지가 같은 모양으로 한 목록이 된다
it("하위 페이지는 본문에 적었든 아니든 같은 페이지 줄로 이어져 보인다", {
  "대문.md": "# 대문\n\n- [[나]]\n- [[가]]\n",
  "대문/가.md": "- 가\n",
  "대문/나.md": "- 나\n",
  "대문/다.md": "- 다\n",
  "대문/라.md": "- 라\n",
  "딴.md": "글 속의 [[대문]] 링크\n\n- [[대문]]\n- [[대문]] 뒤에 글\n- [[대문#대문]]\n- 묶음 [[대문]]\n  - [[대문/가]]\n\n[[대문/나]]\n",
}, async v => {
  const { page } = v;
  const rows = () => page.evaluate(() => {
    const all = [...document.querySelectorAll("#noteBody .wl.pg, #pageFoot .sp-item")];
    const top = all.map(e => e.getBoundingClientRect().top), gap = top.slice(1).map((t, i) => t - top[i]);
    const look = e => { const c = getComputedStyle(e), i = getComputedStyle(e, "::before"), r = e.getBoundingClientRect(); return [c.fontSize, c.fontWeight, c.color, c.textDecorationLine, r.left, r.width, r.height, i.width, i.maskImage || i.webkitMaskImage, getComputedStyle(e.closest("li")).listStyleType].join(" "); };
    return { names: all.map(e => e.textContent), even: Math.max(...gap) - Math.min(...gap) <= 1, looks: new Set(all.map(look)).size, first: document.querySelector("#pageFoot").firstElementChild.className };   // 제목(하위 페이지 3) 없이 바로 이어진다
  });
  const want = { names: ["나", "가", "다", "라"], even: true, looks: 1, first: "sp-list" };
  await v.open("대문");
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));   // 섹션이 펴지는 움직임이 끝난 뒤에 잰다
  assert.deepEqual(await rows(), want);
  await page.setViewportSize({ width: 390, height: 700 });   // 좁은 화면에서도
  assert.deepEqual(await rows(), want);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('#pageFoot .sp-item[data-doc-f="대문/다"]');
  await page.waitForFunction(() => cur.f === "대문/다");

  // 줄에 링크만 있을 때에만 페이지 줄이다(글 속의 링크·제목 링크·딸린 줄이 있는 불릿은 그대로). 이 문서의 하위 페이지가 아니면 ↗(.far)
  await v.open("딴");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#noteBody .wl.go")].map(b => b.dataset.f + (b.dataset.h ? "#" + b.dataset.h : "") + " " + b.parentElement.tagName + ":" + ["pg", "far"].filter(c => b.classList.contains(c)).join("."))),
    ["대문 P:", "대문 LI:pg.far", "대문 LI:", "대문#대문 LI:", "대문 LI:", "대문/가 LI:pg.far", "대문/나 P:pg.far"]);
  await page.click('#noteBody .wl.pg[data-f="대문/가"]');
  await page.waitForFunction(() => cur.f === "대문/가");
});

// 아래 단추 줄(.pnav)은 화면 아래에 붙어 있다: 끝까지 내리면 글의 마지막 줄이 그 위로 올라와야 한다
it("끝까지 내리면 글의 끝이 아래 단추 줄에 가리지 않는다(하단이 없는 페이지도)", {
  "긴 글.md": "- 줄\n".repeat(40) + "- 마지막 줄\n",
  "링크된 글.md": "- 줄\n".repeat(40) + "- 마지막 줄\n",
  "딴.md": "- [[링크된 글]] 봄\n",
}, async v => {
  const { page } = v;
  const clear = () => page.evaluate(async () => {   // 끝까지 내린 뒤, 단추 줄의 위 끝에서 글(하단이 있으면 하단)의 아래 끝까지의 틈
    scrollTo(0, 1e6); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const foot = document.querySelector("#pageFoot"), end = foot.hidden ? [...document.querySelectorAll("#noteBody li")].pop() : foot.lastElementChild;
    return [foot.hidden, Math.round(document.querySelector("#pnav").getBoundingClientRect().top - end.getBoundingClientRect().bottom) >= 24];
  });
  for (const w of [1280, 390]) {
    await page.setViewportSize({ width: w, height: 520 });
    await v.open("긴 글"); assert.deepEqual(await clear(), [true, true], "하단이 없는 페이지 · 너비 " + w);
    await v.open("링크된 글"); assert.deepEqual(await clear(), [false, true], "백링크가 있는 페이지 · 너비 " + w);
  }
});

// 제목 줄은 flex(오른쪽에 편집 단추)다: 글 속의 코드·링크·형광펜이 따로 칸이 되어 쪼개지지 않고 한 줄로 이어져야 한다
it("제목 안의 코드 · 링크 · 형광펜이 글과 한 줄로 이어진다", {
  "대문.md": "# 대문\n\n## 옆 폴더 `D:\\일\\PK` 연결, 이름이 `SC`에서 ==바뀌었다== [[가]] 끝\n\n- 글\n\n## 아주 긴 제목 `코드` " + "긴 글 ".repeat(60) + "\n\n- 글\n",
  "대문/가.md": "- 가\n",
}, async v => {
  const { page } = v;
  await v.open("대문");
  const got = await page.evaluate(() => [...document.querySelectorAll("#noteBody h3")].map(h => {
    const ht = h.querySelector(".ht"), lh = parseFloat(getComputedStyle(h).lineHeight), r = ht.getBoundingClientRect(), hr = h.getBoundingClientRect();
    return {
      loose: [...h.childNodes].filter(n => n !== ht && !(n.nodeType === 1 && n.matches("button"))).length,   // 한 덩이 밖에 남은 글·태그
      lines: Math.round(r.height / lh), whole: [...ht.querySelectorAll("code, mark, .wl")].every(e => e.getClientRects().length === 1),   // 코드·링크가 글자마다 꺾이지 않는다
      inside: r.right <= hr.right + 1 && r.left >= hr.left - 1,
    };
  }));
  assert.deepEqual(got[0], { loose: 0, lines: 1, whole: true, inside: true });
  assert.deepEqual([got[1].loose, got[1].lines > 1, got[1].whole, got[1].inside], [0, true, true, true]);   // 긴 제목은 그 안에서 줄을 바꾼다
  await page.click('#noteBody h3 .wl[data-f="대문/가"]');   // 제목 안의 링크도 그대로 눌린다
  await page.waitForFunction(() => cur.f === "대문/가");
});

// 그림을 누르면 앱 안에서 크게 본다. 새 탭을 열면 깔아 쓰는 앱(PWA)에서는 브라우저로 나가 버린다
const bigPng = (w, h) => {
  const zlib = require("zlib"), crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.alloc((w + 1) * h, 128))), chunk("IEND", Buffer.alloc(0))]);
};
it("그림을 누르면 새 탭이 아니라 앱 안에서 크게 보인다", { "가.md": "- 가 ![[큰 그림.png]]\n" }, async v => {
  const { page } = v;
  await v.put("attachments/큰 그림.png", bigPng(3000, 2000)); await v.open("가");
  let tabs = 0; page.context().on("page", () => tabs++);
  const see = () => page.evaluate(() => { const p = document.querySelector("#picV"), i = p.querySelector("img"); return { open: !p.hidden, zoom: p.classList.contains("zoom"), w: i.clientWidth, sx: p.scrollLeft }; });
  await page.waitForFunction(() => { const i = document.querySelector("#noteBody img.pic"); return i && i.naturalWidth === 3000; });
  await page.click("#noteBody img.pic");
  await page.waitForFunction(() => document.querySelector("#picV img").naturalWidth === 3000);
  let s = await see();
  assert.deepEqual([s.open, s.zoom, s.w], [true, false, 1200]);   // 화면(1280×800)에 맞춘다
  await page.mouse.click(1000, 400);   // 그림을 누르면 그 자리를 원래 크기로
  s = await see();
  assert.deepEqual([s.zoom, s.w], [true, 3000]);
  assert.ok(s.sx > 1000, "누른 자리(오른쪽)로 굴러가 있다");
  await page.mouse.click(600, 400);   // 한 번 더 누르면 다시 맞춘다
  assert.deepEqual([(await see()).zoom, (await see()).w], [false, 1200]);
  await page.keyboard.press("Escape");
  assert.equal((await see()).open, false);
  await page.click("#noteBody img.pic", { button: "right" });
  await page.getByRole("menuitem", { name: "크게 보기", exact: true }).click();
  assert.equal((await see()).open, true);
  await page.mouse.click(20, 400);   // 그림 바깥을 누르면 닫힌다
  assert.equal((await see()).open, false);
  assert.equal(tabs, 0);
});
