// 전체 볼트 검색(위키 지연 로딩 연동) · [[위키링크]] 이동 · 제목·불릿 토글 · 섹션/표 편집 연결
let INDEX = null, HITS = [];

function index() {
  INDEX = [];
  const add = (d, i, t, p, k) => { t = t.trim(); if (t) INDEX.push({ d, i, t, p, k }); };
  for (const d of DOCS) {
    if (d.journal) continue;
    const text = FILES[d.f];
    if (d.virt && !(text || "").trim()) continue;
    add(d, -1, d.t, "", 0);
    if (!text) continue;
    const path = [];
    text.split(/\r?\n/).forEach((raw, i) => {
      const at = () => path.filter(x => x && x !== d.t).join(" › "), m = raw.match(/^(#{1,6})\s+(.*?)\s*#*$/);
      if (m) { const t = plain(m[2]); path.length = m[1].length - 1; if (t !== d.t) add(d, i, t, at(), 1); path[m[1].length - 1] = t; return; }
      if (/^\s*\|/.test(raw)) { if (!/^[\s|:-]+$/.test(raw)) add(d, i, plain(raw).trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim()).filter(Boolean).join(" · "), at(), 2); return; }
      add(d, i, plain(raw.replace(/^\s*>\s?(?:\[![^\]\s]+\][+-]?[ \t]*)?/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")), at(), 2);
    });
  }
}

function find(q) {
  q = q.replace(/\s+/g, ""); const list = $("#findList"); HITS = [];
  if (!q) { list.innerHTML = ""; return; }
  if (!WALLOK) wikiAll().then(ok => { const v = $("#findIn").value; if (ok && v.replace(/\s+/g, "")) find(v); });
  if (!INDEX) index();
  const re = new RegExp([...q].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "i");
  HITS = INDEX.filter(r => re.test(r.t)).sort((a, b) => a.k - b.k);
  const cut = r => {
    const m = re.exec(r.t), a = m.index, e = a + m[0].length, s = a > 40 ? a - 24 : 0, t = r.t;
    return (s ? "…" : "") + escH(t.slice(s, a)) + "<mark>" + escH(m[0]) + "</mark>" + escH(t.slice(e, s + 130)) + (t.length > s + 130 ? "…" : "");
  };
  list.innerHTML = HITS.length ? HITS.slice(0, 80).map((r, k) => {
    const docPath = r.d.root && r.d.root.journal ? "저널 › " + r.d.t : chainOf(r.d).map(x => x.t).join(" › ");
    return `<a href="#" data-k="${k}"><small>${escH([docPath, r.p].filter(Boolean).join(" › "))}</small>${cut(r)}</a>`;
  }).join("") : "<small>결과 없음</small>";
  list.scrollTop = 0;
}

function jump(r) {
  findOpen(false);
  if (FILES[r.d.f] == null && WIKI && WIKI.files && WIKI.files[r.d.f]) {
    wikiGet(r.d.f).then(ok => { if (ok) jump(r); });
    return;
  }
  const el = locate(r); if (!el) return;
  requestAnimationFrame(() => { el.scrollIntoView({ block: "center" }); el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 1800); });
}

// 지금 문서의 원문 i번째 줄을 그린 것. 제 것이 따로 없는 줄(코드 블록·인용문의 둘째 줄부터)은 그 줄을 담은 바로 앞의 것
function lineEl(d, i) {
  if (d !== cur) return null;
  let best = null;
  for (const el of body.querySelectorAll("[data-line]")) {
    if (el.matches("input") || el.closest(".sub")) continue;   // 체크박스는 제 줄(li)이 따로 있고, 펼쳐 넣은 글은 다른 문서의 줄이다
    const k = +el.dataset.line;
    if (k <= i && (!best || k > +best.dataset.line)) best = el;
  }
  return best;
}

function locate(r) {
  if (r.d !== cur) { history.pushState(null, "", hrefOf(r.d)); show(r.d); }
  if (r.i < 0) { scrollTo(0, 0); return null; }
  const el = lineEl(r.d, r.i);
  if (!el) return null;
  unfold(el); syncFold();
  return el;
}

// 링크가 가리키는 문서. [[#제목]](data-self)은 그 링크가 적힌 문서: 펼쳐 넣은 글(.sub)·백링크 줄이면 그 글의 문서, 아니면 지금 문서
const linkDoc = b => {
  if (b.dataset.self == null) return BY_F.get(b.dataset.f) || null;
  const host = b.closest(".sub, [data-bl-f]");
  return host ? BY_F.get(host.dataset.f || host.dataset.blF) || null : b.closest("#noteBody") ? cur : null;
};
function goMark(root) {
  root.querySelectorAll(".wl").forEach(b => {
    if (b.dataset.self != null) return;
    if (linkDoc(b)) { b.classList.add("go"); b.removeAttribute("aria-expanded"); }
  });
}
function goTo(b) {
  const d = linkDoc(b); if (!d) return;
  const h = nk(b.dataset.h || "");
  if (FILES[d.f] == null && WIKI && WIKI.files && WIKI.files[d.f]) {
    wikiGet(d.f).then(ok => { if (ok) goTo(b); });
    return;
  }
  if (!INDEX) index();
  const hit = h && INDEX.find(r => r.d === d && r.k === 1 && nk(r.t) === h);
  if (!hit && b.dataset.self != null) { bStat("이 문서에서 그 제목을 찾지 못했어요.", true); return; }
  jump(hit || { d, i: -1 });
}

function findOpen(on, q) {   // q를 주면 그 글로 바로 찾는다(#태그를 눌렀을 때): 폰에서 글자판이 결과를 가리지 않게 입력 칸을 잡지 않는다
  const p = $("#find"), box = $("#findIn");
  if (p.hidden === on) {
    p.hidden = !on; if ($("#findBtn")) $("#findBtn").setAttribute("aria-expanded", String(on));
    if (on) { p.style.setProperty("--poptop", $(".bar").getBoundingClientRect().bottom + 6 + "px"); if (q == null) { box.focus(); box.select(); } }
  }
  if (on && q != null) { box.value = q; find(q); }
}

// ![[노트]] · ![[노트#제목]]: 그 글(제목을 적었으면 그 제목 아래만)을 그 자리에 펼쳐 넣는다. 고칠 수는 없다(읽기만).
// 제 안에 저를 넣었거나(돌고 도는 것) 세 겹보다 깊으면 펼치지 않고 링크로만 둔다
function mdSection(text, h) {   // 그 제목 줄부터 같거나 더 높은 다음 제목 앞까지. 그 제목이 없으면 null
  const lines = text.split("\n"), want = nk(h); let a = -1, lv = 0, code = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { code = !code; continue; }
    const m = !code && lines[i].match(/^(#{1,6})\s+(.*?)\s*#*$/); if (!m) continue;
    if (a < 0) { if (nk(m[2]) === want) { a = i; lv = m[1].length; } }
    else if (m[1].length <= lv) return lines.slice(a, i).join("\n");
  }
  return a < 0 ? null : lines.slice(a).join("\n");
}
function embeds(root) {
  root.querySelectorAll(".wl[data-embed]").forEach(b => {
    if (b._box) return;
    const f = b.dataset.f, up = b.closest("#noteBody") && cur ? [cur.f] : [];
    for (let x = b.closest(".sub"); x; x = x.parentElement && x.parentElement.closest(".sub")) up.push(x.dataset.f);
    if (up.includes(f) || up.length > 3) return;
    const box = b._box = document.createElement("div"), host = b.closest("li, td, th"); box.className = "sub embed"; box.dataset.f = f;
    if (host) host.insertBefore(box, [...host.children].find(c => c.tagName === "UL") || null);
    else (b.closest("p, h2, h3, h4, h5, blockquote") || b).after(box);
    const note = t => { box.innerHTML = '<p class="wait"></p>'; box.firstChild.textContent = t; };
    const fill = late => {
      if (!box.isConnected) return;
      const part = b.dataset.h ? mdSection(FILES[f] || "", b.dataset.h) : FILES[f] || "";
      if (part == null) return note("'" + b.dataset.h + "' 제목을 찾지 못했어요.");
      box.innerHTML = renderMd(part); fold(box, false); goMark(box); embeds(box);
      if (late) syncFold();
    };
    if (FILES[f] == null && WIKI && WIKI.files && WIKI.files[f]) { note("불러오는 중…"); wikiGet(f).then(ok => ok ? fill(true) : box.isConnected && note("불러오지 못했어요.")); }
    else fill();
  });
}

$("#findIn").addEventListener("input", e => find(e.target.value));
$("#findIn").addEventListener("keydown", e => { if (e.key === "Enter" && HITS[0]) { e.preventDefault(); jump(HITS[0]); } });
$("#findList").addEventListener("click", e => { const a = e.target.closest("a[data-k]"); if (!a) return; e.preventDefault(); jump(HITS[+a.dataset.k]); });

body.addEventListener("click", e => {
  if (e.target.matches("input.cb")) { cbToggle(e.target); return; }
  const tag = e.target.closest(".tag"); if (tag) { e.preventDefault(); findOpen(true, "#" + tag.dataset.tag); return; }
  const he = e.target.closest("[data-hedit]");
  if (he) { e.preventDefault(); e.stopPropagation(); edOpen(+he.dataset.hedit); return; }
  const te = e.target.closest("[data-tedit]");
  if (te) { e.preventDefault(); e.stopPropagation(); tableEditDirect(+te.dataset.tedit); return; }
  if (e.target.closest("#headFold")) { e.preventDefault(); toggleAllFolds(); return; }
  if (e.target.matches("img.pic")) { window.open(e.target.src, "_blank", "noopener"); return; }
  const bt = e.target.closest(".bt"); if (bt) { const li = bt.parentElement; shut(li, !li.classList.contains("shut")); syncFold(); return; }
  const b = e.target.closest(".wl");
  if (!b) {
    const h = e.target.closest(".tg");
    if (h && !e.target.closest("a, button")) { setSec(h, h._sec.hidden); syncFold(); }
    return;
  }
  if (b.classList.contains("go")) { goTo(b); return; }
  if (!b._box && FILES[b.dataset.f] == null && WIKI && WIKI.files && WIKI.files[b.dataset.f]) {
    wikiGet(b.dataset.f).then(ok => { if (ok) b.click(); });
    return;
  }
  if (!b._box) {
    const box = b._box = document.createElement("div"); box.className = "sub"; box.dataset.f = b.dataset.f; box.hidden = true;
    box.innerHTML = renderMd(FILES[b.dataset.f] || ""); fold(box, false); goMark(box);
    const host = b.closest("li, td, th");
    if (host) host.insertBefore(box, [...host.children].find(c => c.tagName === "UL") || null);
    else (b.closest("p, h2, h3, h4, h5, blockquote") || b).after(box);
    embeds(box);
  }
  b._box.hidden = !b._box.hidden; b.setAttribute("aria-expanded", String(!b._box.hidden)); syncFold();
});

body.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("tg")) {
    e.preventDefault(); setSec(e.target, e.target._sec.hidden); syncFold();
  }
});

fb.onclick = () => { toggleAllFolds(); };
