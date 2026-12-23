// 시험 도구: dev/serve.py(가짜 GitHub)를 띄우고, 시험마다 새 저장소와 새 브라우저 창을 준다.
// 저장소는 진짜 bare git이라, 앱이 만든 커밋을 git으로 바로 들여다본다(log·show).
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), net = require("node:net");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..", "..");
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on("error", no); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const encPath = p => p.split("/").map(encodeURIComponent).join("/");

async function start() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mdvault-test-")), port = await freePort(), url = "http://127.0.0.1:" + port;
  const py = spawn(process.platform === "win32" ? "python" : "python3", [path.join(ROOT, "dev", "serve.py"), String(port), path.join(tmp, "v.git")], { stdio: "ignore" });
  for (let i = 0; ; i++) {
    try { if ((await fetch(url + "/api/auth")).ok) break; } catch (e) {}
    if (i > 100) { py.kill(); throw new Error("dev/serve.py가 뜨지 않았어요"); }
    await sleep(100);
  }
  const browser = await chromium.launch();
  let n = 0;

  // files = { "경로.md": "글" }로 채운 새 저장소(볼트)와, 그 볼트에 토큰으로 붙은 새 창
  async function vault(files) {
    const name = "t" + (++n), git = path.join(tmp, "v-" + name + ".git"), h = { Authorization: "Bearer x", "Content-Type": "application/json" };
    const put = async (p, text) => {   // 다른 기기가 쓴 것처럼 저장소에 바로 쓴다(앱은 모른다). text는 글이나 Buffer
      const u = url + "/__gh/repos/dev/" + name + "/contents/" + encPath(p), g = await fetch(u, { headers: h }), sha = g.ok ? (await g.json()).sha : undefined;
      const r = await fetch(u, { method: "PUT", headers: h, body: JSON.stringify({ message: "seed", content: Buffer.from(text).toString("base64"), sha }) });
      if (!r.ok) throw new Error("seed " + p + " " + r.status);
    };
    if (Object.keys(files).length) {   // 처음 넣는 글은 커밋 하나로
      const api = async (method, p, body) => { const r = await fetch(url + "/__gh/repos/dev/" + name + "/git/" + p, { method, headers: h, body: JSON.stringify(body) }); if (!r.ok) throw new Error("seed " + p + " " + r.status); return r.json(); };
      const tree = await api("POST", "trees", { tree: Object.entries(files).map(([path, content]) => ({ path, mode: "100644", content })) });
      await api("PATCH", "refs/heads/main", { sha: (await api("POST", "commits", { message: "seed", tree: tree.sha, parents: [] })).sha });
    }
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    await ctx.route(u => !u.href.startsWith(url), r => r.abort());   // 바깥(글꼴·그림)으로는 나가지 않는다
    await ctx.addInitScript(cfg => { try { if (!localStorage.getItem("mdv:cfg")) localStorage.setItem("mdv:cfg", cfg); } catch (e) {} }, JSON.stringify({ repo: "dev/" + name, token: "x", api: url + "/__gh" }));
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], answers = [], reqs = [];
    let loads = 0;
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (r.url().startsWith(url)) reqs.push(r.method() + " " + r.url().slice(url.length)); });
    page.on("dialog", d => d.type() === "prompt" ? d.accept(answers.length ? answers.shift() : "") : d.accept());   // confirm은 늘 '예'
    page.on("load", () => loads++);
    const v = {
      page, ctx, errors, put, url,
      log: () => { try { return execFileSync("git", ["--git-dir", git, "log", "--format=%s"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n"); } catch (e) { return []; } },   // 커밋 제목, 새 것부터
      show: p => { try { return execFileSync("git", ["--git-dir", git, "show", "main:" + p], { stdio: ["ignore", "pipe", "ignore"] }).toString(); } catch (e) { return null; } },   // 저장소의 파일(없으면 null)
      sha: p => execFileSync("git", ["--git-dir", git, "rev-parse", "main:" + p]).toString().trim(),
      sent: re => reqs.filter(x => re.test(x)).length,   // 이 창이 서버로 보낸 요청 가운데 '메서드 경로'가 맞는 것의 수
      answer: (...a) => answers.push(...a),   // 다음에 뜰 prompt에 넣을 글
      reloads: () => loads,   // 마지막 open 뒤로 새로 고쳐진 횟수
      ready: () => page.waitForFunction(() => typeof WALLOK !== "undefined" && WALLOK && !!cur),   // 목록과 모든 글을 받았다
      async open(doc, all = true) {   // all = false: 첫 페이지만 뜨면 된다(모든 글을 받기까지 기다리지 않는다)
        await page.goto("about:blank"); await page.goto(url + "/" + (doc ? "#" + encPath(doc) : ""));
        await (all ? v.ready() : page.waitForFunction(() => typeof cur !== "undefined" && !!cur)); loads = 0;
      },
      async idle() { await page.waitForFunction(() => !TC && !TQ.length && !TQRUN); await page.waitForTimeout(150); },   // 고치던 표 칸을 떠났고, 뒤에서 보내는 저장이 다 끝났다
      toast: () => page.evaluate(() => { const b = document.querySelector("#bStat"); return b.hidden ? "" : b.textContent; }),
      async menu(f, item) {   // 목록의 그 줄을 우클릭해 메뉴에서 고른다
        await page.click(`#tree a.row[data-doc-f="${f}"]`, { button: "right" });
        await page.getByRole("menuitem", { name: item, exact: true }).click();
      },
      async edit(text, sec) {   // 원문 편집 창을 열어(sec = 그 제목의 섹션만) 글을 갈아 끼운다. 저장은 부르는 쪽이
        if (sec) await page.click(`#noteBody [data-raw-h="${sec}"] [data-hedit]`); else await page.click("#editBtn");
        await page.waitForSelector("#eText:not([disabled])");
        if (text != null) await page.fill("#eText", text);
      },
      async closeEditor() { if (await page.evaluate(() => !document.querySelector("#edit").hidden)) { await page.waitForSelector("#eText:not([disabled])"); await page.click("#eClose"); } },
      offline: on => ctx.setOffline(on),
      // 요청은 서버에 닿지만 대답은 돌아오지 못한다(첫 번째 것만): 저장 직후 연결이 끊긴 때
      async loseReply(glob, method) {
        let n = 0;
        await page.route(glob, async (route, req) => { if (req.method() === method && !n++) { await route.fetch(); return route.abort("connectionreset"); } return route.continue(); });
        return () => n;
      },
      close: () => ctx.close(),
    };
    return v;
  }
  return { url, vault, stop: async () => { await browser.close(); py.kill(); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

// 파일마다 한 번 부른다: 서버·브라우저를 띄우고 닫으며, it(이름, 채울 파일들, v => …)을 돌려준다
function suite() {
  let S = null;
  before(async () => { S = await start(); });
  after(async () => { if (S) await S.stop(); });
  return (name, files, fn) => test(name, { timeout: 90000 }, async () => {
    const v = await S.vault(files);
    try { await fn(v); assert.deepEqual(v.errors, [], "페이지에서 오류가 났다"); } finally { await v.close(); }
  });
}

module.exports = { suite, assert };
