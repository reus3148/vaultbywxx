// 통합 폴더·파일 트리(1파일 = 1페이지), 노션식 사이드바, 오늘 저널·백링크, 고친 문서 달력, 글 늦게 받기
const plain = s => String(s ?? "").replace(/\\\|/g, "|").replace(/!\[\[[^\]]*\]\]/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1").replace(/\[([^\]]+)\]\(https?:[^)\s]+\)/g, "$1").replace(/\*\*|==|~~|`/g, "").replace(/<br\s*\/?>/gi, " ");
const nk = s => plain(s).replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const EDITABLE = f => !READONLY && !!f;
const clean = raw => String(raw ?? "").replace(/\r\n/g, "\n");

const kst = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString();   // 이 기기의 시간대
const kday = () => kst(9).slice(0, 10), today = kday, clock = () => kst(9).slice(11, 16);

const bStat = (t, bad, keep) => {
  const b = $("#bStat"); clearTimeout(bStat.t);
  b.textContent = t || ""; b.hidden = !t; b.classList.toggle("bad", !!bad);
  if (t && !bad && !keep) bStat.t = setTimeout(() => { b.hidden = true; }, 2000);
};

async function getFile(path) {
  let r = null, j = {};
  try { r = await apiFetch("/api/file?path=" + enc(path), { headers: { Accept: "application/json" }, cache: "no-store" }); j = await r.json(); } catch (e) {}
  return { r, j };
}
async function putFile(path, text, sha) {
  let r = null, j = {};
  try { r = await apiFetch("/api/file", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ path, text, sha }) }); j = await r.json(); } catch (e) {}
  if (r && r.ok) logTouch();   // 방금 고친 문서가 '최근 고친 문서'에 바로 들게 이번 달 기록을 다시 받는다
  return { r, j };
}
const savedAll = () => { try { return JSON.parse(localStorage.getItem("mdv:saved") || "{}"); } catch (e) { return {}; } };
function keepSaved(f, raw) {
  try { const S = savedAll(); S[f] = { raw, at: Math.floor(Date.now() / 1000) }; localStorage.setItem("mdv:saved", JSON.stringify(S)); } catch (e) {}
}

// ---- 위키·외부 참조 본문 지연 로딩 (/wk/) ----
const WGET = {};
let WALL = null, WALLOK = !Object.keys(WIKI.files).length;
const wikiGet = f => FILES[f] != null || !(WIKI && WIKI.files && WIKI.files[f]) ? Promise.resolve(true)
  : (WGET[f] = WGET[f] || ghText(f).then(t => {
      if (FILES[f] == null) FILES[f] = clean(t);
      if (typeof INDEX !== "undefined") INDEX = null;
      BACKLINKS = null;
      return true;
    }, () => { delete WGET[f]; return false; }));

// 모든 글을 받는다: 기기에 둔 글은 꺼내고, 없는 글은 수십 개씩 묶어 받고(gh.js의 ghTexts), 그래도 남은 글은 여덟 개씩 나란히 하나씩 받는다
const wikiAll = () => WALLOK ? Promise.resolve(true)
  : Date.now() < GHWAIT ? (wikiLater(), Promise.resolve(false))   // GitHub가 쉬라고 한 동안은 보내지 않는다(끝나면 wikiLater가 다시 부른다)
  : (WALL = WALL || (async () => {
      const todo = Object.keys(WIKI.files).filter(f => FILES[f] == null), got = await ghTexts(todo.map(f => WIKI.files[f])); let bad = 0;
      for (const f of todo) { const t = got.get(WIKI.files[f]); if (t != null && FILES[f] == null) FILES[f] = clean(t); }
      const rest = todo.filter(f => FILES[f] == null);
      await Promise.all(Array.from({ length: 8 }, async () => { for (let f; (f = rest.pop()) != null;) if (Date.now() < GHWAIT || !(await wikiGet(f))) bad++; }));   // 막혔으면 남은 글은 보내지 않는다
      if (bad) throw new Error("some");
    })().then(() => {
      WALLOK = true;
      if (ghReorder()) { indexTree(); if (cur) retree(); }
      if (typeof INDEX !== "undefined") INDEX = null;
      BACKLINKS = null;
      if (cur) renderPageFoot(cur);
      return true;
    }, () => { WALL = null; wikiLater(); return false; }));

// GitHub가 횟수 제한으로 막았으면: 알리고, 쉬라고 한 때가 지나면 나머지를 이어 받는다
let WLATER = 0;
function wikiLater() {
  const ms = GHWAIT - Date.now(); if (ms <= 0 || WLATER) return;
  const say = "GitHub가 요청을 잠시 막았어요. ", mine = () => $("#bStat").textContent.startsWith(say);
  bStat(say + (ms < 90000 ? Math.ceil(ms / 1000) + "초" : Math.ceil(ms / 60000) + "분") + " 뒤에 나머지 글을 받을게요.", false, true);
  WLATER = setTimeout(() => { WLATER = 0; wikiAll().then(ok => { if (ok && mine()) bStat("나머지 글을 다 받았어요"); }); }, ms + 300);
}

// ---- 트리 색인 (DOCS, BY_F) ----
const OLC = new Map();   // 파일 → { 원문, 개요 }: 목록을 그릴 때마다 다시 읽지 않는다(원문이 바뀌면 다시)
const DOCS = [], BY_F = new Map();
let TITLE_CNT = null, BACKLINKS = null;

function indexTree() {
  DOCS.length = 0; BY_F.clear(); TITLE_CNT = null;
  const walk = (n, parent, root) => {
    n.p = parent; n.root = root || n; n.c = n.c || [];
    DOCS.push(n); BY_F.set(n.f, n);
    for (const ch of n.c) walk(ch, n, n.root);
  };
  for (const r of DATA) walk(r, null, r);
}
indexTree();

function registerDoc(f, isVirt = 0) {
  if (BY_F.has(f)) {
    const d = BY_F.get(f);
    if (!isVirt && d.virt) { delete d.virt; TITLE_CNT = null; }
    return d;
  }
  const pf = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "";
  const p = pf && pf !== ROOT ? (BY_F.get(pf) || registerDoc(pf, 1)) : null;
  const t = f.split("/").pop();
  const d = { t, f, c: [], p, root: p ? p.root : null, ...(isVirt ? { virt: 1 } : {}) };
  if (!d.root) d.root = d;
  if (p) {
    p.c.push(d);
    if (p.journal) p.c.sort((a, b) => b.t.localeCompare(a.t));
  } else {
    DATA.push(d);
  }
  indexTree();
  { const was = LINKS[t] && BY_F.get(LINKS[t]); if (!was || (was.virt && !isVirt) || was === d) LINKS[t] = f; }   // 같은 이름의 진짜 문서가 이미 있으면 이름은 그 문서를 그대로 가리킨다
  LINKS[f] = f;
  if (!(f in FILES)) FILES[f] = "";
  if (typeof NAMES !== "undefined") NAMES = null;
  if (typeof INDEX !== "undefined") INDEX = null;
  BACKLINKS = null;
  return d;
}

// ---- 목록에서 옮기기·이름 바꾸기·지우기를 이 기기의 나무에 반영한다 (화면 쪽 동작은 js/tree.js) ----
// op = { k: "mv" | "rm", from, to, at }. 페이지는 제 하위 페이지를 다 데리고 움직인다. 없는 페이지면 아무것도 하지 않는다(새 배포에 이미 든 것)
const subtree = d => { const a = []; (function w(n) { a.push(n); n.c.forEach(w); })(d); return a; };
function applyOp(op) {
  if (op.k === "ord") {   // 순서 바꾸기: from = 윗 페이지, order = 하위 페이지 이름들
    const p = BY_F.get(op.from); if (!p) return false;
    const at = t => { const i = op.order.indexOf(t); return i < 0 ? 1e9 : i; };
    p.c = p.c.map((c, i) => [c, i]).sort((a, b) => at(a[0].t) - at(b[0].t) || a[1] - b[1]).map(x => x[0]);
    indexTree(); return true;
  }
  const d = BY_F.get(op.from);
  if (!d || (op.k === "mv" && BY_F.has(op.to))) return false;
  const sub = subtree(d), olds = new Set(sub.map(n => n.f));
  const drop = n => { const arr = n.p ? n.p.c : DATA, i = arr.indexOf(n); if (i >= 0) arr.splice(i, 1); };
  let up = d.p; drop(d);
  while (up && up.virt && !up.c.length && up.p && !(op.k === "mv" && (op.to + "/").startsWith(up.f + "/"))) { const q = up.p; drop(up); delete LINKS[up.f]; if (LINKS[up.t] === up.f) delete LINKS[up.t]; up = q; }   // 비게 된 가상 폴더는 함께 치운다
  for (const k of Object.keys(LINKS)) if (olds.has(LINKS[k])) delete LINKS[k];
  const wf = typeof WIKI === "object" && WIKI && WIKI.files;
  for (const n of sub) {
    const of = n.f, nf = op.k === "mv" ? op.to + of.slice(op.from.length) : null;
    if (nf) { if (of in FILES) FILES[nf] = FILES[of]; if (wf && wf[of]) wf[nf] = wf[of]; n.f = nf; }
    delete FILES[of]; if (wf) delete wf[of];
    OLC.delete(of);
  }
  indexTree();
  if (op.k === "mv") {
    d.t = op.to.split("/").pop();
    const pf = op.to.includes("/") ? op.to.slice(0, op.to.lastIndexOf("/")) : "", p = pf && pf !== ROOT ? BY_F.get(pf) || registerDoc(pf, 1) : null;
    (p ? p.c : DATA).splice(p ? p.c.length : DATA.findIndex(x => x.journal) < 0 ? DATA.length : DATA.findIndex(x => x.journal), 0, d); indexTree();
  }
  for (const n of [...DOCS.filter(x => !x.virt), ...DOCS.filter(x => x.virt)]) { if (!LINKS[n.t] || !BY_F.has(LINKS[n.t])) LINKS[n.t] = n.f; LINKS[n.f] = n.f; }
  if (typeof NAMES !== "undefined") NAMES = null;
  if (typeof INDEX !== "undefined") INDEX = null;
  BACKLINKS = null;
  return true;
}
const opsAll = () => { try { return JSON.parse(localStorage.getItem("mdv:ops") || "[]"); } catch (e) { return []; } };
{
  const all = opsAll(), live = all.filter(o => o && o.at > BUILT);
  for (const o of live) applyOp(o);
  if (live.length !== all.length) try { localStorage.setItem("mdv:ops", JSON.stringify(live)); } catch (e) {}
}

// 기기에 덧입혀 둔 저장본(mdv:saved): 목록을 열 때마다 새로 읽으므로 낡은 것은 지운다
{
  const S = savedAll(); let pruned = 0;
  for (const [f, v] of Object.entries(S)) {
    if (!v || v.at <= BUILT) { delete S[f]; pruned++; continue; }
    if (EDITABLE(f)) { const d = registerDoc(f, 0); delete d.virt; }
    FILES[f] = clean(v.raw);
  }
  if (pruned) try { localStorage.setItem("mdv:saved", JSON.stringify(S)); } catch (e) {}
}

function titleCounts() {
  if (TITLE_CNT) return TITLE_CNT;
  TITLE_CNT = { all: new Map(), real: new Map() };
  for (const d of DOCS) {
    TITLE_CNT.all.set(d.t, (TITLE_CNT.all.get(d.t) || 0) + 1);
    if (!d.virt) TITLE_CNT.real.set(d.t, (TITLE_CNT.real.get(d.t) || 0) + 1);
  }
  return TITLE_CNT;
}
// 이름만으로 가리킬 수 있으면 이름, 아니면 경로. 글 없는 가상 폴더와 이름이 겹치는 진짜 노트는 이름이 그 노트를 가리킨다(findDoc과 같은 규칙)
const slugOf = d => { const c = titleCounts(); return ((d.virt ? c.all : c.real).get(d.t) || 0) > 1 ? d.f : d.t; };
const hrefOf = d => "#" + slugOf(d).split("/").map(enc).join("/");

function findDoc(want) {
  if (!want) return null;
  if (BY_F.has(want)) return BY_F.get(want);
  if (want[0] === "@") {
    const segs = want.slice(1).split("/").filter(Boolean), lastSeg = segs[segs.length - 1];
    if (lastSeg) { const hit = DOCS.find(x => x.t === lastSeg && !x.virt) || DOCS.find(x => x.t === lastSeg); if (hit) return hit; }
  }
  return DOCS.find(x => x.t === want && !x.virt) || DOCS.find(x => x.t === want) || (LINKS[want] && BY_F.get(LINKS[want])) || null;
}

// 파일 없는 이름의 페이지(태그): 목록에는 없고, 그 이름으로 건 링크를 누르거나 주소로 열 때만 만든다
const GHOSTS = new Map(), GKEY = "\u0001";
function ghostDoc(name) {
  if (!ghostName(name) || !DOCS.length) return null;
  let g = GHOSTS.get(name);
  if (!g) GHOSTS.set(name, g = { t: name, f: "", key: name, virt: 1, ghost: 1, c: [], p: null });
  return g;
}
// 지금 볼트에서 쓰인 파일 없는 이름들, 많이 쓰인 것부터(#·[[ 자동완성)
const usedTags = () => [...buildBacklinks()].filter(([k]) => k[0] === GKEY).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([k]) => k.slice(1));

function chainOf(d) {
  const out = [];
  for (let x = d; x; x = x.p) out.unshift(x);
  return out;
}

const KEY = "vault:last", body = $("#noteBody"), fb = $("#noteFold");
let cur = null;

function syncFold() {
  const tg = [...body.querySelectorAll(".tg")], all = tg.length > 0 && tg.every(h => !h._sec.hidden);
  fb.disabled = !tg.length; fb.setAttribute("aria-pressed", String(all)); fb.textContent = all ? "모두 접기" : "모두 펴기";
  const hf = $("#headFold");
  if (hf) { hf.hidden = !tg.length; hf.textContent = all ? "모두 접기" : "모두 펴기"; hf.setAttribute("aria-pressed", String(all)); }
}

function toggleAllFolds() {
  const tg = [...body.querySelectorAll(".tg")]; if (!tg.length) return;
  const on = !tg.every(h => !h._sec.hidden);
  tg.forEach(h => setSec(h, on));
  if (on) body.querySelectorAll("li.shut").forEach(l => shut(l, false));
  const top1 = [...body.children].filter(el => el.classList.contains("tg") && el.dataset.lv === "1");
  if (top1.length === 1) setSec(top1[0], true);
  syncFold();
}

// ---- 백링크 & 하위 페이지 (#pageFoot) ----
// [[문서]]와 ![[문서]](펼쳐 넣기)를 함께 찾는다. ![[그림.png]]는 문서가 아니니 뺀다(NOIMG: [[ 바로 뒤에서, 앞이 ![[이고 이름이 그림 파일이면 맞지 않는다)
const NOIMG = "(?!(?<=!\\[\\[)[^\\]|#]*\\.(?:png|jpe?g|gif|webp|svg|avif|bmp)\\s*\\\\?(?:[\\]|#]|$))";
const WL_RE = new RegExp("\\[\\[" + NOIMG + "([^\\]|#]+)(?:#([^\\]|]*))?(?:\\|([^\\]]*))?\\]\\]", "gi");

function buildBacklinks() {
  if (BACKLINKS) return BACKLINKS;
  BACKLINKS = new Map();
  for (const src of DOCS) {
    if (src.journal) continue;
    const text = FILES[src.f] || "";
    if (!text || !(text.includes("[[") || text.includes("#"))) continue;
    const lines = text.split("\n"), perTarget = new Map();
    let fence = false;
    lines.forEach((raw, idx) => {
      if (/^\s*(```|~~~)/.test(raw)) fence = !fence;
      // 그 줄이 가리키는 이름들: [[링크]]와 #태그(둘은 같은 것이다). 코드 블록 안의 #은 태그가 아니다
      const keys = [];
      if (raw.includes("[[")) { WL_RE.lastIndex = 0; let m; while ((m = WL_RE.exec(raw))) keys.push(m[1].trim().replace(/\\$/, "").trim()); }
      if (!fence && !/^\s*(```|~~~)/.test(raw)) keys.push(...tagsIn(raw));
      for (const key of keys) {
        let tf = BY_F.has(key) ? key : LINKS[key];
        if (!tf || !BY_F.has(tf)) { if (tf || !ghostName(key)) continue; tf = GKEY + key; }   // 파일 없는 이름도 모은다(태그 페이지)
        if (tf === src.f) continue;
        let arr = perTarget.get(tf);
        if (!arr) perTarget.set(tf, arr = []);
        if (arr.length < 4 && !arr.some(x => x.i === idx)) {
          const BUL = /^(?:[-*+]|\d+[.)])\s+/, cleaned = raw.trim().replace(BUL, "").replace(/^#{1,6}\s+/, "");
          // 불릿이면 그 아래 딸린 줄도 함께 보인다(Logseq의 블록): 더 들여 쓴 줄이 이어지는 데까지, 많아야 12줄
          const kids = [], w = s => s.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length, w0 = w(raw);
          if (BUL.test(raw.trim())) for (let k = idx + 1, unit = 0; k < lines.length && kids.length < 12; k++) {
            const l = lines[k]; if (!l.trim() || w(l) <= w0) break;
            unit = unit || w(l) - w0;
            kids.push({ lv: Math.min(4, Math.max(1, Math.round((w(l) - w0) / unit))), raw: l.trim().replace(BUL, "") });
          }
          arr.push({ i: idx, raw: cleaned, kids });
        }
      }
    });
    for (const [tf, hits] of perTarget) {
      let list = BACKLINKS.get(tf);
      if (!list) BACKLINKS.set(tf, list = []);
      list.push({ src, hits });
    }
  }
  // 문서 먼저(경로순), 저널은 그 뒤에 새 날짜부터
  const isJ = s => !!(s.root && s.root.journal);
  for (const list of BACKLINKS.values()) list.sort((a, b) => isJ(a.src) - isJ(b.src) || (isJ(a.src) ? b.src.f.localeCompare(a.src.f) : a.src.f.localeCompare(b.src.f)));
  return BACKLINKS;
}

function directLinkedFiles(text) {
  const set = new Set();
  if (!text) return set;
  WL_RE.lastIndex = 0;
  let m;
  while ((m = WL_RE.exec(text))) {
    const key = m[1].trim().replace(/\\$/, "").trim();
    const tf = BY_F.has(key) ? key : LINKS[key];
    if (tf) set.add(tf);
  }
  return set;
}

function renderPageFoot(d) {
  const foot = $("#pageFoot");
  let html = "";

  if (d.c && d.c.length && !d.journal) {
    const linked = directLinkedFiles(FILES[d.f] || "");
    const kids = d.c.filter(c => !linked.has(c.f));
    if (kids.length) {
      // 본문의 페이지 줄(find.js의 goMark가 다는 .pg)에 이어 같은 모양으로 보인다(제목·줄 없이): 글에 적었든 아니든 하위 페이지는 한 목록으로 읽힌다
      html += '<ul class="sp-list">' + kids.map(c => {
        const hasWikiLazy = !!(WIKI && WIKI.files && WIKI.files[c.f]);
        const empty = c.virt && !c.c.length && !hasWikiLazy && !(FILES[c.f] || "").trim();
        return `<li><a href="${hrefOf(c)}" class="sp-item${empty ? " nil" : ""}" data-doc-f="${escH(c.f)}">${escH(c.t)}</a></li>`;
      }).join("") + "</ul>";
    }
  }

  const bls = (buildBacklinks().get(d.ghost ? GKEY + d.key : d.f) || []).filter(b => b.src !== d.p || b.hits.some(h => !/^\[\[[^\]]+\]\]$/.test(h.raw.trim())));
  if (d.ghost && !bls.length) html += `<p class="wait">${WALLOK ? "이 이름의 문서는 아직 없어요." : "불러오는 중…"}</p>`;
  if (bls.length) {
    let blOpen = false; try { blOpen = localStorage.getItem("vault:bl") === "1"; } catch (e) {}   // 처음에는 접혀 있고, 펴 둔 것은 기기에 기억한다. 파일 없는 이름의 페이지는 이것이 본문이라 늘 펴 둔다
    html += `<details class="footsec backlinks${d.ghost ? " ghost" : ""}"${blOpen || d.ghost ? " open" : ""}><summary><h3>${CAR}백링크 <span>${bls.length}</span></h3></summary><div class="bl-list">` +
      bls.map(b => {
        const pathLabel = b.src.root && b.src.root.journal ? "저널 › " + b.src.t : chainOf(b.src).map(x => x.t).join(" › ");
        const lines = b.hits.map(h =>
          `<div role="button" tabindex="0" class="bl-hit" data-bl-f="${escH(b.src.f)}" data-bl-i="${h.i}">${inline(h.raw)}${(h.kids || []).map(k => `<div class="bl-kid" style="--lv:${k.lv}">${inline(k.raw)}</div>`).join("")}</div>`   // 줄 안에 링크 단추(.wl)가 들어가므로 단추로 감싸지 않는다
        ).join("");
        return `<div class="bl-card"><a href="${hrefOf(b.src)}" class="bl-src" data-doc-f="${escH(b.src.f)}">${escH(pathLabel)}</a>${lines}</div>`;
      }).join("") + `</div></details>`;
  }

  foot.innerHTML = html;
  foot.hidden = !html;
  goMark(foot); mathRun(foot);
}

$("#pageFoot").addEventListener("click", e => {
  const b = e.target.closest(".wl");
  if (b) { e.preventDefault(); if (linkDoc(b)) goTo(b); return; }
  const hit = e.target.closest("[data-bl-f]");
  if (hit && !e.target.closest("a")) {
    e.preventDefault();
    const d = BY_F.get(hit.dataset.blF);
    if (d) jump({ d, i: +hit.dataset.blI });
  }
});
$("#pageFoot").addEventListener("toggle", e => { if (e.target.matches("details.backlinks:not(.ghost)")) try { localStorage.setItem("vault:bl", e.target.open ? "1" : "0"); } catch (x) {} }, true);
$("#pageFoot").addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("bl-hit")) { e.preventDefault(); e.target.click(); }
});

// ---- 문서 열기 (1파일 = 1페이지) ----
function show(to) {
  const raw = location.hash.slice(1); let want = ""; try { want = decodeURIComponent(raw); } catch (e) {}
  let last = ""; try { last = localStorage.getItem(KEY) || ""; } catch (e) {}
  let d = (to && DOCS.includes(to) ? to : null) || findDoc(want) || ghostDoc(want) || findDoc(last) || DOCS.find(x => !x.virt && !x.journal) || DOCS[0];
  if (!d) return;
  if (want && want[0] === "@") history.replaceState(null, "", hrefOf(d));
  if (d === cur) return;

  if (FILES[d.f] == null && WIKI && WIKI.files && WIKI.files[d.f]) {
    if (!cur) body.innerHTML = '<p class="wait">불러오는 중…</p>';
    wikiGet(d.f).then(ok => {
      let h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
      if (ok) { if (cur !== d && (to === d || findDoc(h) === d || !cur)) show(d); }
      else if (!cur) body.innerHTML = '<p class="wait">불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p>';
      else bStat("문서를 불러오지 못했어요.", true);
    });
    return;
  }

  cur = d;
  document.title = d.t; $("#pnav").hidden = false;   // 빈 화면(boot.js의 showEmpty)에서 첫 페이지를 만들면 아래 단추 줄이 돌아온다
  if (!d.ghost) try { localStorage.setItem(KEY, d.f); } catch (e) {}

  const src = FILES[d.f] || "";
  const hasSingleH1 = /^\s*# \S/.test(src) && (src.match(/^# \S/gm) || []).length === 1;
  const titleBar = hasSingleH1 ? "" : `<div class="phead"><h1 class="ptitle">${escH(d.t)}</h1><button type="button" class="hfold" id="headFold" hidden>모두 펴기</button></div>`;
  body.innerHTML = titleBar + renderMd(src);
  fold(body, EDITABLE(d.f));
  if (hasSingleH1) {
    const top1 = [...body.children].find(el => el.dataset && el.dataset.lv === "1");
    if (top1) {
      if (top1._sec) top1._sec.classList.add("top1");
      const hf = document.createElement("button");
      hf.type = "button"; hf.className = "hfold"; hf.id = "headFold"; hf.hidden = true; hf.textContent = "모두 펴기";
      top1.appendChild(hf);
    }
  }
  goMark(body); embeds(body);
  syncFold();
  renderPageFoot(d);
  tree();
  syncNav();
  scrollTo(0, 0);

  if (!WALLOK) setTimeout(() => wikiAll(), 500);
  if (d.root && d.root.journal && /^\d{4}-\d{2}-\d{2}$/.test(d.t) && !d.virt) jfill(d.t, d);
}

function redraw(d) {
  const target = d || cur;
  // 같은 페이지를 다시 그릴 때는 펴 둔 제목과 보던 자리를 그대로 둔다(저장할 때마다 제목이 다 접혔다)
  const same = target && target === cur, nb = $("#noteBody"), y = scrollY;
  const keyed = () => { const seen = {}; return [...nb.querySelectorAll(".tg")].filter(h => h._sec && !h.closest(".sub")).map(h => { const t = h.textContent; seen[t] = (seen[t] || 0) + 1; return [t + "\u0001" + seen[t], h]; }); };
  const was = same && nb ? new Map(keyed().map(([k, h]) => [k, !h._sec.hidden])) : null;
  cur = null;
  BACKLINKS = null;
  if (target) {
    history.replaceState(null, "", hrefOf(target));
    show(target);
    if (was && cur === target) { keyed().forEach(([k, h]) => { if (was.has(k)) setSec(h, was.get(k)); }); scrollTo(0, y); }
  }
}

function syncNav() {
  const navDocs = DOCS.filter(d => !(d.root && d.root.journal) && (!d.virt || (FILES[d.f] || "").trim() || (d.c && d.c.length)));
  const at = navDocs.indexOf(cur);
  const bp = $('#pnav button[data-d="-1"]'), bn = $('#pnav button[data-d="1"]');
  const prev = at > 0 ? navDocs[at - 1] : null, next = at >= 0 && at + 1 < navDocs.length ? navDocs[at + 1] : null;
  bp.disabled = !prev; bp.dataset.to = prev ? prev.f : ""; bp.title = prev ? prev.t : "이전 페이지";
  bn.disabled = !next; bn.dataset.to = next ? next.f : ""; bn.title = next ? next.t : "다음 페이지";
  const td = kday(), isToday = cur && JOURNAL && cur.f === jfile(td);
  $("#todayBtn").classList.toggle("sw", !!isToday);
  syncEdit();
}

$("#pnav").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "todayBtn") { openJournal(kday()); return; }
  if (b.dataset.d && b.dataset.to) { const d = BY_F.get(b.dataset.to); if (d) location.hash = hrefOf(d); }
});

addEventListener("keydown", e => {
  if (!$("#edit").hidden || !$("#tEd").hidden || !$("#dayV").hidden) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.target.closest("input, textarea")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    const b = $(`#pnav button[data-d="${e.key === "ArrowLeft" ? -1 : 1}"]`);
    if (b && !b.disabled) { e.preventDefault(); more(false); b.click(); }
  }
});

// ---- 달력: 그날 고친 문서와 저널 (#dayV) ----
const CAL_LO = "2000-01", LOG = {};
let CALM = kday().slice(0, 7), CALDAY = "";
function calStep(m, k) { const [y, n] = m.split("-").map(Number), d = new Date(Date.UTC(y, n - 1 + k, 1)); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0"); }
function retree() { const t = $("#side").scrollTop; tree(); $("#side").scrollTop = t; }

const LOGPART = new Set();   // 일부만 받은 달(서버가 partial로 알린다): 기기에 굳히지 않고, 달 이름을 누르면 다시 받는다
// 그 달에 고친 문서(커밋 기록). 지난 달은 기기에 둔 것을 쓰고, 이번 달은 열 때마다 받되 1분이 지나거나 글을 저장하면 뒤에서 다시 받는다
const LOGAT = {};
let LOGAGAIN = false;
function logTouch() { const m = kday().slice(0, 7); if (LOGAT[m] === -1) { LOGAGAIN = true; return; } LOGAT[m] = 0; calLoad(m); }
function calLoad(m, again) {
  const now = kday().slice(0, 7), key = "mdv:log:" + m;
  if (m === now && !LOG[m] && !again) try { const c = JSON.parse(localStorage.getItem(key)); if (c) LOG[m] = c; } catch (e) {}   // 이번 달은 지난번에 받은 것을 먼저 보이고 뒤에서 새로 받는다
  const have = LOG[m] && typeof LOG[m] === "object";
  const stale = m === now && have && Date.now() - (LOGAT[m] || 0) > 60e3;
  if (LOG[m] === "wait" || LOGAT[m] === -1 || (LOG[m] && !again && !stale)) return;
  if (m > now) { LOG[m] = {}; return; }   // 앞날에는 기록이 없다(저널만 본다)
  if (again) try { localStorage.removeItem(key); } catch (e) {}
  else if (m < now) try { const c = JSON.parse(localStorage.getItem(key)); if (c) { LOG[m] = c; return; } } catch (e) {}
  if (!have) LOG[m] = "wait";   // 다시 받는 동안에는 받아 둔 것을 그대로 보인다
  LOGAT[m] = -1;
  apiLog(m).then(j => {
    LOG[m] = j.days || {};
    j.partial ? LOGPART.add(m) : LOGPART.delete(m);
    if (!j.partial) try { localStorage.setItem(key, JSON.stringify(LOG[m])); } catch (e) {}
  }, () => {   // 못 받았으면(인터넷이 없을 때) 지난번에 받아 둔 것을 보이고 다시 받기 단추를 띄운다
    if (have) return;
    try { const c = JSON.parse(localStorage.getItem(key)); if (c) { LOG[m] = c; LOGPART.add(m); return; } } catch (e) {}
    LOG[m] = "err";
  }).then(() => {
    LOGAT[m] = Date.now();
    if (LOGAGAIN && m === now) { LOGAGAIN = false; logTouch(); }
    const cw = $("#tree li.calw"); if (cw && cur) cw.innerHTML = cal() + recent();   // 달력 칸만 다시 그린다: 목록을 통째로 갈면 그때 누르거나 끌던 줄이 사라져 그 누름이 먹히지 않는다
    if (!$("#dayV").hidden && CALDAY.startsWith(m)) dayOpen(true);
    if (JOURNAL && cur && cur.root && cur.root.journal && /^\d{4}-\d{2}-\d{2}$/.test(cur.t) && cur.t.startsWith(m)) {
      if (cur.virt && !(FILES[cur.f] || "").trim()) {
        const ls = jlinks(cur.t).map(x => x.line + "\n").join("");
        if (ls) { FILES[cur.f] = ls; redraw(cur); }
      } else if (!cur.virt) jfill(cur.t, cur);
    }
  });
}
// 최근에 고친 문서: 이번 달(모자라면 지난달) 기록에서 새 것부터
function recentDocs(max) {
  const now = kday().slice(0, 7), out = [], seen = new Set();
  for (const m of [now, calStep(now, -1)]) {
    const days = LOG[m]; if (!days || typeof days !== "object") { if (m === now || out.length < max) calLoad(m); if (m === now) return LOG[m] === "err" ? [] : null; break; }
    for (const day of Object.keys(days).sort().reverse()) for (const F of days[day].files) {
      const d = BY_F.get(F.f.replace(/\.md$/, "")); if (!d || seen.has(d)) continue;
      seen.add(d); out.push({ d, day }); if (out.length >= max) return out;
    }
  }
  return out;
}

const calKey = x => plain(x).replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").replace(/^[QA]:\s*/, "").replace(/\s+/g, "").slice(0, 200);
function calItems(D) {
  const idx = new Map(), groups = new Map();
  const ix = d => {
    let r = idx.get(d); if (r) return r;
    const at = new Map(), path = [];
    const where = (FILES[d.f] || "").split(/\r?\n/).map((raw, i) => {
      const m = raw.match(/^(#{1,6})\s+(.*?)\s*#*$/);
      if (m) { path.length = m[1].length - 1; path[m[1].length - 1] = plain(m[2]); }
      else { const k = calKey(raw); if (k && !at.has(k)) at.set(k, i); }
      return path.slice(0, 3).filter(x => x && x !== d.t).slice(0, 2).join(" › ");
    });
    idx.set(d, r = { at, where }); return r;
  };
  for (const F of D.files) {
    const rel = F.f.replace(/\.md$/, ""), own = BY_F.get(rel), name = rel.split("/").pop();
    let last = null;
    for (const a of F.add) {
      if (/^#{1,6}\s/.test(a)) continue;
      const k = calKey(a); let d = own, i = k && own && FILES[own.f] != null ? ix(own).at.get(k) : null;
      if (i == null && k) {
        if (last && (i = ix(last).at.get(k)) != null) d = last;
        else if (k.length >= 8) for (const x of DOCS) { if (x.virt || FILES[x.f] == null || x === own || x === last) continue; const j = ix(x).at.get(k); if (j != null) { d = last = x; i = j; break; } }
      }
      const gone = i == null, key = gone ? "\0" + F.f : d.f + "\0" + ix(d).where[i]; let g = groups.get(key);
      if (gone) d = own;
      if (!g) groups.set(key, g = { d, t: d ? d.t : name, p: gone ? "" : ix(d).where[i], i: gone ? -1 : i, n: 0, gone });
      g.n++; if (!gone && i < g.i) g.i = i;
    }
  }
  return [...groups.values()];
}

const jfile = day => JOURNAL + "/" + day, jdoc = day => BY_F.get(jfile(day));
let JBUSY = false;
function jlinks(day) {
  const days = LOG[day.slice(0, 7)];
  // 저널에는 이 앱에서 고친 문서만 단다(다른 곳에서 한꺼번에 고친 커밋이 저널을 채우지 않게)
  const hits = days && typeof days === "object" && days[day] ? calItems({ files: days[day].files.filter(F => F.app) }).filter(r => r.d && !r.gone && !(r.d.root && r.d.root.journal)) : [];
  return hits.map(r => {
    const h = r.p ? r.p.split(" › ").pop() : "", target = slugOf(r.d);
    const key = "[[" + target + (h ? "#" + h + "|" : target !== r.t ? "|" : "");
    const label = h ? r.t + " › " + h : target !== r.t ? r.t : "";
    return { key, f: r.d.f, h, line: "- " + key + label + "]]" };
  });
}

const ED_IDLE = () => typeof ED === "undefined" || !ED;
// 저널에 그 장의 링크가 이미 있는지: 글자가 아니라 가리키는 문서·제목으로 견준다([[순환기#심근염]]과 [[KMLE 필기/내과/순환기#심근염]]은 같은 것)
function jhas(text, x) {
  const want = nk(x.h || "");
  for (const m of text.matchAll(/(?<!!)\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]/g)) {
    const d = findDoc(m[1].trim().replace(/\\$/, "").trim());
    if (d && d.f === x.f && nk(m[2] || "") === want) return true;
  }
  return false;
}
async function jfill(day, d) {
  if (JBUSY || !ED_IDLE()) return;
  const has = jhas;
  const now = FILES[d.f] || ""; if (!jlinks(day).some(x => !has(now, x))) return;
  JBUSY = true;
  try {
    await tqIdle();
    const g = await getFile(d.f + ".md"); if (!(g.r && g.r.ok && typeof g.j.text === "string") || !g.j.sha) return;
    const L = g.j.text.replace(/\r\n/g, "\n").split("\n"), add = jlinks(day).filter(x => !has(g.j.text, x)).map(x => x.line);
    if (!add.length) return;
    let at = 0; while (at < L.length && /^- \[\[[^\]]*\]\]\s*$/.test(L[at])) at++;
    L.splice(at, 0, ...add); const text = L.join("\n");
    if (!ED_IDLE()) return;
    const { r } = await putFile(d.f + ".md", text, g.j.sha); if (!r || !r.ok) return;
    FILES[d.f] = clean(text); keepSaved(d.f, text); BACKLINKS = null; if (typeof INDEX !== "undefined") INDEX = null;
    if (cur === d) redraw(d);
  } finally { JBUSY = false; }
}

function openJournal(day) {
  calLoad(day.slice(0, 7));
  const f = jfile(day);
  let d = jdoc(day);
  if (!d) {
    d = registerDoc(f, 1);
    FILES[f] = jlinks(day).map(x => x.line + "\n").join("");
  }
  if (!WIDE.matches) side(false);
  if (cur !== d) location.hash = hrefOf(d); else retree();
}

let CITEMS = [];
const DV = $("#dayV");
function cday() {
  const day = CALDAY; if (!day) return "";
  const [y, m, dd] = day.split("-").map(Number), w = "일월화수목금토"[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  const days = LOG[day.slice(0, 7)], pk = null, jd = jdoc(day);
  let h = `<div class="cday"><div class="cdh"><b>${m}월 ${dd}일 ${w}</b>${JOURNAL && !(READONLY && !(jd && !jd.virt)) ? `<button type="button" data-jday="${day}">${jd && !jd.virt ? "저널 열기" : "저널 쓰기"}</button>` : ""}<button type="button" class="ic" data-dayx title="닫기" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  if (pk) h += `<small>PK · ${escH(pk.d.t)}</small>` + pk.rows.map(r => `<a class="cr" href="${hrefOf(pk.d)}"><i>${escH(r.l)}</i><span>${r.v.map(escH).join("<br>")}</span></a>`).join("");
  CITEMS = days && typeof days === "object" && days[day] ? calItems(days[day]) : [];
  if (CITEMS.length) h += "<small>고친 문서</small>" + CITEMS.map((r, k) => `<a class="cr" href="#" data-ci="${k}"><span>${escH(r.gone ? r.t + " (그 뒤 고친 줄)" : [r.t, r.p].filter(Boolean).join(" › "))}</span><em>+${r.n}</em></a>`).join("");
  else if (days === "wait") h += "<small>불러오는 중…</small>";
  else if (days === "err") h += "<small>기록을 받지 못했어요</small>";
  else if (!(jd && !jd.virt)) h += "<small>이 날은 기록이 없어요</small>";
  return h + "</div>";
}
function dayOpen(on) {
  if (!on) { DV.hidden = true; return; }
  DV.innerHTML = cday(); DV.hidden = false;
  const b = DV.querySelector("[data-jday], [data-dayx]"); if (b) b.focus({ preventScroll: true });
}
DV.addEventListener("click", e => {
  if (e.target === DV || e.target.closest("[data-dayx]")) { dayOpen(false); return; }
  const jd = e.target.closest("[data-jday]"); if (jd) { dayOpen(false); openJournal(jd.dataset.jday); return; }
  const ci = e.target.closest("[data-ci]");
  if (ci) { e.preventDefault(); dayOpen(false); const r = CITEMS[+ci.dataset.ci]; if (r && r.d) { if (r.i < 0) location.hash = hrefOf(r.d); else jump({ d: r.d, i: r.i }); } return; }
  if (e.target.closest("a")) dayOpen(false);
});
addEventListener("keydown", e => { if (e.key === "Escape" && !DV.hidden) { e.preventDefault(); dayOpen(false); } }, true);

function cal() {
  const hi = calStep(kday().slice(0, 7), 6); if (CALM < CAL_LO) CALM = CAL_LO; if (CALM > hi) CALM = hi;   // 앞으로 여섯 달까지: 미리 적어 둔 PK 시간표·저널을 날짜로 연다
  calLoad(CALM);
  const days = LOG[CALM], ok = days && typeof days === "object", [y, m] = CALM.split("-").map(Number), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), len = new Date(Date.UTC(y, m, 0)).getUTCDate(), td = kday();
  let g = "일월화수목금토".split("").map(w => `<i>${w}</i>`).join("") + '<span style="visibility:hidden"></span>'.repeat(first), n = 0;
  for (let k = 1; k <= len; k++) {
    const day = CALM + "-" + String(k).padStart(2, "0");
    const jd = jdoc(day), jn = !!(jd && !jd.virt), on = !!(ok && days[day]), pk = false;
    if (on) n++;
    const c = [day === td && "td", cur && cur.f === jfile(day) && "cur", jn && "jn", pk && "pk", !on && "nolog"].filter(Boolean).join(" ");
    g += `<a href="#${enc(day)}" class="${c}" data-day="${day}"><b>${k}</b></a>`;
  }
  const bad = days === "err" || LOGPART.has(CALM), now = td.slice(0, 7);   // 못 받았거나 일부만 받은 달에만 다시 받기 단추가 뜬다
  const CH = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<div class="${days === "wait" ? "cal wait" : "cal"}"><div class="ch"><b>${y}년 ${m}월</b>` +
    (bad ? `<button type="button" class="re" data-calre title="다시 받기" aria-label="기록 다시 받기">${CH("M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5")}</button>` : "") +
    (JOURNAL || CALM !== now ? `<button type="button" class="${JOURNAL && cur && cur.f === jfile(td) ? "now on" : "now"}" data-today="${td}">오늘</button>` : "") +
    `<button type="button" data-cal="-1" aria-label="이전 달"${CALM <= CAL_LO ? " disabled" : ""}>${CH("m14.5 6-6 6 6 6")}</button>` +
    `<button type="button" data-cal="1" aria-label="다음 달"${CALM >= hi ? " disabled" : ""}>${CH("m9.5 6 6 6-6 6")}</button></div><div class="cg">${g}</div></div>`;
}

// ---- 최근에 고친 문서(달력 아래, 접고 펴는 한 묶음) ----
let RECOPEN = true; try { RECOPEN = localStorage.getItem("vault:recent") !== "0"; } catch (e) {}
function recent() {
  const R = RECOPEN ? recentDocs(8) : [];
  const md = day => +day.slice(5, 7) + "/" + +day.slice(8);
  return `<div class="${RECOPEN ? "rec open" : "rec"}"><button type="button" class="row" data-rec aria-expanded="${RECOPEN}"><i class="tw">${CAR}</i><span>최근 고친 문서</span></button>` +
    (!RECOPEN ? "" : R === null ? "<small>불러오는 중…</small>" : !R.length ? "<small>아직 없어요</small>" :
      "<ul>" + R.map(r => `<li><a class="row" href="${hrefOf(r.d)}" data-recf="${escH(r.d.f)}">${PAD}<span>${escH(r.d.t)}</span><em>${md(r.day)}</em></a></li>`).join("") + "</ul>") + "</div>";
}

// ---- 노션식 폴더·파일 사이드바 트리 ----
let OPEN = new Set(); try { OPEN = new Set(JSON.parse(localStorage.getItem("vault:tree") || "[]")); } catch (e) {}
const CAR = '<svg class="car" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>', PAD = '<i class="pad"></i>';
const SRCH_IC = '<svg class="tic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/></svg>';
let REV = new Set(), LOC = null;
const saveOpen = () => { try { localStorage.setItem("vault:tree", JSON.stringify([...OPEN])); } catch (e) {} };

// ---- 지금 페이지의 개요: 그 페이지의 제목을 두 단계까지 목록의 제 줄 아래에 편다(파일은 한 장 그대로, 옮겨 다니기만 쉽게) ----
let OLOPEN = new Set();
function olTops(d) {
  const src = FILES[d.f] || "", c = OLC.get(d.f);
  if (c && c.src === src) return c.tops;
  const tops = olRead(src); OLC.set(d.f, { src, tops });
  return tops;
}
function olRead(src) {
  const H = []; let fence = false;
  src.split("\n").forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; if (H.length) H[H.length - 1].has = true; return; }   // 코드 블록 안의 '# …'은 제목이 아니다
    const m = !fence && raw.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (m) H.push({ i, lv: m[1].length, t: plain(m[2]).trim(), has: false });
    else if (raw.trim() && H.length) H[H.length - 1].has = true;
  });
  const hs = H.length && H[0].lv === 1 && H.filter(h => h.lv === 1).length === 1 ? H.slice(1) : H;   // 문서 제목뿐인 '# 제목' 하나는 뺀다
  if (!hs.length) return [];
  const top = Math.min(...hs.map(h => h.lv)), tops = [];
  for (const h of hs) {
    if (h.lv === top) tops.push({ ...h, sub: [] });
    else if (tops.length) tops[tops.length - 1].sub.push(h);
  }
  for (const t of tops) {   // 둘째 단계 = 그 제목 아래에서 가장 얕은 단계. 더 깊은 제목은 글이 있는지만 위로 올린다
    const lv = Math.min(...t.sub.map(h => h.lv)); t.kids = [];
    for (const h of t.sub) { if (h.lv === lv) t.kids.push({ ...h }); else if (h.has && t.kids.length) t.kids[t.kids.length - 1].has = true; }
    if (t.sub.some(h => h.has)) t.has = true;
  }
  return tops.length < 2 && !tops.some(t => t.kids.length) ? [] : tops;
}
function outline(d) {
  const tops = olTops(d); if (!tops.length) return "";
  const f = escH(d.f), key = h => d.f + "\n" + h.i;
  const row = (h, kids) => `<li class="olh${kids && OLOPEN.has(key(h)) ? " open" : ""}"><a href="#" class="row olr${h.has ? "" : " nil"}" data-ol="${h.i}" data-olf="${f}">${kids ? `<i class="tw" data-olfold="${h.i}">${CAR}</i>` : PAD}<span>${escH(h.t)}</span></a>${kids ? "<ul>" + h.kids.map(k => row(k, false)).join("") + "</ul>" : ""}</li>`;
  return '<ul class="ol">' + tops.map(t => row(t, t.kids.length > 0)).join("") + "</ul>";
}

function tree() {
  if (!cur) return;
  const cls = (...c) => c.filter(Boolean).join(" "), op = k => OPEN.has(k) || REV.has(k);
  if (LOC !== cur.f) {
    LOC = cur.f; REV = new Set();
    for (let x = cur; x; x = x.p) REV.add(x.f);   // 지금 페이지도 펴 둔다(제 개요·하위 페이지). 손으로 접으면 다른 페이지로 갈 때까지 접혀 있다
  }
  const td = kday(), isToday = cur.f === jfile(td);
  const topRows =
    `<li class="g"><button type="button" class="row srch" data-find>${SRCH_IC}<span>검색</span></button></li>` +
    `<li class="calw">${cal()}${recent()}</li>` +
    (READONLY ? "" : `<li class="g"><button type="button" class="row srch" data-newtop><svg class="tic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>새 페이지</span></button></li>`);

  const renderNode = (d, topCls) => {
    const ks = d.c || [], me = d === cur, onAnc = !me && REV.has(d.f);
    // 개요는 하위 페이지와 같은 꺾쇠로 펴고 접는다. 하위 페이지가 있는 페이지(대문)는 보고 있을 때만 개요를 얹는다 — 대문의 제목은 제 하위 목록과 겹친다
    const ol = (me || !ks.length) && olTops(d).length > 0, isOpen = (ks.length > 0 || ol) && op(d.f);
    const hasWikiLazy = !!(WIKI && WIKI.files && WIKI.files[d.f]);
    const empty = d.virt && !ks.length && !hasWikiLazy && !(FILES[d.f] || "").trim();
    return `<li class="${cls(topCls, isOpen && "open")}"><a href="${hrefOf(d)}" class="${cls("row", me && "cur", onAnc && "on", empty && "nil")}" data-doc-f="${escH(d.f)}">${ks.length || ol ? `<i class="tw" data-fold="${escH(d.f)}">${CAR}</i>` : PAD}<span>${escH(d.t)}</span>${EDITABLE(d.f) && !d.journal ? `<i class="rm" data-rowadd title="하위 페이지 추가">+</i><i class="rm" data-rowmenu title="더 보기">⋯</i>` : ""}</a>${isOpen && ol ? outline(d) : ""}${isOpen && ks.length ? "<ul>" + ks.map(c => renderNode(c, "")).join("") + "</ul>" : ""}</li>`;
  };

  $("#tree").innerHTML = "<ul>" + topRows + DATA.filter(r => !r.journal).map(r => renderNode(r, "g")).join("") + "</ul>";

  const chain = cur.root && cur.root.journal && cur.p ? [{ t: "저널", f: "" }, cur] : chainOf(cur);
  crumb(chain);
  document.documentElement.style.scrollPaddingTop = $(".bar").offsetHeight + 8 + "px";
  const c = $("#tree .row.cur"), sd = $("#side");
  if (c && c.offsetParent && (c.offsetTop < sd.scrollTop + 40 || c.offsetTop > sd.scrollTop + sd.clientHeight - 80)) sd.scrollTop = c.offsetTop - sd.clientHeight / 3;
}

let CRUMB = [];
function crumb(chain) {
  const c = $("#crumb"); CRUMB = chain || CRUMB;
  for (let k = 0; k < CRUMB.length; k++) {
    c.innerHTML = (k ? "…<i>›</i>" : "") + CRUMB.slice(k).map((n, i, a) =>
      i === a.length - 1 ? `<b>${escH(n.t)}</b>` : n.f && BY_F.has(n.f) ? `<a href="${hrefOf(BY_F.get(n.f))}" data-doc-f="${escH(n.f)}">${escH(n.t)}</a>` : escH(n.t)
    ).join("<i>›</i>");
    if (c.scrollWidth <= c.clientWidth + 1) break;
  }
}
addEventListener("resize", () => crumb());
if (document.fonts) document.fonts.ready.then(() => crumb());

const WIDE = matchMedia("(min-width: 1024px)");
let PIN = true; try { PIN = localStorage.getItem("tree:pin") !== "0"; } catch (e) {}
document.body.classList.toggle("pin", PIN);

function side(on) {
  $("#side").classList.toggle("open", on); $("#scrim").hidden = !on; $("#sideBtn").setAttribute("aria-expanded", String(on));
  if (on) tree();
}
$("#sideBtn").onclick = () => {
  if (WIDE.matches) { PIN = !PIN; document.body.classList.toggle("pin", PIN); try { localStorage.setItem("tree:pin", PIN ? "1" : "0"); } catch (e) {} }
  else side(!$("#side").classList.contains("open"));
};
$("#crumb").addEventListener("click", e => {
  if (e.target.closest("a")) return;
  if (!WIDE.matches) side(true); else if (!PIN) $("#sideBtn").click();
});
$("#scrim").onclick = () => side(false);
WIDE.addEventListener("change", () => side(false));

$("#tree").addEventListener("click", e => {
  if (e.target.closest("[data-find]")) { if (!WIDE.matches) side(false); findOpen(true); return; }
  if (e.target.closest("[data-newtop]")) { if (!WIDE.matches) side(false); newPage(null); return; }
  const td = e.target.closest("[data-today]");
  if (td) { e.preventDefault(); CALM = kday().slice(0, 7); retree(); if (JOURNAL) openJournal(td.dataset.today); return; }   // '오늘' = 이번 달로 돌아와 오늘 저널을 연다
  if (e.target.closest("[data-calre]")) { calLoad(CALM, true); retree(); return; }
  if (e.target.closest("[data-rec]")) { RECOPEN = !RECOPEN; try { localStorage.setItem("vault:recent", RECOPEN ? "1" : "0"); } catch (e) {} retree(); return; }
  if (e.target.closest("a[data-recf]")) { if (!WIDE.matches) side(false); return; }
  const k = e.target.closest("[data-cal]");
  if (k) { CALM = calStep(CALM, +k.dataset.cal); retree(); return; }
  const dy = e.target.closest("[data-day]");
  if (dy) { e.preventDefault(); CALDAY = dy.dataset.day; calLoad(CALDAY.slice(0, 7)); retree(); if (!WIDE.matches) side(false); dayOpen(true); return; }
  const f = e.target.closest("[data-fold]");
  if (f) {
    e.preventDefault(); e.stopPropagation();
    const key = f.dataset.fold, on = !(OPEN.has(key) || REV.has(key));
    on ? OPEN.add(key) : (OPEN.delete(key), REV.delete(key));
    saveOpen(); retree();
    return;
  }
  const of = e.target.closest("[data-olfold]");
  if (of) { e.preventDefault(); const i = of.closest("a").dataset.olf + "\n" + of.dataset.olfold; OLOPEN.has(i) ? OLOPEN.delete(i) : OLOPEN.add(i); retree(); return; }
  const ol = e.target.closest("a[data-ol]");
  if (ol) {   // 개요의 제목: 꺾쇠 = 아래 제목 펴고 접기, 이름 = 본문에서 그 제목을 펴고 그리로
    e.preventDefault(); const i = +ol.dataset.ol, d = BY_F.get(ol.dataset.olf) || cur;
    if (ol.querySelector("[data-olfold]")) OLOPEN.add(d.f + "\n" + i);
    if (!WIDE.matches) side(false); else retree();
    jump({ d, i });   // 다른 페이지의 개요면 그 페이지를 열고 그 제목으로
    return;
  }
  const a = e.target.closest("a[data-doc-f]");
  if (!a) return;
  const d = BY_F.get(a.dataset.docF);
  if (d && d === cur) e.preventDefault();
  if (!WIDE.matches) side(false);
});

function more(on) {
  if (on) $("#morePop").style.setProperty("--poptop", $(".bar").getBoundingClientRect().bottom + 6 + "px");
  $("#morePop").hidden = !on; $("#moreBtn").setAttribute("aria-expanded", String(on));
}
document.addEventListener("click", e => {
  more(e.target.closest("#moreBtn") ? $("#morePop").hidden : false);
  if (e.target.closest("#findBtn")) findOpen($("#find").hidden); else if (!e.target.closest("#find, [data-find]")) findOpen(false);   // 목록의 '검색' 줄은 #tree 쪽에서 연다(여기서 또 뒤집으면 바로 닫힌다)
});
addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
    if ($("#edit").hidden && $("#tEd").hidden) { e.preventDefault(); findOpen($("#find").hidden); return; }
  }
  if (e.key === "Escape") {
    if (e.isComposing || e.keyCode === 229) return;   // 한글 조합을 취소하는 Esc로 창을 닫지 않는다
    if (!$("#tEd").hidden) { e.preventDefault(); tClose(undefined); return; }
    if (!$("#edit").hidden) { e.preventDefault(); edClose(); return; }
    side(false); more(false); findOpen(false);
  }
});
