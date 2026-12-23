// 처음 여는 볼트: 글을 수십 개씩 묶어 받는다(js/gh.js의 ghTexts, js/nav.js의 wikiAll). 안 되면 전처럼 하나씩, 막히면 멈췄다 이어서
"use strict";
const { suite, assert } = require("./helpers");
const it = suite();

const GQL = /^POST \/__gh\/graphql$/, BLOB = /^GET \/__gh\/repos\/[^ ]+\/git\/blobs\//;
const text = i => "- 글 " + i + " 찾을말" + i + "\n";
const many = n => ({ "대문.md": "# 대문\n\n" + Array.from({ length: n }, (_, i) => "- [[노트 " + i + "]]\n").join(""), ...Object.fromEntries(Array.from({ length: n }, (_, i) => ["대문/노트 " + i + ".md", text(i)])) });
const missing = v => v.page.evaluate(() => Object.keys(WIKI.files).filter(f => FILES[f] == null).length);   // 아직 받지 못한 글의 수
const toast = (v, re) => v.page.waitForFunction(s => { const b = document.querySelector("#bStat"); return !b.hidden && new RegExp(s).test(b.textContent); }, re.source);

it("글 201개를 요청 3번으로 받고, 다음에 열 때는 기기에서 꺼낸다", many(200), async v => {
  await v.open("대문");
  assert.equal(v.sent(GQL), 3, "80개씩 묶어서");
  assert.ok(v.sent(BLOB) <= 1, "하나씩 받은 것은 먼저 띄운 첫 페이지뿐: " + v.sent(BLOB));
  assert.equal(await missing(v), 0);
  assert.equal(await v.page.evaluate(() => FILES["대문/노트 137"]), text(137));
  await v.page.keyboard.press("Control+K"); await v.page.fill("#findIn", "찾을말137");   // 받은 글은 검색에도 잡힌다
  await v.page.waitForSelector("#findList a[data-k]"); await v.page.keyboard.press("Enter");
  await v.page.waitForFunction(() => cur.f === "대문/노트 137");

  const g = v.sent(GQL), b = v.sent(BLOB);
  await v.page.reload(); await v.ready();
  assert.equal(await missing(v), 0);
  assert.deepEqual([v.sent(GQL) - g, v.sent(BLOB) - b], [0, 0], "두 번째에는 글을 받으러 가지 않는다");
});

it("묶어 받기가 안 되는 곳에서는 몇 번 해 보고 전처럼 하나씩 받는다", many(60), async v => {
  await v.page.route("**/__gh/graphql", r => r.fulfill({ status: 502, body: "Bad Gateway" }));
  await v.open("대문");
  assert.ok(v.sent(GQL) >= 1 && v.sent(GQL) <= 4, "묶음을 줄여 가며 해 보다 그만둔다: " + v.sent(GQL));
  assert.ok(v.sent(BLOB) >= 60);
  assert.equal(await missing(v), 0);
  assert.equal(await v.page.evaluate(() => FILES["대문/노트 59"]), text(59));
});

it("묶음에서 빠진 글(큰 글·잘린 글·이진 파일)만 하나씩 받는다", { ...many(30), "큰 글.md": "- 줄\n".repeat(60000), "잘린 글.md": "- 줄\n".repeat(30000) }, async v => {
  await v.put("이진.md", Buffer.from([0x2d, 0x20, 0xff, 0xfe, 0x41, 0x0a]));   // UTF-8이 아닌 글
  await v.open("대문");
  assert.equal(v.sent(GQL), 1, "큰 글(360KB)은 묶음에 넣지 않는다");
  assert.ok(v.sent(BLOB) >= 3 && v.sent(BLOB) <= 4, "큰 글·잘린 글·이진 파일(과 첫 페이지): " + v.sent(BLOB));
  assert.equal(await missing(v), 0);
  assert.deepEqual(await v.page.evaluate(() => [FILES["큰 글"].length, FILES["잘린 글"].length, FILES["이진"].length]), [240000, 120000, 6], "잘리지 않은 글 전체");
});

it("GitHub가 횟수 제한으로 막으면 멈췄다가, 쉬라고 한 때가 지나면 이어 받는다", many(100), async v => {
  let n = 0;
  await v.page.route("**/__gh/graphql", r => n++ ? r.continue() : r.fulfill({ status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3) }, json: { message: "API rate limit exceeded" } }));
  await v.open("대문", false);
  await toast(v, /^GitHub가 요청을 잠시 막았어요\. \d초 뒤에 나머지 글을 받을게요\.$/);
  const left = await missing(v), b = v.sent(BLOB);
  assert.ok(left > 0, "막힌 묶음의 글은 아직 없다");
  assert.ok(b <= 1, "막힌 동안 하나씩 받으러 가지도 않는다: " + b);
  await v.page.waitForTimeout(700);
  assert.deepEqual([await missing(v), v.sent(BLOB)], [left, b], "쉬는 동안에는 아무것도 보내지 않는다");
  await v.ready();
  assert.equal(await missing(v), 0);
  assert.equal(await v.toast(), "나머지 글을 다 받았어요");
  assert.ok(v.sent(BLOB) <= 1);
});

it("하나씩 받다가 막혀도 남은 글을 계속 보내지 않는다", many(100), async v => {
  let n = 0, until = 0;
  await v.page.route("**/__gh/graphql", r => r.fulfill({ status: 502, body: "Bad Gateway" }));
  await v.page.route("**/git/blobs/**", r => {
    if (++n === 12) until = Date.now() + 1500;
    return Date.now() < until ? r.fulfill({ status: 429, headers: { "retry-after": "2" }, json: { message: "You have exceeded a secondary rate limit" } }) : r.continue();
  });
  await v.open("대문", false);
  await toast(v, /^GitHub가 요청을 잠시 막았어요/);
  assert.ok(v.sent(BLOB) < 30, "101개를 다 보내 보지 않는다: " + v.sent(BLOB));
  await v.ready();
  assert.equal(await missing(v), 0);
});

it("글을 다 받지 못했으면 이름 바꾸기를 하지 않는다(그 글 속의 링크를 못 고친다)", { "대문.md": "# 대문\n\n- [[하나]]\n", "대문/하나.md": "- 하나\n", "셋.md": "- 셋 [[하나]]\n" }, async v => {
  const bad = v.sha("셋.md");
  await v.page.route("**/__gh/graphql", r => r.fulfill({ status: 502, body: "Bad Gateway" }));
  await v.page.route("**/git/blobs/" + bad, r => r.fulfill({ status: 500, body: "Server Error" }));
  await v.open("대문", false);
  v.answer("하나 둘째"); await v.menu("대문/하나", "이름 바꾸기");
  await toast(v, /^문서를 다 불러오지 못했어요/);
  assert.deepEqual(v.log(), ["seed"]);
  assert.ok(await v.page.evaluate(() => BY_F.has("대문/하나") && !BY_F.has("대문/하나 둘째")));

  await v.page.unroute("**/git/blobs/" + bad);
  v.answer("하나 둘째"); await v.menu("대문/하나", "이름 바꾸기"); await v.idle();
  assert.equal(v.log()[0], "이름 바꿈: 대문/하나 → 대문/하나 둘째");
  assert.equal(v.show("셋.md"), "- 셋 [[하나 둘째]]\n");
});

// 글에서 뺀 그림은 다른 글이 쓰지 않을 때 저장소에서도 지운다(js/img.js의 imgSync). 다른 글을 다 받지 못했으면 알 수 없으니 지우지 않는다
const PIC1 = "그림 20260101-000000.png", PIC2 = "그림 20260102-000000.png", PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const PICS = { "가.md": `- 가 ![[${PIC1}]] ![[${PIC2}]]\n`, "나.md": `- 나 ![[${PIC1}]]\n` };
const pics = async v => { await v.put("attachments/" + PIC1, PNG); await v.put("attachments/" + PIC2, PNG); };
const settle = async (v, done) => { for (let i = 0; i < 30 && !done(); i++) await v.page.waitForTimeout(100); };

it("글에서 뺀 그림: 다른 글이 쓰는 것은 두고, 아무도 안 쓰는 것만 지운다", PICS, async v => {
  await pics(v); await v.open("가");
  await v.edit("- 가"); await v.page.click("#eSave"); await v.idle();
  await settle(v, () => v.log()[0] === "그림 지움: " + PIC2);
  assert.equal(v.log()[0], "그림 지움: " + PIC2);
  assert.ok(v.show("attachments/" + PIC1) !== null, "'나'가 쓰는 그림은 남는다");
  assert.equal(v.show("attachments/" + PIC2), null);
});

it("글에서 뺀 그림: 글을 다 받지 못했으면 지우지 않는다", PICS, async v => {
  await pics(v);
  await v.page.route("**/__gh/graphql", r => r.fulfill({ status: 502, body: "Bad Gateway" }));
  await v.page.route("**/git/blobs/" + v.sha("나.md"), r => r.fulfill({ status: 500, body: "Server Error" }));
  await v.open("가", false);
  await v.edit("- 가"); await v.page.click("#eSave"); await v.idle();
  await v.page.waitForTimeout(1500);
  assert.equal(v.log()[0], "편집: 가");
  assert.ok(v.show("attachments/" + PIC1) !== null && v.show("attachments/" + PIC2) !== null);
});
