// 우클릭 메뉴(폰: 꾹 누르기): 앱 안 어디서든 그 자리에 맞는 메뉴를 띄운다. 본문(섹션·불릿·표·링크), 페이지(목록의 줄·페이지 링크·빈 데)
const CM = $("#cMenu");
let CMA = [];

async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch (e) {}
  const x = document.createElement("textarea"); x.value = s; x.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.appendChild(x); x.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} x.remove(); return ok;
}

function cmClose() { if (!CM.hidden) { CM.hidden = true; CMA = []; } }
function cmShow(x, y, title, items) {
  CMA = []; for (const v of items) if (v && !(v === "-" && (!CMA.length || CMA[CMA.length - 1] === "-"))) CMA.push(v);   // 빈 것과 겹친·맨 앞의 줄(-)을 뺀다
  while (CMA.length && CMA[CMA.length - 1] === "-") CMA.pop();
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
let CMOUT = null;   // 메뉴 밖을 눌러 메뉴를 닫은 그 누름
addEventListener("pointerdown", e => { if (!CM.hidden && !CM.contains(e.target)) { cmClose(); CMOUT = e; } }, true);
addEventListener("scroll", () => { if (!LPHOLD) cmClose(); }, true); addEventListener("resize", cmClose); addEventListener("blur", cmClose); addEventListener("hashchange", cmClose);

// ---- 앱 안의 우클릭(폰: 꾹 누르기)은 어디서든 브라우저의 메뉴 대신 그 자리에 맞는 우리 메뉴를 띄운다.
// 글을 쓰는 칸(입력 칸·원문 편집 창·고치는 표 칸)은 브라우저의 메뉴 그대로 둔다(붙여 넣기·맞춤법). Shift+우클릭도 브라우저의 메뉴.
// 그림은 img.js가, 폰에서 누른 표 칸은 table.js가 먼저 받는다
const cmNative = t => !!t.closest("textarea, input:not(.cb), select, [contenteditable]:not([contenteditable='false'])");
const cmSaid = ok => bStat(ok ? "복사했어요" : "복사하지 못했어요.", !ok);
const treeFoldAll = { t: "모두 접기", f: () => { OPEN.clear(); REV = new Set(); saveOpen(); retree(); } };
let LPAT = 0, LPDOWN = false, LPHOLD = false, LPEAT = false;   // 꾹 눌러 띄운 메뉴(아래의 '폰' 묶음)

document.addEventListener("contextmenu", e => {
  const t = e.target && e.target.closest ? e.target : e.target && e.target.parentElement;
  if (!t || e.shiftKey || cmNative(t)) return;
  e.preventDefault();
  if (t.closest("#cMenu")) return;
  const touch = !!TPTYPE && TPTYPE !== "mouse";
  if (touch && Date.now() - LPAT < 900) return;   // 한 번 누른 데서 두 번 온다(안드로이드가 보낸 것과 우리가 잰 것): 먼저 온 것만
  cmClose();
  if (cmOpen(t, e.clientX, e.clientY, touch) && touch) lpShown();
});
// 손가락으로 메뉴를 띄웠다: 손을 떼기 전에는 글이 골라지거나 화면이 굴러가지 않게 하고(html.lphold), 뗄 때 따라오는 누름은 삼킨다
function lpShown() {
  LPAT = Date.now(); LPEAT = true; LPHOLD = LPDOWN;
  if (LPHOLD) document.documentElement.classList.add("lphold");
  try { getSelection().removeAllRanges(); } catch (e) {}
}

// 그 자리(t)에 맞는 메뉴를 띄운다. 띄웠으면 true. touch = 손가락: 빈 데·단추 줄에서는 띄우지 않는다(화면에 손을 대고 있다가 메뉴가 뜨지 않게)
function cmOpen(t, x, y, touch) {
  const it = [], txt = String(getSelection() || "").trim();
  if (txt) it.push({ t: "고른 글 복사", k: "Ctrl+C", f: () => copyText(txt).then(cmSaid) }, "-");
  const can = !!cur && EDITABLE(cur.f);
  const link = a => a && /^(https?:|mailto:)/i.test(a.getAttribute("href") || "") ? (cmShow(x, y, a.textContent.trim().slice(0, 40) || a.href, [...it, { t: "새 탭에서 열기", f: () => window.open(a.href, "_blank", "noopener") }, { t: "주소 복사", f: () => copyText(a.href).then(cmSaid) }]), true) : false;

  if (t.closest("#side")) {
    const row = t.closest("#tree .row, #tree [data-day], #tree [data-today]");
    if (row && row.dataset.find == null && row.dataset.ol == null) { treeMenu(row, x, y); return true; }
    if (touch) return false;
    cmShow(x, y, "", [READONLY ? null : { t: "새 페이지", f: () => newPage(null) }, { t: "검색", k: "Ctrl+K", f: () => findOpen(true) }, "-", treeFoldAll, "-", { t: "새로고침", f: () => $("#swReload").click() }, { t: "볼트 설정", f: () => $("#swConn").click() }]);
    return true;
  }
  if (t.closest("#edit, #tEd, #setup, #dayV, .mvv, #morePop, #vaultPop, #find, #bStat, #ac")) return link(t.closest("a[href]"));   // 창·팝업 안: 바깥 링크가 아니면 아무 메뉴도 없다

  const da = t.closest("a[data-doc-f]");   // 하위 페이지 줄 · 백링크 · 맨 위의 위치 줄
  if (da && BY_F.get(da.dataset.docF)) { docMenu(BY_F.get(da.dataset.docF), x, y, { pre: it }); return true; }

  if (t.closest("#noteBody")) {
    const sub = t.closest(".sub"), host = sub && BY_F.get(sub.dataset.f);   // 펼쳐 넣은 다른 문서의 글: 여기서는 고치지 않는다
    const bm = bsMenu(t);   // 여럿을 골라 둔 것 위: 고른 것의 메뉴(block.js)
    if (bm) { cmShow(x, y, bm.title, [...it, ...bm.items]); return true; }
    const wl = t.closest(".wl");
    if (wl) {
      const d = linkDoc(wl), name = wl.textContent.trim();
      if (wl.dataset.self != null) { cmShow(x, y, name, [...it, { t: "그 제목으로 가기", f: () => wl.click() }]); return true; }
      if (d && wl.classList.contains("go")) { docMenu(d, x, y, { pre: it, open: wl.dataset.h ? () => wl.click() : null }); return true; }
      it.push({ t: wl.getAttribute("aria-expanded") === "true" ? "펼친 문서 접기" : "여기에 펼쳐 보기", f: () => wl.click() }, { t: "문서 이름 복사", f: () => copyText(name).then(cmSaid) });
      cmShow(x, y, name, it); return true;
    }
    if (link(t.closest("a[href]"))) return true;

    const tb = t.closest("table");
    if (tb) {
      const wrap = tb.closest(".tblwrap");
      if (wrap && can && !sub) {
        const td = t.closest("td, th");
        // 읽는 화면의 표를 우클릭하면 메뉴 대신 표 편집 모드로 들어간다(그 칸을 고치고, 표 아래 단추 줄로 행·열을 넣고 지운다). 편집 모드 안에서 다시 우클릭하면 메뉴
        if (td && !(TC && TC.wrap === wrap)) { tcEdit(td); return true; }
        if (td) it.push({ t: "이 칸 고치기", f: () => tcEdit(td) }, "-", ...tcItems(td), "-");
      }
      it.push({ t: "표를 글로 복사", f: () => copyText([...tb.rows].map(r => [...r.cells].map(c => c.textContent.trim()).join("\t")).join("\n")).then(() => bStat("표를 복사했어요")) });
      if (wrap && can && !sub) it.push("-", ...blkItems(wrap), "-", { t: "표 삭제", danger: 1, f: () => blkRun([wrap], "del") });
      cmShow(x, y, "표", it); return true;
    }

    const hd = t.closest("[data-lv]"), top = !!hd && !sub && !!hd._sec && hd._sec.classList.contains("top1");   // top = 문서의 제목 노릇을 하는 하나뿐인 #
    if (top || (!sub && t.closest(".phead"))) { docMenu(cur, x, y, { pre: it }); return true; }   // 문서의 제목: 지금 페이지의 메뉴
    if (hd && !sub) {
      const name = (hd.dataset.rawH || hd.textContent).trim(), sec = secOf(hd), up = secNudgeTo(hd, -1), dn = secNudgeTo(hd, 1);
      if (hd.classList.contains("tg")) it.push({ t: hd._sec.hidden ? "섹션 펴기" : "섹션 접기", f: () => { setSec(hd, hd._sec.hidden); syncFold(); } });
      if (can) it.push({ t: "이 섹션 원문 편집", f: () => edOpen(+hd.dataset.line) });
      it.push("-");
      if (up) it.push({ t: "위로 옮기기", f: up }); if (dn) it.push({ t: "아래로 옮기기", f: dn });   // 꾹 눌러 끌어 옮기는 것(drag.js)의 메뉴판: 바로 앞·뒤 섹션과 자리를 바꾼다
      if (sec) it.push({ t: "섹션 복제", f: () => secDup(hd) }, ...blkItems(hd));
      it.push("-", { t: "섹션 글 복사", f: () => copyText(secRaw(hd) || hd.textContent.trim()).then(cmSaid) });
      if (!/[\[\]|#^]/.test(name)) { const l = "[[" + slugOf(cur) + "#" + name + "]]"; it.push({ t: "섹션 링크 복사", f: () => copyText(l).then(ok => bStat(ok ? "링크 복사됨: " + l : "복사하지 못했어요.", !ok)) }); }
      if (sec) it.push("-", { t: "섹션 삭제", danger: 1, f: () => secDelete(hd) });
      cmShow(x, y, name.slice(0, 40), it); return true;
    }

    const pre = t.closest("pre");
    if (pre) { cmShow(x, y, "코드", [...it, { t: "코드 복사", f: () => copyText(pre.textContent).then(cmSaid) }, ...(blkCan(pre) ? ["-", ...blkItems(pre), "-", { t: "코드 삭제", danger: 1, f: () => blkRun([pre], "del") }] : [])]); return true; }

    const el = t.closest("li[data-line], p[data-line]");
    if (el) {
      const name = (el.innerText || "").split("\n")[0].trim().slice(0, 40), li = el.matches("li");
      if (el.classList.contains("kids")) it.push({ t: el.classList.contains("shut") ? "하위 불릿 펴기" : "하위 불릿 접기", f: () => { shut(el, !el.classList.contains("shut")); syncFold(); } });
      it.push({ t: "줄 복사", f: () => copyText(el.innerText.trim()).then(cmSaid) });
      if (host) it.push("-", { t: "이 문서로 가기", f: () => { location.hash = hrefOf(host); } });
      else if (can) {
        it.push("-", ...blkItems(el), "-", { t: "이 페이지 원문 편집", f: () => edOpen(null) });
        if (lineCan(el)) { const [a, b] = lineSpan(el); it.push("-", { t: (li ? "불릿 삭제" : "문단 삭제") + (b - a > 1 ? " · 딸린 " + (b - a - 1) + "줄도" : ""), danger: 1, f: () => lineDelete(el) }); }
      }
      cmShow(x, y, name, it); return true;
    }
    const bk = !sub && blkOf(t);   // 그 밖의 블록(인용·콜아웃·수식·가로줄): 옮기기·복제·지우기
    if (bk && blkCan(bk)) { cmShow(x, y, (bk.innerText || "").trim().split("\n")[0].slice(0, 40) || "블록", [...it, { t: "블록 복사", f: () => blkRun([bk], "copy") }, "-", ...blkItems(bk), "-", { t: "블록 삭제", danger: 1, f: () => blkRun([bk], "del") }]); return true; }
    if (host && (hd || !touch)) { docMenu(host, x, y, { pre: it }); return true; }   // 펼쳐 넣은 글의 나머지: 그 문서의 메뉴
  }
  else if (link(t.closest("a[href]"))) return true;

  if (touch || !cur || !DOCS.length) return false;
  docMenu(cur, x, y, { pre: it });   // 빈 데 · 맨 위 줄 · 아래 단추 줄: 지금 페이지의 메뉴
  return true;
}

// ---- 폰: 꾹 누르면(0.45초, 손가락이 움직이지 않을 때) 같은 메뉴가 뜬다. 안드로이드는 브라우저가 contextmenu를 보내 주지만 아이폰은 보내지 않아 직접 잰다.
// 제목은 drag.js가(들었다가 그 자리에서 놓으면 메뉴), 표 칸은 table.js가(그 칸 고치기) 먼저 받는다
{
  let T = null;
  addEventListener("pointerdown", e => {
    clearTimeout(T); LPEAT = e.pointerType !== "mouse" && CMOUT === e; CMOUT = null;   // 손가락으로 메뉴 밖을 누른 것은 메뉴를 닫기만 한다(그 자리의 것이 눌리지 않게)
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    LPDOWN = true;
    const t = e.target;
    if (!t.closest || cmNative(t) || t.closest("#cMenu, button:not(.wl), .tblwrap td, .tblwrap th")) return;
    const x = e.clientX, y = e.clientY, off = () => { clearTimeout(T); removeEventListener("pointermove", mv, true); removeEventListener("pointerup", off, true); removeEventListener("pointercancel", off, true); removeEventListener("scroll", off, true); };
    const mv = m => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 8) off(); };
    addEventListener("pointermove", mv, true); addEventListener("pointerup", off, true); addEventListener("pointercancel", off, true); addEventListener("scroll", off, true);
    T = setTimeout(() => {
      off();
      if ((typeof SD !== "undefined" && SD) || !t.isConnected || !LPDOWN) return;   // 제목·블록을 들고 있다(drag.js · block.js)
      if (CM.hidden) t.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y }));   // 안드로이드가 먼저 띄웠으면 그대로 둔다
      if (CM.hidden) return;
      lpShown();   // 그림 메뉴(img.js)처럼 다른 데서 띄운 것도 같은 뒷일을 한다
      if (navigator.vibrate) try { navigator.vibrate(10); } catch (e2) {}
    }, 450);
  }, true);
  const up = () => { LPDOWN = LPHOLD = false; document.documentElement.classList.remove("lphold"); };
  addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
  // 메뉴를 띄운 손가락을 뗄 때 따라오는 누름(click)은 삼킨다(누른 링크로 가 버리지 않게). 떼기 전에는 화면이 굴러가도 메뉴를 닫지 않는다(위의 scroll)
  addEventListener("click", e => { if (!LPEAT) return; LPEAT = false; if (!CM.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener("selectstart", e => { if (LPHOLD) e.preventDefault(); }, true);
}

// 목록에서 고른 문서를 연 뒤에(늦게 받는 위키 본문을 기다린다) 그 문서에 편집·하위 페이지 추가를 건다
async function showReady(d) {
  if (cur !== d) {
    if (!(await wikiGet(d.f))) { bStat("문서를 불러오지 못했어요.", true); return false; }
    history.pushState(null, "", hrefOf(d)); show(d);
  }
  return cur === d;
}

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
  const name = (row.querySelector("span") || row).textContent.trim();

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
  if (!d) return cmShow(x, y, name, [toggle, "-", treeFoldAll]);
  docMenu(d, x, y, { toggle, tree: true });
}

// 페이지 d의 메뉴: 목록의 줄, 본문의 페이지 링크, 하위 페이지 줄, 그리고 빈 데를 눌렀을 때의 지금 페이지.
// o.pre = 앞에 둘 항목들, o.toggle = 목록의 접기·펴기, o.tree = 목록에서 띄웠다, o.open = '열기'가 할 일(제목까지 가는 링크)
function docMenu(d, x, y, o = {}) {
  cmClose();
  wikiAll().catch(() => {});   // 옮기기·이름 바꾸기에 쓸 위키 본문을 미리 받아 둔다
  const here = d === cur && !o.tree, ed = EDITABLE(d.f);
  const url = location.origin + location.pathname + hrefOf(d);
  const link = "[[" + slugOf(d) + "]]";
  cmShow(x, y, d.t, [
    ...(o.pre || []),
    here ? null : { t: "열기", f: o.open || (() => { location.hash = hrefOf(d); }) },
    { t: "새 탭에서 열기", f: () => window.open(url, "_blank", "noopener") },
    "-",
    { t: "링크 복사", k: link.length < 24 ? link : "", f: () => copyText(link).then(ok => bStat(ok ? "링크 복사됨: " + link : "복사하지 못했어요.", !ok)) },
    { t: "주소 복사", f: () => copyText(url).then(ok => bStat(ok ? "주소를 복사했어요" : "복사하지 못했어요.", !ok)) },
    o.toggle || (here && !fb.disabled) ? "-" : null,
    o.toggle,
    here && !fb.disabled ? { t: fb.textContent, f: toggleAllFolds } : null,
    ed ? "-" : null,
    ed ? { t: "원문 편집", f: async () => { if (await showReady(d)) edOpen(null); } } : null,
    ed ? { t: "하위 페이지 추가", f: async () => { if (await showReady(d)) $("#swNew").onclick(); } } : null,
    movable(d) || canOrder(d) ? "-" : null,
    canOrder(d) && sibs(d).indexOf(d) > 0 ? { t: "위로", f: () => pageOrder(d, sibs(d)[sibs(d).indexOf(d) - 1]) } : null,
    canOrder(d) && sibs(d).indexOf(d) < sibs(d).length - 1 ? { t: "아래로", f: () => pageOrder(d, sibs(d)[sibs(d).indexOf(d) + 2] || null) } : null,
    canTop(d) ? { t: "맨 위로 빼기", f: () => pageTop(d) } : null,
    movable(d) ? { t: "이름 바꾸기", f: () => pageRename(d) } : null,
    movable(d) ? { t: "옮기기…", f: () => pageMove(d) } : null,
    movable(d) ? { t: "삭제", danger: 1, f: () => pageDelete(d) } : null,
    "-",
    here && UNDO.length ? { t: "되돌리기", k: "Ctrl+Z", f: () => rawUndo(true) } : null,   // 방금 한 섹션·불릿 옮기기·지우기, 그림 지우기, 표 고치기
    o.tree ? treeFoldAll : here ? { t: "새로고침", f: () => $("#swReload").click() } : null,
  ]);
}
