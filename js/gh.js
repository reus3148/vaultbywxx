// 연결 설정 · GitHub에서 폴더 읽기 · 편집 API
// 서버도 빌드도 없다: 브라우저가 GitHub API로 저장소의 md 폴더를 읽어 목록을 만들고, 고친 글을 그대로 커밋한다.
// 설정(저장소·토큰)은 이 기기의 localStorage에만 둔다.
"use strict";
const $ = s => document.querySelector(s), enc = encodeURIComponent;
// 다른 사이트가 이 앱을 iframe에 넣어 누름을 가로채지 못하게, 틀 안에서는 앱을 시작하지 않는다(화면을 그리지도, GitHub에 묻지도 않는다).
// Vercel에서는 서버가 응답 헤더로 먼저 막는다(vercel.json의 frame-ancestors — <meta>의 CSP로는 못 한다). 헤더를 달 수 없는 정적 호스팅(GitHub Pages)에서는 여기서 막는다
let FRAMED = true; try { FRAMED = self !== top; } catch (e) {}

const CFG_KEY = "mdv:cfg", AUTH_KEY = "mdv:auth", VAULTS_KEY = "mdv:vaults";
const jget = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
// GitHub 로그인에서 돌아온 길: 토큰은 주소의 # 뒤에 실려 온다(서버 기록에 남지 않는다). 읽고 바로 주소에서 지운다
let AUTHERR = "";
(() => {
  const m = !FRAMED && /^#(auth|autherr)=(.+)$/.exec(location.hash); if (!m) return;
  history.replaceState(null, "", location.pathname);
  if (m[1] === "autherr") { try { AUTHERR = decodeURIComponent(m[2]); } catch (e) { AUTHERR = "?"; } return; }
  try { const t = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[2].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))); if (t && typeof t.token === "string") jset(AUTH_KEY, t); } catch (e) {}
})();
let AUTH = jget(AUTH_KEY); if (!(AUTH && typeof AUTH.token === "string")) AUTH = null;
const cfgLoad = () => { const c = jget(CFG_KEY); return c && typeof c.repo === "string" ? c : null; };
const CFG = cfgLoad();
const TOKEN = () => (CFG && CFG.token) || (AUTH && AUTH.token) || "";   // 볼트에 따로 넣은 토큰이 있으면 그것, 없으면 로그인 토큰

// ---- 볼트: 저장소(와 그 안의 노트 폴더) 하나. 여럿을 적어 두고 오간다 ----
const vid = c => c.repo + (c.root ? ":" + c.root : "");
const vaults = () => { const v = jget(VAULTS_KEY); return Array.isArray(v) ? v.filter(c => c && typeof c.repo === "string") : []; };
const STATE_RE = /^(mdv:(saved$|ops$|draft:|imgdel$|log:|tree$)|vault:)/;   // 볼트마다 따로인 기기 상태(초안·펴 둔 목록·받아 둔 기록)
function stateTake() { const o = {}; try { for (const k of Object.keys(localStorage)) if (STATE_RE.test(k)) { o[k] = localStorage.getItem(k); localStorage.removeItem(k); } } catch (e) {} return o; }
function vaultSave(c) { const v = vaults(), i = v.findIndex(x => vid(x) === vid(c)); if (i >= 0) v[i] = c; else v.push(c); jset(VAULTS_KEY, v); }
function vaultDrop(c) { jset(VAULTS_KEY, vaults().filter(x => vid(x) !== vid(c))); try { localStorage.removeItem("mdv:st:" + vid(c)); } catch (e) {} }
function vaultOpen(c) {   // 지금 볼트의 기기 상태를 치워 두고, 고른 볼트의 것을 꺼낸 뒤 다시 연다
  const cur = cfgLoad();
  if (!cur || vid(cur) !== vid(c)) {
    const st = stateTake();
    if (cur && !jset("mdv:st:" + vid(cur), st)) { delete st["mdv:tree"]; jset("mdv:st:" + vid(cur), st); }
    const back = jget("mdv:st:" + vid(c)) || {};
    try { for (const k in back) localStorage.setItem(k, back[k]); localStorage.removeItem("mdv:st:" + vid(c)); } catch (e) {}
  }
  vaultSave(c); jset(CFG_KEY, c);
  history.replaceState(null, "", location.pathname); location.reload();
}
if (CFG && !vaults().some(x => vid(x) === vid(CFG))) vaultSave(CFG);
const trimSl = s => String(s || "").trim().replace(/^\/+|\/+$/g, "");

// 다른 스크립트가 읽는 값들(예전에는 빌드가 페이지에 박아 넣었다)
var DATA = [], LINKS = {}, FILES = {}, WIKI = { files: {}, all: "" }, NAMES_ALL = [];
var BUILT = Math.floor(Date.now() / 1000) + 3e8;   // 목록은 열 때마다 GitHub에서 새로 읽으니, 기기에 덧입혀 둔 저장본·동작은 다음에 열 때 모두 낡은 것이다
var ROOT = "", JOURNAL = "", ATTACH = "", BRANCH = "", HEAD = "", READONLY = true, EMPTY_REPO = false;
const IMGS = new Map();   // 그림 이름 → { sha, path }
const BSIZE = new Map();   // 글의 sha → 크기(바이트). 묶어 받을 때 묶음을 나누는 데 쓴다
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp" };

const API0 = "https://api.github.com";
const ghHead = (tok, h) => ({ Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(tok ? { Authorization: "Bearer " + tok } : {}), ...(h || {}) });
let REFRESHING = null;
function authRefresh() {   // 로그인 토큰은 8시간짜리다. 함께 받은 갱신 토큰으로 새로 받는다(다른 탭이 먼저 받았으면 그것을 쓴다)
  if (!(AUTH && AUTH.refresh)) return Promise.resolve(false);
  const other = () => { const s = jget(AUTH_KEY); if (s && s.token && s.token !== AUTH.token) { AUTH = s; return true; } return false; };
  if (other()) return Promise.resolve(true);
  return REFRESHING || (REFRESHING = fetch("api/refresh", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: AUTH.refresh }) })
    .then(r => r.ok ? r.json() : null).then(t => { if (!(t && t.token)) return other(); AUTH = t; jset(AUTH_KEY, t); return true; }, () => other()).finally(() => { REFRESHING = null; }));
}
async function ghFetch(u, init = {}, login) {   // login: 볼트의 토큰이 아니라 로그인 토큰으로(저장소 목록을 읽을 때)
  const own = !login && !!(CFG && CFG.token), tok = () => login ? (AUTH && AUTH.token) || "" : TOKEN();
  if (!own && AUTH && AUTH.exp && AUTH.exp - 120 < Date.now() / 1000) await authRefresh();
  const go = () => fetch(u, { cache: "no-store", ...init, headers: ghHead(tok(), init.headers) }).catch(e => { throw Object.assign(e, { net: true }); });   // 대답이 오지 않았다(연결 끊김): GitHub가 거절한 것과 가린다
  let r = await go();
  if (r.status === 401 && !own && await authRefresh()) r = await go();
  return r;
}
const GH = {
  api: (CFG && CFG.api) || API0,
  repo: p => GH.api + "/repos/" + CFG.repo + (p ? "/" + p : ""),
  f: (u, init) => ghFetch(u, init),
  contents: p => GH.repo("contents/" + p.split("/").map(enc).join("/")),
  git: (p, init) => GH.f(GH.repo("git/" + p), init),
  raw: p => "https://raw.githubusercontent.com/" + CFG.repo + "/" + (HEAD || BRANCH) + "/" + p.split("/").map(enc).join("/"),
};
const store = async () => { try { return await caches.open("mdv-blob"); } catch (e) { return null; } };

// GitHub가 횟수 제한으로 막은 때(403·429): 언제까지 쉬어야 하는지 적어 둔다. 그때까지 뒤에서 받는 일(nav.js의 wikiAll)은 멈춘다
let GHWAIT = 0;
function ghLimited(r) {
  const ra = +r.headers.get("retry-after"), reset = +r.headers.get("x-ratelimit-reset");
  const ms = ra > 0 ? ra * 1000 : r.headers.get("x-ratelimit-remaining") === "0" && reset ? reset * 1000 - Date.now() : 60000;   // 알려 주지 않으면 1분
  GHWAIT = Math.max(GHWAIT, Date.now() + Math.min(Math.max(ms, 1000), 3600000));   // 이 기기의 시계가 틀려도 1초~1시간 안에서만
}

// 내용(sha)으로 받는다: 한 번 받은 글·그림은 기기에 두고 다시 받지 않는다
async function blobGet(sha, path, kind) {
  const c = await store(), key = "/b/" + sha;
  if (c) { const hit = await c.match(key); if (hit) return kind === "blob" ? hit.blob() : hit.text(); }
  let r;
  if (TOKEN() || GH.api !== API0) r = await GH.f(GH.repo("git/blobs/" + sha), { headers: { Accept: "application/vnd.github.raw+json" }, cache: "default" });
  else r = await fetch(GH.raw(path));   // 토큰 없이 여는 공개 저장소: API 횟수 제한(시간당 60번)을 피해 원문 주소로 받는다
  if (r.status === 403 || r.status === 429) ghLimited(r);   // 목록을 읽은 저장소의 글이 막혔으면 권한이 아니라 횟수 제한이다
  if (!r.ok) throw new Error("blob " + r.status);
  const ext = (path.split(".").pop() || "").toLowerCase(), b = await r.blob();
  const body = kind === "blob" ? new Blob([b], { type: MIME[ext] || b.type || "application/octet-stream" }) : b;
  if (c) try { await c.put(key, new Response(body, { headers: { "Content-Type": kind === "blob" ? body.type : "text/plain; charset=utf-8" } })); } catch (e) {}
  return kind === "blob" ? body : body.text();
}
const ghText = f => blobGet(WIKI.files[f], f + ".md", "text");
const blobKeep = async (sha, text) => { const c = await store(); if (c) try { await c.put("/b/" + sha, new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } })); } catch (e) {} };   // 글을 기기에 둔다
async function gitSha(text) {   // 글의 git blob sha: GitHub가 매길 것과 같다. 구하지 못하면 ""
  try {
    const b = te.encode(text), h = te.encode("blob " + b.length + "\0"), a = new Uint8Array(h.length + b.length); a.set(h); a.set(b, h.length);
    return [...new Uint8Array(await crypto.subtle.digest("SHA-1", a))].map(x => x.toString(16).padStart(2, "0")).join("");
  } catch (e) { return ""; }
}

// 글 여러 개를 GraphQL로 묶어 받는다(로그인했거나 토큰이 있을 때): sha → 글.
// 글마다 요청을 하나씩 보내면 큰 볼트를 처음 열 때 GitHub의 횟수 제한(시간당 5,000번, 분당 900번쯤)에 걸린다.
// 기기에 이미 둔 글, 큰 글, 여기서 받지 못한 글은 빠진다: 그것들은 blobGet이 전처럼 하나씩 받는다
let GQLN = 80;   // 한 번에 묶는 개수. 거절되면 그 묶음의 반으로 줄이고, 10개도 안 되면 묶어 받기를 그만둔다(0)
async function ghTexts(shas) {
  const out = new Map();
  if (!GQLN || !(TOKEN() || GH.api !== API0)) return out;   // 토큰 없이 여는 공개 저장소는 GraphQL을 쓸 수 없다
  const c = await store(); let have = new Set();
  if (c) try { have = new Set((await c.keys()).map(q => q.url.slice(q.url.lastIndexOf("/") + 1))); } catch (e) {}
  const todo = [...new Set(shas)].filter(s => /^[0-9a-f]{40,64}$/.test(s) && !have.has(s) && !(BSIZE.get(s) > 2e5));
  const [o, n] = CFG.repo.split("/");
  const worker = async () => {
    while (todo.length && GQLN && Date.now() >= GHWAIT) {
      const b = []; for (let size = 0; todo.length && b.length < GQLN && size < 1e6;) { const s = todo.pop(); b.push(s); size += BSIZE.get(s) || 4000; }   // 묶음 하나: 80개 또는 1MB까지
      const query = "query($o:String!,$n:String!){repository(owner:$o,name:$n){" + b.map((s, i) => `b${i}:object(oid:"${s}"){...on Blob{text isTruncated}}`).join(" ") + "}}";
      let r, j = null;
      try {
        r = await GH.f(GH.api + "/graphql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { o, n } }) });
        if (r.ok) j = await r.json();
      } catch (e) { todo.length = 0; return; }   // 연결이 끊겼다: 그만둔다(하나씩 받는 쪽도 곧 같은 것을 안다)
      if (r.status === 429 || (r.status === 403 && (r.headers.get("retry-after") || r.headers.get("x-ratelimit-remaining") === "0")) || ((j && j.errors) || []).some(e => e.type === "RATE_LIMITED")) { ghLimited(r); return; }
      const rep = j && j.data && j.data.repository;
      if (!rep) { GQLN = Math.min(GQLN, b.length >> 1); if (GQLN < 10) GQLN = 0; todo.push(...b); continue; }   // 묶음이 너무 컸거나, 이 토큰·서버로는 안 된다
      await Promise.all(b.map(async (s, i) => {
        const x = rep["b" + i]; if (!x || typeof x.text !== "string" || x.isTruncated) return;   // 이진 파일·잘린 글·못 찾은 것: 하나씩 받는 쪽으로
        const t = x.text.replace(/^\uFEFF/, ""); out.set(s, t);
        await blobKeep(s, t);
      }));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}
const IMGURL = {};
async function ghImg(name) {   // 그림 이름 → 화면에 넣을 주소(없으면 null)
  if (IMGURL[name]) return IMGURL[name];
  const im = IMGS.get(name); if (!im) return null;
  try { return IMGURL[name] = URL.createObjectURL(await blobGet(im.sha, im.path, "blob")); } catch (e) { return null; }
}
async function ghImgBlob(name) { const im = IMGS.get(name); if (!im) return null; try { return await blobGet(im.sha, im.path, "blob"); } catch (e) { return null; } }

// ---- 폴더 → 목록 (X.md = X/ 폴더의 대문 페이지) ----
const natKey = s => s.split(/([0-9]+)/).map((p, i) => i % 2 ? +p : p.toLowerCase());
const natCmp = (a, b) => { const x = natKey(a), y = natKey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if (x[i] === y[i]) continue; if (x[i] === undefined) return -1; if (y[i] === undefined) return 1; return typeof x[i] === typeof y[i] ? (x[i] < y[i] ? -1 : 1) : typeof x[i] === "number" ? -1 : 1; } return 0; };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---- 맨 위 페이지(대분류)의 순서: 윗 페이지가 없어 글의 링크 순서로 적을 수 없으니, 노트 폴더의 숨김 파일 .mdvault.json({ "order": [이름…] })에 적는다.
// 순서를 한 번도 바꾸지 않은 볼트에는 이 파일이 없다(이름순). 지난번에 읽은 것은 기기에 두어(mdv:order) 열자마자 그 순서로 보인다
let ORDER = null, ORDSHA = "";   // 적힌 순서(이름들), 그 파일의 sha
const ordPath = () => (ROOT ? ROOT + "/" : "") + ".mdvault.json";
const ordJson = names => JSON.stringify({ order: names }, null, 1) + "\n";
const ordRead = text => { try { const o = JSON.parse(text).order; return Array.isArray(o) ? o.filter(x => typeof x === "string") : []; } catch (e) { return []; } };
const rootKids = () => DATA.filter(r => !r.journal);
function ordApply(names, sha) {   // 맨 위 페이지를 그 순서로 세운다(적히지 않은 것은 뒤에, 제 순서대로). 저널은 늘 맨 끝
  ORDER = names; if (sha != null) ORDSHA = sha;
  const at = t => { const i = names.indexOf(t); return i < 0 ? 1e9 : i; };
  const K = rootKids().map((c, i) => [c, i]).sort((a, b) => at(a[0].t) - at(b[0].t) || a[1] - b[1]).map(x => x[0]), J = DATA.filter(r => r.journal);
  DATA.length = 0; DATA.push(...K, ...J);
  try { localStorage.setItem("mdv:order", JSON.stringify({ repo: CFG.repo, root: ROOT, sha: ORDSHA, order: names })); } catch (e) {}
}
function ordInit() {
  if (!ORDSHA) return;
  let c = null; try { c = JSON.parse(localStorage.getItem("mdv:order") || "null"); } catch (e) {}
  if (c && c.repo === CFG.repo && c.root === ROOT && c.sha === ORDSHA && Array.isArray(c.order)) return ordApply(c.order);
  const sha = ORDSHA;
  blobGet(sha, ordPath(), "text").then(t => {
    if (ORDSHA !== sha) return;
    ordApply(ordRead(t));
    if (typeof indexTree === "function") { indexTree(); if (typeof retree === "function" && typeof cur !== "undefined" && cur) retree(); }
  }, () => {});
}
// 순서 파일을 고친다: { order: 이 기기가 보는 이름들(바라는 순서), d, x } — d를 x 앞으로(x가 없으면 맨 끝으로) 보낸 것이다.
// 그 사이 다른 기기가 순서를 바꿨으면 그 순서에 이 한 번의 옮김만 얹는다. → { order, sha, commit, at }
async function apiOrder(body) {
  if (READONLY) return send({ error: NOTOKEN }, 403);
  const { order, d, x } = body || {}, path = ordPath();
  if (!Array.isArray(order) || order.length > 5000 || order.some(n => typeof n !== "string" || !n || n.length > 300) || !order.includes(d) || (x != null && !order.includes(x))) return send({ error: "할 수 없는 요청이에요." }, 400);
  const g = await GH.f(GH.contents(path) + "?ref=" + enc(BRANCH));
  if (!g.ok && g.status !== 404) return send({ error: "GitHub에서 읽지 못했어요 (" + g.status + ")." }, 502);
  const j0 = g.ok ? await g.json() : null, was = j0 ? fromB64(j0.content || "") : null;
  let names = order;
  if (j0) {
    const theirs = ordRead(was).filter(n => order.includes(n));
    names = [...theirs, ...order.filter(n => !theirs.includes(n))].filter(n => n !== d);
    names.splice(x != null ? names.indexOf(x) : names.length, 0, d);
  }
  const text = ordJson(names);
  if (text === was) { ordKept(j0.sha, text); return send({ order: names, sha: j0.sha }); }   // 앞서 보낸 것이 닿아 있었다
  const r = await GH.f(GH.contents(path), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "순서 바꿈: 맨 위", content: toB64(text), ...(EMPTY_REPO ? {} : { branch: BRANCH }), ...(j0 ? { sha: j0.sha } : {}) }) });
  if (r.status === 409 || r.status === 422) return send({ error: "그 사이 다른 곳에서 순서가 바뀌었어요. 다시 해 주세요.", conflict: true }, 409);
  if (!r.ok) return send({ error: denied(r) || "GitHub에 저장하지 못했어요 (" + r.status + ")." }, 502);
  const j = await r.json(), sha = j.content && j.content.sha;
  if (sha) ordKept(sha, text);
  return send({ order: names, sha, commit: j.commit && j.commit.sha, at: j.commit && j.commit.committer ? Math.floor(Date.parse(j.commit.committer.date) / 1000) : 0 });
}
function ordKept(sha, text) { ORDSHA = sha; treePatch([[ordPath(), sha]]); blobKeep(sha, text); }

function buildModel(entries) {
  const hidden = p => p.split("/").some(x => x.startsWith(".") || x === "node_modules" || x === "_site");
  const inRoot = p => !ROOT || p.startsWith(ROOT + "/");
  const nodes = new Map(), kids = new Map();   // 경로 → 노드, 경로 → 자식 경로들
  const node = rel => {
    let n = nodes.get(rel); if (n) return n;
    nodes.set(rel, n = { t: rel.split("/").pop(), f: rel, virt: 1, c: [] });
    const up = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
    if (up !== ROOT) node(up);
    if (!kids.has(up)) kids.set(up, new Set());
    kids.get(up).add(rel);
    return n;
  };
  const names = new Set(), jcount = new Map();
  for (const e of entries) {
    if (e.type === "blob" && e.path === ordPath()) { ORDSHA = e.sha; continue; }
    if (e.type !== "blob" || hidden(e.path)) continue;
    if (IMG_EXT.test(e.path)) { const nm = e.path.split("/").pop(); if (!IMGS.has(nm)) IMGS.set(nm, { sha: e.sha, path: e.path }); continue; }
    if (!/\.md$/i.test(e.path) || !inRoot(e.path)) continue;
    const rel = e.path.slice(0, -3), n = node(rel);
    delete n.virt; WIKI.files[rel] = e.sha; FILES[rel] = null; names.add(n.t); if (e.size != null) BSIZE.set(e.sha, e.size);
    if (DAY_RE.test(n.t) && rel.includes("/")) { const d = rel.slice(0, rel.lastIndexOf("/")); jcount.set(d, (jcount.get(d) || 0) + 1); }
  }
  // 저널 폴더: 설정에 없으면 날짜 파일(YYYY-MM-DD.md)이 가장 많은 폴더
  if (CFG.journal != null) JOURNAL = trimSl(CFG.journal);
  else JOURNAL = [...jcount].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  // 첨부 폴더: 설정 → 그림이 가장 많은 폴더 → attachments
  if (CFG.attach) ATTACH = trimSl(CFG.attach);
  else {
    const ic = new Map(); for (const im of IMGS.values()) { const d = im.path.includes("/") ? im.path.slice(0, im.path.lastIndexOf("/")) : ""; ic.set(d, (ic.get(d) || 0) + 1); }
    const top = [...ic].sort((a, b) => b[1] - a[1])[0];
    ATTACH = top ? top[0] : (ROOT ? ROOT + "/" : "") + "attachments";
  }
  for (const [up, set] of kids) { const arr = [...set].sort((a, b) => natCmp(a.split("/").pop(), b.split("/").pop())).map(r => nodes.get(r)); if (up === ROOT) DATA.push(...arr); else nodes.get(up).c = arr; }
  if (JOURNAL) {
    let j = nodes.get(JOURNAL);
    if (j) { const up = JOURNAL.includes("/") ? JOURNAL.slice(0, JOURNAL.lastIndexOf("/")) : ""; const arr = up === ROOT ? DATA : nodes.get(up) ? nodes.get(up).c : DATA; const i = arr.indexOf(j); if (i >= 0) arr.splice(i, 1); }
    else nodes.set(JOURNAL, j = { t: JOURNAL.split("/").pop(), f: JOURNAL, virt: 1, c: [] });
    j.journal = 1; j.c.sort((a, b) => b.t.localeCompare(a.t));
    DATA.push(j);
  }
  const all = [...nodes.values()];
  for (const n of [...all.filter(n => !n.virt), ...all.filter(n => n.virt)]) { if (!(n.t in LINKS)) LINKS[n.t] = n.f; LINKS[n.f] = n.f; if (n.virt) FILES[n.f] = ""; }
  for (const n of all) if (!n.virt) delete n.virt;
  NAMES_ALL = [...names].sort();
  ordInit();
}

// 글을 다 받은 뒤: 하위 페이지를 윗 페이지 글의 링크·제목 순서로 세운다(없으면 이름순)
function ghReorder() {
  const pos = text => {
    const m = new Map(), body = String(text || "");
    for (const x of body.matchAll(/(?<!!)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) { const n = x[1].trim().replace(/\\$/, "").trim().split("/").pop(); if (!m.has(n)) m.set(n, m.size); }
    for (const x of body.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) { const n = x[1].trim(); if (!m.has(n)) m.set(n, m.size); }
    return m;
  };
  let moved = false;
  const walk = n => {
    if (!n.journal && !n.virt && n.c.length > 1 && FILES[n.f]) {
      const p = pos(FILES[n.f]);
      if (p.size) { const next = n.c.map((c, i) => [c, p.has(c.t) ? p.get(c.t) : 1e9, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]); if (next.some((c, i) => c !== n.c[i])) { n.c = next; moved = true; } }
    }
    n.c.forEach(walk);
  };
  DATA.forEach(walk);
  return moved;
}

// ---- 편집 API: /api/file · /api/tree · /api/img을 브라우저에서 한다 ----
const te = new TextEncoder();
const send = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const okSeg = p => typeof p === "string" && p.length < 300 && !/\\/.test(p) && !p.split("/").some(x => !x || x === ".." || x.startsWith("."));
const okPath = p => okSeg(p) && /\.md$/.test(p) && (!ROOT || p.startsWith(ROOT + "/"));
const okNode = p => typeof p === "string" && okPath(p + ".md") && !(JOURNAL && (p === JOURNAL || p.startsWith(JOURNAL + "/")));
const toB64 = text => { const b = te.encode(text); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
const NOTOKEN = "읽기만 되는 볼트예요. 고치려면 GitHub로 로그인하거나 볼트 설정에서 토큰을 넣어 주세요.";
const denied = r => r.status === 401 ? "로그인이 만료됐거나 토큰이 틀려요. 새로 고쳐 다시 로그인해 주세요." : r.status === 403 || r.status === 404 ? "이 저장소를 고칠 권한이 없어요(Contents: Read and write)." : null;

async function fileRead(path) {   // { text, sha } — 없는 파일이면 sha가 null, 못 읽었으면 { error }
  const r = await GH.f(GH.contents(path) + "?ref=" + enc(BRANCH));
  if (r.status === 404) return { text: "", sha: null };
  if (!r.ok) return { error: "GitHub에서 읽지 못했어요 (" + r.status + ")." };
  const j = await r.json();
  if (j.encoding === "base64" && (j.content || !j.size)) return { text: fromB64(j.content || ""), sha: j.sha };
  const big = await GH.f(GH.contents(path) + "?ref=" + enc(BRANCH), { headers: { Accept: "application/vnd.github.raw+json" } });   // 1MB를 넘는 파일은 본문이 따로 온다
  if (!big.ok) return { error: "파일이 너무 커서 GitHub에서 읽지 못했어요 (" + big.status + ")." };
  return { text: await big.text(), sha: j.sha };
}
async function apiFile(method, q, body) {
  if (method === "GET") {
    const path = q.get("path");
    if (!okPath(path)) return send({ error: "고칠 수 없는 경로예요." }, 400);
    const f = await fileRead(path);
    return f.error ? send(f, 502) : send(f);
  }
  if (READONLY) return send({ error: NOTOKEN }, 403);
  const { path, text, sha } = body || {};
  if (!okPath(path) || typeof text !== "string") return send({ error: "고칠 수 없는 내용이에요." }, 400);
  if (te.encode(text).length > 950000) return send({ error: "파일이 너무 커요(1MB 가까이). 페이지를 나눠 주세요." }, 400);
  const r = await GH.f(GH.contents(path), {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: (sha ? "편집: " : "만듦: ") + path.replace(/\.md$/, ""), content: toB64(text), ...(EMPTY_REPO ? {} : { branch: BRANCH }), ...(sha ? { sha } : {}) }),
  });
  if (r.status === 409 || r.status === 422) {
    // 저장소의 글이 이미 보내려던 글이면 저장된 것이다: 앞서 보낸 저장이 닿았는데 대답만 못 받고(연결 끊김) 다시 보낸 때가 그렇다
    const now = await fileRead(path);
    if (now.sha && now.text === text) { fileKept(path, now.sha, text); return send({ sha: now.sha }); }
    return send({ error: "그 사이 다른 곳에서 이 파일이 바뀌었어요. 다시 불러와 고쳐 주세요.", conflict: true }, 409);
  }
  if (!r.ok) return send({ error: denied(r) || "GitHub에 저장하지 못했어요 (" + r.status + ")." }, 502);
  const j = await r.json(); EMPTY_REPO = false;
  if (j.content && j.content.sha) fileKept(path, j.content.sha, text);
  return send({ sha: j.content && j.content.sha, commit: j.commit && j.commit.sha });
}
function fileKept(path, sha, text) { treePatch([[path, sha]]); blobKeep(sha, text); }   // 저장한 글을 기기의 목록과 글에도 적는다

// { moves: [[from, to]] | deletes: [from], writes: [{path, text}] } 또는 { revert: 커밋 sha } 또는 { order, sha, writes }
// 페이지는 X.md와 X/ 아래 전부다(경로는 .md 없이). 옮긴 파일들과 링크를 고친 글을 커밋 하나로 묶는다(Git Data API). 그 사이 가지가 바뀌었으면 409
// id = 부르는 쪽이 동작마다 붙인 번호. 가지를 옮기는 마지막 요청이 닿았는데 대답만 못 받았을 수 있다(연결 끊김): 만든 커밋을 적어 두었다가(TREETRY)
// 같은 id가 다시 오면 그 커밋이 가지의 맨 끝인지부터 본다. { id, landed: 1 }은 그것만 묻는다(닿았으면 { commit, at }, 아니면 {})
let TREETRY = null;
async function apiTree(body) {
  if (READONLY) return send({ error: NOTOKEN }, 403);
  const jpost = (method, obj) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });
  const { moves = [], deletes = [], writes = [], revert, order, sha, id, landed } = body || {};
  const bad = m => send({ error: m || "할 수 없는 요청이에요." }, 400);
  const gone = m => send({ error: "GitHub에서 처리하지 못했어요 (" + m + ")." }, 502);
  let r = await GH.f(GH.repo("commits/" + enc(BRANCH)));
  if (!r.ok) return gone("head " + r.status);
  const h0 = await r.json(), head = h0.sha, hc = { message: h0.commit.message, tree: h0.commit.tree, parents: h0.parents };
  if (id && TREETRY && TREETRY.id === id && TREETRY.sha === head) { const t = TREETRY; TREETRY = null; treePatch(t.patch); return send({ commit: t.sha, at: t.at }); }
  if (landed) return send({});
  let newTree, message, patch = [];   // patch: 이 커밋이 바꾸는 파일들 [[경로, sha]] — 기기의 목록에도 적는다
  if (revert) {
    if (revert !== head) return send({ error: "그 뒤에 다른 변경이 있어 되돌리지 못했어요.", conflict: true }, 409);
    if (!/^(옮김|이름 바꿈|지움|순서 바꿈): /.test(hc.message) || !hc.parents.length) return bad("되돌릴 수 있는 변경이 아니에요.");
    r = await GH.git("commits/" + hc.parents[0].sha);
    if (!r.ok) return gone("parent " + r.status);
    newTree = (await r.json()).tree.sha;
    message = "되돌림: " + hc.message.split("\n")[0];
  } else {
    if (!Array.isArray(moves) || !Array.isArray(deletes) || !Array.isArray(writes) || moves.length + deletes.length !== (order ? 0 : 1) || writes.length > 400) return bad();
    if (order && !(typeof order === "string" && okPath(order + ".md") && writes.length === 1 && writes[0] && writes[0].path === order + ".md")) return bad("순서를 바꿀 수 없는 페이지예요.");
    if (moves.length && !(Array.isArray(moves[0]) && moves[0].length === 2 && moves[0].every(okNode))) return bad("옮길 수 없는 경로예요.");
    if (deletes.length && !okNode(deletes[0])) return bad("지울 수 없는 경로예요.");
    let size = 0;
    for (const w of writes) { if (!w || !(okPath(w.path) || (w.path === ordPath() && !order)) || typeof w.text !== "string") return bad("고칠 수 없는 내용이에요."); size += te.encode(w.text).length; }   // 맨 위 페이지의 이름을 바꾸거나 옮기면 순서 파일도 같은 커밋에서 고친다
    if (size > 3000000) return bad("한 번에 고칠 글이 너무 많아요.");
    r = await GH.git("trees/" + hc.tree.sha + "?recursive=1");
    if (!r.ok) return gone("tree " + r.status);
    const tr = await r.json();
    if (tr.truncated) return gone("저장소가 너무 커요");
    const blobs = tr.tree.filter(e => e.type === "blob");
    const under = (p, root) => p === root + ".md" || p.startsWith(root + "/");
    const out = new Map();
    if (order) {
      const b = blobs.find(e => e.path === order + ".md");
      if (!b) return send({ error: "그 페이지가 없어요. 새로 고쳐 주세요." }, 404);
      if (b.sha !== sha) return send({ error: "그 사이 윗 페이지의 글이 바뀌었어요. 다시 해 주세요.", conflict: true }, 409);
      message = "순서 바꿈: " + order;
    } else if (deletes.length) {
      const from = deletes[0], hits = blobs.filter(e => under(e.path, from));
      if (!hits.length) return send({ error: "그 페이지가 없어요. 새로 고쳐 주세요." }, 404);
      for (const h of hits) out.set(h.path, { path: h.path, mode: h.mode, type: "blob", sha: null });
      message = "지움: " + from;
    } else {
      const [from, to] = moves[0];
      if (from === to || to.startsWith(from + "/")) return bad("제 아래로는 옮길 수 없어요.");
      const hits = blobs.filter(e => under(e.path, from));
      if (!hits.length) return send({ error: "그 페이지가 없어요. 새로 고쳐 주세요." }, 404);
      if (blobs.some(e => under(e.path, to) && !under(e.path, from))) return send({ error: "그 자리에 같은 이름의 페이지가 이미 있어요.", exists: true }, 409);
      for (const h of hits) out.set(h.path, { path: h.path, mode: h.mode, type: "blob", sha: null });
      for (const h of hits) { const np = to + h.path.slice(from.length); out.set(np, { path: np, mode: h.mode, type: "blob", sha: h.sha }); }
      const dir = p => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
      message = (dir(from) === dir(to) ? "이름 바꿈: " : "옮김: ") + from + " → " + to;
    }
    for (const w of writes) {
      const e = out.get(w.path);
      if (e ? e.sha === null : !blobs.some(x => x.path === w.path)) return bad("없는 파일은 고칠 수 없어요: " + w.path);
      out.set(w.path, { path: w.path, mode: "100644", type: "blob", content: w.text });
    }
    r = await GH.git("trees", jpost("POST", { base_tree: hc.tree.sha, tree: [...out.values()] }));
    if (!r.ok) return gone(denied(r) || "새 tree " + r.status);
    newTree = (await r.json()).sha;
    patch = await Promise.all([...out.values()].map(async e => { if (e.content == null) return [e.path, e.sha]; const s2 = await gitSha(e.content); if (s2) blobKeep(s2, e.content); return [e.path, s2]; }));
  }
  r = await GH.git("commits", jpost("POST", { message, tree: newTree, parents: [head] }));
  if (!r.ok) return gone(denied(r) || "새 commit " + r.status);
  const nc = await r.json(), at = Math.floor(Date.parse(nc.committer.date) / 1000);
  if (id) TREETRY = { id, sha: nc.sha, at, patch };
  r = await GH.git("refs/heads/" + BRANCH.split("/").map(enc).join("/"), jpost("PATCH", { sha: nc.sha, force: false }));   // 대답이 오지 않으면 여기서 던져져 TREETRY가 남는다
  TREETRY = null;
  if (r.status === 422 || r.status === 409) return send({ error: "그 사이 다른 곳에서 저장소가 바뀌었어요. 다시 해 주세요.", conflict: true }, 409);
  if (!r.ok) return gone("ref 갱신 " + r.status);
  treePatch(patch);
  { const o = patch.find(p => p[0] === ordPath()); if (o) ORDSHA = o[1] || ""; }
  return send({ commit: nc.sha, at });
}

// 그림: 첨부 폴더 바로 아래 그림 파일 하나. 같은 이름이 있으면 덮어쓰지 않고 409(화면이 ' 2'를 붙여 다시 보낸다)
const okImg = n => typeof n === "string" && n.length <= 120 && /^[^/\\.][^/\\]*\.(webp|jpe?g|png|gif)$/i.test(n) && !/[\u0000-\u001f\[\]|#^]/.test(n);
const SITEIMG_RE = /^그림 \d{8}-\d{6}( \d)?\.(webp|jpe?g|png|gif)$/i;
const attachPath = n => (ATTACH ? ATTACH + "/" : "") + n;
async function apiImg(method, q, body) {
  if (READONLY) return send({ error: NOTOKEN }, 403);
  if (method === "DELETE") {   // 글에서 빠진 그림 지우기: 이 앱에서 올린 그림('그림 YYYYMMDD-HHMMSS…')만
    const name = q.get("name");
    if (!okImg(name) || !SITEIMG_RE.test(name)) return send({ error: "지울 수 없는 그림이에요." }, 400);
    const g = await GH.f(GH.contents(attachPath(name)) + "?ref=" + enc(BRANCH));
    if (g.status === 404) return send({ error: "없는 그림이에요." }, 404);
    if (!g.ok) return send({ error: "GitHub에서 읽지 못했어요 (" + g.status + ")." }, 502);
    const r = await GH.f(GH.contents(attachPath(name)), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "그림 지움: " + name, sha: (await g.json()).sha, branch: BRANCH }) });
    if (!r.ok) return send({ error: "GitHub에서 지우지 못했어요 (" + r.status + ")." }, 502);
    IMGS.delete(name); treePatch([[attachPath(name), null]]);
    return send({ name });
  }
  const { name, data } = body || {};
  if (!okImg(name) || typeof data !== "string" || !data || data.length > 3000000 || !/^[A-Za-z0-9+/]+=*$/.test(data)) return send({ error: "올릴 수 없는 그림이에요." }, 400);
  if (IMGS.has(name)) return send({ error: "같은 이름의 그림이 있어요.", exists: true }, 409);
  const r = await GH.f(GH.contents(attachPath(name)), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "그림: " + name, content: data, ...(EMPTY_REPO ? {} : { branch: BRANCH }) }) });
  if (r.status === 409 || r.status === 422) return send({ error: "같은 이름의 그림이 있어요.", exists: true }, 409);
  if (!r.ok) return send({ error: denied(r) || "GitHub에 올리지 못했어요 (" + r.status + ")." }, 502);
  const j = await r.json(); EMPTY_REPO = false;
  if (j.content && j.content.sha) { IMGS.set(name, { sha: j.content.sha, path: attachPath(name) }); treePatch([[attachPath(name), j.content.sha]]); }
  return send({ name });
}

// ---- 그 달에 고친 문서: 커밋 기록에서 읽는다 ----
// 날마다(이 기기의 시간대) 그날 첫 커밋의 부모 ↔ 마지막 커밋을 한 번 견주어 바뀐 md와 더한 줄을 모은다.
// 이 앱이 만든 커밋('편집: 경로'·'만듦: 경로')이 건드린 파일에는 app 표시와 그 시각을 단다(저널의 링크는 이것만 단다).
const APP_MSG = /(?:^|\s)(?:편집|만듦): (.+)$/;
async function apiLog(m) {
  const [y, mo] = m.split("-").map(Number), tz = -new Date(y, mo - 1, 15).getTimezoneOffset() * 60e3, iso = t => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
  const since = iso(Date.UTC(y, mo - 1, 1) - tz), until = iso(Date.UTC(y, mo, 1) - tz - 1000);
  let all = [], partial = false;
  for (let page = 1; ; page++) {
    if (page > 20) { partial = true; break; }   // 한 달 2000개까지
    const r = await GH.f(GH.repo("commits") + "?sha=" + enc(BRANCH) + "&since=" + since + "&until=" + until + "&per_page=100&page=" + page);
    if (r.status === 409 || r.status === 404) break;   // 빈 저장소
    if (!r.ok) throw new Error("log " + r.status);
    const j = await r.json(); all = all.concat(j);
    if (j.length < 100) break;
  }
  all.reverse();   // 옛 것부터
  const runs = new Map();
  for (const c of all) {
    const t = Date.parse(c.commit.committer.date), day = iso(t + tz).slice(0, 10);
    let R = runs.get(day); if (!R) runs.set(day, R = { base: (c.parents[0] && c.parents[0].sha) || c.sha, head: c.sha, shas: [], app: new Map() });
    R.head = c.sha; R.shas.push(c.sha);
    const am = APP_MSG.exec(c.commit.message.split("\n")[0]); if (am) R.app.set(am[1] + ".md", t);
  }
  const days = {}, list = [...runs];
  for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map(async ([day, R]) => {
    if (R.base === R.head) return;
    const r = await GH.f(GH.repo("compare/" + R.base + "..." + R.head)); if (!r.ok) { partial = true; return; }
    const j = await r.json(), files = [];
    let fl = j.files || [];
    if (fl.length >= 300) {   // 하루에 300개 넘게 바뀌면 견주기가 잘린다(그림을 한꺼번에 넣은 날): 커밋마다 읽어 모은다
      const by = new Map();
      for (const sha of R.shas.slice(-60)) {
        const c = await GH.f(GH.repo("commits/" + sha)); if (!c.ok) { partial = true; continue; }
        for (const f of (await c.json()).files || []) {
          const o = by.get(f.filename);
          by.set(f.filename, { filename: f.filename, status: f.status, patch: (o && f.status !== "removed" ? o.patch + "\n" : "") + (f.patch || "") });
        }
      }
      if (R.shas.length > 60) partial = true;
      fl = [...by.values()];
    }
    for (const f of fl) {
      if (f.status === "removed" || !okPath(f.filename) || (JOURNAL && f.filename.startsWith(JOURNAL + "/"))) continue;
      const F = { f: f.filename, add: [], t: R.app.get(f.filename) || 0 }; if (F.t) F.app = 1;
      for (const l of (f.patch || "").split("\n")) if (l[0] === "+" && l.slice(1).trim() && F.add.length < 600) F.add.push(l.slice(1).trim().slice(0, 300));
      files.push(F);
    }
    if (files.length) days[day] = { files: files.sort((a, b) => b.t - a.t) };
  }));
  return partial ? { days, partial: true } : { days };
}

// 화면 코드는 예전처럼 "/api/…"를 부른다
async function apiFetch(u, init = {}) {
  const url = new URL(u, location.href), method = (init.method || "GET").toUpperCase();
  let body = null; if (init.body) try { body = JSON.parse(init.body); } catch (e) { return send({ error: "bad json" }, 400); }
  const ep = url.pathname.split("/api/")[1];
  try {
    if (ep === "file") return await apiFile(method, url.searchParams, body);
    if (ep === "tree") return await apiTree(body);
    if (ep === "order") return await apiOrder(body);
    if (ep === "img") return await apiImg(method, url.searchParams, body);
  } catch (e) { return send({ error: "연결을 확인해 주세요.", ...(e && e.net ? { net: true } : {}) }, 502); }   // net = 대답이 오지 않았다: 저장 줄(tree.js의 tqRun)이 버리지 않고 기다렸다 다시 보낸다
  return send({ error: "not found" }, 404);
}

// ---- 로그인 창구(api/…)가 있는지: 없으면(GitHub Pages 같은 정적 호스팅) 토큰으로만 연결한다 ----
let BACK = null;
async function backend() {
  if (BACK) return BACK;
  try { const c = JSON.parse(sessionStorage.getItem("mdv:back") || "null"); if (c) return BACK = c; } catch (e) {}
  try { const r = await fetch("api/auth", { cache: "no-store" }); const j = r.ok && /json/.test(r.headers.get("content-type") || "") ? await r.json() : null; BACK = j && j.ok ? j : { ok: false }; }
  catch (e) { return { ok: false }; }   // 인터넷이 없을 때는 굳히지 않는다
  try { sessionStorage.setItem("mdv:back", JSON.stringify(BACK)); } catch (e) {}
  return BACK;
}
// 로그인한 사람이 이 앱에 열어 준 저장소들(최근에 고친 것부터). 로그인이 끊겼으면 null
async function ghRepos() {
  const api = (BACK && BACK.api) || API0, out = [];
  let r = await ghFetch(api + "/user/installations?per_page=100", {}, true);
  if (r.status === 401) return null;
  if (r.ok) {
    for (const ins of (await r.json()).installations || []) for (let p = 1; p <= 5; p++) {
      const x = await ghFetch(api + "/user/installations/" + ins.id + "/repositories?per_page=100&page=" + p, {}, true); if (!x.ok) break;
      const rs = (await x.json()).repositories || []; out.push(...rs); if (rs.length < 100) break;
    }
  } else {   // GitHub App의 토큰이 아닐 때(OAuth 앱): 내 저장소 목록
    r = await ghFetch(api + "/user/repos?per_page=100&sort=pushed", {}, true); if (r.status === 401) return null;
    if (r.ok) out.push(...await r.json());
  }
  return out.map(x => ({ repo: x.full_name, priv: !!x.private, at: x.pushed_at || "" })).sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
}
const escT = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const newVault = repo => ({ ...(vaults().find(v => v.repo === repo) || { repo }), ...(BACK && BACK.api ? { api: BACK.api } : {}) });

// ---- 볼트 고르기 · 볼트 설정 화면 ----
// mode "pick": 로그인하고 저장소를 고른다(없으면 토큰으로 직접). "edit": 지금 볼트의 설정
async function setup(msg, mode) {
  const el = $("#setup"), cur = cfgLoad();
  mode = mode || (msg && cur && cur.token ? "edit" : "pick");
  const c = mode === "edit" && cur ? cur : {};
  el.hidden = false; el.dataset.mode = mode; document.body.classList.add("setup-on");
  const f = el.querySelector("form");
  f.repo.value = c.repo || ""; f.token.value = c.token || ""; f.branch.value = c.branch || ""; f.root.value = c.root || "";
  f.journal.value = c.journal != null ? c.journal : ""; f.attach.value = c.attach || "";
  f.token.placeholder = AUTH ? "로그인되어 있으면 비워 둬요" : "github_pat_… (공개 저장소를 읽기만 할 때는 비워 둠)";
  $("#setupMsg").textContent = msg || ""; $("#setupMsg").hidden = !msg;
  $("#setupOff").hidden = !(mode === "edit" && cur); $("#setupBack").hidden = !(cur && DATA.length);
  $("#setupManual").open = mode === "edit";
  $("#setupManual > summary").textContent = mode === "edit" ? "이 볼트 설정" : "토큰으로 직접 연결";
  $("#setupAuth").hidden = $("#setupPick").hidden = true;
  if (mode === "edit") return;
  const b = await backend();
  if (AUTH) { $("#setupPick").hidden = false; $("#installLink").hidden = !(b.ok && b.slug); return drawRepos(); }
  if (b.ok) $("#setupAuth").hidden = false;
  else { $("#setupManual").open = true; if (!cur) f.repo.focus(); }
}
async function drawRepos() {
  const box = $("#repoList"), cur = cfgLoad();
  box.innerHTML = '<p class="hint">저장소를 불러오는 중…</p>';
  let rs; try { rs = await ghRepos(); } catch (e) { box.innerHTML = '<p class="hint">GitHub에 닿지 못했어요. 인터넷 연결을 확인해 주세요.</p>'; return; }
  if (rs === null) { AUTH = null; try { localStorage.removeItem(AUTH_KEY); } catch (e) {} return setup("로그인이 만료됐어요. 다시 로그인해 주세요.", "pick"); }
  if (!rs.length) { box.innerHTML = '<p class="hint">아직 열어 준 저장소가 없어요. 아래 <b>저장소 고르기</b>에서 볼트로 쓸 저장소를 골라 주세요.</p>'; return; }
  if (rs.length === 1 && !cur && !vaults().length) return vaultOpen(newVault(rs[0].repo));   // 고를 것이 하나뿐이면 바로 연다
  box.innerHTML = rs.map(r => { const [o, n] = r.repo.split("/"), on = cur && cur.repo === r.repo;
    return `<button type="button" class="${on ? "vrow on" : "vrow"}" data-repo="${escT(r.repo)}"><b>${escT(n)}</b><small>${escT(o)}</small>${r.priv ? LOCK : ""}</button>`; }).join("");
}
function wipeLocal(all) {   // 지금 볼트의 기기 상태(초안·펴 둔 목록)를 지운다. all이면 받아 둔 글·그림까지
  stateTake();
  if (all) try { caches.delete("mdv-blob"); caches.delete("mdv-up"); } catch (e) {}
}
function logout() {   // 로그인 토큰과, 그 토큰으로 열던 볼트·받아 둔 글을 이 기기에서 지운다
  const cur = cfgLoad();
  try {
    for (const v of vaults()) if (!v.token) vaultDrop(v);
    localStorage.removeItem(AUTH_KEY); sessionStorage.removeItem("mdv:back");
    if (cur && !cur.token) { wipeLocal(true); localStorage.removeItem(CFG_KEY); const next = vaults()[0]; if (next) return vaultOpen(next); }
  } catch (e) {}
  history.replaceState(null, "", location.pathname); location.reload();
}

// ---- 목록 맨 위의 볼트 단추: 볼트를 오가고, 더하고, 설정한다 ----
let INSTALL = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); INSTALL = e; });
function vaultMenu(open) {
  const pop = $("#vaultPop"), btn = $("#vaultBtn"), cur = cfgLoad();
  pop.hidden = !open; btn.setAttribute("aria-expanded", String(!!open));
  if (!open) return;
  const row = v => { const [o, n] = v.repo.split("/"), on = cur && vid(cur) === vid(v);
    return `<button type="button" class="${on ? "vrow on" : "vrow"}" data-vault="${escT(vid(v))}"><b>${escT(n + (v.root ? " / " + v.root : ""))}</b><small>${escT(o)}</small></button>`; };
  pop.innerHTML = vaults().map(row).join("") + '<hr>' +
    '<button type="button" class="vrow act" data-vact="add">＋ 볼트 더하기</button>' +
    '<button type="button" class="vrow act" data-vact="edit">이 볼트 설정</button>' +
    (INSTALL ? '<button type="button" class="vrow act" data-vact="install">앱으로 설치</button>' : "") +
    (AUTH ? '<button type="button" class="vrow act" data-vact="logout">로그아웃</button>' : "");
}

addEventListener("DOMContentLoaded", () => {
  if (FRAMED) {
    document.body.textContent = "";
    const p = document.createElement("p"), a = document.createElement("a");
    p.style.cssText = "margin:24px;font:500 15px/1.6 system-ui,sans-serif"; p.textContent = "mdvault는 다른 페이지 안에서는 열리지 않아요. ";
    a.href = location.href.split("#")[0]; a.target = "_blank"; a.rel = "noopener"; a.textContent = "새 탭에서 열기"; p.append(a); document.body.append(p);
    return;
  }
  const el = $("#setup"), f = el.querySelector("form");
  f.addEventListener("submit", e => {
    e.preventDefault();
    let repo = f.repo.value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "").split("/").slice(0, 2).join("/");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $("#setupMsg").textContent = "저장소는 '주인/이름' 꼴로 적어 주세요. 예: octocat/notes"; $("#setupMsg").hidden = false; return; }
    const old = el.dataset.mode === "edit" ? cfgLoad() : null, next = { repo, token: f.token.value.trim(), branch: f.branch.value.trim(), root: trimSl(f.root.value), attach: trimSl(f.attach.value) };
    if (f.journal.value.trim()) next.journal = trimSl(f.journal.value);
    const api = (old && old.api) || (BACK && BACK.api); if (api) next.api = api;
    if (old && vid(old) !== vid(next)) { vaultDrop(old); wipeLocal(false); localStorage.removeItem(CFG_KEY); }   // 이 볼트의 저장소·폴더를 바꿨다: 다른 볼트가 된다
    vaultOpen(next);
  });
  $("#setupOff").onclick = () => {
    const cur = cfgLoad(); if (!cur || !confirm("이 볼트를 이 기기의 목록에서 뺄까요? 기기에 둔 초안과 설정이 지워져요. 저장소는 그대로예요.")) return;
    vaultDrop(cur); const rest = vaults(); wipeLocal(!rest.length); localStorage.removeItem(CFG_KEY);
    if (rest.length) vaultOpen(rest[0]); else location.reload();
  };
  $("#setupBack").onclick = () => { el.hidden = true; document.body.classList.remove("setup-on"); };
  $("#repoList").addEventListener("click", e => { const b = e.target.closest("[data-repo]"); if (b) vaultOpen(newVault(b.dataset.repo)); });
  $("#logoutBtn").onclick = () => { if (confirm("로그아웃할까요? 이 기기에 받아 둔 글과 볼트 목록이 지워져요. 저장소는 그대로예요.")) logout(); };
  $("#vaultBtn").onclick = () => vaultMenu($("#vaultPop").hidden);
  $("#vaultPop").addEventListener("click", e => {
    const v = e.target.closest("[data-vault]"), a = e.target.closest("[data-vact]");
    if (v) { const cur = cfgLoad(), to = vaults().find(x => vid(x) === v.dataset.vault); vaultMenu(false); if (to && !(cur && vid(cur) === vid(to))) vaultOpen(to); return; }
    if (!a) return;
    vaultMenu(false);
    const side = $("#side"); if (side.classList.contains("open") && !matchMedia("(min-width: 1024px)").matches) $("#sideBtn").click();
    if (a.dataset.vact === "add") setup("", "pick");
    else if (a.dataset.vact === "edit") setup("", "edit");
    else if (a.dataset.vact === "install" && INSTALL) { INSTALL.prompt(); INSTALL = null; }
    else if (a.dataset.vact === "logout") $("#logoutBtn").onclick();
  });
  // 앱 파일을 기기에 두어 인터넷이 없어도 열린다(글은 지난번에 받은 것으로, 읽기만)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
  boot();
});

const SCRIPTS = ["md", "nav", "find", "merge", "edit", "table", "complete", "tree", "menu", "img", "drag", "block", "boot"];
const scriptSrc = n => "js/" + n + ".js?v=" + APPV;
// 앱 파일은 나란히 받고, 실행은 적힌 순서대로 한다(async = false)
const loadScripts = () => Promise.all(SCRIPTS.map(n => new Promise((ok, no) => { const s = document.createElement("script"); s.src = scriptSrc(n); s.async = false; s.onload = ok; s.onerror = no; document.body.appendChild(s); })));
const APPV = "17";

// ---- 폴더 목록 ----
// 받은 목록(글·그림의 경로와 sha)을 기기에 둔다(mdv:tree). 다음에 열 때는 그것으로 먼저 열고(boot), 인터넷이 없을 때도 그것으로 연다.
// 이 기기에서 저장한 것은 그때그때 여기에도 적는다(treePatch): 그래야 다음에 열 때 방금 고친 글이 옛 모습으로 보이지 않는다
const treeOf = es => es.filter(e => e.type === "blob" && (/\.md$/i.test(e.path) || IMG_EXT.test(e.path) || e.path === ordPath())).map(e => ({ path: e.path, sha: e.sha, type: "blob" }));
const treeKey = es => es.map(e => e.path + "\n" + e.sha).sort().join("\n");   // 두 목록이 같은지 견줄 글
function treeCache() {
  try { const c = JSON.parse(localStorage.getItem("mdv:tree") || "null"); return c && c.repo === CFG.repo && c.root === ROOT && (!CFG.branch || c.branch === CFG.branch) && Array.isArray(c.entries) ? c : null; } catch (e) { return null; }
}
function treeKeep(c) { try { localStorage.setItem("mdv:tree", JSON.stringify({ ...c, repo: CFG.repo, root: ROOT })); return true; } catch (e) { return false; } }
function treePatch(changes) {   // changes = [[경로, sha]]. sha가 null이면 지운 파일, 빈 글이면 모르는 것(그대로 둔다)
  const c = treeCache(); if (!c) return;
  const m = new Map(c.entries.map(e => [e.path, e]));
  for (const [path, sha] of changes) { if (!(/\.md$/i.test(path) || IMG_EXT.test(path) || path === ordPath())) continue; if (sha) m.set(path, { path, sha, type: "blob" }); else if (sha === null) m.delete(path); }
  treeKeep({ ...c, head: "", entries: [...m.values()] });
}
const reloadFresh = () => { try { sessionStorage.setItem("mdv:boot", "wait"); } catch (e) {} location.reload(); };   // 기기의 목록을 믿지 않고 GitHub의 새 목록으로 다시 연다(되돌린 뒤)

// GitHub에서 저장소와 폴더 목록을 읽는다 → { branch, ro, head, empty, entries }, 열 수 없으면 { setup: [알림, 화면] }. 닿지 못하면 던진다
async function ghList(guess) {
  const viaLogin = !CFG.token && !!AUTH, tree = b => GH.git("trees/" + b.split("/").map(enc).join("/") + "?recursive=1");
  const b0 = CFG.branch || guess || "", [r, t0] = await Promise.all([GH.f(GH.repo("")), b0 ? tree(b0) : null]);   // 가지 이름을 알면(설정·지난번) 둘을 나란히 받는다
  if (r.status === 401) { if (viaLogin) { AUTH = null; try { localStorage.removeItem(AUTH_KEY); } catch (e) {} return { setup: ["로그인이 만료됐어요. 다시 로그인해 주세요.", "pick"] }; } return { setup: ["토큰이 틀리거나 만료됐어요."] }; }
  if (r.status === 404) return { setup: [viaLogin ? "'" + CFG.repo + "'를 열 권한이 없어요. 아래 '저장소 고르기'에서 이 저장소를 더해 주세요." : CFG.token ? "저장소를 찾지 못했어요. 이름이 맞는지, 토큰의 Repository access에 이 저장소가 들어 있는지 확인해 주세요." : "저장소를 찾지 못했어요. 비공개 저장소면 로그인하거나 토큰이 있어야 해요.", viaLogin ? "pick" : undefined] };
  if (r.status === 403) return { setup: ["GitHub가 요청을 막았어요(횟수 제한일 수 있어요). 토큰을 넣거나 잠시 뒤에 다시 해 주세요."] };
  if (!r.ok) throw new Error("repo " + r.status);
  const repo = await r.json(), branch = CFG.branch || repo.default_branch || "main", t = t0 && b0 === branch ? t0 : await tree(branch);
  const out = { branch, ro: !!(repo.permissions && repo.permissions.push === false), head: "", empty: false, entries: [] };
  if (t.status === 409 || t.status === 404) { if (t.status === 404 && CFG.branch) return { setup: ["'" + branch + "' 가지를 찾지 못했어요."] }; out.empty = t.status === 409 || !repo.size; }
  else if (!t.ok) throw new Error("tree " + t.status);
  else { const j = await t.json(); out.entries = j.tree || []; out.head = j.sha || ""; if (j.truncated) console.warn("저장소가 커서 목록 일부만 받았어요."); }
  return out;
}

async function boot() {
  if (AUTHERR) return setup("GitHub 로그인이 끝나지 않았어요: " + AUTHERR, "pick");
  if (!CFG) return setup();
  ROOT = trimSl(CFG.root); READONLY = !TOKEN();
  $("#vaultName").textContent = CFG.repo.split("/")[1] + (ROOT ? " / " + ROOT : ""); $("#vaultHead").hidden = false;
  const body = $("#noteBody"); body.innerHTML = '<p class="wait">불러오는 중…</p>';
  for (const n of SCRIPTS) { const l = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = scriptSrc(n); document.head.appendChild(l); }   // 목록을 기다리는 동안 앱 파일을 받아 둔다
  const use = t => { BRANCH = t.branch; HEAD = t.head || ""; EMPTY_REPO = !!t.empty; READONLY = !TOKEN() || !!t.ro; };
  const start = async entries => { buildModel(entries); document.body.classList.toggle("ro", READONLY); document.body.classList.toggle("nojournal", !JOURNAL); await loadScripts(); };
  const keep = (t, at) => treeKeep({ branch: t.branch, ro: t.ro, head: t.head, empty: t.empty, at, entries: treeOf(t.entries) });
  const c = treeCache(); let how = []; try { how = (sessionStorage.getItem("mdv:boot") || "").split("\n"); sessionStorage.removeItem("mdv:boot"); } catch (e) {}

  if (c && how[0] === "fresh" && String(c.at) === how[1]) {   // 방금 새 목록을 받아 기기에 두고 다시 연 것이다: 그 목록 그대로, 보던 자리로
    use(c); await start(c.entries);
    if (how[2]) wikiGet(how[2]).then(() => { if (cur && cur.f === how[2]) scrollTo(0, +how[3] || 0); });
    return;
  }
  if (c && c.entries.length && how[0] !== "wait") {
    // 지난번 목록으로 먼저 연다(GitHub의 대답을 기다리지 않는다). 새 목록을 받기까지는 읽기만: 낡았을 수 있는 목록을 보고 고치지 않는다.
    // 새 목록이 같으면 고칠 수 있게 풀고, 다르면 새 목록으로 한 번 다시 연다. 닿지 못하면(인터넷이 없으면) 읽기만으로 남는다
    BRANCH = c.branch; READONLY = true;
    const fresh = ghList(c.branch).catch(() => null);
    await start(c.entries);
    const t = await fresh;
    if (!t) return;
    if (t.setup) return setup(...t.setup);
    const at = Date.now(), kept = keep(t, at);
    if (t.branch !== c.branch || treeKey(treeOf(t.entries)) !== treeKey(c.entries)) {
      try { if (!kept) localStorage.removeItem("mdv:tree"); sessionStorage.setItem("mdv:boot", kept ? ["fresh", at, cur ? cur.f : "", scrollY].join("\n") : "wait"); } catch (e) {}   // 기기에 두지 못했으면 다음부터는 전처럼 기다렸다 연다
      return location.reload();
    }
    for (const e of t.entries) if (e.size != null) BSIZE.set(e.sha, e.size);
    use(t);
    if (!READONLY) { document.body.classList.remove("ro"); if (DOCS.length) { retree(); if (cur) redraw(cur); } else showEmpty(); }
    return;
  }
  let t = null; try { t = await ghList(c && c.branch); } catch (e) {}
  if (t && t.setup) return setup(...t.setup);
  if (t) { use(t); keep(t, Date.now()); }
  else if (c) { BRANCH = c.branch; READONLY = true; }   // 인터넷이 끊겼으면 지난번에 받은 목록으로 연다(읽기만)
  else { body.innerHTML = '<p class="wait">GitHub에 닿지 못했어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.</p>'; return; }
  await start((t || c).entries);
}
