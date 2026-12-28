// 목록에서 페이지 옮기기·이름 바꾸기·지우기 (/api/tree). 나무에 반영하는 applyOp()은 nav.js에 있다
// 한 번의 동작 = 커밋 하나: 옮긴 파일들 + 그 페이지로 가던 링크를 고친 글. 
const movable = d => !!(d && EDITABLE(d.f) && !d.journal && !(d.root && d.root.journal));
const BADNAME = /[\\/#|^\[\]:*?"<>]/;

// 옮긴 뒤(map: 옛 경로 → 새 경로)·지운 뒤(removed)에 링크의 글자가 어떻게 바뀌어야 하는지. 바뀔 것이 없으면 null
function linkFixer(map, removed) {
  const cnt = new Map();   // 그 뒤의 이름별 진짜 문서 수: 겹치게 되는 이름은 경로로 건다
  for (const x of DOCS) { if (x.virt || removed.has(x.f)) continue; const t = (map.get(x.f) || x.f).split("/").pop(); cnt.set(t, (cnt.get(t) || 0) + 1); }
  const fix = key => {
    const tf = BY_F.has(key) ? key : LINKS[key], d = tf && BY_F.get(tf);
    if (!d || removed.has(tf)) return null;
    const nf = map.get(tf) || tf, nt = nf.split("/").pop();
    const nk = (key === tf && key.includes("/")) || (!d.virt && cnt.get(nt) > 1) ? nf : nt;
    return nk === key ? null : nk;
  };
  return text => text.replace(LKEY, (m, k) => {
    const bs = /\\\s*$/.test(k) ? "\\" : "", nk = fix(k.trim().replace(/\\$/, "").trim());
    return nk ? "[[" + nk + bs : m;
  });
}
const LKEY = new RegExp("\\[\\[" + NOIMG + "([^\\]|#]+)", "gi");   // 이름을 바꾸거나 옮기면 ![[문서]](펼쳐 넣기)의 이름도 고친다. ![[그림.png]]는 건드리지 않는다

// ---- 화면 먼저, 저장은 뒤에서: 동작은 그 자리에서 목록에 반영하고, 커밋은 줄을 세워 하나씩 보낸다.
// GitHub가 저장을 거절하면(그 사이 바뀜·권한) 아직 저장되지 않은 동작을 모두 버리고 새로 고쳐 저장된 데까지로 돌아간다.
// 연결이 끊긴 것(대답이 오지 않음: 동작이 { net: true }를 낸다)은 거절이 아니다: 줄을 그대로 두고 기다렸다가, 이어지면 그 동작부터 차례로 다시 보낸다
const TQ = []; let TQRUN = false, TQDEAD = false, TQNET = false, TID = 0;   // TQNET = 연결을 기다리는 중, TID = 동작마다 붙이는 번호(gh.js의 apiTree가 다시 보낸 것을 알아본다)
const tqSay = () => bStat(TQNET ? "연결이 끊겼어요. 이어지면 저장할게요" + (TQ.length > 1 ? " · " + TQ.length + "개" : "") : "저장 중…" + (TQ.length > 1 ? " " + TQ.length : ""), false, true);
const tqOwn = () => /^(저장 중|연결이 끊겼어요)/.test($("#bStat").textContent);   // 알림에 떠 있는 것이 이 줄의 것인가
// ms만큼 쉰다. 그 전에 연결이 돌아오거나(online) 탭으로 돌아오면 바로 깬다
const tqNap = ms => new Promise(res => {
  const up = () => { clearTimeout(t); removeEventListener("online", up); document.removeEventListener("visibilitychange", vis); res(); }, vis = () => { if (!document.hidden) up(); };
  const t = setTimeout(up, ms); addEventListener("online", up); document.addEventListener("visibilitychange", vis);
});
const isNet = j => !!(j && j.net);
// 뒤에서 보내는 저장이 다 끝날 때까지 기다린다: GitHub의 원문을 읽어 고치는 곳(편집 창·체크박스·표·저널)은 그 뒤에 읽어야 옛 글·옛 경로를 잡지 않는다
const tqIdle = () => new Promise(res => { if (typeof tcEnd === "function") tcEnd(); (function w() { TQ.length || TQRUN ? setTimeout(w, 120) : res(); })(); });
function tqPush(job) { TQ.push(job); tqSay(); if (!TQRUN) tqRun(); }
async function tqRun() {
  TQRUN = true;
  let nap = 2000, waited = false;
  while (TQ.length && !TQDEAD) {
    const job = TQ[0]; let res = null;
    try { res = await job.run(); if (res && res.conflict) res = await job.run(); } catch (e) { res = { error: "" }; }   // 그 사이 저장소가 바뀌었으면 한 번 더
    if (res && res.net) {   // 연결이 끊겼다: 2초부터 30초까지 사이를 늘려 가며 같은 동작을 다시 보낸다
      TQNET = waited = true; tqSay();
      await tqNap(nap); nap = Math.min(nap * 2, 30000);
      continue;
    }
    TQNET = false; nap = 2000;
    if (!res || res.error != null) {
      TQDEAD = true; TQ.length = 0;
      try { for (const k in job.ui) job.ui[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, job.ui[k]); } catch (e) {}
      bStat((res && res.error || "저장하지 못했어요.") + " 저장되지 않은 변경을 되돌립니다.", true, true);
      setTimeout(reloadFresh, 2600);
      return;
    }
    TQ.shift();
    if (TQ.length) tqSay(); else if (res.quiet) { if (tqOwn()) waited ? bStat("연결이 이어져 저장했어요") : $("#bStat").hidden = true; } else if (res.commit) undoBtn(job.done + (res.n ? " · 링크 " + res.n + "곳 고침" : ""), res.commit, res.snap, cur && cur.f); else bStat(job.done, false);
  }
  TQRUN = false;
}
addEventListener("beforeunload", e => { if (TQ.length && !TQDEAD) { e.preventDefault(); e.returnValue = ""; } });
const treePost = async body => { let r = null, j = {}; try { r = await apiFetch("/api/tree", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }); j = await r.json(); } catch (e) {} return !r ? { error: "연결을 확인해 주세요." } : r.ok ? j : { error: (j && j.error) || "하지 못했어요.", conflict: r.status === 409 && j && j.conflict, net: isNet(j) }; };
const uiSnap = () => { const o = {}; for (const k of ["vault:tree", KEY]) o[k] = localStorage.getItem(k); return o; };
const lsSnap = () => { const o = {}; for (const k of ["mdv:saved", "mdv:ops"]) o[k] = localStorage.getItem(k); return o; };

async function treeOp(op, doing, done) {
  if (!$("#edit").hidden) { bStat("편집 창을 먼저 닫아 주세요.", true); return; }
  if (!WALLOK) bStat("준비 중…", false, true);
  if (!(await wikiAll())) { bStat("문서를 다 불러오지 못했어요. 다시 해 주세요.", true); return; }   // 모든 글을 받아야 이 페이지로 가는 링크를 다 찾는다(처음 한 번). wikiAll은 실패해도 던지지 않고 false를 준다
  const d = BY_F.get(op.from);
  if (!d || TQDEAD || (op.k === "mv" && BY_F.has(op.to))) return;
  const sub = subtree(d), map = new Map(), removed = new Set();
  for (const n of sub) op.k === "rm" ? removed.add(n.f) : map.set(n.f, op.to + n.f.slice(op.from.length));
  const rew = linkFixer(map, removed);
  // 링크를 고칠 문서와, 그 글에 나오는 링크마다 바꿀 글자를 지금(옮기기 전의 나무로) 정해 둔다. 저장은 나중이라 그때는 나무가 더 바뀌어 있을 수 있다
  const srcs = DOCS.filter(x => !x.virt && EDITABLE(x.f) && !removed.has(x.f) && FILES[x.f] && FILES[x.f].includes("[[") && rew(FILES[x.f]) !== FILES[x.f]).map(x => x.f);
  const tab = new Map();
  for (const f of srcs) for (const m of FILES[f].matchAll(LKEY)) if (!tab.has(m[0])) tab.set(m[0], rew(m[0]));
  // 지운 페이지를 가리키던 '링크 하나뿐인 줄'은 윗 페이지에서 줄째 뺀다(순서 바꾸기가 적어 둔 줄이 끊어진 링크로 남지 않게). 글 속의 링크는 그대로 둔다
  const dead = new Set(), par = op.k === "rm" && d.p && !d.p.virt && EDITABLE(d.p.f) && FILES[d.p.f] ? d.p.f : null;
  if (par) {
    for (const l of FILES[par].split("\n")) { const m = /^\s*(?:[-*+]\s+)?\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l); if (!m) continue; const k = m[1].trim(), tf = BY_F.has(k) ? k : LINKS[k]; if (tf && removed.has(tf)) dead.add(l.trim()); }
    if (dead.size && !srcs.includes(par)) srcs.push(par);
  }
  const fixText = (t, f) => { t = t.replace(LKEY, m => tab.get(m) || m); return f === par && dead.size ? t.split("\n").filter(l => !dead.has(l.trim())).join("\n") : t; };
  for (const f of srcs) FILES[f] = fixText(FILES[f], f);
  const ui = uiSnap(), hitCur = cur && sub.includes(cur);
  // 맨 위 페이지의 이름을 바꾸면 순서 파일(.mdvault.json)에 적힌 이름도 같은 커밋에서 바꾼다(그러지 않으면 맨 끝으로 밀린다)
  const top = n => n.split("/").length === (ROOT ? ROOT.split("/").length : 0) + 1;
  const oname = op.k === "mv" && top(op.from) && top(op.to) && ORDER && ORDER.includes(d.t) ? [d.t, op.to.split("/").pop()] : null;

  applyOp(op);
  if (oname) { ordApply(ORDER.map(n => n === oname[0] ? oname[1] : n)); indexTree(); }
  for (const k of [...OPEN]) { if (removed.has(k)) OPEN.delete(k); else if (map.has(k)) { OPEN.delete(k); OPEN.add(map.get(k)); } }
  saveOpen(); INDEX = null; BACKLINKS = null;
  if (hitCur && op.k === "rm") {   // 보던 페이지를 지웠다: 윗 페이지로 간다. 맨 위 페이지였으면 첫 페이지로, 남은 페이지가 없으면 빈 화면으로
    let p = d.p; while (p && p.virt && p.p) p = p.p;
    cur = null; history.replaceState(null, "", p ? hrefOf(p) : location.pathname + location.search); show(p);
    if (!cur) showEmpty();
  }
  else if (cur) { history.replaceState(null, "", hrefOf(cur)); try { localStorage.setItem(KEY, slugOf(cur)); } catch (e) {} redraw(cur); retree(); }
  else retree();

  const id = ++TID; let sent = null;   // sent = 보냈지만 대답을 못 받은 요청에 실었던 글들
  tqPush({ done, ui, run: async () => {
    let writes = [], j = null;
    if (sent) {   // 다시 보내기 전에, 앞서 보낸 것이 닿았는지부터 묻는다(닿았으면 원문이 이미 옮겨져 있어 처음부터 다시 할 수 없다)
      j = await treePost({ id, landed: 1 });
      if (j.error != null) return j;
      if (j.commit) writes = sent; else j = null;
      sent = null;
    }
    if (!j) {
      for (let i = 0; i < srcs.length; i += 6) {   // 고칠 글은 GitHub의 지금 원문에서 다시 고친다(화면의 글은 머리 줄을 뺀 것이다). 경로는 이 동작 직전의 것
        const got = await Promise.all(srcs.slice(i, i + 6).map(async f => { const { r, j } = await getFile(f + ".md"); return r && r.ok && j.sha ? { f, raw: j.text } : isNet(j) ? { net: true } : null; }));
        if (got.some(isNet)) return { net: true };
        if (got.some(g => !g)) return { error: "링크를 고칠 문서를 불러오지 못했어요." };
        for (const g of got) { const t = fixText(g.raw, g.f); if (t !== g.raw) writes.push({ path: (map.get(g.f) || g.f) + ".md", text: t }); }
      }
      if (oname) {
        const o = await fileRead(ordPath()).catch(() => ({ net: true }));
        if (o.net) return { net: true };
        if (o.sha) { const names = ordRead(o.text); if (names.includes(oname[0])) writes.push({ path: ordPath(), text: ordJson(names.map(n => n === oname[0] ? oname[1] : n)) }); }
      }
      j = await treePost({ id, ...(op.k === "rm" ? { deletes: [op.from] } : { moves: [[op.from, op.to]] }), writes });
      if (j.net) sent = writes;
      if (j.error != null) return j;
    }
    const snap = { ...lsSnap(), ...ui };
    op.at = j.at || Math.floor(Date.now() / 1000);
    try {
      localStorage.setItem("mdv:ops", JSON.stringify([...opsAll(), op]));
      const S = savedAll();
      for (const f of Object.keys(S)) { if (removed.has(f)) delete S[f]; else if (map.has(f)) { S[map.get(f)] = S[f]; delete S[f]; } }
      for (const w of writes) if (w.path !== ordPath()) S[w.path.replace(/\.md$/, "")] = { raw: w.text, at: op.at + 1 };
      localStorage.setItem("mdv:saved", JSON.stringify(S));
    } catch (e) {}
    return { commit: j.commit, snap, n: writes.filter(w => w.path !== ordPath()).length };
  } });
}

// 한 뒤 9초쯤 '되돌리기'를 띄운다: 그 커밋이 아직 맨 끝이면 그 전 나무로 돌리고 이 기기의 사본도 되돌린다
function undoBtn(text, commit, snap, backF) {
  bStat(text, false, true);
  const u = document.createElement("button"); u.type = "button"; u.className = "undo"; u.textContent = "되돌리기";
  $("#bStat").append(u); clearTimeout(bStat.t); bStat.t = setTimeout(() => { $("#bStat").hidden = true; }, 9000);
  u.onclick = async () => {
    clearTimeout(bStat.t); bStat("되돌리는 중…", false, true);
    let r2 = null, j2 = {};
    try { r2 = await apiFetch("/api/tree", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ revert: commit }) }); j2 = await r2.json(); } catch (e) {}
    if (!r2 || !r2.ok) { bStat((j2 && j2.error) || "되돌리지 못했어요.", true); return; }
    try { for (const k in snap) snap[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, snap[k]); } catch (e) {}
    if (backF) location.hash = "#" + backF.split("/").map(enc).join("/");
    reloadFresh();
  };
}

// ---- 순서 바꾸기: 하위 페이지의 순서는 윗 페이지 글의 링크 순서다(gh.js의 ghReorder). 그래서 윗 페이지의 링크 줄을 옮기거나 끝에 더한다
// 맨 위 페이지(대분류)는 윗 페이지가 없어, 순서를 노트 폴더의 .mdvault.json에 적는다(gh.js의 apiOrder)
const canOrder = d => !!(d && !d.journal && !(d.root && d.root.journal) && (d.p ? WALLOK && !d.p.virt && EDITABLE(d.p.f) && !d.p.journal : !READONLY));
const sibs = d => d.p ? d.p.c : rootKids();
const topF = d => (ROOT ? ROOT + "/" : "") + d.t;   // 맨 위로 뺐을 때의 경로
const canTop = d => !!(d && d.p && movable(d) && !BY_F.has(topF(d)));
const pageTop = d => treeOp({ k: "mv", from: d.f, to: topF(d) }, "옮기는 중", "맨 위로 뺐어요");
function rootOrder(d, x) {
  const K = rootKids(), i = K.indexOf(d);
  if (i < 0 || x === d || K[i + 1] === x || (!x && i === K.length - 1) || TQDEAD) return;
  const want = K.filter(c => c !== d); want.splice(x ? want.indexOf(x) : want.length, 0, d);
  const names = want.map(c => c.t), ui = uiSnap(), body = { order: names, d: d.t, x: x ? x.t : null };
  ordApply(names); indexTree(); retree();
  tqPush({ done: "순서를 바꿨어요", ui, run: async () => {
    let r = null, j = {};
    try { r = await apiFetch("/api/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); j = await r.json(); } catch (e) {}
    if (!r) return { error: "연결을 확인해 주세요." };
    if (!r.ok) return { error: (j && j.error) || "하지 못했어요.", conflict: r.status === 409 && j && j.conflict, net: isNet(j) };
    const snap = { ...lsSnap(), ...ui };
    if (TQ.length <= 1) { const same = j.order.join("\n") === rootKids().map(c => c.t).join("\n"); ordApply(j.order, j.sha); if (!same) { indexTree(); retree(); } }   // 다른 기기가 그 사이 바꾼 순서에 얹혔으면 그 순서로
    return { commit: j.commit, snap };
  } });
}
const ordPos = text => {   // order_map과 같은 규칙: 링크(이름만) → 제목
  const pos = new Map(), body = String(text || "");
  for (const m of body.matchAll(/(?<!!)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) { const n = m[1].trim().replace(/\\$/, "").trim().split("/").pop(); if (!pos.has(n)) pos.set(n, pos.size); }
  for (const m of body.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) { const n = m[1].trim(); if (!pos.has(n)) pos.set(n, pos.size); }
  return pos;
};
const ordSim = (text, kids) => { const pos = ordPos(text); return kids.map((c, i) => [c, pos.has(c.t) ? pos.get(c.t) : 1e9, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]); };
// d를 형제 x 앞으로(x가 없으면 맨 끝으로) 보내는 새 글. 본문의 링크·제목 때문에 그 순서를 만들 수 없으면 null
function ordText(raw, all, d, x) {   // all = 적어 둔 형제들 { t, f, slug }
  const kids = ordSim(raw, all), want = kids.filter(c => c !== d);
  want.splice(x ? want.indexOf(x) : want.length, 0, d);
  if (want.every((c, i) => c === kids[i])) return raw;
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const solo = c => lines.findIndex(l => { const m = /^\s*(?:[-*+]\s+)?\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l); if (!m) return false; const k = m[1].trim(); return k === c.f || k.split("/").pop() === c.t; });
  let mine = null; { const i = solo(d); if (i >= 0) mine = lines.splice(i, 1)[0]; }
  const line = c => "- [[" + c.slug + "]]";
  const xi = x ? solo(x) : -1;
  if (xi >= 0) lines.splice(xi, 0, (/^\s*/.exec(lines[xi])[0]) + (mine ? mine.trim() : line(d)));
  else {
    const pos = ordPos(lines.join("\n")), add = want.slice(0, want.indexOf(d)).filter(c => !pos.has(c.t)).map(line);
    add.push(mine ? mine.trim() : line(d));
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length && !/^\s*[-*+]\s/.test(lines[lines.length - 1])) lines.push("");
    lines.push(...add, "");
  }
  const out = lines.join("\n"), got = ordSim(out, kids);
  return got.every((c, i) => c === want[i]) ? out : null;
}
async function pageOrder(d, x) {
  if (!canOrder(d) || (x && x.p !== d.p) || x === d) return;
  if (!$("#edit").hidden) { bStat("편집 창을 먼저 닫아 주세요.", true); return; }
  if (!d.p) return rootOrder(d, x);
  const p = d.p, i = p.c.indexOf(d);
  if (p.c[i + 1] === x || (!x && i === p.c.length - 1) || TQDEAD) return;   // 제 자리
  if (FILES[p.f] == null) { try { await wikiGet(p.f); } catch (e) {} if (FILES[p.f] == null || d.p !== p || (x && x.p !== p)) return; }
  const all = p.c.map(c => ({ t: c.t, f: c.f, slug: slugOf(c) })), sd = all[p.c.indexOf(d)], sx = x ? all[p.c.indexOf(x)] : null, pf = p.f;
  const local = ordText(FILES[pf], all, sd, sx);
  if (local == null) { bStat("'" + p.t + "'의 글에 적힌 링크·제목 순서를 따르는 자리라 여기서는 바꿀 수 없어요.", true); return; }
  const want = p.c.filter(c => c !== d); want.splice(x ? want.indexOf(x) : want.length, 0, d);
  const op = { k: "ord", from: pf, order: want.map(c => c.t) }, ui = uiSnap();
  applyOp(op); FILES[pf] = local; OLC.delete(pf); INDEX = null; BACKLINKS = null;
  retree(); if (cur === p) redraw(cur);

  tqPush({ done: "순서를 바꿨어요", ui, run: async () => {
    const { r, j } = await getFile(pf + ".md");
    if (isNet(j)) return { net: true };   // 다시 보낼 때는 원문을 새로 읽으니, 앞서 보낸 것이 닿아 있었다면 바꿀 것이 없어 그대로 끝난다
    if (!r || !r.ok || !j.sha) return { error: "윗 페이지를 불러오지 못했어요." };
    const text = ordText(j.text, all, sd, sx);
    if (text == null) return { error: "윗 페이지의 글이 달라 순서를 바꿀 수 없어요." };
    let j2 = {};
    if (text !== j.text) { j2 = await treePost({ order: pf, sha: j.sha, writes: [{ path: pf + ".md", text }] }); if (j2.error != null) return j2; }
    const snap = { ...lsSnap(), ...ui };
    op.at = j2.at || Math.floor(Date.now() / 1000);
    try {
      localStorage.setItem("mdv:ops", JSON.stringify([...opsAll().filter(o => !(o.k === "ord" && o.from === pf)), op]));
      if (text !== j.text) { const S = savedAll(); S[pf] = { raw: text, at: op.at + 1 }; localStorage.setItem("mdv:saved", JSON.stringify(S)); }
    } catch (e) {}
    return { commit: j2.commit, snap };
  } });
}

function pageRename(d) {
  const name = (prompt("새 이름", d.t) || "").trim().replace(/\s+/g, " ");
  if (!name || name === d.t) return;
  if (BADNAME.test(name) || name.startsWith(".")) { bStat("이름에 쓸 수 없는 글자가 있어요: \\ / # | ^ [ ] : * ? \" < >", true); return; }
  const to = (d.f.includes("/") ? d.f.slice(0, d.f.lastIndexOf("/") + 1) : "") + name;
  if (BY_F.has(to)) { bStat("'" + name + "'은(는) 같은 자리에 이미 있어요.", true); return; }
  treeOp({ k: "mv", from: d.f, to }, "이름을 바꾸는 중", "이름을 바꿨어요");
}

function pageDelete(d) {
  const kids = subtree(d).filter(n => !n.virt).length - (d.virt ? 0 : 1), bl = (buildBacklinks().get(d.f) || []).length;
  const msg = "'" + d.t + "' 페이지를 지울까요?" + (kids ? "\n하위 페이지 " + kids + "개도 함께 지워져요." : "") + (bl ? "\n이 페이지를 링크한 문서 " + bl + "곳의 링크는 글자로만 남아요." : "");
  if (confirm(msg)) treeOp({ k: "rm", from: d.f }, "지우는 중", "지웠어요");
}

// d를 x 아래로 옮길 수 있는가: 제 자리·제 아래·저널·같은 이름이 있는 곳은 안 된다
const canDrop = (d, x, inside) => !!x && movable(d) && x !== d && x !== d.p && !(inside || new Set(subtree(d))).has(x) && EDITABLE(x.f) && !x.journal && !(x.root && x.root.journal) && !BY_F.has(x.f + "/" + d.t);

// 옮기기…: 목적지(새 윗 페이지)를 검색해 고른다
function pageMove(d) {
  const inside = new Set(subtree(d)), TOP = { t: "맨 위로", f: "", top: 1 };
  const cands = [...(canTop(d) ? [TOP] : []), ...DOCS.filter(x => canDrop(d, x, inside))];
  const v = document.createElement("div"); v.className = "dayv mvv"; v.setAttribute("role", "dialog");
  v.innerHTML = `<div class="cday"><div class="cdh"><b>'${escH(d.t)}' 옮기기</b><button type="button" data-x>닫기</button></div><input type="search" placeholder="어느 페이지 아래로? (이름 검색)" autocomplete="off" spellcheck="false"><div class="mvl"></div></div>`;
  document.body.append(v);
  const inp = v.querySelector("input"), list = v.querySelector(".mvl"), close = () => v.remove();
  const draw = () => {
    const q = nk(inp.value), hit = cands.filter(x => !q || nk(x.t).includes(q) || nk(x.f).includes(q)).slice(0, 80);
    list.innerHTML = hit.map(x => `<button type="button" data-f="${escH(x.f)}"><b>${escH(x.t)}</b><small>${escH(x.top ? "어느 페이지 아래도 아닌 대분류로" : x.p ? x.p.f : "")}</small></button>`).join("") || "<p>맞는 페이지가 없어요.</p>";
  };
  inp.oninput = draw; draw(); inp.focus();
  v.addEventListener("click", e => {
    if (e.target === v || e.target.closest("[data-x]")) return close();
    const b = e.target.closest("button[data-f]");
    if (b && !b.dataset.f) { close(); pageTop(d); }
    else if (b) { close(); treeOp({ k: "mv", from: d.f, to: b.dataset.f + "/" + d.t }, "옮기는 중", "'" + b.dataset.f.split("/").pop() + "' 아래로 옮겼어요"); }
  });
  v.addEventListener("keydown", e => { if (e.key === "Escape" && !e.isComposing) { e.stopPropagation(); close(); } else if (e.key === "Enter" && !e.isComposing) { const b = list.querySelector("button"); if (b) b.click(); } });
}

// 끌어 옮기기(PC): 목록 줄을 끌어 다른 줄의 가운데에 놓으면 그 페이지 아래로, 위·아래 가장자리에 놓으면 그 줄의 앞·뒤(그 줄과 같은 윗 페이지 아래, 맨 위 줄이면 맨 위)로 간다
{
  let DRAG = null, INSIDE = null, OVER = null, DOWN = null;
  const T = $("#tree"), rowOf = e => e.target.closest && e.target.closest("a.row[data-doc-f]");
  let HOW = "";   // drop = 그 아래로, before·after = 형제 사이(순서)
  const mark = (r, how) => { how = r ? how || "drop" : ""; if (OVER === r && HOW === how) return; if (OVER) OVER.classList.remove("drop", "before", "after"); OVER = r; HOW = how; if (r) r.classList.add(how); };
  // 놓을 자리: 줄의 위·아래 가장자리 = 그 앞·뒤로, 가운데 = 그 아래로
  const zone = (e, r, x) => {
    if (x && x !== DRAG && x.p === DRAG.p && canOrder(DRAG)) {
      // 형제 줄: 위·아래 가장자리(28%) = 그 앞·뒤로 순서 바꾸기, 가운데 = 그 아래로 넣기(넣을 수 없는 줄이면 위쪽 반 = 앞, 아래쪽 반 = 뒤)
      const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height;
      if (y < .28 || y > .72 || !canDrop(DRAG, x, INSIDE)) return y < .5 ? "before" : "after";
      return "drop";
    }
    // 다른 윗 페이지의 줄: 가장자리(위·아래 28%)는 그 줄의 앞·뒤로 — 그 윗 페이지 아래로(맨 위 줄이면 맨 위로) 옮기고 그 자리에 세운다
    const into = canDrop(DRAG, x, INSIDE), side = !!x && x !== DRAG && !INSIDE.has(x) && !x.journal && movable(DRAG) && DRAG.p !== x.p && (x.p ? canDrop(DRAG, x.p, INSIDE) : canTop(DRAG));
    if (side) { const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; if (!into || y < .28 || y > .72) return y < .5 ? "before" : "after"; }
    return into ? "drop" : "";
  };
  const end = () => { mark(null); if (DRAG) T.classList.remove("dragging"); DRAG = INSIDE = null; };
  T.addEventListener("pointerdown", e => { const r = rowOf(e); DOWN = r ? r.dataset.docF : null; }, true);   // 목록을 다시 그려도 견줄 수 있게 경로로 적어 둔다
  T.addEventListener("dragstart", e => {
    const r = rowOf(e), d = r && BY_F.get(r.dataset.docF);
    // 누른 바로 그 줄만 끌린다(잠긴 줄을 누른 채 지나가던 다른 줄이 끌려 가지 않게). 잠긴 줄·개요·달력은 끌리지 않는다
    if (!d || d.f !== DOWN || !(movable(d) || canOrder(d)) || !$("#edit").hidden) { e.preventDefault(); return; }
    wikiAll().catch(() => {});   // 놓기 전에 미리 받아 둔다
    DRAG = d; INSIDE = new Set(subtree(d)); T.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "[[" + slugOf(d) + "]]");
  });
  T.addEventListener("dragover", e => {
    if (!DRAG) return;
    const r = rowOf(e), x = r && BY_F.get(r.dataset.docF);
    const how = zone(e, r, x);
    if (how) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; mark(r, how); } else mark(null);
  });
  T.addEventListener("dragleave", e => { if (OVER && e.relatedTarget && !T.contains(e.relatedTarget)) mark(null); });
  T.addEventListener("drop", async e => {
    const r = rowOf(e), x = r && BY_F.get(r.dataset.docF), d = DRAG, how = d && r ? zone(e, r, x) : "";
    end();
    if (!how) return;
    e.preventDefault();
    if (how !== "drop") {
      const S = sibs(x).filter(c => c !== d), next = how === "before" ? x : S[S.indexOf(x) + 1] || null;
      if (d.p !== x.p) {   // 먼저 그 윗 페이지 아래로(또는 맨 위로) 옮기고, 이어서 자리를 잡는다
        const p = x.p;
        await treeOp({ k: "mv", from: d.f, to: p ? p.f + "/" + d.t : topF(d) }, "옮기는 중", p ? "'" + p.t + "' 아래로 옮겼어요" : "맨 위로 뺐어요");
        if (d.p !== p || BY_F.get(d.f) !== d || (next && next.p !== p)) return;
      }
      if (canOrder(d)) pageOrder(d, next);
      return;
    }
    treeOp({ k: "mv", from: d.f, to: x.f + "/" + d.t }, "옮기는 중", "'" + x.t + "' 아래로 옮겼어요");
  });
  T.addEventListener("dragend", end);
}
