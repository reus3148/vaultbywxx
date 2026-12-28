// 블록(노션처럼): 본문의 줄 하나하나(불릿·문단·코드·표·인용·페이지 줄 …)가 옮길 수 있는 블록이다. 제목은 그 섹션이 한 블록이다.
// - 옮기기: 꾹 눌러(0.4초) 끌거나, 마우스로는 줄 왼쪽에 뜨는 손잡이(⋮⋮)를 끈다. 놓일 자리에 줄이 보이고, 불릿의 끝에서는 오른쪽으로 밀면 그 아래로 들어간다
// - 고르기: 빈 데서부터 긁거나, 글을 긁다가 다른 줄로 넘어가면 줄째 골라진다. Shift+누르기 = 거기까지, Ctrl+누르기 = 하나씩. 폰은 메뉴의 '고르기' 뒤에 줄을 누른다
// - 고른 것: 끌어 옮기기, Alt+↑↓ 옮기기, Tab 들여쓰기, Ctrl+C·X·V·D, Delete, 맨 위에 뜨는 단추 줄
// 드는 것·놓일 자리 그리기·저장은 drag.js의 것(dragLift·secSwap)을 그대로 쓴다

// ---- 원문을 고치는 셈(화면 없이) ----
// 줄의 갈래: li = 불릿이거나 들여 쓴 줄, p = 맨 글, x = 붙여 쓰면 안 되는 것(제목·코드 울타리·인용·표·수식·가로줄), "" = 빈 줄
const blkKind = l => !l.trim() ? "" : /^(#{1,6}\s|\s*(```|~~~)|\s*>|\s*\||\s*\$\$|\s*(-{3,}|\*{3,}|_{3,})\s*$)/.test(l) ? "x" : /^[ \t]+\S|^([-*+]|\d+[.)])\s/.test(l) ? "li" : "p";
const blkLs = text => clean(text).replace(/\n+$/, "").split("\n");
const blkDep = l => { const w = /^[ \t]*/.exec(l)[0]; return (w.match(/\t/g) || []).length + Math.floor(w.replace(/\t/g, "").length / 2); };   // 그리는 쪽(md.js)과 같은 깊이 셈

// R(줄 범위 [a, b)들, 앞에서부터)의 줄을 한 묶음으로 모은다. ind를 주면 범위마다 첫 줄의 들여쓰기를 ind로 바꾼다(딸린 줄은 그만큼 따라간다)
function blkLines(L, R, ind) {
  const mv = [];
  R.forEach((r, i) => {
    let part = L.slice(r.a, r.b);
    const base = /^[ \t]*/.exec(part[0])[0];
    if (ind != null && ind !== base) part = part.map(l => !l.trim() ? "" : ind + (l.startsWith(base) ? l.slice(base.length) : l.trimStart()));
    if (i) {   // 떨어져 있던 것을 모을 때: 불릿끼리는 붙이고, 나머지는 빈 줄 하나를 둔다. 빈 줄만 사이에 두고 있던 것은 그대로 빈 줄 하나
      const gap = L.slice(R[i - 1].b, r.a);
      if (gap.length && (gap.every(l => !l.trim()) || !(blkKind(mv[mv.length - 1]) === "li" && blkKind(part[0]) === "li"))) mv.push("");
    }
    mv.push(...part);
  });
  return mv;
}

// 원문에서 R의 줄들을 빼고(없으면 빼지 않는다), mv(줄들)를 at줄 앞에 넣는다(mv가 null이면 넣지 않는다). → { text, line, n }: 새 글, 넣은 첫 줄, 넣은 줄 수. 바뀌는 것이 없으면 null
// 뺀 자리의 겹친 빈 줄은 하나로 줄이고, 넣는 자리는 이웃 줄에 맞춘다: 불릿과 불릿은 붙이고, 붙여 쓴 문단 사이에는 붙여 넣고, 그 밖에는 빈 줄 하나로 뗀다
function blkEditText(text, R, mv, at) {
  const L = blkLs(text), S = {}, rest = [];
  R = R.slice().sort((p, q) => p.a - q.a);
  if (R.some((r, i) => r.a < 0 || r.a >= r.b || r.b > L.length || (i && r.a < R[i - 1].b) || (mv && at > r.a && at < r.b))) return null;
  if (mv && (!mv.length || at < 0 || at > L.length)) return null;
  // 빼는 것의 바로 앞·뒤(빈 줄만 사이에 둔 곳)에 넣는 것은 제자리다
  if (mv) for (const r of R) { if (at < r.a && L.slice(at, r.a).every(l => !l.trim())) at = r.a; else if (at > r.b && L.slice(r.b, at).every(l => !l.trim())) at = r.b; }
  // 불릿은 빈 줄 건너의 목록에 붙는다(문단과 목록 사이에 놓은 불릿이 따로 떨어진 목록이 되지 않게)
  if (mv && blkKind(mv[0]) === "li" && !R.some(r => at === r.a || at === r.b)) {
    const K = i => i >= 0 && i < L.length ? blkKind(L[i]) : "";
    let dn = at, up = at - 1; while (dn < L.length && !L[dn].trim()) dn++; while (up >= 0 && !L[up].trim()) up--;
    if (dn > at && K(dn) === "li" && K(at - 1) !== "li") at = dn;
    else if (up < at - 1 && K(up) === "li" && K(at) && K(at) !== "li") at = up + 1;
  }
  let cut = false, k = 0;
  for (let i = 0; i <= L.length; i++) {
    if (mv && i === at) { rest.push(S); cut = false; }
    if (i === L.length) break;
    if (k < R.length && i === R[k].a) { i = R[k].b - 1; k++; cut = true; continue; }
    if (cut) { cut = false; const p = rest[rest.length - 1]; if (!L[i].trim() && (p === undefined || (p !== S && !p.trim()))) continue; }
    rest.push(L[i]);
  }
  let out = rest, line = -1;
  if (mv) {
    const j = rest.indexOf(S), nb = d => { const x = rest[j + d]; return x == null || !x.trim() ? null : x; };
    const need = d => {   // 그쪽 이웃과의 사이에 빈 줄이 있어야 하는가
      const x = nb(d); if (x == null) return false;
      const kx = blkKind(x), ke = blkKind(d < 0 ? mv[0] : mv[mv.length - 1]);
      if (kx === "li" && ke === "li") return false;
      if (kx === "p" && ke === "p") { const far = rest[j + 2 * d]; return !(nb(-d) != null || (typeof far === "string" && blkKind(far) === "p")); }
      return true;
    };
    const up = need(-1), dn = need(1);
    out = [...rest.slice(0, j), ...(up ? [""] : []), ...mv, ...(dn ? [""] : []), ...rest.slice(j + 1)];
    line = j + (up ? 1 : 0);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  if (out.join("\n") === L.join("\n")) return null;
  return { text: out.length ? out.join("\n") + "\n" : "", line, n: mv ? mv.length : 0 };
}
// R을 at줄 앞으로 옮긴다. ind = 놓인 자리의 들여쓰기(null이면 그대로)
const blkMoveText = (text, R, at, ind) => { R = R.slice().sort((p, q) => p.a - q.a); return R.length ? blkEditText(text, R, blkLines(blkLs(text), R, ind), at) : null; };

// 불릿 들여쓰기(dir = 1)·내어쓰기(-1): 딸린 줄까지 한 단계. 들여 쓸 윗 불릿이 없거나 더 내어 쓸 수 없으면 null
function blkDentText(text, R, dir, unit) {
  const L = blkLs(text); R = R.slice().sort((p, q) => p.a - q.a);
  if (!R.length) return null;
  for (let i = 0; i < R.length; i++) {
    const r = R[i], l = L[r.a] || "";
    if (!/^[ \t]*([-*+]|\d+[.)])\s/.test(l)) return null;
    if (dir < 0) { if (!/^[ \t]/.test(l)) return null; }
    else if (!(i && R[i - 1].b === r.a)) { const up = L[r.a - 1]; if (up == null || blkKind(up) !== "li" || blkDep(up) < blkDep(l)) return null; }
    for (let k = r.a; k < r.b; k++) if (L[k].trim()) L[k] = dir > 0 ? unit + L[k] : L[k].replace(/^(\t| {1,2})/, "");
  }
  return { text: L.join("\n") + "\n", line: R[0].a, n: R[R.length - 1].b - R[0].a };
}

// ---- 화면의 블록 ----
const BLK = "li[data-line], p[data-line], pre[data-line], hr[data-line], blockquote[data-line], .callout[data-line], div.math[data-line], .tblwrap[data-tline], [data-lv]";
// 그 자리(t)가 든 블록. 펼쳐 넣은 다른 문서의 글(.sub) 안이면 그것을 품은 이 문서의 블록
function blkOf(t) {
  let el = t && t.closest ? t.closest(BLK) : null;
  for (let s; el && (s = el.closest(".sub"));) el = s.parentElement && s.parentElement.closest(BLK);
  return el && $("#noteBody").contains(el) ? el : null;
}
const blkCan = el => !!el && el.isConnected && secCan() && blkOf(el) === el;
// 지금 문서의 블록들(적힌 순서): { el, a, b, ind, k, h, title }. [a, b) = 원문의 줄(불릿은 딸린 줄까지, 제목은 그 섹션, 끝의 빈 줄은 뺀다),
// ind = 첫 줄의 들여쓰기, k = 갈래(li·p·x·h), h = 제목의 높이, title = 문서의 제목 노릇을 하는 하나뿐인 #(옮기지 않는다)
function blkModel() {
  const text = FILES[cur.f] || "", L = blkLs(text), B = [], by = new Map();
  for (const el of $("#noteBody").querySelectorAll(BLK)) if (!el.closest(".sub")) B.push({ el, a: +(el.dataset.line != null ? el.dataset.line : el.dataset.tline), h: +el.dataset.lv || 0 });
  B.forEach((x, i) => {
    let b = L.length;
    for (let j = i + 1; j < B.length; j++) if (x.h ? B[j].h && B[j].h <= x.h : !x.el.contains(B[j].el)) { b = B[j].a; break; }
    while (b > x.a + 1 && !(L[b - 1] || "").trim()) b--;
    x.b = Math.max(b, x.a + 1); x.ind = /^[ \t]*/.exec(L[x.a] || "")[0]; x.k = x.h ? "h" : blkKind(L[x.a] || "") || "p";
    x.title = !!(x.h && x.el._sec && x.el._sec.classList.contains("top1"));
    by.set(x.el, x);
  });
  return { text, L, B, by, unit: /^\t/m.test(text) || !/^ {2,}\S/m.test(text) ? "\t" : "  " };
}
// 고른 것들(els)을 겹치지 않는 범위로: 다른 것 안에 든 것(고른 불릿의 딸린 불릿, 고른 제목의 섹션 안)은 뺀다
function blkRanges(M, els) {
  const R = [];
  for (const x of [...new Set(els)].map(el => M.by.get(el)).filter(Boolean).sort((p, q) => p.a - q.a || q.b - p.b)) if (!R.length || x.a >= R[R.length - 1].b) R.push(x);
  return R;
}
const blkFlat = R => R.some(r => r.h || r.k === "x");   // 들여 쓸 수 없는 것이 섞였다: 불릿 아래로는 넣지 않는다
const blkKidInd = (M, x) => { const c = M.by.get(x.el.querySelector(":scope > ul > li[data-line]")); return c && c.ind.length > x.ind.length ? c.ind : x.ind + M.unit; };

// 놓을 수 있는 자리들: { at, ind, x, py }. at = 그 줄 앞에 넣는다, ind = 놓인 뒤의 들여쓰기, x·py = 줄을 그을 자리(py는 문서 좌표).
// geo = 화면에 보이는 것만(끌 때). 아니면 모든 블록(위로·아래로 옮기기). 제목이 섞인 것(hs)은 제목 섹션의 앞·뒤에만 놓는다
function blkSlots(M, R, geo) {
  const out = [], hs = R.some(r => r.h), flat = blkFlat(R), sy = geo ? scrollY : 0;
  for (const x of M.B) {
    if (R.some(r => x.a >= r.a && x.a < r.b)) continue;
    const r = geo ? x.el.getBoundingClientRect() : null;
    if (r && !r.height) continue;   // 접힌 곳 안
    const put = (at, ind, px, y) => out.push({ at, ind, x: px, py: y + sy });
    if (x.h) {
      const sec = x.el._sec, open = !!sec && !sec.hidden, col = r ? r.left + 10 : 0;
      if (!x.title) put(x.a, "", col, r ? r.top - 2 : 0);
      if (hs) put(x.b, "", col, r ? (open ? sec.getBoundingClientRect().bottom : r.bottom) + 3 : 0);
      else if (geo && !open) put(x.b, "", col, r.bottom + 3);   // 접힌 제목의 아래 = 그 섹션의 끝
      else put(x.a + 1, "", r ? sec.getBoundingClientRect().left + parseFloat(getComputedStyle(sec).paddingLeft) : 0, r ? r.bottom + 2 : 0);   // 펴 둔 제목의 바로 아래 = 그 섹션의 맨 위
      continue;
    }
    if (hs || (flat && x.ind)) continue;
    const li = x.el.matches("li"), left = r ? r.left - (li ? 18 : 0) : 0;
    put(x.a, x.ind, left, r ? r.top - 1 : 0);
    put(x.b, x.ind, left, r ? r.bottom + 1 : 0);
    if (li && !flat) put(x.b, blkKidInd(M, x), left + 28, r ? r.bottom + 1 : 0);   // 그 불릿 아래(마지막 딸린 불릿으로)
  }
  return out;
}

// 블록들을 든다. 제목 하나만이면 섹션 옮기기(drag.js: 놓인 자리에 맞춰 제목의 높이를 고친다)에 맡긴다. tapT = 손가락으로 들었다 그 자리에서 놓으면 메뉴를 띄울 곳
function blkLift(els, x, y, type, moved, tapT) {
  if (SD || !secCan()) return false;
  const M = blkModel(), R = blkRanges(M, els), d = cur;
  if (!R.length || R.some(r => r.title)) return false;
  if (R.length === 1 && R[0].h) return secLift(R[0].el, x, y, type, moved);
  let cache = null;
  bhHide();
  return dragLift({
    els: R.flatMap(r => r.h && r.el._sec ? [r.el, r.el._sec] : [r.el]), xpick: true, moved,
    label: R.length > 1 ? "블록 " + R.length + "개" : (R[0].el.innerText || "").trim().split("\n")[0].slice(0, 40) || "블록",
    slots: () => { if (!cache) cache = blkSlots(M, R, true); for (const s of cache) s.y = s.py - scrollY; return cache; },
    drop: s => blkSwap(d, M, blkMoveText(M.text, R, s.at, blkFlat(R) ? null : s.ind), (R.length > 1 ? "블록 " + R.length + "개를" : "블록을") + " 옮겼어요", BS.size > 0),
    tap: tapT ? (px, py) => { if (tapT.isConnected) tapT.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: px, clientY: py })); } : null,
  }, x, y, type);
}
// 고친 글(r = blkEditText가 낸 것)을 화면에 넣고 저장한다. keep = 넣은 줄들을 고른 채로 둔다(이어서 또 옮길 수 있게)
function blkSwap(d, M, r, done, keep) {
  if (!r || cur !== d || FILES[d.f] !== M.text) return false;
  return secSwap(d, M.text, r.text, done, r.line < 0 ? () => bsSet([]) : () => blkShow(r.line, r.n, keep), true);
}
// 옮겨 간 줄들: 접힌 곳 안이면 펴고, 보이는 데로 옮기고, 잠깐 칠한다
function blkShow(line, n, keep) {
  const M = blkModel(), els = blkRanges(M, M.B.filter(x => x.a >= line && x.a < line + n).map(x => x.el)).map(x => x.el);
  if (!els.length) return bsSet([]);
  for (const el of els) unfold(el);
  syncFold();
  bsSet(keep ? els : []);
  requestAnimationFrame(() => {
    if (!els[0].isConnected) return;
    els[0].scrollIntoView({ block: "nearest" });
    if (!keep) for (const el of els) { el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 1400); }
  });
}

// 위로·아래로 한 칸: 같은 깊이의 바로 앞·뒤 자리로(없으면 한 단계 밖으로). 갈 곳이 없으면 null
function blkStepText(M, R, dir) {
  if (R.length === 1 && R[0].h) return null;   // 제목 하나는 섹션 옮기기(secNudgeTo)가 한다
  const edge = dir < 0 ? R[0].a : R[R.length - 1].b, base = R[0].ind, flat = blkFlat(R);
  const c = blkSlots(M, R, false).filter(s => (dir < 0 ? s.at < edge : s.at >= edge) && s.ind.length <= base.length)
    .sort((p, q) => dir * (p.at - q.at) || (q.ind === base) - (p.ind === base) || q.ind.length - p.ind.length);
  for (const s of c.slice(0, 16)) { const r = blkMoveText(M.text, R, s.at, flat ? null : s.ind); if (r) return r; }
  return null;
}

// 블록들(els)에 그 일을 한다: up·dn = 위로·아래로, in·out = 들여쓰기·내어쓰기, dup = 복제, del = 삭제, copy·cut = 원문 복사·잘라 내기, paste = 그 뒤에 붙여 넣기(arg = 글)
function blkRun(els, op, arg) {
  if (!cur || FILES[cur.f] == null) return false;
  const M = blkModel(), R = blkRanges(M, els), keep = BS.size > 0, n = R.length, what = n > 1 ? "블록 " + n + "개를" : "블록을";
  if (!n) return false;
  if (op === "copy" || op === "cut") copyText(blkLines(M.L, R, null).join("\n")).then(ok => { if (op === "copy" || !ok) bStat(ok ? what + " 복사했어요" : "복사하지 못했어요.", !ok); });
  if (op === "copy") return true;
  if (!secCan() || R.some(r => r.title)) return false;
  const one = n === 1 && R[0].h ? R[0].el : null;
  if (one && (op === "up" || op === "dn")) { const f = secNudgeTo(one, op === "up" ? -1 : 1); if (f) f(); return !!f; }
  let r = null, done = "";
  if (op === "up" || op === "dn") { r = blkStepText(M, R, op === "up" ? -1 : 1); done = what + " 옮겼어요"; }
  else if (op === "in" || op === "out") { r = blkDentText(M.text, R, op === "in" ? 1 : -1, M.unit); done = op === "in" ? "들여 썼어요" : "내어 썼어요"; }
  else if (op === "dup") { r = blkEditText(M.text, [], blkLines(M.L, R, null), R[n - 1].b); done = what + " 복제했어요"; }
  else if (op === "del" || op === "cut") { r = blkEditText(M.text, R, null, -1) || (R[0].a === 0 && R[n - 1].b >= M.L.length ? { text: "", line: -1, n: 0 } : null); done = what + (op === "cut" ? " 잘라 냈어요" : " 지웠어요"); }
  else if (op === "paste") { const mv = clean(arg).replace(/\n+$/, "").split("\n"); r = mv.join("").trim() ? blkEditText(M.text, [], mv, R[n - 1].b) : null; done = "붙여 넣었어요"; }
  return blkSwap(cur, M, r, done, keep);
}

// ---- 고르기 ----
const BS = new Set();   // 고른 블록들
let BANCH = null, BFOC = null;   // Shift로 늘릴 때의 처음·끝
let BBAR = null, BH = null, BHEL = null;   // 고른 것의 단추 줄, 손잡이, 손잡이가 붙은 블록
let BP = null, BNOSEL = false, BRAF = 0, BEAT = 0;   // 마우스로 누르고 있는 동안의 상태(아래 '긁어 고르기'), 글 고르기를 막는 중, 굴리는 시계, 삼킬 누름의 때
function bsSet(els, anchor) {
  const next = new Set(els);
  for (const el of BS) if (!next.has(el)) { el.classList.remove("bsel"); BS.delete(el); }
  for (const el of next) if (!BS.has(el)) { el.classList.add("bsel"); BS.add(el); }
  if (anchor !== undefined) BANCH = BFOC = anchor;
  if (!BS.size) BANCH = BFOC = null;
  bsBar();
}
const bsHas = el => !!el && [...BS].some(s => s === el || s.contains(el) || (s._sec && s._sec.contains(el)));   // 고른 것이거나 그 안(딸린 불릿·섹션의 글)
function bsBar() {
  if (!BBAR) return;
  const n = BS.size ? blkRanges(blkModel(), [...BS]).length : 0;
  BBAR.hidden = !n;
  if (!n) return;
  BBAR.style.setProperty("--poptop", $(".bar").getBoundingClientRect().bottom + 8 + "px");
  BBAR.querySelector("b").textContent = "블록 " + n + "개";
}
// 보이는 블록들의 제 줄(딸린 불릿은 뺀 높이), 문서 좌표. 긁어 고르기와 ↑↓로 고르기가 쓴다
function blkRows() {
  const out = [];
  for (const el of $("#noteBody").querySelectorAll(BLK)) {
    if (el.closest(".sub") || (el._sec && el._sec.classList.contains("top1"))) continue;
    const r = el.getBoundingClientRect(); if (!r.height) continue;
    const kid = el.matches("li") && [...el.children].find(c => c.tagName === "UL" && c.offsetHeight);
    out.push({ el, top: r.top + scrollY, bottom: (kid ? kid.getBoundingClientRect().top : r.bottom) + scrollY });
  }
  return out;
}
function bsRange(a, b) {   // a부터 b까지(보이는 순서)
  const rows = blkRows().map(r => r.el), i = rows.indexOf(a), j = rows.indexOf(b);
  if (i < 0 || j < 0) return bsSet([b], b);
  bsSet(rows.slice(Math.min(i, j), Math.max(i, j) + 1)); BFOC = b;
}
function bsStep(dir, grow) {   // ↑↓: 고른 것을 한 줄 옮긴다(Shift = 늘린다)
  const rows = blkRows().map(r => r.el), at = rows.indexOf(BFOC && BFOC.isConnected ? BFOC : [...BS][dir < 0 ? 0 : BS.size - 1]), to = rows[at + dir];
  if (at < 0 || !to) return;
  if (grow && BANCH && BANCH.isConnected) bsRange(BANCH, to); else bsSet([to], to);
  to.scrollIntoView({ block: "nearest" });
}
// 고른 것이 여럿일 때의 메뉴(menu.js의 cmOpen이 먼저 묻는다). 그 자리(t)가 고른 것 안이 아니면 null
function bsMenu(t) {
  if (BS.size < 2 || !bsHas(blkOf(t))) return null;
  const can = secCan(), M = blkModel(), R = blkRanges(M, [...BS]), go = op => () => blkRun([...BS], op);
  return { title: "블록 " + R.length + "개", items: [
    { t: "복사", k: "Ctrl+C", f: go("copy") },
    can ? { t: "복제", k: "Ctrl+D", f: go("dup") } : null, "-",
    can && blkStepText(M, R, -1) ? { t: "위로 옮기기", k: "Alt+↑", f: go("up") } : null,
    can && blkStepText(M, R, 1) ? { t: "아래로 옮기기", k: "Alt+↓", f: go("dn") } : null,
    can && blkDentText(M.text, R, 1, M.unit) ? { t: "들여쓰기", k: "Tab", f: go("in") } : null,
    can && blkDentText(M.text, R, -1, M.unit) ? { t: "내어쓰기", k: "Shift+Tab", f: go("out") } : null, "-",
    can ? { t: "삭제", k: "Del", danger: 1, f: go("del") } : null, "-",
    { t: "고르기 풀기", k: "Esc", f: () => bsSet([]) },
  ] };
}
// 블록 하나의 메뉴에 넣을 항목들(menu.js): 옮기기·들여쓰기·복제·고르기
function blkItems(el) {
  if (!blkCan(el)) return [];
  const M = blkModel(), x = M.by.get(el); if (!x || x.title) return [];
  const it = [], go = op => () => { if (el.isConnected) blkRun([el], op); };
  if (!x.h) {
    if (blkStepText(M, [x], -1)) it.push({ t: "위로 옮기기", f: go("up") });
    if (blkStepText(M, [x], 1)) it.push({ t: "아래로 옮기기", f: go("dn") });
    if (blkDentText(M.text, [x], 1, M.unit)) it.push({ t: "들여쓰기", f: go("in") });
    if (blkDentText(M.text, [x], -1, M.unit)) it.push({ t: "내어쓰기", f: go("out") });
    it.push({ t: "복제", f: go("dup") });
  }
  it.push({ t: BS.has(el) ? "고르기 풀기" : "고르기", f: () => { if (!el.isConnected) return; BS.has(el) ? bsSet([...BS].filter(s => s !== el)) : bsSet([...BS, el], el); } });
  return it;
}

function bhHide() { if (BH) BH.hidden = true; BHEL = null; }

if (typeof document !== "undefined" && document.createElement) {
  const nb = $("#noteBody"), root = document.documentElement;
  const POP = "#bh, #bsBar, #cMenu, #bStat, #side, #scrim, .bar, #pnav, #edit, #tEd, #setup, #dayV, .mvv, #morePop, #vaultPop, #find, #ac";
  const LIVE = "a[href], input, textarea, select, button:not(.wl), [contenteditable]";   // 누르면 제 일을 하는 것들
  const far = (e, p, d) => Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > d;

  // 고른 것의 단추 줄(맨 위 가운데)
  BBAR = document.createElement("div"); BBAR.className = "bsbar"; BBAR.id = "bsBar"; BBAR.hidden = true; BBAR.setAttribute("role", "toolbar"); BBAR.setAttribute("aria-label", "고른 블록");
  BBAR.innerHTML = '<b></b><button type="button" data-b="up" title="위로 옮기기 (Alt+↑)" aria-label="위로 옮기기">↑</button><button type="button" data-b="dn" title="아래로 옮기기 (Alt+↓)" aria-label="아래로 옮기기">↓</button>' +
    '<button type="button" data-b="out" title="내어쓰기 (Shift+Tab)" aria-label="내어쓰기">⇤</button><button type="button" data-b="in" title="들여쓰기 (Tab)" aria-label="들여쓰기">⇥</button>' +
    '<button type="button" data-b="copy" title="복사 (Ctrl+C)">복사</button><button type="button" data-b="dup" title="복제 (Ctrl+D)">복제</button><button type="button" data-b="del" class="danger" title="삭제 (Delete)">삭제</button>' +
    '<button type="button" data-b="x" title="고르기 풀기 (Esc)" aria-label="고르기 풀기">✕</button>';
  BBAR.addEventListener("click", e => { const b = e.target.closest("button[data-b]"); if (!b) return; if (b.dataset.b === "x") bsSet([]); else if (!blkRun([...BS], b.dataset.b) && b.dataset.b !== "copy") bStat("거기로는 옮길 수 없어요.", true); });
  // 손잡이(마우스): 가리킨 줄의 왼쪽에 뜬다. 끌면 옮기고, 누르면 그 블록을 골라 메뉴를 띄운다
  BH = document.createElement("button"); BH.type = "button"; BH.className = "bh"; BH.id = "bh"; BH.hidden = true; BH.title = "끌어서 옮기기 · 눌러서 메뉴"; BH.setAttribute("aria-label", "블록 옮기기 · 메뉴");
  BH.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
  document.body.append(BBAR, BH);
  // 본문을 다시 그리면 고른 것·손잡이가 붙어 있던 줄이 사라진다
  new MutationObserver(() => { if ([...BS].some(el => !el.isConnected)) bsSet([...BS].filter(el => el.isConnected)); if (BHEL && !BHEL.isConnected) bhHide(); }).observe(nb, { childList: true });

  let HRAF = 0, HXY = null;
  const bhAim = () => {
    HRAF = 0;
    if (SD || BP || !HXY || !secCan()) return bhHide();
    const r = nb.getBoundingClientRect(), y = HXY.y;
    if (y < r.top || y > r.bottom || HXY.x < r.left - 30 || HXY.x > r.right) return bhHide();
    const el = blkOf(document.elementFromPoint(r.right - parseFloat(getComputedStyle(nb).paddingRight) - 6, y));   // 오른쪽 끝에서 짚으면 그 높이의 가장 깊은 줄이 잡힌다(왼쪽은 윗 불릿의 칸이다)
    if (!el) { if (BHEL && Math.abs(y - (BH.getBoundingClientRect().top + 11)) > 24) bhHide(); return; }
    if (el._sec && el._sec.classList.contains("top1")) return bhHide();
    if (el === BHEL && !BH.hidden) return;
    const er = el.getBoundingClientRect(), cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || 24, li = el.matches("li");
    BHEL = el; BH.hidden = false;
    BH.style.left = Math.max(2, Math.round(er.left + scrollX - (li ? 44 : el.dataset.lv ? 14 : 24))) + "px";
    BH.style.top = Math.round(er.top + scrollY + Math.min(er.height / 2, (parseFloat(cs.paddingTop) || 0) + lh / 2) - 11) + "px";
  };
  addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    if (e.target.closest && e.target.closest("#bh")) return;
    HXY = !e.target.closest || e.target.closest(POP) ? null : { x: e.clientX, y: e.clientY };
    if (!HRAF) HRAF = requestAnimationFrame(bhAim);
  }, true);
  root.addEventListener("pointerleave", () => { HXY = null; bhHide(); });
  BH.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !BHEL || !blkCan(BHEL)) return;
    e.preventDefault();
    const el = BHEL, p = { x: e.clientX, y: e.clientY };
    const off = () => { removeEventListener("pointermove", mv, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", off, true); };
    const mv = m => { if (!far(m, p, 4)) return; off(); if (el.isConnected) blkLift(BS.size > 1 && bsHas(el) ? [...BS] : [el], m.clientX, m.clientY, "mouse", true); };
    const up = () => {
      off(); if (!blkCan(el)) return;
      if (!(BS.size > 1 && BS.has(el))) bsSet([el], el);
      const r = BH.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.right + 4, clientY: r.top }));
    };
    addEventListener("pointermove", mv, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", off, true);
  });
  BH.addEventListener("click", e => e.preventDefault());
  BH.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); });

  // ---- 꾹 눌러 든다(0.4초): 제목은 drag.js가, 그 밖의 블록은 여기서. 고른 것 위에서 누르면 고른 것을 모두 든다
  let LT = 0;
  nb.addEventListener("pointerdown", e => {
    clearTimeout(LT);
    if (SD || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !secCan()) return;
    const t = e.target, el = blkOf(t);
    if (!el || (el.dataset.lv && !(BS.size > 1 && BS.has(el))) || t.closest(LIVE + ", td, th, .sub")) return;
    const p = { x: e.clientX, y: e.clientY }, type = e.pointerType;
    const off = () => { clearTimeout(LT); removeEventListener("pointermove", mv, true); removeEventListener("pointerup", off, true); removeEventListener("pointercancel", off, true); removeEventListener("scroll", off, true); };
    const mv = m => { if (far(m, p, 8)) off(); };
    addEventListener("pointermove", mv, true); addEventListener("pointerup", off, true); addEventListener("pointercancel", off, true); addEventListener("scroll", off, true);
    LT = setTimeout(() => { off(); if (el.isConnected && !SD) { BP = null; BNOSEL = false; blkLift(bsHas(el) ? [...BS] : [el], p.x, p.y, type, false, t); } }, 400);
  });
  nb.addEventListener("touchmove", e => { if (SD && e.cancelable) e.preventDefault(); }, { passive: false });

  // 글 끝의 하위 페이지 줄(본문에 적지 않은 것)을 본문으로 끌어다 놓으면 그 자리에 페이지 줄을 적는다(하위 페이지의 순서도 그 자리를 따른다)
  const foot = $("#pageFoot");
  foot.addEventListener("dragstart", e => { if (e.target.closest && e.target.closest(".sp-item")) e.preventDefault(); });
  foot.addEventListener("pointerdown", e => {
    const a = e.target.closest && e.target.closest(".sp-item"), c = a && BY_F.get(a.dataset.docF);
    if (!c || SD || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !secCan()) return;
    const p = { x: e.clientX, y: e.clientY }, type = e.pointerType, d = cur;
    const lift = (x, y, moved) => {
      off(); if (!a.isConnected || SD || cur !== d) return;
      const M = blkModel(); let cache = null;
      dragLift({ els: [a.parentElement], label: c.t, xpick: true, moved,
        slots: () => { if (!cache) cache = blkSlots(M, [], true); for (const s of cache) s.y = s.py - scrollY; return cache; },
        drop: s => blkSwap(d, M, blkEditText(M.text, [], [s.ind + "- [[" + slugOf(c) + "]]"], s.at), "페이지 줄을 본문에 넣었어요", false),
        tap: (px, py) => { if (a.isConnected) a.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: px, clientY: py })); } }, x, y, type);
    };
    const off = () => { clearTimeout(LT); removeEventListener("pointermove", mv, true); removeEventListener("pointerup", off, true); removeEventListener("pointercancel", off, true); removeEventListener("scroll", off, true); };
    const mv = m => { if (!far(m, p, 8)) return; if (type === "mouse") lift(m.clientX, m.clientY, true); else off(); };
    addEventListener("pointermove", mv, true); addEventListener("pointerup", off, true); addEventListener("pointercancel", off, true); addEventListener("scroll", off, true);
    clearTimeout(LT); LT = setTimeout(() => lift(p.x, p.y, false), 400);
  });
  foot.addEventListener("touchmove", e => { if (SD && e.cancelable) e.preventDefault(); }, { passive: false });
  // 끌어다 놓은 뒤에 따라오는 누름은 삼킨다(그 페이지로 가 버리지 않게)
  let FEAT = 0;
  addEventListener("pointerup", () => { if (SD && SD.moved) FEAT = Date.now(); }, true);
  foot.addEventListener("click", e => { if (Date.now() - FEAT < 400 && e.target.closest(".sp-item")) { e.preventDefault(); e.stopPropagation(); } }, true);

  // ---- 마우스로 긁어 고르기. BP = 누르고 있는 동안의 상태:
  // sel = 고른 것 위에서 눌렀다(끌면 든다, 그냥 떼면 고르기를 푼다), text = 줄 안에서 눌렀다(그 줄을 벗어나면 줄째 고르기로 바뀐다), wait = 빈 데서 눌렀다, band = 긁는 중
  const band = document.createElement("div"); band.className = "bband"; band.hidden = true; document.body.append(band);
  const bandOn = () => { BP.mode = "band"; BP.rows = blkRows(); BNOSEL = true; root.classList.add("bbanding"); try { getSelection().removeAllRanges(); } catch (e) {} bhHide(); if (!BRAF) BRAF = requestAnimationFrame(bandRoll); };
  const bandAim = () => {
    const y = BP.y + scrollY, lo = Math.min(BP.py0, y), hi = Math.max(BP.py0, y);
    bsSet([...BP.keep, ...BP.rows.filter(r => r.bottom > lo && r.top < hi).map(r => r.el)]);
    band.hidden = !BP.box;
    if (BP.box) band.style.cssText = `left:${Math.min(BP.x0, BP.x) + scrollX}px;top:${lo}px;width:${Math.abs(BP.x - BP.x0)}px;height:${hi - lo}px`;
  };
  const bandRoll = () => {   // 화면의 위·아래 끝까지 긁으면 그쪽으로 굴린다
    BRAF = 0; if (!BP || BP.mode !== "band") return;
    const top = $(".bar").getBoundingClientRect().bottom, bot = $("#pnav").hidden ? innerHeight : $("#pnav").getBoundingClientRect().top, y = BP.y;
    const by = y < top + 30 ? -Math.min(18, (top + 30 - y) / 3 + 2) : y > bot - 30 ? Math.min(18, (y - bot + 30) / 3 + 2) : 0;
    if (by) { const was = scrollY; scrollBy(0, by); if (scrollY !== was) bandAim(); }
    BRAF = requestAnimationFrame(bandRoll);
  };
  const bandEnd = () => { band.hidden = true; BNOSEL = false; root.classList.remove("bbanding"); cancelAnimationFrame(BRAF); BRAF = 0; };
  addEventListener("selectstart", e => { if (BNOSEL) e.preventDefault(); }, true);
  addEventListener("pointerdown", e => {
    BP = null; if (BNOSEL) bandEnd();
    if (e.pointerType !== "mouse" || e.button !== 0 || !e.isPrimary || SD) return;
    const t = e.target;
    if (!t.closest || t.closest(POP) || !cur) return;
    const el = blkOf(t), mod = e.ctrlKey || e.metaKey, live = !!t.closest(LIVE);
    if ((e.shiftKey || mod) && !e.altKey) {
      if (!el || live || !secCan() || (el._sec && el._sec.classList.contains("top1"))) return;
      // Shift = 처음 고른 데서 여기까지, Ctrl = 이것만 넣고 빼기. 따라오는 누름(접고 펴기)과 글 고르기는 막는다
      if (e.shiftKey && BANCH && BANCH.isConnected) bsRange(BANCH, el); else BS.has(el) ? bsSet([...BS].filter(s => s !== el)) : bsSet([...BS, el], el);
      BNOSEL = true; BEAT = Date.now(); e.preventDefault(); try { getSelection().removeAllRanges(); } catch (x) {}
      return;
    }
    if (e.altKey) return;
    if (BS.size && bsHas(el) && !live) { BP = { mode: "sel", x: e.clientX, y: e.clientY }; return; }
    if (BS.size) bsSet([]);
    if (!secCan() || live || t.closest("#pageFoot")) return;
    const p = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, py0: e.clientY + scrollY, keep: [] };
    if (el) { const r = blkRows().find(r => r.el === el); if (r && !t.closest("td, th, .sub")) BP = { ...p, mode: "text", row: r }; }
    else if (t === document.body || t === root || nb.contains(t)) BP = { ...p, mode: "wait", box: true };
  }, true);
  addEventListener("pointermove", e => {
    if (!BP || e.pointerType !== "mouse") return;
    if (SD || !(e.buttons & 1)) { BP = null; bandEnd(); return; }
    if (BP.mode === "sel") { if (far(e, BP, 5)) { BP = null; blkLift([...BS], e.clientX, e.clientY, "mouse", true); } return; }
    BP.x = e.clientX; BP.y = e.clientY;
    if (BP.mode === "wait" && Math.abs(BP.x - BP.x0) + Math.abs(BP.y - BP.y0) > 5) bandOn();
    else if (BP.mode === "text") { const y = BP.y + scrollY; if (y < BP.row.top - 3 || y > BP.row.bottom + 3) bandOn(); }
    if (BP.mode === "band") { e.preventDefault(); bandAim(); }
  }, true);
  const bpUp = e => {
    const p = BP; BP = null;
    if (BNOSEL && (!p || p.mode !== "band")) setTimeout(() => { if (!BP) BNOSEL = false; }, 0);
    if (!p) return;
    if (p.mode === "sel" && e.type === "pointerup") bsSet([]);
    if (p.mode === "band") { bandEnd(); BEAT = Date.now(); if (BS.size) { const rows = p.rows.map(r => r.el).filter(el => BS.has(el)); BANCH = rows[0]; BFOC = rows[rows.length - 1]; } }
  };
  addEventListener("pointerup", bpUp, true); addEventListener("pointercancel", bpUp, true);
  addEventListener("blur", () => { BP = null; bandEnd(); });
  // 고르느라 누른 것에 따라오는 누름(click)은 삼킨다: 제목이 접히거나 링크로 가지 않게. 폰에서는 고른 것이 있을 때 줄을 누르면 넣고 뺀다(빈 데를 누르면 푼다)
  addEventListener("click", e => {
    const t = e.target; if (e.defaultPrevented || !t.closest || t.closest(POP)) return;
    if (Date.now() - BEAT < 350 && (nb.contains(t) || t === document.body || t === root)) { BEAT = 0; e.preventDefault(); e.stopPropagation(); return; }
    if (!BS.size || typeof TPTYPE === "undefined" || !TPTYPE || TPTYPE === "mouse") return;
    const el = blkOf(t);
    if (el && secCan() && !(el._sec && el._sec.classList.contains("top1"))) { e.preventDefault(); e.stopPropagation(); BS.has(el) ? bsSet([...BS].filter(s => s !== el)) : bsSet([...BS, el], el); }
    else if (!t.closest("#pageFoot a")) bsSet([]);
  }, true);

  // ---- 고른 것에 듣는 글쇠
  addEventListener("keydown", e => {
    if (!BS.size || e.isComposing || SD || !CM.hidden || anyModalOpen() || !$("#find").hidden) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    const mod = e.ctrlKey || e.metaKey, run = op => { e.preventDefault(); e.stopPropagation(); if (!blkRun([...BS], op) && op !== "copy") bStat(op === "up" || op === "dn" ? "더 옮길 데가 없어요." : op === "in" ? "들여 쓸 윗 불릿이 없어요." : op === "out" ? "더 내어 쓸 수 없어요." : "하지 못했어요.", true); };
    if (e.key === "Escape") { bsSet([]); return; }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && (e.altKey || (mod && e.shiftKey))) return run(e.key === "ArrowUp" ? "up" : "dn");
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !mod && !e.altKey) { e.preventDefault(); bsStep(e.key === "ArrowUp" ? -1 : 1, e.shiftKey); return; }
    if (e.key === "Tab" && !mod && !e.altKey) return run(e.shiftKey ? "out" : "in");
    if ((e.key === "Delete" || e.key === "Backspace") && !mod && !e.altKey) return run("del");
    if (!mod || e.altKey || e.shiftKey) return;
    if (e.code === "KeyC") { if (!String(getSelection() || "").trim()) run("copy"); }
    else if (e.code === "KeyX") run("cut");
    else if (e.code === "KeyD") run("dup");
    else if (e.code === "KeyA") { e.preventDefault(); const rows = blkRows().map(r => r.el); bsSet(rows); BANCH = rows[0]; BFOC = rows[rows.length - 1]; }
  }, true);
  // 고른 것이 있을 때 붙여 넣으면 그 뒤에 새 블록으로 들어간다
  addEventListener("paste", e => {
    if (!BS.size || !secCan() || anyModalOpen() || (e.target.closest && e.target.closest("input, textarea, [contenteditable]:not([contenteditable='false'])"))) return;
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (text.trim()) { e.preventDefault(); blkRun([...BS], "paste", text); }
  });
}
