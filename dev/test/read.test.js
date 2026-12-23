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
