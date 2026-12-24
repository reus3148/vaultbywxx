// 더한 문법: 취소선·밑줄 기울임·#태그·콜아웃·![[노트]] 펼쳐 넣기·수식(js/md.js, js/find.js의 embeds)
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();
const at = (v, f) => v.page.waitForFunction(f => typeof cur !== "undefined" && !!cur && cur.f === f, f);

it("취소선 · 기울임 · 콜아웃이 보이고, #태그를 누르면 그 태그를 쓴 줄이 모인 페이지가 열린다", {
  "대문.md": "# 대문\n\n- [[가]]\n- [[나]]\n- ~~취소~~ _기울임_ #과일 글\n\n> [!tip]- 접힌 팁\n> 팁의 글 찾을말\n\n> [!warning]\n> 주의의 글\n",
  "대문/가.md": "- 가의 글 #과일\n- 다른 줄 #과일/사과\n",
  "대문/나.md": "- 과일 이야기(태그가 아니다)\n",
}, async v => {
  const { page } = v;
  await v.open("대문");
  assert.deepEqual(await page.evaluate(() => ["del", "em", ".tagl"].map(s => document.querySelector("#noteBody " + s).textContent)), ["취소", "기울임", "#과일"]);

  // 콜아웃: 종류마다 색이 다르고, -를 붙인 것은 접힌 채로 시작한다
  const co = () => page.evaluate(() => [...document.querySelectorAll("#noteBody .callout")].map(c => [c.tagName, c.querySelector(".ctitle").textContent, c.tagName !== "DETAILS" || c.open, getComputedStyle(c).borderLeftColor]));
  let c = await co();
  assert.deepEqual(c.map(x => x.slice(0, 3)), [["DETAILS", "접힌 팁", false], ["DIV", "주의", true]]);
  assert.notEqual(c[0][3], c[1][3]);
  await page.click("#noteBody details.callout summary");
  assert.equal((await co())[0][2], true);
  await page.click("#noteBody details.callout summary");

  // 태그를 누르면 그 이름의 페이지가 열린다(파일은 없다): 그 태그를 쓴 줄이 문서마다 모여 있고, 아래 태그(#과일/사과)를 쓴 줄도 든다
  await page.click("#noteBody .tagl");
  await page.waitForFunction(() => typeof cur !== "undefined" && cur && cur.ghost && cur.key === "과일" && WALLOK);
  await page.waitForFunction(() => document.querySelectorAll("#pageFoot .bl-card").length === 2);
  assert.deepEqual(await page.evaluate(() => [document.title, document.querySelector("#editBtn").hidden, document.querySelector("#pageFoot details").open]), ["과일", true, true]);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#pageFoot .bl-hit")].map(h => h.dataset.blF + ":" + h.dataset.blI)), ["대문:4", "대문/가:0", "대문/가:1"]);
  // 모인 줄을 누르면 그 문서의 그 줄로 간다. 뒤로 가면 태그 페이지로 돌아온다
  await page.click('#pageFoot .bl-hit[data-bl-f="대문/가"][data-bl-i="1"]'); await at(v, "대문/가");
  await page.waitForSelector('#noteBody li.hit');
  await page.goBack(); await page.waitForFunction(() => cur && cur.ghost && cur.key === "과일");
  // 태그 페이지는 '마지막에 보던 문서'로 남지 않는다
  assert.equal(await page.evaluate(() => localStorage.getItem("vault:last")), "대문/가");
  await v.open("대문");

  // 접힌 콜아웃 안의 줄을 찾아가면 콜아웃이 펴진다
  await page.keyboard.press("Control+K"); await page.fill("#findIn", "찾을말");
  await page.waitForSelector("#findList a[data-k]"); await page.keyboard.press("Enter"); await at(v, "대문");
  await page.waitForFunction(() => { const d = document.querySelector("#noteBody details.callout"); return d && d.open && d.classList.contains("hit"); });
});

const NA = "# 나\n\n## 첫째\n\n- 첫째의 글\n\n## 둘째\n\n- 둘째의 글\n\n### 둘째의 아래\n\n- 아래 글\n\n## 셋째\n\n- 셋째의 글\n";
it("![[노트]]는 그 글을, ![[노트#제목]]은 그 제목 아래만 그 자리에 펼쳐 넣는다(돌고 도는 것은 링크로만)", {
  "대문.md": "# 대문\n\n- [[가]]\n- [[나]]\n\n![[가]]\n\n- 불릿 안 ![[나#둘째|둘째만]]\n\n![[나#없는 제목]]\n\n![[대문]]\n",
  "대문/가.md": "- 가의 글\n- [ ] 가의 할 일\n\n![[나#첫째]]\n\n![[대문]]\n",
  "대문/나.md": NA,
}, async v => {
  const { page } = v;
  await v.open("대문");
  await page.waitForFunction(() => document.querySelectorAll("#noteBody .sub.embed").length === 4 && !document.querySelector("#noteBody .sub.embed .wait:not(:only-child)")
    && ![...document.querySelectorAll("#noteBody .sub.embed .wait")].some(w => w.textContent === "불러오는 중…"));   // 늦게 받는 글이 다 펼쳐진 뒤에 본다
  const got = await page.evaluate(() => {
    const box = sel => document.querySelector("#noteBody " + sel), tx = el => el.textContent.replace(/\s+/g, " ").trim();
    const ga = box('.sub.embed[data-f="대문/가"]'), dul = box('li > .sub.embed[data-f="대문/나"]');
    return {
      ga: tx(ga), inGa: [...ga.querySelectorAll(".sub.embed")].map(b => b.dataset.f + ": " + tx(b)), cb: ga.querySelector("input.cb").disabled,
      loop: [...document.querySelectorAll('#noteBody .wl[data-embed][data-f="대문"]')].map(b => [b.textContent, !!b._box, b.classList.contains("go")]),
      dul: tx(dul), dulOpen: !dul.querySelector(".tg")._sec.hidden, label: dul.parentElement.querySelector(".wl[data-embed]").textContent,
      none: tx([...document.querySelectorAll('#noteBody .sub.embed[data-f="대문/나"]')].find(b => b.parentElement.tagName !== "LI" && !b.parentElement.closest(".sub"))),
      edit: document.querySelectorAll("#noteBody .sub [data-hedit]").length,
    };
  });
  assert.equal(got.ga, "가의 글가의 할 일나#첫째첫째첫째의 글대문");   // 줄 사이의 빈칸 없이 이은 글
  assert.deepEqual(got.inGa, ["대문/나: 첫째첫째의 글"]);   // 가 안의 ![[대문]]은 펼치지 않는다(대문 → 가 → 대문)
  assert.equal(got.cb, true, "펼쳐 넣은 글은 읽기만");
  assert.deepEqual(got.loop, [["대문", false, true], ["대문", false, true]]);
  assert.equal(got.dul, "둘째둘째의 글둘째의 아래아래 글");   // 셋째(같은 높이의 다음 제목)부터는 들지 않는다
  assert.deepEqual([got.dulOpen, got.label, got.edit], [true, "둘째만", 0]);
  assert.equal(got.none, "'없는 제목' 제목을 찾지 못했어요.");

  await page.click('#noteBody .wl[data-embed][data-f="대문/가"]'); await at(v, "대문/가");   // 이름을 누르면 그 글로 간다
  // 가에서는: 나#첫째, 그리고 대문(그 안의 나#둘째·없는 제목까지). 대문 안의 ![[가]]와 ![[대문]]은 돌고 도는 것이라 펼치지 않는다
  await page.waitForFunction(() => document.querySelectorAll("#noteBody .sub.embed").length === 4);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#noteBody .sub.embed")].map(b => b.dataset.f + (b.parentElement.closest(".sub") ? " (대문 안)" : ""))), ["대문/나", "대문", "대문/나 (대문 안)", "대문/나 (대문 안)"]);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#noteBody .sub.embed[data-f="대문"] .wl[data-embed]')].map(b => b.dataset.f + ":" + !!b._box)), ["대문/가:false", "대문/나:true", "대문/나:true", "대문:false"]);
});

it("이름을 바꾸면 ![[노트]]의 이름도 고치고, 펼쳐 넣은 줄도 백링크에 든다(그림은 그대로)", {
  "대문.md": "# 대문\n\n- [[가]]\n- [[나]]\n",
  "대문/가.md": "- 가의 글\n",
  "대문/나.md": "- 나의 글\n\n![[가]]\n\n- 불릿 ![[가#제목|이름]] ![[그림.png]] ![[가.png]]\n",
}, async v => {
  const { page } = v;
  await v.open("대문/가");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#pageFoot .bl-hit")].map(a => a.dataset.blF + ":" + a.dataset.blI)), ["대문/나:2", "대문/나:4"]);
  v.answer("가 둘째"); await v.menu("대문/가", "이름 바꾸기"); await v.idle();
  assert.equal(v.show("대문/나.md"), "- 나의 글\n\n![[가 둘째]]\n\n- 불릿 ![[가 둘째#제목|이름]] ![[그림.png]] ![[가.png]]\n");
  assert.equal(v.show("대문/가 둘째.md"), "- 가의 글\n");
});

const SU = "- 값 $a_1^2 + b_2$ 과 돈 $5 그리고 $10\n\n$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$\n\n| 가 | 나 |\n| --- | --- |\n| $x_1$ | 2 |\n\n- 틀린 수식 $\\frac{1$\n";
it("수식은 KaTeX로 그린다: 수식이 든 글을 열 때에만 한 번 받고, 글꼴도 이 사이트의 것을 쓴다", {
  "대문.md": "# 대문\n\n- [[수식]]\n- 수식이 없는 글\n",
  "대문/수식.md": SU,
}, async v => {
  const { page } = v;
  await page.addInitScript(() => { window.CSPBAD = []; addEventListener("securitypolicyviolation", e => CSPBAD.push(e.violatedDirective + " " + e.blockedURI)); });
  await v.open("대문");
  await page.waitForTimeout(300);
  assert.equal(v.sent(/^GET \/vendor\//), 0, "수식이 없으면 받지 않는다");

  await page.click('#tree a.row[data-doc-f="대문/수식"]'); await at(v, "대문/수식");
  await page.waitForFunction(() => document.querySelectorAll("#noteBody .math.ok").length === 4);
  await page.evaluate(() => document.fonts.ready);
  const got = await page.evaluate(() => {
    const m = [...document.querySelectorAll("#noteBody .math")], block = m.find(x => x.tagName === "DIV");
    return {
      kinds: m.map(x => x.tagName + (x.querySelector(".katex-display") ? " 블록" : "") + (x.querySelector(".katex-error") ? " 틀림" : "") + (x.closest("td") ? " 표" : "")),
      frac: !!block.querySelector(".mfrac"), tall: block.getBoundingClientRect().height > 30, sub: !!m[0].querySelector(".msupsub"),
      money: document.querySelector("#noteBody li").textContent.includes("돈 $5 그리고 $10"),
      font: document.fonts.check("16px KaTeX_Math") && [...document.fonts].some(f => f.family.replace(/"/g, "") === "KaTeX_Math" && f.status === "loaded"),
      csp: CSPBAD,
    };
  });
  assert.deepEqual(got.kinds, ["SPAN", "DIV 블록", "SPAN 표", "SPAN 틀림"]);
  assert.deepEqual([got.frac, got.tall, got.sub, got.money, got.font], [true, true, true, true, true]);
  assert.deepEqual(got.csp, [], "사이트의 보안 정책(CSP)에 걸리는 것이 없다");
  assert.ok(v.sent(/^GET \/vendor\/katex\/fonts\/[\w-]+\.woff2$/) >= 1);
  assert.equal(v.sent(/^GET \/vendor\/katex\/fonts\/.*\.(woff|ttf)$/), 0);

  // 표의 칸을 고쳐도 수식은 다시 그려진다. 다른 글에 갔다 와도 또 받지 않는다
  await page.click("#noteBody .tblwrap td", { button: "right" });
  await page.getByRole("menuitem", { name: "이 칸 고치기", exact: true }).click(); await page.waitForSelector("#noteBody .tblwrap td.ed");
  await page.keyboard.press("Control+A"); await page.keyboard.type("$y_2$"); await page.click("#crumb"); await v.idle();
  assert.equal(v.show("대문/수식.md"), SU.replace("| $x_1$ |", "| $y_2$ |"));
  await page.waitForFunction(() => { const m = document.querySelector("#noteBody td .math.ok .katex-mathml"); return m && m.textContent.includes("y"); });
  await page.click('#tree a.row[data-doc-f="대문"]'); await at(v, "대문");
  await page.click('#tree a.row[data-doc-f="대문/수식"]'); await at(v, "대문/수식");
  await page.waitForFunction(() => document.querySelectorAll("#noteBody .math.ok").length === 4);
  assert.deepEqual([v.sent(/^GET \/vendor\/katex\/katex\.min\.js/), v.sent(/^GET \/vendor\/katex\/katex\.min\.css/)], [1, 1]);
});

it("KaTeX를 받지 못하면 수식은 원문 그대로 보이고, 다음에 다시 받아 본다", {
  "대문.md": "# 대문\n\n- [[수식]]\n",
  "대문/수식.md": "- 값 $a_1$\n",
}, async v => {
  const { page } = v;
  let block = true;
  await page.route("**/vendor/katex/katex.min.js*", r => block ? r.abort() : r.continue());
  await v.open("대문/수식");
  await page.waitForFunction(() => KATEX === null && !document.querySelector('script[src*="katex"]'));
  assert.deepEqual(await page.evaluate(() => [document.querySelector("#noteBody .math").textContent, document.querySelector("#noteBody .math").classList.contains("ok")]), ["a_1", false]);
  block = false;
  await page.click('#tree a.row[data-doc-f="대문"]'); await at(v, "대문");
  await page.click('#tree a.row[data-doc-f="대문/수식"]'); await at(v, "대문/수식");
  await page.waitForSelector("#noteBody .math.ok .katex");
});
