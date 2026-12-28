// GUI 표 편집기 (#tEd): 원문 편집 툴바(새 표 만들기·커서 위 표 고치기) + 읽기 화면의 표 바로 고치기
let TE = null;
const tCells = l => l.trim().replace(/\\\|/g, "\x01").replace(/^\||\|$/g, "").split("|").map(c => c.trim().replace(/\x01/g, "|"));
const isRow = l => /^\s*\|/.test(l), isSep = l => /^\s*\|[\s:|-]*-[\s:|-]*$/.test(l);

function tRead() { if (!TE) return; $("#tGrid").querySelectorAll("input").forEach(x => { TE.cells[+x.dataset.r][+x.dataset.c] = x.value; }); }
function tDraw(fr, fc) {
  $("#tGrid").innerHTML = TE.cells.map((row, r) => "<tr>" + row.map((v, c) => `<td><input data-r="${r}" data-c="${c}" value="${escH(v)}" placeholder="${r ? "" : "제목"}" autocomplete="off" spellcheck="false"></td>`).join("") + "</tr>").join("");
  const x = $("#tGrid").querySelector(`input[data-r="${fr ?? TE.r}"][data-c="${fc ?? TE.c}"]`); if (x) x.focus();
}
const tStat = (t, bad) => { const s = $("#tStat"); s.textContent = t || ""; s.classList.toggle("bad", !!bad); };
function tOpen(cells, done, canDrop) {
  TE = { cells, r: cells.length > 1 ? 1 : 0, c: 0, done, orig: JSON.stringify(cells) };
  $("#tEd").querySelector('[data-t="drop"]').hidden = !canDrop;
  tStat(""); $("#tSave").disabled = false;
  $("#tEd").hidden = false; document.documentElement.style.overflow = "hidden"; tDraw(0, 0);
}
const tDirty = () => { if (!TE) return false; tRead(); return JSON.stringify(TE.cells) !== TE.orig; };
// lines: 줄 배열 = 저장, null = 표 지우기, undefined = 버리고 닫기. 저장·지우기는 done이 끝난 뒤에 닫고, done이 false를 주면(저장 실패) 칸을 그대로 둔 채 열어 둔다
async function tClose(lines) {
  if (!TE || TE.busy) return;
  const t = TE;
  if (lines === undefined) {
    if (tDirty() && !confirm("고친 칸을 버리고 닫을까요?")) return;
  } else {
    t.busy = true; $("#tSave").disabled = true;
    let ok = false;
    try { ok = await t.done(lines); } catch (e) { tStat("저장하지 못했어요.", true); }
    t.busy = false; $("#tSave").disabled = false;
    if (ok === false || TE !== t) return;
  }
  TE = null;
  $("#tEd").hidden = true;
  if ($("#edit").hidden) document.documentElement.style.overflow = "";
  if (lines === undefined) t.done(undefined);
}
function tLines() {
  tRead();
  const n = Math.max(...TE.cells.map(r => r.length)), esc = v => (v || "").replace(/\n/g, " ").replace(/\|/g, "\\|").trim() || " ";
  const rows = TE.cells.filter((r, i) => i === 0 || r.some(v => v.trim()));
  if (rows.length < 2) rows.push(Array(n).fill(""));
  const line = r => "| " + Array.from({ length: n }, (_, i) => esc(r[i])).join(" | ") + " |";
  return [line(rows[0]), "|" + " --- |".repeat(n), ...rows.slice(1).map(line)];
}

$("#tGrid").addEventListener("focusin", e => { const x = e.target.closest("input"); if (x && TE) { TE.r = +x.dataset.r; TE.c = +x.dataset.c; } });
$("#tGrid").addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.isComposing || !TE) return;
  e.preventDefault(); tRead();
  if (TE.r === TE.cells.length - 1) TE.cells.push(TE.cells[0].map(() => ""));
  tDraw(TE.r + 1, TE.c);
});
$("#tEd").querySelector(".tbar").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !TE) return; tRead();
  const C = TE.cells, n = C[0].length, { r, c } = TE;
  switch (b.dataset.t) {
    case "row": C.splice(r + 1, 0, Array(n).fill("")); return tDraw(r + 1, c);
    case "col": C.forEach(x => x.splice(c + 1, 0, "")); return tDraw(r, c + 1);
    case "delrow": if (C.length > 2 && r > 0) { C.splice(r, 1); return tDraw(Math.min(r, C.length - 1), c); } return bStat("제목 줄과 마지막 한 줄은 남겨 둬요.");
    case "delcol": if (n > 1) { C.forEach(x => x.splice(c, 1)); return tDraw(r, Math.min(c, n - 2)); } return;
    case "drop": if (confirm("이 표를 지울까요?")) tClose(null); return;
  }
});
$("#tSave").onclick = () => tClose(tLines());
$("#tClose").onclick = () => tClose(undefined);

const blank3 = () => [["", ""], ["", ""], ["", ""]];
function parseTableLines(ls) {
  const rows = ls.map(tCells).filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
  if (!rows.length) return blank3();
  const n = Math.max(1, ...rows.map(r => r.length));
  const norm = rows.map(r => Array.from({ length: n }, (_, i) => r[i] || ""));
  if (norm.length < 2) norm.push(Array(n).fill(""));
  return norm;
}

function lineAt(t) {
  const v = t.value, p = t.selectionStart, s = v.lastIndexOf("\n", p - 1) + 1;
  const e0 = v.indexOf("\n", p), e = e0 < 0 ? v.length : e0;
  return { v, p, s, e, l: v.slice(s, e) };
}
function inTable(t) { return isRow(lineAt(t).l); }

function syncTableBtn() {
  const b = $("#eTblBtn"); if (!b || ta.disabled) return;
  const on = inTable(ta);
  b.textContent = on ? "표 편집" : "표";
  b.classList.toggle("on", on);
}

function tableNew(t) {
  const p = t.selectionStart;
  tOpen(blank3(), lines => {
    t.focus(); if (!lines) return;
    const { v, s, e, l } = lineAt(t);
    const blankBullet = !l.replace(/^[ \t]*(?:[-*+]\s*)?/, "").trim();
    const at0 = blankBullet ? s : p, at1 = blankBullet ? e : p;
    const pre = at0 === 0 || v[at0 - 1] === "\n" ? (at0 > 1 && v[at0 - 2] !== "\n" ? "\n" : "") : "\n\n";
    const post = v[at1] === "\n" || at1 === v.length ? "\n" : "\n\n";
    const insTxt = pre + lines.join("\n") + post;
    taRep(t, insTxt, at0, at1);
  }, false);
}

function tableFromRaw(t) {
  if (!inTable(t)) { tableNew(t); return; }
  const T = tableOf(t), ls = t.value.slice(T.a, T.b).split("\n");
  tOpen(parseTableLines(ls), lines => {
    t.focus(); if (lines === undefined) return;
    const rep = lines ? lines.join("\n") : "";
    if (rep !== t.value.slice(T.a, T.b)) taRep(t, rep, T.a, T.b);
  }, true);
}

// 읽기 화면의 표 바로 고치기. 표의 자리는 줄 번호가 아니라 표의 줄 글자로 찾는다(그 사이 다른 기기가 위쪽 줄 수를 바꿨을 수 있다)
function tableSpan(L, first, hint) {
  let k0 = L[hint] === first ? hint : L.indexOf(first);
  if (k0 < 0 || (L[hint] !== first && k0 !== L.lastIndexOf(first))) return null;
  while (k0 > 0 && isRow(L[k0 - 1])) k0--;
  let k1 = k0; while (k1 < L.length && isRow(L[k1])) k1++;
  return k1 > k0 ? [k0, k1] : null;
}
// keep = 저장에 실패해 되살리는 칸들(있으면 그 칸으로 연다)
async function tableEditDirect(cleanLineIdx, keep) {
  if (!cur || !EDITABLE(cur.f)) return;
  const d = cur, path = d.f + ".md", first = (FILES[d.f] || "").split("\n")[cleanLineIdx];
  bStat("표를 불러오는 중…", false, true);
  await tqIdle();
  const { r, j } = await getFile(path);
  if (!r || !r.ok || typeof j.text !== "string") {
    bStat((j && j.error) || ("표를 불러오지 못했어요."), true);
    return;
  }
  bStat("");
  const raw = j.text.replace(/\r\n/g, "\n"), sha = j.sha, L = raw.split("\n");
  const span = first == null ? null : tableSpan(L, first, rawLineOf(raw, cleanLineIdx));
  if (!span) {
    if (clean(raw) !== FILES[d.f]) { FILES[d.f] = clean(raw); INDEX = null; BACKLINKS = null; if (cur === d) redraw(d); bStat("그 사이 글이 바뀌어 다시 그렸어요. 표를 다시 눌러 주세요.", true); }
    else edOpen(null);
    return;
  }
  const [k0, k1] = span, orig = L.slice(k0, k1);
  const splice = (M, a, b, lines) => {
    const L2 = M.slice();
    if (lines) L2.splice(a, b - a, ...lines);
    else { L2.splice(a, b - a); if (!(L2[a - 1] || "").trim() && !(L2[a] || "").trim()) L2.splice(a, 1); }
    return L2.join("\n").replace(/\n*$/, "\n");
  };
  tOpen(keep || parseTableLines(orig), lines => {
    if (lines === undefined) return;
    // 화면 먼저: 창을 닫고 표를 바로 바꾼 뒤 저장은 뒤의 줄(TQ)에서. 실패하면 표를 되돌리고 고친 칸으로 편집기를 다시 연다
    if (TQDEAD) return false;
    const cells = TE.cells.map(r => r.slice()), before = FILES[d.f];
    let text = splice(L, k0, k1, lines);
    const shown = clean(text);
    FILES[d.f] = shown; INDEX = null; BACKLINKS = null;
    if (cur === d) { const y = scrollY; redraw(d); scrollTo(0, y); }
    tqPush({ done: lines ? "표 저장됨" : "표를 지웠어요", ui: uiSnap(), run: async () => {
      let s2 = await putFile(path, text, sha), msg = "";
      if (s2.r && s2.r.status === 409) {
        // 그 사이 다른 곳에서 파일이 바뀌었다: 새 원문에서 같은 표를 찾아 그 자리에 다시 얹는다
        const g = await getFile(path), M = g.r && g.r.ok && typeof g.j.text === "string" ? g.j.text.replace(/\r\n/g, "\n").split("\n") : null, at = M ? M.indexOf(orig[0]) : -1;
        if (g.j && g.j.net) return { net: true };
        if (M && at >= 0 && at === M.lastIndexOf(orig[0]) && !orig.some((l, i) => M[at + i] !== l) && !isRow(M[at + orig.length] || "")) {
          text = splice(M, at, at + orig.length, lines); s2 = await putFile(path, text, g.j.sha);
        } else msg = "그 사이 다른 곳에서 이 표가 바뀌었어요.";
      }
      if (!msg && s2.j && s2.j.net) return { net: true };   // 연결이 끊겼다: 표는 고친 채로 두고, 이어지면 다시 보낸다(tree.js의 tqRun)
      if (!msg && s2.r && s2.r.ok) {
        if (BY_F.get(d.f) === d) { keepSaved(d.f, text); if (FILES[d.f] === shown && clean(text) !== shown) { FILES[d.f] = clean(text); if (cur === d) redraw(d); } }
        return {};
      }
      msg = msg || (s2.j && s2.j.error) || "표를 저장하지 못했어요.";
      if (BY_F.get(d.f) === d && FILES[d.f] === shown) { FILES[d.f] = before; INDEX = null; BACKLINKS = null; }
      setTimeout(async () => {
        if (cur !== d) return bStat("'" + d.t + "'의 " + msg, true, true);
        redraw(d);
        const at = (FILES[d.f] || "").split("\n").indexOf(orig[0]);
        if (!lines || at < 0 || !$("#tEd").hidden) return bStat(msg, true, true);
        await tableEditDirect(at, cells);
        if (TE) { tStat(msg + " 고친 칸을 되살렸어요. 다시 저장해 주세요.", true); TE.orig = ""; }
      }, 0);
      return { quiet: true };
    } });
    return true;
  }, true);
}

function tableOf(t) {
  const { v, s, e } = lineAt(t); let a = s, b = e;
  while (a > 0) { const ps = v.lastIndexOf("\n", a - 2) + 1; if (!isRow(v.slice(ps, a - 1))) break; a = ps; }
  while (b < v.length) { const ne = v.indexOf("\n", b + 1), le = ne < 0 ? v.length : ne; if (!isRow(v.slice(b + 1, le))) break; b = le; }
  const cells = []; let off = a, n = 0, r = 0;
  for (const line of v.slice(a, b).split("\n")) {
    if (!isSep(line)) {
      const P = []; for (let i = 0; i < line.length; i++) if (line[i] === "|" && line[i - 1] !== "\\") P.push(i);
      const row = [], last = /\|\s*$/.test(line) && P.length > 1 ? P.length - 1 : P.length;
      for (let k = 0; k < last; k++) {
        const x = P[k] + 1, y = k + 1 < P.length ? P[k + 1] : line.length;
        const txt = line.slice(x, y), cs = x + (txt.length - txt.trimStart().length), ce = y - (txt.length - txt.trimEnd().length);
        row.push({ x: off + x, y: off + y, cs: off + cs, ce: off + Math.max(cs, ce), r });
      }
      if (!r) n = row.length; cells.push(...row); r++;
    }
    off += line.length + 1;
  }
  return { a, b, cells, n };
}

function tableTab(t, back) {
  const { l, p } = lineAt(t); if (!isRow(l) || isSep(l)) return false;
  const T = tableOf(t), C = T.cells; let i = C.findIndex(c => p >= c.x && p <= c.y); if (i < 0) i = back ? 0 : -1;
  const j = i + (back ? -1 : 1);
  if (j < 0) return true;
  if (j >= C.length) { const row = "\n|" + "  |".repeat(Math.max(1, T.n)); taRep(t, row, T.b, T.b); t.setSelectionRange(T.b + 3, T.b + 3); return true; }
  const c = C[j]; if (c.ce > c.cs) t.setSelectionRange(c.cs, c.ce); else { const q = Math.min(c.x + 1, c.y); t.setSelectionRange(q, q); }
  return true;
}

function addCol(t) {
  const T = tableOf(t), v = t.value, out = v.slice(T.a, T.b).split("\n").map(l => (/\|\s*$/.test(l) ? l.replace(/\s*$/, "") : l.replace(/\s*$/, "") + " |") + (isSep(l) ? " --- |" : "  |")).join("\n");
  taRep(t, out, T.a, T.b);
  const first = out.split("\n")[0], c = T.a + first.length - 2; t.setSelectionRange(c, c);
}

function addRow(t) {
  const T = tableOf(t), { v, e, l } = lineAt(t), n = Math.max(1, T.n);
  let at = e; if (!isSep(l) && T.cells.length && T.cells[0].x >= lineAt(t).s && T.cells[0].x <= e) { const ne = v.indexOf("\n", e + 1), le = ne < 0 ? v.length : ne; if (isSep(v.slice(e + 1, le))) at = le; }
  taRep(t, "\n|" + "  |".repeat(n), at, at); t.setSelectionRange(at + 3, at + 3);
}

// ---- 표 안에서 바로 고치기 ----
// 읽는 화면의 칸을 누르면 그 자리에서 고친다. Tab·Shift+Tab = 옆 칸, Enter = 아래 칸, 마지막 칸에서 Tab = 새 행, Esc = 그 칸 취소.
// 표를 떠나면(다른 곳을 누르면) 그동안 고친 칸을 한 번에 저장한다: 화면 먼저, 커밋은 뒤의 줄(TQ)에서.
// 고친 줄만 다시 쓰고 나머지 줄·구분 줄(정렬 표시)은 원문 그대로 둔다.
let TC = null, TCSTALE = false;
const tcBody = () => $("#noteBody") || document.body;
const tcEsc = v => (v || "").replace(/\n/g, " ").replace(/\\\|/g, "|").replace(/\|/g, "\\|").trim();
const tcLine = r => "| " + r.map(v => tcEsc(v) || " ").join(" | ") + " |";
const tcHtml = v => inline(tcEsc(v)).replace(/\\\|/g, "|");

function tcStart(td) {
  const wrap = td.closest(".tblwrap"), d = cur;
  if (!wrap || !d || !EDITABLE(d.f) || wrap.closest(".sub") || TQDEAD) return;
  if (TCSTALE) {   // 앞서 고친 표 때문에 줄 번호가 어긋나 있다: 다시 그린 뒤 같은 칸을 찾는다
    const ws = [...tcBody().querySelectorAll(".tblwrap")].filter(w => !w.closest(".sub")), wi = ws.indexOf(wrap), tr0 = td.parentElement, ri = [...tr0.parentElement.children].indexOf(tr0), ci = [...tr0.children].indexOf(td);
    tcRedraw(d);
    const w2 = [...tcBody().querySelectorAll(".tblwrap")].filter(w => !w.closest(".sub"))[wi], t2 = w2 && w2.querySelectorAll("tr")[ri];
    td = t2 && t2.children[ci]; if (!td) return;
    return tcStart(td);
  }
  const L = (FILES[d.f] || "").split("\n"), trs = [...wrap.querySelectorAll("tr")];
  let a = +trs[0].dataset.line, b = a; while (b < L.length && isRow(L[b])) b++;
  const lines = L.slice(a, b), n = Math.max(...trs.map(t => t.children.length));
  const rows = trs.map(t => { const k = +t.dataset.line - a, c = tCells(lines[k] || ""); return { k, cells: Array.from({ length: n }, (_, i) => c[i] || ""), was: null }; });
  rows.forEach(r => { r.was = r.cells.join("\x01"); });
  const sk = lines.findIndex(isSep), sp = sk < 0 ? [] : tCells(lines[sk]);
  TC = { d, wrap, a, lines, rows, n, td: null, ta: null, timer: 0, sep: Array.from({ length: n }, (_, i) => /^:?-+:?$/.test(sp[i] || "") ? sp[i] : "---"), struct: false, drop: false, hist: [], redo: [] };
  wrap.classList.add("live");
  tcMove(td);
}
function tcPos(td) { const tr = td.parentElement; return [[...tr.parentElement.children].indexOf(tr), [...tr.children].indexOf(td)]; }
function tcLeave() {   // 지금 칸의 글상자를 걷고 칸에 값을 적는다
  if (!TC || !TC.td) return;
  const [r, c] = tcPos(TC.td);
  if (TC.ta.value !== TC.ta.dataset.was) { tcPush(); TC.rows[r].cells[c] = TC.ta.value.replace(/\r/g, "").trim().replace(/\n/g, "<br>"); }   // 칸 안의 줄바꿈(Shift+Enter)은 원문에 <br>로 적는다
  TC.td.classList.remove("ed"); TC.td.innerHTML = tcHtml(TC.rows[r].cells[c]); mathRun(TC.td);
  TC.td = TC.ta = null;
}
function tcMove(td) {
  clearTimeout(TC.timer); TC.moving = true;
  tcLeave();
  const [r, c] = tcPos(td), x = document.createElement("textarea");
  x.className = "tcin"; x.rows = 1; x.spellcheck = false; x.value = TC.rows[r].cells[c].replace(/<br\s*\/?>/gi, "\n"); x.dataset.was = x.value;
  // 글상자를 보이지 않는 같은 글(.tcw::after) 위에 겹쳐, 고치는 칸도 보통 칸처럼 글 길이에 맞춰 자리를 잡는다(열 너비를 못 박지 않는다)
  const wr = document.createElement("div"); wr.className = "tcw"; wr.dataset.v = x.value; wr.appendChild(x);
  td.classList.add("ed"); td.textContent = ""; td.appendChild(wr);
  TC.td = td; TC.ta = x;
  const fit = () => { wr.dataset.v = x.value; };
  x.addEventListener("input", fit);
  x.addEventListener("blur", () => { if (TC && TC.ta === x && !TC.moving) TC.timer = setTimeout(function chk() { if (!TC) return; const m = $("#cMenu"); if (m && !m.hidden) TC.timer = setTimeout(chk, 180); else tcEnd(); }, 180); });   // 행·열 메뉴가 떠 있는 동안은 끝내지 않는다
  x.addEventListener("keydown", tcKey);
  x.focus({ preventScroll: true }); x.setSelectionRange(x.value.length, x.value.length); fit();
  td.scrollIntoView({ block: "nearest", inline: "nearest" });
  TC.moving = false;
}
function tcKey(e) {
  if (!TC || e.isComposing) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === "KeyZ" || e.code === "KeyY")) {
    const back = !(e.code === "KeyY" || e.shiftKey);
    if (back && TC.ta.value !== TC.ta.dataset.was) return;   // 지금 칸에서 친 글자는 브라우저의 되돌리기가 먼저
    e.preventDefault(); e.stopPropagation(); tcUndo(back); return;
  }
  const trs = [...TC.wrap.querySelectorAll("tr")], [r, c] = tcPos(TC.td), n = TC.n;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); TC.ta.value = TC.ta.dataset.was; tcEnd(); return; }
  if (e.key === "Tab") {
    e.preventDefault();
    let i = r * n + c + (e.shiftKey ? -1 : 1);
    if (i < 0) return;
    if (i >= trs.length * n) {   // 마지막 칸에서 Tab = 새 행
      const tr = document.createElement("tr"); tr.innerHTML = "<td></td>".repeat(n);
      trs[trs.length - 1].after(tr); trs.push(tr);
      TC.rows.push({ k: -1, cells: Array(n).fill(""), was: null });
    }
    const t = trs[Math.floor(i / n)].children[i % n]; if (t) tcMove(t);
    return;
  }
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    const t = trs[r + 1] && trs[r + 1].children[c];
    t ? tcMove(t) : tcEnd();
  }
}
function tcRedraw(d) { TCSTALE = false; if (cur !== d) return; const y = scrollY; redraw(d); scrollTo(0, y); }
// 표 고치기를 끝내고 저장한다. 원문을 읽어 고치는 다른 곳(tqIdle)도 먼저 이것을 부른다
function tcEnd() {
  if (!TC) return;
  const T = TC; clearTimeout(T.timer);
  tcLeave(); TC = null; T.wrap.classList.remove("live");
  while (T.rows.length && T.rows[T.rows.length - 1].k < 0 && !T.rows[T.rows.length - 1].cells.some(v => v.trim())) T.rows.pop();   // 비워 둔 새 행은 버린다
  const d = T.d, orig = T.lines;
  let out = orig.slice(), changed = false;
  if (T.drop) { out = []; changed = true; }
  else if (T.struct) {   // 행·열을 넣거나 빼거나 옮겼다: 표 전체를 다시 쓴다(구분 줄의 정렬 표시는 열을 따라간다)
    out = [tcLine(T.rows[0].cells), "| " + T.sep.join(" | ") + " |", ...T.rows.slice(1).map(r => tcLine(r.cells))];
    changed = out.join("\n") !== orig.join("\n");
  } else T.rows.forEach(r => {
    if (r.k < 0) { out.push(tcLine(r.cells)); changed = true; }
    else if (r.cells.join("\x01") !== r.was) { out[r.k] = tcLine(r.cells); changed = true; }
  });
  // 표를 지울 때는 앞뒤 빈 줄이 겹치지 않게 하나를 함께 뺀다
  const put = (A, at) => { A.splice(at, orig.length, ...out); if (!out.length && !(A[at - 1] || "").trim() && !(A[at] || "").trim() && at < A.length) A.splice(at, 1); };
  if (!changed || BY_F.get(d.f) !== d) { if (T.wrap.querySelector("tr:not([data-line])")) tcRedraw(d); return; }
  const before = FILES[d.f], CL = before.split("\n");
  put(CL, T.a);
  const shown = CL.join("\n");
  FILES[d.f] = shown; INDEX = null; BACKLINKS = null;
  TCSTALE = true; setTimeout(() => { if (TCSTALE && !TC) tcRedraw(d); }, 220);   // 링크·줄 번호를 맞추려고 다시 그린다(다른 칸을 곧바로 누른 때는 그 뒤에)
  let tries = 0, tried = null;   // tried = 보냈지만 대답을 못 받은 저장 { a: 그 전 원문, b: 보낸 글 }
  const path = d.f + ".md";   // 경로는 고친 때의 것: 뒤에 줄 선 이름 바꾸기가 화면의 경로를 먼저 바꿔 둔다
  tqPush({ done: T.drop ? "표를 지웠어요" : "표 저장됨", ui: uiSnap(), run: async () => {
    const back = msg => {
      if (BY_F.get(d.f) === d && FILES[d.f] === shown) { FILES[d.f] = before; INDEX = null; BACKLINKS = null; if (!TC) tcRedraw(d); else TCSTALE = true; }
      setTimeout(() => bStat(msg, true, true), 0);
      return { quiet: true };
    };
    const saved = (a, b) => {
      if (BY_F.get(d.f) === d) keepSaved(d.f, b);
      if (typeof UNDO !== "undefined") { UNDO.push({ d, path, a, b }); REDO.length = 0; }   // 표 밖에서 Ctrl+Z = 이 저장을 되돌린다(js/img.js의 rawUndo)
      return {};
    };
    const g = await getFile(path);
    if (g.j && g.j.net) return { net: true };
    if (!g.r || !g.r.ok || typeof g.j.text !== "string" || !g.j.sha) return back((g.j && g.j.error) || "표 고친 것을 저장하지 못했어요.");
    const raw = g.j.text.replace(/\r\n/g, "\n"), M = raw.split("\n"), hint = rawLineOf(raw, T.a);
    if (tried && raw === tried.b) return saved(tried.a, tried.b);   // 앞서 보낸 것이 닿아 있었다
    let at = M[hint] === orig[0] ? hint : M.indexOf(orig[0]);
    if (at < 0 || (at !== hint && at !== M.lastIndexOf(orig[0])) || orig.some((l, i) => M[at + i] !== l) || isRow(M[at + orig.length] || ""))
      return back("그 사이 다른 곳에서 이 표가 바뀌어 고친 것을 저장하지 못했어요.");
    put(M, at);
    const text = M.join("\n"), s2 = await putFile(path, text, g.j.sha);
    if (s2.r && s2.r.ok) return saved(raw, text);
    if (s2.j && s2.j.net) { tried = { a: raw, b: text }; return { net: true }; }
    if (s2.r && s2.r.status === 409 && !tries++) return { conflict: true };
    return back((s2.j && s2.j.error) || "표 고친 것을 저장하지 못했어요.");
  } });
}
tcBody().addEventListener("click", e => {
  if (Date.now() - TLPAT < 600) return;
  const tb0 = e.target.closest && e.target.closest("[data-tc]");
  const td = tb0 || (e.target.closest && e.target.closest(".tblwrap td, .tblwrap th"));
  if (!td || td.classList.contains("ed") || td.closest(".sub") || !cur || !EDITABLE(cur.f)) return;
  const tb = e.target.closest("[data-tc]");
  if (tb) { e.preventDefault(); const w = tb.closest(".tblwrap"); if (!w || w.closest(".sub")) return; const k = tb.dataset.tc;
    if (k === "menu") { const t = tcCell(w), r = tb.getBoundingClientRect(); if (t) cmShow(r.left, r.bottom + 4, "표", tcItems(t)); }
    else if (k === "done") tcEnd();
    else if (k === "undo") { if (TC && TC.ta && TC.ta.value !== TC.ta.dataset.was) { TC.ta.value = TC.ta.dataset.was; tcMove(TC.td); } else if (TC && TC.hist.length) tcUndo(true); }
    else tcOp(tcCell(w, k), k);
    return; }
  if (e.target.closest("a, img, input, button, summary") || (typeof HIDE !== "undefined" && HIDE && e.target.closest("mark"))) return;   // 링크·그림·가린 답은 제 할 일을 한다
  if (!getSelection().isCollapsed) return;   // 글자를 끌어 고르는 중
  if (TC && TC.wrap === td.closest(".tblwrap")) return tcMove(td);   // 고치는 중인 표 안에서는 한 번 눌러 칸을 옮긴다
  // 읽는 화면의 표는 그냥 눌러서는 고쳐지지 않는다: PC는 칸을 우클릭(표 편집 모드), 폰은 칸을 길게 누르기
});
function tcEdit(td) {
  if (!td || !td.isConnected || td.closest(".sub") || !cur || !EDITABLE(cur.f)) return;
  if (TC && TC.wrap === td.closest(".tblwrap")) return tcMove(td);
  tcEnd(); tcStart(td);
}
// 폰: 칸을 길게 누르면(0.45초, 손가락이 움직이지 않을 때) 그 칸을 고친다
let TLP = null, TLPAT = 0, TPTYPE = "";
addEventListener("pointerdown", e => { TPTYPE = e.pointerType; }, true);
tcBody().addEventListener("pointerdown", e => {
  clearTimeout(TLP);
  if (e.pointerType === "mouse" || !e.isPrimary) return;
  const td = e.target.closest && e.target.closest(".tblwrap td, .tblwrap th");
  if (!td || td.classList.contains("ed") || td.closest(".sub") || !cur || !EDITABLE(cur.f) || e.target.closest("a, img, input, button")) return;
  const x = e.clientX, y = e.clientY, off = () => { clearTimeout(TLP); removeEventListener("pointermove", mv, true); removeEventListener("pointerup", off, true); removeEventListener("pointercancel", off, true); removeEventListener("scroll", off, true); };
  const mv = m => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 10) off(); };
  addEventListener("pointermove", mv, true); addEventListener("pointerup", off, true); addEventListener("pointercancel", off, true); addEventListener("scroll", off, true);
  TLP = setTimeout(() => { off(); TLPAT = Date.now(); try { getSelection().removeAllRanges(); } catch (e2) {} tcEdit(td); }, 450);
});
// 길게 누른 뒤 따라오는 메뉴·누름은 삼킨다(안드로이드는 길게 누르면 contextmenu가 온다)
tcBody().addEventListener("contextmenu", e => { if (TPTYPE !== "mouse" && e.target.closest && e.target.closest(".tblwrap td, .tblwrap th")) { e.preventDefault(); e.stopImmediatePropagation(); if (Date.now() - TLPAT > 1500 && !e.target.closest(".ed")) tcEdit(e.target.closest("td, th")); } }, true);
tcBody().addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest("[data-tc]")) e.preventDefault(); });   // 단추를 눌러도 고치던 칸의 초점을 지킨다
window.addEventListener("hashchange", () => tcEnd());

// ---- 행·열 넣기·옮기기·지우기 (2단계) ----
// 단추가 가리키는 칸: 고치던 칸, 없으면 마지막 행의 첫 칸(＋ 열은 제목 줄의 마지막 칸)
function tcCell(wrap, k) {
  if (TC && TC.wrap === wrap && TC.td) return TC.td;
  const trs = wrap.querySelectorAll("tr"); if (!trs.length) return null;
  return k === "col" ? trs[0].lastElementChild : (trs[trs.length - 1] || trs[0]).firstElementChild;
}
function tcRender() {
  TC.n = TC.rows[0].cells.length;
  TC.wrap.querySelector("table").innerHTML = TC.rows.map((r, i) => "<tr>" + r.cells.map(v => `<${i ? "td" : "th"}>${tcHtml(v)}</${i ? "td" : "th"}>`).join("") + "</tr>").join("");
  mathRun(TC.wrap);
}
function tcOp(td, op) {
  if (!td || !td.isConnected) return;
  const wrap = td.closest(".tblwrap");
  if (!TC || TC.wrap !== wrap) { tcEnd(); tcStart(td); if (!TC) return; }
  else if (td !== TC.td) tcMove(td);
  clearTimeout(TC.timer); TC.moving = true;
  let [r, c] = tcPos(TC.td);
  tcLeave();
  tcPush();
  const R = TC.rows, S = TC.sep, n = R[0].cells.length, row = () => ({ k: -1, cells: Array(n).fill(""), was: null });
  const swapR = (a, b) => { [R[a], R[b]] = [R[b], R[a]]; }, swapC = (a, b) => { R.forEach(x => { [x.cells[a], x.cells[b]] = [x.cells[b], x.cells[a]]; }); [S[a], S[b]] = [S[b], S[a]]; };
  const addC = at => { R.forEach(x => x.cells.splice(at, 0, "")); S.splice(at, 0, "---"); };
  switch (op) {
    case "rowAbove": R.splice(Math.max(1, r), 0, row()); r = Math.max(1, r); break;
    case "rowBelow": R.splice(r + 1, 0, row()); r++; break;
    case "rowEnd": R.push(row()); r = R.length - 1; c = 0; break;
    case "rowUp": if (r > 1) { swapR(r, r - 1); r--; } break;
    case "rowDown": if (r > 0 && r < R.length - 1) { swapR(r, r + 1); r++; } break;
    case "rowDel": if (r > 0 && R.length > 2) { R.splice(r, 1); r = Math.min(r, R.length - 1); } break;
    case "colLeft": addC(c); break;
    case "colRight": addC(c + 1); c++; break;
    case "colEnd": addC(n); c = n; r = 0; break;
    case "colL": if (c > 0) { swapC(c, c - 1); c--; } break;
    case "colR": if (c < n - 1) { swapC(c, c + 1); c++; } break;
    case "colDel": if (n > 1) { R.forEach(x => x.cells.splice(c, 1)); S.splice(c, 1); c = Math.min(c, n - 2); } break;
  }
  TC.struct = true;
  tcRender();
  tcMove(TC.wrap.querySelectorAll("tr")[r].children[c]);
}
function tcDrop(td) {
  if (!td || !td.isConnected || !confirm("이 표를 지울까요?")) return;
  if (!TC || TC.wrap !== td.closest(".tblwrap")) { tcEnd(); tcStart(td); if (!TC) return; }
  TC.drop = true; tcEnd();
}
function tcItems(td) {
  const tr = td.parentElement, trs = tr.parentElement.children, r = [...trs].indexOf(tr), c = [...tr.children].indexOf(td), nr = trs.length, nc = tr.children.length, op = k => () => tcOp(td, k);
  const live = TC && TC.wrap === td.closest(".tblwrap"), canU = live ? TC.hist.length || (TC.ta && TC.ta.value !== TC.ta.dataset.was) : typeof UNDO !== "undefined" && UNDO.length;
  return [
    canU && { t: "되돌리기", k: "Ctrl+Z", f: () => { if (TC && TC.ta && TC.ta.value !== TC.ta.dataset.was) { TC.ta.value = TC.ta.dataset.was; tcMove(TC.td.isConnected ? TC.td : td); } else if (TC && TC.hist.length) tcUndo(true); else rawUndo(true); } },
    canU && "-",
    r > 0 && { t: "위에 행 넣기", f: op("rowAbove") },
    { t: "아래에 행 넣기", f: op("rowBelow") },
    r > 1 && { t: "행 위로", f: op("rowUp") },
    r > 0 && r < nr - 1 && { t: "행 아래로", f: op("rowDown") },
    r > 0 && nr > 2 && { t: "행 지우기", danger: true, f: op("rowDel") },
    "-",
    { t: "왼쪽에 열 넣기", f: op("colLeft") },
    { t: "오른쪽에 열 넣기", f: op("colRight") },
    c > 0 && { t: "열 왼쪽으로", f: op("colL") },
    c < nc - 1 && { t: "열 오른쪽으로", f: op("colR") },
    nc > 1 && { t: "열 지우기", danger: true, f: op("colDel") },
    "-",
    { t: "표 지우기", danger: true, f: () => tcDrop(td) },
  ];
}

// ---- 3단계: 되돌리기 · 표 붙여 넣기 · 칸 안 줄바꿈 ----
// 고치는 동안의 되돌리기: 칸 값·행·열을 바꾸기 직전의 모습을 쌓아 두고 Ctrl+Z·Ctrl+Shift+Z(Ctrl+Y)로 오간다
const tcSnap = () => JSON.stringify({ rows: TC.rows, sep: TC.sep, struct: TC.struct });
function tcPush() { if (!TC) return; TC.hist.push(tcSnap()); if (TC.hist.length > 200) TC.hist.shift(); TC.redo.length = 0; }
function tcUndo(back) {
  if (!TC) return;
  clearTimeout(TC.timer); TC.moving = true;
  const td0 = TC.td, [r, c] = td0 ? tcPos(td0) : [0, 0];
  tcLeave();   // 지금 칸에 고친 글이 있으면 그것도 한 단계로 쌓인다(다시 하기 기록은 지워진다)
  const from = back ? TC.hist : TC.redo, to = back ? TC.redo : TC.hist;
  if (!from.length) { if (td0 && td0.isConnected) tcMove(td0); TC.moving = false; return; }
  const snap = from.pop(); to.push(tcSnap());
  const o = JSON.parse(snap); TC.rows = o.rows; TC.sep = o.sep; TC.struct = o.struct;
  tcRender();
  const trs = TC.wrap.querySelectorAll("tr"), tr = trs[Math.min(r, trs.length - 1)];
  tcMove(tr.children[Math.min(c, tr.children.length - 1)]);
}
// 엑셀·구글 시트·노션에서 복사한 표(탭·줄바꿈으로 나뉜 글): 따옴표로 싼 칸 안의 줄바꿈과 ""도 읽는다
function tsvRows(s) {
  const rows = []; let row = [], cell = "", q = false;
  s = s.replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && !cell) q = true;
    else if (ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
tcBody().addEventListener("paste", e => {
  if (!TC || e.target !== TC.ta) return;
  const txt = (e.clipboardData || window.clipboardData).getData("text/plain") || "";
  const G = tsvRows(txt.replace(/\n+$/, ""));
  if (G.length < 2 && (!G[0] || G[0].length < 2)) return;   // 칸 하나짜리 글은 그냥 붙인다
  e.preventDefault();
  clearTimeout(TC.timer); TC.moving = true;
  const [r, c] = tcPos(TC.td);
  TC.ta.value = TC.ta.dataset.was; tcLeave(); tcPush();
  const R = TC.rows, w = Math.max(...G.map(g => g.length));
  while (R[0].cells.length < c + w) { R.forEach(x => x.cells.push("")); TC.sep.push("---"); TC.struct = true; }
  const n = R[0].cells.length;
  G.forEach((g, i) => {
    if (!R[r + i]) R.push({ k: -1, cells: Array(n).fill(""), was: null });
    g.forEach((v, j) => { R[r + i].cells[c + j] = v.trim().replace(/\n/g, "<br>"); });
  });
  tcRender();
  tcMove(TC.wrap.querySelectorAll("tr")[r + G.length - 1].children[c + G[G.length - 1].length - 1]);
});
