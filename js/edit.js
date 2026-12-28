// 모든 페이지 통일 원문 편집기 (파일 전체 / 제목 섹션 단위) · '-- ' 하위 불릿 단축키 · 하위 페이지 추가 · 그림 동기화
let ED = null;
const ta = $("#eText");
const eStat = (t, bad) => { const s = $("#eStat"); s.textContent = t || ""; s.classList.toggle("bad", !!bad); s.title = t || ""; };
const dirty = () => ED && !ta.disabled && ta.value !== ED.base;
const trimEnd = x => x.replace(/(?:\n[ \t]*)*$/, "");   // 끝의 빈 줄만 뗀다(마지막 줄의 '- ' 빈 불릿은 남긴다)

// 글상자의 [a, b)를 text로 바꾼다. 브라우저의 되돌리기(Ctrl+Z) 기록에 남게 execCommand로 넣고, 안 되면 setRangeText로 물러난다
function taRep(t, text, a, b, mode) {
  if (a === b && !text) return;
  t.focus(); t.setSelectionRange(a, b);
  let ok = false;
  try { ok = document.execCommand(text ? "insertText" : "delete", false, text); } catch (e) {}
  if (!ok) { t.setRangeText(text, a, b, "end"); t.dispatchEvent(new Event("input")); }
  if (mode === "select") t.setSelectionRange(a, a + text.length);
}

// 제목 줄을 글자와 '같은 줄 가운데 몇 번째인지'로 기억했다가 새로 받은 원문에서 다시 찾는다(줄 번호는 그 사이 다른 기기가 바꿨을 수 있다)
function headRef(text, i) {
  const L = String(text || "").split("\n"), line = L[i];
  if (line == null || !/^#{1,6}\s+/.test(line)) return null;
  let nth = 0, n = 0; L.forEach((l, k) => { if (l === line) { n++; if (k < i) nth++; } });
  return { line, nth, n };
}
function headFind(text, ref) {
  const at = []; String(text || "").split("\n").forEach((l, k) => { if (l === ref.line) at.push(k); });
  return at.length === ref.n ? at[ref.nth] : at.length === 1 ? at[0] : -1;
}

function rawLineOf(raw, cleanIdx) {
  const L = raw.split("\n"); let c = 0;
  for (let i = 0; i < L.length; i++) {
    if (c === cleanIdx) return i;
    c++;
  }
  return Math.max(0, Math.min(cleanIdx, L.length - 1));
}

function sectionByCleanLine(raw, cleanIdx) {
  if (cleanIdx == null || cleanIdx < 0) return null;
  const L = raw.split("\n"), lo = rawLineOf(raw, cleanIdx);
  const m = (L[lo] || "").match(/^(#{1,6})\s+/);
  if (!m) return null;
  const lv = m[1].length;
  let hi = L.length;
  for (let i = lo + 1; i < L.length; i++) {
    const hm = L[i].match(/^(#{1,6})\s+/);
    if (hm && hm[1].length <= lv) { hi = i; break; }
  }
  return [lo, hi];
}

function syncEdit() {
  const ok = !!cur && EDITABLE(cur.f);
  $("#editBtn").hidden = !ok;
  $("#swNew").hidden = !ok || !!(cur && cur.root && cur.root.journal);
}

const CLASH = n => "같은 곳을 다른 곳에서도 고쳐서 두 글을 다 넣었어요" + (n > 1 ? "(" + n + "곳)" : "") + ". 고른 부분이 쓰던 글, 그 바로 위가 다른 곳에서 고친 글이에요. 다듬어 저장해 주세요.";
function pickShow([a, b]) {   // 글상자의 그 부분을 고르고, 보이는 데로 옮긴다(골라도 글상자가 저절로 거기까지 가지는 않는다)
  const v = ta.value; if (a > v.length) return;
  ta.value = v.slice(0, a); const y = ta.scrollHeight; ta.value = v;
  ta.setSelectionRange(a, Math.min(b, v.length)); ta.scrollTop = Math.max(0, y - ta.clientHeight / 2);
}

function place(whole) {
  const L = ED.raw.split("\n");
  const r = !whole && ED.secLine != null ? sectionByCleanLine(ED.raw, ED.secLine) : null;
  ED.whole = !r; [ED.a, ED.b] = r || [0, L.length];
  const s = L.slice(ED.a, ED.b).join("\n");
  ED.tw = s.match(/(?:\n[ \t]*)*$/)[0]; ED.base = s.slice(0, s.length - ED.tw.length);
  let nth = 0; if (!ED.whole) for (let k = 0; k < ED.a; k++) if (L[k] === L[ED.a]) nth++;   // 같은 제목이 둘이면 초안이 섞이지 않게 몇 번째인지도 넣는다
  ED.key = "mdv:draft:" + ED.path + (ED.whole ? "" : ":sec:" + (L[ED.a] || "") + (nth ? "\u0001" + nth : ""));
  let dr = null; try { dr = JSON.parse(localStorage.getItem(ED.key) || "null"); } catch (e) {}
  // 같은 판(sha)에서 쓴 초안인데 그때의 본문이 지금 섹션과 다르면 다른 섹션의 초안이다: 되살리지 않는다
  const mine = dr && typeof dr.text === "string" && !(dr.sha === ED.sha && typeof dr.base === "string" && dr.base !== ED.base);
  const use = mine && trimEnd(dr.text) !== trimEnd(ED.base), stale = use && dr.sha !== ED.sha;
  let val = use ? dr.text : ED.base, note = stale ? "저장하지 못한 글을 되살렸어요. 그 사이 원문이 바뀌었으니 확인 뒤 저장해 주세요." : use ? "저장하지 않은 글을 되살렸어요" : "";
  ED.pick = use && Array.isArray(dr.pick) ? dr.pick : null;   // 저장하다 합치지 못해 두 글을 다 넣어 둔 초안(edSave): 편집 창이 그 자리를 골라 보인다
  if (stale && !ED.pick && typeof dr.base === "string" && dr.base !== ED.base) {
    // 낡은 원문 위에 쓴 초안이다: 그대로 저장하면 그 사이 다른 곳에서 고친 것이 지워진다. 그때의 원문(dr.base)을 바탕으로 지금 원문과 합친다
    const m = merge3(dr.base, dr.text, ED.base);
    val = m.text.replace(/\n$/, "");
    if (m.clash.length) ED.pick = clashPick(m);
    else if (trimEnd(val) === trimEnd(ED.base)) { val = ED.base; note = ""; try { localStorage.removeItem(ED.key); } catch (e) {} }   // 쓰던 것이 이미 원문에 다 들어 있다
    else note = "저장하지 못한 글을 되살려, 그 사이 바뀐 원문에 합쳤어요. 확인 뒤 저장해 주세요.";
  }
  if (ED.pick) note = CLASH(ED.pick[2]);
  ta.value = val;
  eStat(note, stale || !!ED.pick);
  $("#eTitle").textContent = ED.d.t + (ED.whole ? "" : " › " + (L[ED.a] || "").replace(/^#+\s*/, ""));
  const wb = $('#eTools [data-t="whole"]');
  wb.hidden = ED.secLine == null;
  wb.setAttribute("aria-pressed", String(ED.whole));
  $("#eSave").disabled = false;
  if (typeof syncTableBtn === "function") syncTableBtn();
}

async function edOpen(secLine = null) {
  if (!cur || !EDITABLE(cur.f)) return;
  more(false); findOpen(false);
  const d = cur, me = ED = { d, path: d.f + ".md", secLine };
  const ref = secLine != null ? headRef(FILES[d.f], secLine) : null;
  $("#edit").hidden = false; document.documentElement.style.overflow = "hidden";
  $("#eTitle").textContent = d.t; ta.value = ""; ta.disabled = true; $("#eSave").disabled = true; eStat(TQNET ? "연결이 끊겼어요. 이어지면 앞의 저장을 마치고 열게요…" : "불러오는 중…");
  await tqIdle();   // 뒤에서 저장 중인 것이 끝난 뒤의 원문을 읽는다
  if (ED !== me) return;
  me.path = ED.path = d.f + ".md";   // 기다리는 동안 이름이 바뀌었을 수 있다
  const { r, j } = await getFile(ED.path);
  if (ED !== me) return;
  if (!r || !r.ok || typeof j.text !== "string") {
    eStat((j && j.error) || ("원문을 불러오지 못했어요."), true);
    return;
  }
  if (!j.sha && !d.virt && (FILES[d.f] || "").trim()) {
    eStat("GitHub에서 이 파일을 찾지 못했어요. 새로고침한 뒤 다시 눌러 주세요.", true);
    return;
  }
  ED.sha = j.sha;
  let raw = j.text.replace(/\r\n/g, "\n");
  if (!j.sha && !raw.trim()) {
    raw = (FILES[d.f] || "") + (d.root && d.root.journal ? "- " : "");
  }
  ED.raw = raw;
  let lost = false;
  if (secLine != null) { const k = ref ? headFind(clean(raw), ref) : -1; lost = k < 0; ED.secLine = lost ? null : k; }
  ta.disabled = false; place(ED.secLine == null);
  if (lost && !$("#eStat").textContent) eStat("그 사이 글이 바뀌어 그 섹션을 찾지 못했어요. 파일 전체를 열었어요.");
  if (j.sha && clean(ED.raw) !== FILES[d.f]) { FILES[d.f] = clean(ED.raw); INDEX = null; BACKLINKS = null; ED.done = true; }   // 화면이 옛 글이니 닫을 때 다시 그린다
  ta.focus();
  const atEnd = !j.sha || /(?:^|\n)[ \t]*[-*+] $/.test(ta.value);   // 새 페이지·빈 불릿으로 끝나는 글은 끝에서 이어 쓴다
  const endPos = atEnd ? ta.value.length : 0;
  ta.setSelectionRange(endPos, endPos);
  ta.scrollTop = atEnd ? ta.scrollHeight : 0;
  if (ED.pick) pickShow(ED.pick);
}

function edClose(force) {
  if (!ED) return;
  if (!force && dirty() && !confirm("저장하지 않은 글이 있어요. 닫을까요? (쓰던 글은 이 기기에 남아 다음에 되살아나요)")) return;
  const d = ED.d, redo = ED.done; ED = null;
  acHide();
  $("#edit").hidden = true; document.documentElement.style.overflow = "";
  if (redo) redraw(d);
}

async function edSave() {
  if (!ED || ta.disabled) return;
  if (!dirty() && ED.sha) { edClose(true); return; }
  const L = ED.raw.split("\n"), val = trimEnd(ta.value), parts = [];
  if (ED.a > 0) parts.push(L.slice(0, ED.a).join("\n"));
  if (val || ED.a > 0 || ED.b >= L.length) parts.push(val + ED.tw);   // 조각을 줄바꿈으로 이으므로 여기서 줄바꿈을 더 붙이지 않는다
  if (ED.b < L.length) parts.push(L.slice(ED.b).join("\n"));
  const text = parts.join("\n").replace(/\n*$/, "\n");
  // 화면 먼저: 창을 닫고 본문을 바로 바꾼 뒤, 저장은 목록 조작과 같은 줄(TQ)에서 뒤로 보낸다.
  // 쓰던 글은 저장이 끝날 때까지 초안(ED.key)으로 남겨, 실패하면 그 글로 편집 창을 다시 연다
  const me = ED, d = ED.d, path = ED.path, sha = ED.sha, key = ED.key, secLine = ED.secLine, rawBefore = ED.raw, before = FILES[d.f], shown = clean(text);
  try { localStorage.setItem(key, JSON.stringify({ sha, text: ta.value, base: ED.base })); } catch (e) {}
  const wasVirt = !!d.virt;
  if (d.virt) { delete d.virt; TITLE_CNT = null; }
  FILES[d.f] = shown; INDEX = null; BACKLINKS = null;
  ED.done = true; edClose(true);
  // 그 사이 다른 곳에서 이 파일이 바뀌어 있으면(409) 새 원문을 받아 세 글을 합친다(merge.js): 내가 연 때의 원문(rawBefore), 내가 쓴 글(text), 지금 원문.
  // 서로 다른 곳을 고쳤으면 합친 글을 새 판 위에 다시 보내고, 같은 곳을 서로 다르게 고쳤으면 두 글을 다 넣은 초안으로 편집 창을 다시 연다
  let send = text, at = sha, mix = null;   // 다시 보낼 글과 그 판(연결이 끊겨 처음부터 다시 돌 때도 이어 쓴다). mix = 합쳤으면 그 글
  const job = { done: "저장됨", ui: uiSnap(), run: async () => {
    const saved = () => {
      try { localStorage.removeItem(key); } catch (e) {}
      if (BY_F.get(d.f) === d) {
        keepSaved(d.f, send);
        if (mix != null) {   // 화면의 글에도 그쪽에서 고친 것을 넣는다. 저장한 뒤에 화면에서 더 고친 것(체크·표 칸)이 있으면 그것과 또 합친다
          const t = FILES[d.f], m2 = t === shown ? null : merge3(shown, t, mix), next = !m2 ? clean(mix) : m2.clash.length ? null : m2.text;
          if (next != null && next !== t) {
            FILES[d.f] = next; INDEX = null; BACKLINKS = null;
            if (cur === d) { if (ED && ED.d === d) ED.done = true; else if (typeof TC !== "undefined" && TC) TCSTALE = true; else redraw(d); }
          }
          job.done = "저장됨 · 다른 곳에서 고친 것과 합쳤어요";
        }
      }
      if (typeof imgSync === "function") imgSync(d.f, rawBefore, mix == null ? text : text + "\n" + mix);   // 합쳤으면: 내가 뺐고 합친 글에도 없는 그림만 지운다
      return {};
    };
    let j = null, clash = null;
    for (let n = 0; ; n++) {
      const p = await putFile(path, send, at); j = p.j;
      if (p.r && p.r.ok && j && !j.error) return saved();
      if (j && j.net) return { net: true };   // 연결이 끊겼다: 화면의 글과 초안은 그대로 두고, 이어지면 다시 보낸다(tree.js의 tqRun)
      if (!(p.r && p.r.status === 409 && j && j.conflict) || n > 2) break;
      const g = await getFile(path);
      if (g.j && g.j.net) return { net: true };
      if (!g.r || !g.r.ok || typeof g.j.text !== "string" || !g.j.sha) break;
      const m = merge3(sha ? rawBefore : "", text, g.j.text);   // 없던 파일을 만들려던 것이면(sha 없음) 둘 다 빈 글에서 시작한 것이다
      if (m.clash.length) { clash = { m, sha: g.j.sha }; break; }
      send = mix = m.text; at = g.j.sha;
      if (m.text === g.j.text.replace(/\r\n/g, "\n")) return saved();   // 내가 고친 것이 이미 다 들어 있다: 보낼 것이 없다
    }
    // 저장 실패: 다른 동작은 그대로 두고 이 글만 되돌린 뒤, 쓰던 글을 편집 창에 되살린다
    const msg = (j && j.error) || ("저장하지 못했어요.");
    if (clash) try {   // 합치지 못했다: 두 글을 다 넣은 글을 파일 전체의 초안으로 둔다(place가 그것으로 열고, 내 글의 자리를 골라 보인다)
      const wk = "mdv:draft:" + d.f + ".md";
      if (key !== wk) localStorage.removeItem(key);
      localStorage.setItem(wk, JSON.stringify({ sha: clash.sha, text: clash.m.text.replace(/\n$/, ""), pick: clashPick(clash.m) }));
    } catch (e) {}
    if (BY_F.get(d.f) === d && FILES[d.f] === shown) { FILES[d.f] = before; if (wasVirt) { d.virt = 1; TITLE_CNT = null; } INDEX = null; BACKLINKS = null; }
    setTimeout(async () => {
      if (cur === d && $("#edit").hidden) { redraw(d); await edOpen(clash ? null : secLine); if (!clash) eStat(msg + " 쓰던 글을 되살렸어요. 확인 뒤 다시 저장해 주세요.", true); }
      else { if (cur === d) redraw(d); bStat("'" + d.t + "' " + (clash ? "같은 곳을 다른 곳에서도 고쳐서 저장하지 못했어요." : msg) + " 그 페이지에서 연필을 누르면 쓰던 글이 되살아나요.", true, true); }
    }, 0);
    return { quiet: true };
  } };
  tqPush(job);
}

ta.addEventListener("input", () => {
  const v = ta.value, p = ta.selectionStart;
  if (p === ta.selectionEnd && v[p - 1] === " ") {
    const s = v.lastIndexOf("\n", p - 2) + 1, linePre = v.slice(s, p);
    let m = linePre.match(/^([ \t]*)---\s$/);
    if (m) {
      taRep(ta, m[1] + "\t\t- ", s, p);
    } else if ((m = linePre.match(/^([ \t]*)(?:--\s|-\s+--?\s)$/))) {
      taRep(ta, m[1] + "\t- ", s, p);
    }
  }
  if (ED && !ta.disabled) try { localStorage.setItem(ED.key, JSON.stringify({ sha: ED.sha, text: ta.value, base: ED.base })); } catch (e) {}
  if (typeof syncTableBtn === "function") syncTableBtn();
});
ta.addEventListener("click", () => { if (typeof syncTableBtn === "function") syncTableBtn(); });
ta.addEventListener("keyup", () => { if (typeof syncTableBtn === "function") syncTableBtn(); });

function lines(fn) {
  const v = ta.value, s = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
  const e0 = v.indexOf("\n", Math.max(ta.selectionEnd - (ta.selectionEnd > ta.selectionStart && v[ta.selectionEnd - 1] === "\n" ? 1 : 0), ta.selectionStart));
  const e = e0 < 0 ? v.length : e0;
  const out = v.slice(s, e).split("\n").map(fn).join("\n"), p0 = ta.selectionStart, caret = p0 === ta.selectionEnd;
  if (out === v.slice(s, e)) return;
  taRep(ta, out, s, e, "select");
  // 긁어 둔 것이 없었으면(깜빡이만 있었으면) 줄을 긁어 두지 않고 깜빡이를 제 글자 옆에 그대로 둔다: 줄이 긁힌 채로 글을 치면 방금 한 들여쓰기까지 지워진다
  if (caret) { const q = Math.max(s, Math.min(s + out.length, p0 + out.length - (e - s))); ta.setSelectionRange(q, q); }
}

function cycleHead(l) {
  const m = l.match(/^(#{2,4})\s+(.*)$/);
  if (!m) return "## " + l.replace(/^#+\s+/, "");
  if (m[1].length === 2) return "### " + m[2];
  if (m[1].length === 3) return "#### " + m[2];
  return m[2];
}

function wrap(m) {
  const a = ta.selectionStart, b = ta.selectionEnd, t = ta.value.slice(a, b);
  taRep(ta, m + t + m, a, b);
  if (!t) ta.setSelectionRange(a + m.length, a + m.length);
}

$("#eTools").addEventListener("click", e => {
  const b = e.target.closest("button[data-t]"); if (!b || ta.disabled) return;
  const t = b.dataset.t;
  if (t === "in") lines(l => "\t" + l);
  else if (t === "out") lines(l => l.replace(/^(\t| {1,4})/, ""));
  else if (t === "bul") lines(l => /^\s*[-*+]\s/.test(l) ? l : l.replace(/^(\s*)/, "$1- "));
  else if (t === "head") lines(cycleHead);
  else if (t === "mark") wrap("==");
  else if (t === "bold") wrap("**");
  else if (t === "link") taRep(ta, "[[", ta.selectionStart, ta.selectionEnd);
  else if (t === "tbl") { tableFromRaw(ta); return; }
  else if (t === "img") { return; }   // img.js가 처리한다
  else if (t === "whole") {
    if (dirty() && !confirm("고친 글을 버리고 범위를 바꿀까요?")) return;
    try { localStorage.removeItem(ED.key); } catch (_) {}
    place(!ED.whole);
  }
  if (t !== "whole") ta.focus();
});

// 한글을 조합하는 도중의 Tab: 조합 중인 글자가 있는 채로 글을 바꾸면 글자가 겹치거나 자리가 어긋나고, 그냥 두면 칸 밖으로 나가 버린다.
// 그래서 조합이 끝날 때까지 미뤘다가 들여 쓴다(끝나지 않으면 칸을 잠깐 떠났다 돌아와 끝낸다)
let TABWAIT = false;
ta.addEventListener("keydown", e => {
  if (e.isComposing && (e.key === "Tab" || e.code === "Tab") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); if (TABWAIT) return; TABWAIT = true;
    const back = e.shiftKey; let done = false;
    const go = () => { if (done) return; done = true; setTimeout(() => { TABWAIT = false; if (!tableTab(ta, back)) lines(back ? l => l.replace(/^(\t| {1,4})/, "") : l => "\t" + l); }, 0); };
    ta.addEventListener("compositionend", go, { once: true });
    setTimeout(() => { if (!done) { ta.blur(); ta.focus(); go(); } }, 120);
    return;
  }
  if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && tableTab(ta, e.shiftKey)) { e.preventDefault(); return; }
  if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); lines(e.shiftKey ? l => l.replace(/^(\t| {1,4})/, "") : l => "\t" + l);
  } else if (e.key === "Enter" && !e.shiftKey && !e.isComposing && ta.selectionStart === ta.selectionEnd) {
    const v = ta.value, p = ta.selectionStart, s = v.lastIndexOf("\n", p - 1) + 1, m = v.slice(s, p).match(/^([ \t]*)([-*+]|\d+[.)])\s(.*)$/);
    if (!m) return;
    e.preventDefault();
    const lineEnd = v.indexOf("\n", p) < 0 ? v.length : v.indexOf("\n", p);
    if (!m[3].trim() && p === lineEnd) {
      if (m[1]) taRep(ta, m[1].replace(/(\t| {1,4})$/, "") + m[2] + " ", s, p);
      else taRep(ta, "", s, p);
    } else {
      const n = /\d/.test(m[2]) ? (parseInt(m[2]) + 1) + m[2].slice(-1) : m[2];
      taRep(ta, "\n" + m[1] + n + " ", p, p);
    }
  }
});

addEventListener("keydown", e => { if (!$("#edit").hidden && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); edSave(); } });
addEventListener("beforeunload", e => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

$("#editBtn").onclick = () => edOpen(null);
$("#eClose").onclick = () => edClose();
$("#eSave").onclick = edSave;

// ---- 하위 페이지 추가 ----
$("#swNew").onclick = () => { more(false); if (cur && EDITABLE(cur.f)) newPage(cur); };
// 새 페이지: P 아래(없으면 맨 위)에 만든다
async function newPage(P) {
  if (READONLY) { bStat("토큰이 없어 읽기만 돼요.", true); return; }
  const name = (prompt(P ? "새 하위 페이지 이름 (" + P.t + " 아래)" : "새 페이지 이름") || "").trim().replace(/\s+/g, " ");
  if (!name) return;
  if (/[\\/#|^\[\]:*?"<>]/.test(name) || name.startsWith(".")) { bStat("이름에 쓸 수 없는 글자가 있어요: \\ / # | ^ [ ] : * ? \" < >", true); return; }
  const f = (P ? P.f + "/" : ROOT ? ROOT + "/" : "") + name;
  if (BY_F.has(f)) { bStat("'" + name + "'은(는) 그 자리에 이미 있어요.", true); return; }   // 다른 폴더의 같은 이름은 된다(링크는 경로로 건다)
  const text = "- \n";
  // 화면 먼저: 목록과 본문에 바로 보이고, 저장은 목록 조작과 같은 줄(js/tree.js의 TQ)에 세운다 — 만든 뒤 바로 옮기거나 이름을 바꿔도 차례가 맞는다
  if (TQDEAD) return;
  const ui = uiSnap();
  NAMES_ALL.push(name);
  const d = registerDoc(f, 0);
  FILES[f] = clean(text);
  if (P) { OPEN.add(P.f); saveOpen(); }
  redraw(d);
  tqPush({ done: "새 페이지를 만들었어요.", ui, run: async () => {
    const { r, j } = await putFile(f + ".md", text, null);
    if (j && j.net) return { net: true };
    if (!r || !r.ok) return { error: (j && j.error) || "만들지 못했어요." };
    if (BY_F.get(d.f) === d) keepSaved(d.f, text);
    if (cur === d && $("#edit").hidden && d.f === f) setTimeout(() => edOpen(null), 0);   // 저장되면 바로 쓸 수 있게 편집 창을 연다
    return {};
  } });
}

// ---- 체크박스(- [ ]) 누르기: 그 줄의 원문만 바꿔 바로 저장한다 ----
async function cbToggle(box) {
  // 화면 먼저: 체크는 누른 그대로 두고, 그 줄만 고치는 저장을 뒤의 줄(TQ)에 세운다. 실패하면 그 줄만 되돌린다
  const d = cur, want = box.checked, n = +box.dataset.line, undo = () => { box.checked = !want; };
  if (!d || !EDITABLE(d.f) || box.closest(".sub") || (ED && ED.d === d) || TQDEAD) return undo();
  const src = (FILES[d.f] || "").split("\n")[n], re = /^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX](\])/;
  if (src == null || !re.test(src)) return undo();
  const now = src.replace(re, "$1" + (want ? "x" : " ") + "$2");
  const setLine = (from, to) => { const L = (FILES[d.f] || "").split("\n"); if (L[n] !== from) return false; L[n] = to; FILES[d.f] = L.join("\n"); INDEX = null; BACKLINKS = null; return true; };
  setLine(src, now);
  const path = d.f + ".md"; let tried = null;   // 경로는 누른 때의 것: 뒤에 줄 선 이름 바꾸기가 화면의 경로를 먼저 바꿔 둔다. tried = 보냈지만 대답을 못 받은 글
  tqPush({ done: "", ui: uiSnap(), run: async () => {
    const back = msg => {
      if (BY_F.get(d.f) === d && setLine(now, src) && cur === d) { const y = scrollY; redraw(d); scrollTo(0, y); }
      setTimeout(() => bStat(msg, true), 0);
      return { quiet: true };
    };
    const { r, j } = await getFile(path);
    if (j && j.net) return { net: true };
    if (!r || !r.ok || typeof j.text !== "string" || !j.sha) return back((j && j.error) || ("체크를 저장하지 못했어요."));
    const raw = j.text.replace(/\r\n/g, "\n"), L = raw.split("\n");
    if (raw === tried) { if (BY_F.get(d.f) === d) keepSaved(d.f, raw); return { quiet: true }; }   // 앞서 보낸 것이 닿아 있었다
    let k = rawLineOf(raw, n);
    if (L[k] !== src) { k = L.indexOf(src); if (k < 0 || k !== L.lastIndexOf(src)) return back("그 사이 글이 바뀌어 체크를 저장하지 못했어요. 새로고침한 뒤 다시 눌러 주세요."); }
    L[k] = now;
    const text = L.join("\n"), s2 = await putFile(path, text, j.sha);
    if (s2.j && s2.j.net) { tried = text; return { net: true }; }
    if (!s2.r || !s2.r.ok) return back((s2.j && s2.j.error) || "체크를 저장하지 못했어요.");
    if (BY_F.get(d.f) === d) keepSaved(d.f, text);
    return { quiet: true };
  } });
}
