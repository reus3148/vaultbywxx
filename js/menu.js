// 우클릭 메뉴: 본문(표·링크·글) 및 왼쪽 사이드바 목록(열기·링크 복사·하위 페이지 추가·접기)
const CM = $("#cMenu");
let CMA = [];

async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch (e) {}
  const x = document.createElement("textarea"); x.value = s; x.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.appendChild(x); x.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} x.remove(); return ok;
}

function cmClose() { if (!CM.hidden) { CM.hidden = true; CMA = []; } }
function cmShow(x, y, title, items) {
  CMA = items.filter((v, i, a) => v && !(v === "-" && (i === 0 || i === a.length - 1 || a[i - 1] === "-")));
  CM.innerHTML = (title ? `<small>${escH(title)}</small>` : "") + CMA.map((it, i) =>
    it === "-" ? "<hr>" : `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}"><span>${escH(it.t)}</span>${it.k ? `<kbd>${escH(it.k)}</kbd>` : ""}</button>`
  ).join("");
  CM.hidden = false;
  const w = CM.offsetWidth, h = CM.offsetHeight;
  CM.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + "px";
  CM.style.top = (y + h > innerHeight - 6 ? Math.max(6, y - h) : y) + "px";
  const f = CM.querySelector("button"); if (f) f.focus({ preventScroll: true });
}

CM.addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (!b) return; const it = CMA[+b.dataset.i]; cmClose(); if (it && it.f) it.f(); });
CM.addEventListener("keydown", e => {
  const bs = [...CM.querySelectorAll("button")], at = bs.indexOf(document.activeElement);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); bs[(at + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length].focus(); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cmClose(); }
});
addEventListener("pointerdown", e => { if (!CM.hidden && !CM.contains(e.target)) cmClose(); }, true);
addEventListener("scroll", cmClose, true); addEventListener("resize", cmClose); addEventListener("blur", cmClose); addEventListener("hashchange", cmClose);

body.addEventListener("contextmenu", e => {
  if (e.shiftKey || e.target.closest("textarea, input, a[href], img.pic")) return;
  const blk = e.target.closest("li[data-line], p[data-line], table, .wl, .tg");
  if (!blk) return;
  e.preventDefault(); cmClose();
  const x = e.clientX, y = e.clientY, it = [];
  const txt = String(getSelection() || "").trim();
  if (txt) it.push({ t: "고른 글 복사", k: "Ctrl+C", f: () => copyText(txt).then(ok => bStat(ok ? "복사했어요" : "복사하지 못했어요.", !ok)) });

  const wl = e.target.closest(".wl");
  if (wl) {
    const d = BY_F.get(wl.dataset.f);
    if (d) it.push({ t: "이 문서로 가기", f: () => { location.hash = hrefOf(d); } });
    else it.push({ t: wl.getAttribute("aria-expanded") === "true" ? "펼친 문서 접기" : "여기에 펼쳐 보기", f: () => wl.click() });
    it.push({ t: "문서 이름 복사", f: () => copyText(wl.textContent.trim()) });
    return cmShow(x, y, wl.textContent.trim(), it);
  }

  const tb = e.target.closest("table");
  if (tb) {
    const wrap = tb.closest(".tblwrap");
    if (wrap && cur && EDITABLE(cur.f) && !tb.closest(".sub")) {
      const td = e.target.closest("td, th");
      if (td) it.push({ t: "이 칸 고치기", f: () => tcEdit(td) }, "-", ...tcItems(td), "-");
    }
    it.push({ t: "표를 글로 복사", f: () => copyText([...tb.rows].map(r => [...r.cells].map(c => c.textContent.trim()).join("\t")).join("\n")).then(() => bStat("표를 복사했어요")) });
    return cmShow(x, y, "표", it);
  }

  const tg = e.target.closest(".tg");
  if (tg && !tg.closest(".sub")) {
    it.push({ t: tg._sec.hidden ? "섹션 펴기" : "섹션 접기", f: () => { setSec(tg, tg._sec.hidden); syncFold(); } });
    if (cur && EDITABLE(cur.f)) it.push({ t: "이 섹션 원문 편집", f: () => edOpen(+tg.dataset.line) });
    const up = secNudgeTo(tg, -1), dn = secNudgeTo(tg, 1);   // 꾹 눌러 끌어 옮기는 것(drag.js)의 메뉴판: 바로 앞·뒤 섹션과 자리를 바꾼다
    if (up || dn) it.push("-"); if (up) it.push({ t: "위로 옮기기", f: up }); if (dn) it.push({ t: "아래로 옮기기", f: dn });
    return cmShow(x, y, (tg.dataset.rawH || tg.textContent).trim().slice(0, 40), it);
  }

  const el = e.target.closest("li[data-line], p[data-line]");
  if (!el) return;
  const name = (el.innerText || "").split("\n")[0].trim().slice(0, 40);
  if (el.classList.contains("kids")) it.push({ t: el.classList.contains("shut") ? "하위 불릿 펴기" : "하위 불릿 접기", f: () => { shut(el, !el.classList.contains("shut")); syncFold(); } });
  it.push({ t: "줄 복사", f: () => copyText(el.innerText.trim()).then(() => bStat("복사했어요")) });
  if (cur && EDITABLE(cur.f)) it.push("-", { t: "이 페이지 원문 편집", f: () => edOpen(null) });
  cmShow(x, y, name, it);
});

// 목록에서 고른 문서를 연 뒤에(늦게 받는 위키 본문을 기다린다) 그 문서에 편집·하위 페이지 추가를 건다
async function showReady(d) {
  if (cur !== d) {
    if (!(await wikiGet(d.f))) { bStat("문서를 불러오지 못했어요.", true); return false; }
    history.pushState(null, "", hrefOf(d)); show(d);
  }
  return cur === d;
}

$("#side").addEventListener("contextmenu", e => {
  if (e.shiftKey || e.target.closest("input, textarea")) return;
  const row = e.target.closest("#tree .row, #tree [data-day], #tree [data-today]");
  if (!row || row.dataset.find != null || row.dataset.ol != null) return;
  e.preventDefault(); treeMenu(row, e.clientX, e.clientY);
});
// 목록 줄 끝의 ⋯(폰에는 우클릭이 없다): 같은 메뉴를 그 자리에 연다
$("#side").addEventListener("click", e => {
  const add = e.target.closest("[data-rowadd]");
  if (add) {   // 줄의 +: 그 페이지를 열고 바로 하위 페이지를 만든다
    e.preventDefault(); e.stopPropagation();
    const d = BY_F.get(add.closest(".row").dataset.docF);
    if (d) showReady(d).then(ok => { if (ok) $("#swNew").onclick(); });
    return;
  }
  const b = e.target.closest("[data-rowmenu]");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const r = b.getBoundingClientRect(); treeMenu(b.closest(".row"), r.left, r.bottom + 2);
}, true);

function treeMenu(row, x, y) {
  cmClose();
  wikiAll().catch(() => {});   // 옮기기·이름 바꾸기에 쓸 위키 본문을 미리 받아 둔다
  const name = (row.querySelector("span") || row).textContent.trim();
  const foldAll = { t: "모두 접기", f: () => { OPEN.clear(); REV = new Set(); saveOpen(); retree(); } };

  if (row.dataset.day) {
    const day = row.dataset.day;
    return cmShow(x, y, day, [
      { t: "이 날 일정·기록 보기", f: () => row.click() },
      { t: jdoc(day) && !jdoc(day).virt ? "저널 열기" : "저널 쓰기", f: () => openJournal(day) },
    ]);
  }
  if (row.dataset.today) {
    return cmShow(x, y, "오늘 저널", [{ t: "오늘 저널 열기", f: () => openJournal(row.dataset.today) }]);
  }

  const d = row.dataset.docF ? BY_F.get(row.dataset.docF) : null;
  const tw = row.querySelector("[data-fold]");
  const toggle = tw && { t: row.closest("li").classList.contains("open") ? "접기" : "펴기", f: () => tw.click() };
  if (!d) return cmShow(x, y, name, [toggle, "-", foldAll]);

  const url = location.origin + location.pathname + hrefOf(d);
  const link = "[[" + slugOf(d) + "]]";
  cmShow(x, y, d.t, [
    { t: "열기", f: () => { location.hash = hrefOf(d); } },
    { t: "새 탭에서 열기", f: () => window.open(url, "_blank", "noopener") },
    "-",
    { t: "링크 복사", k: link.length < 24 ? link : "", f: () => copyText(link).then(ok => bStat(ok ? "링크 복사됨: " + link : "복사하지 못했어요.", !ok)) },
    { t: "주소 복사", f: () => copyText(url).then(ok => bStat(ok ? "주소를 복사했어요" : "복사하지 못했어요.", !ok)) },
    toggle ? "-" : null,
    toggle,
    EDITABLE(d.f) ? "-" : null,
    EDITABLE(d.f) ? { t: "원문 편집", f: async () => { if (await showReady(d)) edOpen(null); } } : null,
    EDITABLE(d.f) ? { t: "하위 페이지 추가", f: async () => { if (await showReady(d)) $("#swNew").onclick(); } } : null,
    movable(d) || canOrder(d) ? "-" : null,
    canOrder(d) && d.p.c.indexOf(d) > 0 ? { t: "위로", f: () => pageOrder(d, d.p.c[d.p.c.indexOf(d) - 1]) } : null,
    canOrder(d) && d.p.c.indexOf(d) < d.p.c.length - 1 ? { t: "아래로", f: () => pageOrder(d, d.p.c[d.p.c.indexOf(d) + 2] || null) } : null,
    movable(d) ? { t: "이름 바꾸기", f: () => pageRename(d) } : null,
    movable(d) ? { t: "옮기기…", f: () => pageMove(d) } : null,
    movable(d) ? { t: "삭제", danger: 1, f: () => pageDelete(d) } : null,
    "-",
    foldAll,
  ]);
}
