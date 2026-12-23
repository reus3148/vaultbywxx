// [[ 문서 링크 · # 태그 자동완성 · / 슬래시 명령 메뉴 (원문 편집 창)
var AC = null, NAMES = null;
const names = () => {   // 이름이 겹치는 문서(필기와 위키의 같은 이름)는 이름 대신 경로만 내놓는다 — 이름만 쓰면 어느 쪽인지 갈린다
  if (NAMES) return NAMES;
  const dup = t => (titleCounts().real.get(t) || 0) > 1;
  return NAMES = [...new Set([...DOCS.filter(d => !d.virt).map(d => slugOf(d)), ...DOCS.map(d => slugOf(d)), ...Object.keys(LINKS), ...NAMES_ALL])].filter(n => !dup(n));
};

// #으로 쓸 수 있는 이름: 이미 쓴 태그(많이 쓴 것부터) 다음에 빈칸 없는 문서 이름
const tagNames = () => [...new Set([...usedTags(), ...names()])].filter(n => TAG_OK.test(n));

const CMDS = [
  { k: "표", a: "table ㅍ", f: t => tableFromRaw(t) },
  { k: "열 추가", a: "column 칸", when: inTable, f: t => addCol(t) },
  { k: "행 추가", a: "row 줄", when: inTable, f: t => addRow(t) },
  { k: "제목 2", a: "h2 heading", f: t => lineHead(t, "## ") },
  { k: "제목 3", a: "h3 heading", f: t => lineHead(t, "### ") },
  { k: "형광펜", a: "highlight 빈칸", f: t => wrapT(t, "==") },
  { k: "굵게", a: "bold", f: t => wrapT(t, "**") },
  { k: "링크", a: "link 문서", f: t => { ins(t, "[["); acCheck(t); } },
  { k: "인용", a: "quote", f: t => lineHead(t, "> ") },
  { k: "코드", a: "code", f: t => wrapT(t, "`") },
  { k: "오늘 날짜", a: "date 날짜 오늘", f: t => ins(t, today()) },
  { k: "지금 시각", a: "time 시간 시각", f: t => ins(t, clock() + " ") },
];

function ins(t, s, sel = s.length) {
  const p = t.selectionStart; taRep(t, s, p, t.selectionEnd);
  if (sel !== s.length) t.setSelectionRange(p + sel, p + sel);
}
function wrapT(t, m) {
  const a = t.selectionStart, b = t.selectionEnd, s = t.value.slice(a, b);
  taRep(t, m + s + m, a, b); t.setSelectionRange(a + m.length, a + m.length + s.length);
}
function lineHead(t, s) {
  const v = t.value, a = v.lastIndexOf("\n", t.selectionStart - 1) + 1;
  const p = t.selectionStart, q = t.selectionEnd;
  taRep(t, s, a, a); t.setSelectionRange(p + s.length, q + s.length);
}

function acCheck(t) {
  const p = t.selectionStart, before = t.value.slice(0, p);
  let m = before.match(/\[\[([^\[\]\n|#]*)$/);
  if (m) return acShow(t, "link", p - m[1].length, m[1]);
  m = before.match(/(?:^|\s)#([\p{L}\p{N}\p{M}\p{Extended_Pictographic}_\/-]+)$/u);   // 한 글자는 쳐야 뜬다: 줄 맨 앞의 #(제목)에서는 뜨지 않게
  if (m) return acShow(t, "tag", p - m[1].length, m[1]);
  m = before.match(/(?:^|\s)\/([^\s/]*)$/);
  if (m) return acShow(t, "cmd", p - m[1].length - 1, m[1]);
  acHide();
}

function acShow(t, kind, start, q) {
  const z = q.replace(/\s+/g, "").toLowerCase(), has = s => s.replace(/\s+/g, "").toLowerCase().includes(z);
  let items;
  if (kind === "link" || kind === "tag") {
    const all = (kind === "tag" ? tagNames().filter(n => n.toLowerCase() !== q.toLowerCase()) : [...names(), ...usedTags()]).filter(has), pre = all.filter(n => n.replace(/\s+/g, "").toLowerCase().startsWith(z));
    items = [...new Set([...pre, ...all])].slice(0, 8).map(n => ({ k: n }));
  } else {
    items = CMDS.filter(c => (!c.when || c.when(t)) && (has(c.k) || has(c.a))).slice(0, 9);
  }
  if (!items.length) return acHide();
  AC = { t, kind, start, items, k: 0 };
  const box = $("#ac");
  box.innerHTML = (kind === "cmd" ? "<small>명령</small>" : "") + items.map((x, i) => `<button type="button" data-i="${i}" class="${i ? "" : "on"}">${escH(x.k)}</button>`).join("");
  box.hidden = false;
  const c = caretXY(t), vh = visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight, w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(c.x, innerWidth - w - 8)) + "px";
  box.style.top = (c.y + c.h + 4 + h > vh - 8 ? Math.max(8, c.y - h - 4) : c.y + c.h + 4) + "px";
}

function acHide() { AC = null; $("#ac").hidden = true; }
function acPick(i) {
  const a = AC; if (!a) return; const x = a.items[i], t = a.t, p = t.selectionStart; acHide();
  if (a.kind === "link") {
    const close = t.value.slice(p, p + 2) === "]]" ? "" : "]]";
    taRep(t, x.k + close, a.start, p);
    t.setSelectionRange(a.start + x.k.length + 2, a.start + x.k.length + 2);
    acHide();
  } else if (a.kind === "tag") {
    taRep(t, x.k, a.start, p);
    t.setSelectionRange(a.start + x.k.length, a.start + x.k.length);
  } else {
    taRep(t, "", a.start, p); acHide(); x.f(t);
  }
  t.focus();
}

function acKey(e) {
  if (!AC || e.isComposing) return false;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    AC.k = (AC.k + (e.key === "ArrowDown" ? 1 : -1) + AC.items.length) % AC.items.length;
    [...$("#ac").querySelectorAll("button")].forEach((b, i) => b.classList.toggle("on", i === AC.k));
  } else if (e.key === "Enter" || e.key === "Tab") acPick(AC.k);
  else if (e.key === "Escape") acHide();
  else return false;
  e.preventDefault(); e.stopImmediatePropagation(); return true;
}

$("#ac").addEventListener("pointerdown", e => e.preventDefault());
$("#ac").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) acPick(+b.dataset.i); });

function caretXY(t) {
  const s = getComputedStyle(t), m = document.createElement("div");
  for (const k of ["boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "tabSize"]) m.style[k] = s[k];
  Object.assign(m.style, { position: "fixed", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", top: "0", left: "0" });
  m.textContent = t.value.slice(0, t.selectionStart); const sp = document.createElement("span"); sp.textContent = "\u200b"; m.appendChild(sp);
  document.body.appendChild(m);
  const r = t.getBoundingClientRect(), out = { x: r.left + sp.offsetLeft - t.scrollLeft, y: r.top + sp.offsetTop - t.scrollTop, h: parseFloat(s.lineHeight) || 24 };
  m.remove(); return out;
}

ta.addEventListener("keydown", acKey, true);
ta.addEventListener("input", () => acCheck(ta));
ta.addEventListener("blur", () => setTimeout(() => { if (AC && AC.t === ta && document.activeElement !== ta) acHide(); }, 120));
