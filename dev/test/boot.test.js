// 시작: 지난번 목록으로 먼저 열고(읽기만), 뒤에서 받은 새 목록과 견준다(js/gh.js의 boot). 앱 파일은 나란히 받는다
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

const HOME = "# 대문\n\n- [[하나]]\n- [[둘]]\n- [ ] 할 일\n\n| 가 | 나 |\n| --- | --- |\n| 1 | 2 |\n\n## 섹션\n\n- 글\n";
const BASE = { "대문.md": HOME, "대문/하나.md": "- 하나의 글 [[둘]]\n", "대문/둘.md": "- 둘의 글 [[하나]]\n", "셋.md": "- 셋 [[하나]]\n" };
const LIST = /^GET \/__gh\/repos\/dev\/t\d+(\/git\/trees\/main\?recursive=1)?$/;   // 저장소 정보와 폴더 목록
const TEXTS = /^(POST \/__gh\/graphql|GET \/__gh\/repos\/[^ ]+\/git\/blobs\/)/;   // 글을 받는 요청
const shown = (v, f) => v.page.waitForFunction(f => typeof cur !== "undefined" && !!cur && cur.f === f, f);   // 그 페이지가 떴다
const state = v => v.page.evaluate(() => ({ ro: READONLY, cls: document.body.classList.contains("ro"), edit: !!document.querySelector("#editBtn").offsetParent, add: !!document.querySelector("#tree [data-newtop]"), sec: !!document.querySelector("#noteBody [data-hedit]") }));
const docs = v => v.page.evaluate(() => DOCS.filter(d => !d.virt).map(d => d.f).sort());

// GitHub의 목록이 늦게 오게 붙잡아 둔다. 돌려주는 함수를 부르면 놓아준다
async function hold(v) {
  let go; const gate = new Promise(ok => { go = ok; });
  await v.page.route(u => /\/__gh\/repos\/dev\/t\d+$/.test(u.pathname) || /\/git\/trees\/main$/.test(u.pathname), async r => { await gate; await r.continue().catch(() => {}); });
  return go;
}

it("두 번째부터는 GitHub의 대답을 기다리지 않고 연다: 그때까지는 읽기만, 목록이 같으면 그 자리에서 고칠 수 있게 푼다", BASE, async v => {
  await v.open("대문");
  const release = await hold(v);
  await v.page.reload(); await shown(v, "대문");
  await v.page.waitForFunction(() => document.querySelector("#noteBody").innerText.includes("할 일"));   // 목록이 오기 전에 글이 보인다
  assert.deepEqual(await state(v), { ro: true, cls: true, edit: false, add: false, sec: false });
  assert.equal(await v.page.evaluate(() => document.querySelector("#noteBody input.cb").disabled), true, "읽기만일 때는 체크박스도 누를 수 없다");

  release();
  await v.page.waitForFunction(() => !READONLY);
  assert.deepEqual(await state(v), { ro: false, cls: false, edit: true, add: true, sec: true });
  await v.page.click("#noteBody input.cb"); await v.idle();
  assert.equal(v.show("대문.md"), HOME.replace("- [ ] 할 일", "- [x] 할 일"));
  assert.equal(v.reloads(), 1, "스스로 다시 열지 않는다");
});

const LONG = "# 긴 글\n\n" + Array.from({ length: 200 }, (_, i) => "- 줄 " + i + "\n").join("");
it("다른 곳에서 바뀌었으면 새 목록으로 한 번만 다시 연다(보던 페이지, 보던 자리로)", { ...BASE, "긴 글.md": LONG }, async v => {
  await v.open("긴 글");
  await v.put("다른 기기의 글.md", "- 새로 온 글\n"); await v.put("긴 글.md", LONG + "- 다른 기기가 더한 줄\n");
  const release = await hold(v);
  await v.page.reload(); await shown(v, "긴 글");
  assert.ok(!(await docs(v)).includes("다른 기기의 글") && !(await v.page.innerText("#noteBody")).includes("다른 기기가 더한 줄"), "먼저 지난번 모습으로");
  await v.page.evaluate(() => scrollTo(0, 700));

  const lists = v.sent(LIST), reloaded = v.page.waitForEvent("load");
  release(); await reloaded; await v.ready();
  assert.ok((await docs(v)).includes("다른 기기의 글"));
  await v.page.waitForFunction(() => document.querySelector("#noteBody").innerText.includes("다른 기기가 더한 줄") && scrollY > 500);
  assert.equal((await state(v)).ro, false, "새 목록으로 연 것이라 바로 고칠 수 있다");
  await v.page.waitForTimeout(800);
  assert.equal(v.reloads(), 2, "되풀이해 다시 열지 않는다");
  assert.equal(v.sent(LIST), lists, "다시 열 때는 방금 받은 목록을 쓴다(또 받지 않는다)");
});

it("이 기기에서 저장한 것은 다음에 열 때 그대로 보인다: 글을 다시 받지도, 다시 열지도 않는다", BASE, async v => {
  const { page } = v;
  await v.open("대문");
  await page.click("#noteBody input.cb"); await v.idle();                                         // 체크박스
  await page.click("#noteBody .tblwrap td", { button: "right" });                                  // 표 칸
  await page.getByRole("menuitem", { name: "이 칸 고치기", exact: true }).click(); await page.waitForSelector("#noteBody .tblwrap td.ed");
  await page.keyboard.press("Control+A"); await page.keyboard.type("고친 칸"); await page.click("#crumb"); await v.idle();
  v.answer("새 것"); await page.click("#tree [data-newtop]"); await v.idle(); await v.closeEditor();   // 새 페이지
  await page.click('#tree a.row[data-doc-f="셋"]'); await shown(v, "셋");
  await v.edit("- 셋 [[하나]]\n- 더한 줄"); await page.click("#eSave"); await v.idle();              // 편집
  await page.click('#tree a.row[data-doc-f="대문"]'); await shown(v, "대문");
  await v.menu("대문/둘", "위로"); await v.idle();                                                  // 순서
  v.answer("하나 둘째"); await v.menu("대문/하나", "이름 바꾸기"); await v.idle();                    // 이름 바꾸기(다른 글 셋의 링크도 고친다)
  await v.menu("셋", "옮기기…"); await page.fill(".mvv input", "대문"); await page.click('.mvv button[data-f="대문"]'); await v.idle();   // 옮기기
  await v.menu("새 것", "삭제"); await v.idle();                                                    // 삭제
  const want = { "대문.md": v.show("대문.md"), "대문/셋.md": v.show("대문/셋.md"), "대문/둘.md": v.show("대문/둘.md") };
  assert.equal(want["대문/셋.md"], "- 셋 [[하나 둘째]]\n- 더한 줄\n");

  const texts = v.sent(TEXTS), release = await hold(v);
  await page.reload(); await shown(v, "대문"); await v.ready();   // 목록이 오기 전에 모든 글이 기기에서 나온다
  assert.deepEqual(await docs(v), ["대문", "대문/둘", "대문/셋", "대문/하나 둘째"]);
  assert.deepEqual(await page.evaluate(fs => Object.fromEntries(fs.map(f => [f + ".md", FILES[f]])), ["대문", "대문/셋", "대문/둘"]), want, "기기에 둔 글이 저장소의 글과 같다");
  assert.equal(v.sent(TEXTS), texts, "글을 받으러 가지 않는다");
  release();
  await page.waitForFunction(() => !READONLY); await page.waitForTimeout(500);
  assert.equal(v.reloads(), 1, "기기의 목록이 저장소와 같아서 다시 열지 않는다");
});

it("GitHub에 닿지 못하면 지난번 목록으로 읽기만 된다", BASE, async v => {
  await v.open("대문");
  await v.page.route("**/__gh/**", r => r.abort("internetdisconnected"));
  await v.page.reload(); await shown(v, "대문");
  await v.page.waitForFunction(() => document.querySelector("#noteBody").innerText.includes("할 일"));
  await v.page.waitForTimeout(600);
  assert.deepEqual(await state(v), { ro: true, cls: true, edit: false, add: false, sec: false });
  assert.equal(v.reloads(), 1);
});

it("지난번 목록으로 연 뒤에 토큰이 만료됐다는 대답이 오면 설정 화면을 보인다", BASE, async v => {
  await v.open("대문");
  await v.page.route(u => /\/__gh\/repos\/dev\/t\d+$/.test(u.pathname), r => r.fulfill({ status: 401, json: { message: "Bad credentials" } }));
  await v.page.reload(); await shown(v, "대문");
  await v.page.waitForSelector("#setup:not([hidden])");
  assert.equal(await v.page.innerText("#setupMsg"), "토큰이 틀리거나 만료됐어요.");
  assert.equal((await state(v)).ro, true);
});

it("되돌린 뒤에는 기기의 목록을 믿지 않고 새 목록으로 한 번만 다시 연다", BASE, async v => {
  await v.open("대문");
  await v.menu("대문/둘", "삭제"); await v.idle();
  const reloaded = v.page.waitForEvent("load");
  await v.page.click("#bStat .undo"); await reloaded; await v.ready();
  assert.ok((await docs(v)).includes("대문/둘"));
  assert.equal((await state(v)).ro, false);
  await v.page.waitForTimeout(800);
  assert.equal(v.reloads(), 1);
  await v.page.reload(); await v.ready(); await v.page.waitForFunction(() => !READONLY); await v.page.waitForTimeout(500);
  assert.equal(v.reloads(), 2, "그 뒤로는 기기의 목록이 맞다");
});

it("기기에 목록을 둘 수 없어도(저장 공간 부족) 되풀이해 다시 열지 않는다", BASE, async v => {
  await v.page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) { if (k === "mdv:tree" && sessionStorage.getItem("full")) throw new DOMException("full", "QuotaExceededError"); return set.call(this, k, val); };
  });
  await v.open("대문");
  await v.put("다른 기기의 글.md", "- 새로 온 글\n");
  await v.page.evaluate(() => sessionStorage.setItem("full", "1"));
  await v.page.reload();
  await v.page.waitForFunction(() => typeof DOCS !== "undefined" && DOCS.some(d => d.f === "다른 기기의 글") && typeof WALLOK !== "undefined" && WALLOK);
  await v.page.waitForTimeout(800);
  assert.equal(v.reloads(), 2);
  assert.deepEqual(await v.page.evaluate(() => [localStorage.getItem("mdv:tree"), READONLY]), [null, false], "낡은 목록은 지우고, 전처럼 기다렸다 연다");
});

it("앱 파일은 나란히 받고(한 번씩만) 순서대로 실행한다", BASE, async v => {
  let early = false;
  await v.page.route("**/js/md.js*", async r => { await new Promise(ok => setTimeout(ok, 400)); early = v.sent(/^GET \/js\/boot\.js/) > 0; await r.continue(); });
  await v.open("대문");
  assert.ok(early, "첫 파일을 기다리는 동안 마지막 파일도 받기 시작했다");
  for (const n of ["md", "nav", "find", "merge", "edit", "table", "complete", "tree", "menu", "img", "drag", "boot"]) assert.equal(v.sent(new RegExp("^GET /js/" + n + "\\.js")), 1, n + ".js");
  assert.ok((await v.page.innerText("#noteBody")).includes("할 일"));
});

// 다른 사이트의 iframe 안에서는 앱을 시작하지 않는다(js/gh.js의 FRAMED). Vercel에서는 vercel.json의 헤더가 먼저 막는다
it("다른 페이지의 틀(iframe) 안에서는 열리지 않는다", { "대문.md": "# 대문\n\n- 비밀 글\n" }, async v => {
  const { page } = v;
  await v.open("대문");   // 이 기기에는 설정(토큰)과 지난번 목록이 있다
  const sent = [], seen = r => { if (/\/__gh\/|\/api\//.test(r.url())) sent.push(r.method() + " " + r.url().slice(v.url.length)); };
  // 바깥 페이지는 다른 출처(localhost)의 것이다: 시험 서버가 내주는 아무 응답이나 열고, 그 문서에 틀을 넣는다
  const outer = v.url.replace("127.0.0.1", "localhost") + "/api/auth";
  await page.route(outer, r => r.continue()); await page.goto(outer); page.on("request", seen);
  await page.setContent(`<iframe id="f" src="${v.url}/#${encodeURIComponent("대문")}" style="width:600px;height:400px"></iframe>`);
  assert.notEqual(await page.evaluate(() => location.origin), v.url);
  const f = page.frameLocator("#f");
  await f.getByText("다른 페이지 안에서는 열리지 않아요").waitFor();
  await page.waitForTimeout(500);
  const frame = page.frames().find(x => x.url().startsWith(v.url));
  assert.equal(await frame.evaluate(() => document.body.textContent.trim()), "mdvault는 다른 페이지 안에서는 열리지 않아요. 새 탭에서 열기");   // 글도, 목록도, 설정 화면도 없다
  assert.equal(await frame.evaluate(() => document.querySelectorAll("#tree, #noteBody, #setup, form, input, button").length), 0);
  assert.deepEqual(sent, []);   // GitHub에도, 로그인 창구에도 아무것도 보내지 않았다
  assert.equal(await frame.evaluate(() => { const a = document.querySelector("a"); return [new URL(a.href).pathname, new URL(a.href).hash, a.target, a.rel].join(" "); }), "/  _blank noopener");
  page.off("request", seen);
  // 틀 밖에서는 그대로 열린다
  await v.open("대문");
  assert.match(await page.evaluate(() => document.querySelector("#noteBody").textContent), /비밀 글/);
  assert.deepEqual(v.errors, []);
});

require("node:test").test("vercel.json: 모든 주소에 틀에 넣지 못하게 하는 헤더를 단다", () => {
  const fs = require("fs"), path = require("path");
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "vercel.json"), "utf8"));
  assert.deepEqual(Object.keys(cfg).sort(), ["$schema", "headers"]);   // 헤더만: 빌드·경로 설정을 건드리지 않는다(설정 없이 올리는 그대로)
  const all = cfg.headers.find(h => h.source === "/(.*)"), get = k => (all.headers.find(h => h.key.toLowerCase() === k) || {}).value;
  assert.equal(get("content-security-policy"), "frame-ancestors 'none'");
  assert.equal(get("x-frame-options"), "DENY");
});
