// 마크다운 본문 그리기(renderMd) · 제목·불릿 접기(fold)
const escH = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const unH = s => s.replace(/&(amp|lt|gt|quot);/g, (_, c) => ({ amp: "&", lt: "<", gt: ">", quot: '"' }[c]));

function wl(target, label, hold) {   // [[링크]]: 본문을 지닌 문서(따로 받는 위키 문서 포함)면 단추(.wl), 아니면 글자만. 여는 태그는 hold로 치워 둔다(아래 inline)
  const [n, h = ""] = unH(target).replace(/\\$/, "").split("#"), key = n.trim();
  if (!key && h.trim()) {   // [[#제목]]: 같은 문서 안의 제목으로 간다(어느 문서인지는 누를 때 정한다: find.js의 linkDoc)
    return hold(`<button type="button" class="wl go" data-self data-f="" data-h="${escH(h.trim())}">`) + (label === target ? escH(h.trim()) : label) + "</button>";
  }
  const f = LINKS[key];
  if (f && label === target && key.includes("/")) label = escH(key.split("/").pop() + (h.trim() ? "#" + h.trim() : ""));   // 이름이 겹쳐 경로로 건 링크: 화면에는 이름만
  const has = f && ((f in FILES) || (typeof WIKI === "object" && WIKI.files && WIKI.files[f]));
  return has ? hold(`<button type="button" class="wl" data-f="${escH(f)}" data-h="${escH(h.trim())}" aria-expanded="false">`) + label + "</button>" : label;
}

// 한 줄 안의 꾸밈. 코드와, 속성이 달린 태그(그림·링크·단추)는 만드는 대로 치워 두고 자리표(\x02번호\x03)만 남겼다가 맨 끝에 되돌린다.
// 그래야 뒤의 규칙이 이미 만든 태그의 속성(alt·href·data-h) 안을 다시 고쳐 태그를 깨뜨리지 못한다(alt 속의 주소가 링크로 바뀌며 속성이 새어 나왔다).
// 속성에 넣을 글은 bare로 자리표와 태그를 걷어 낸 글자만 쓴다
function inline(s) {
  const keep = [], hold = h => "\x02" + (keep.push(h) - 1) + "\x03";
  const back = t => t.replace(/\x02(\d+)\x03/g, (_, i) => keep[i]), bare = t => back(t).replace(/<[^>]*>/g, "");
  const url = u => bare(u).replace(/\\([~_#])/g, "$1");
  s = escH(String(s ?? "").replace(/[\x02\x03]/g, "")).replace(/&lt;br\s*\/?&gt;/gi, "<br>");
  s = s.replace(/`([^`]+)`/g, (_, c) => hold("<code>" + c + "</code>"));   // 코드 먼저: 코드 안의 **·==·[[ ]]·주소는 글자 그대로 둔다
  s = s.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, f, l) => {
    f = bare(f).trim().replace(/\\$/, ""); l = bare(l || "").trim();
    if (!/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(f)) return `<i class="img">(첨부 ${f})</i>`;
    const w = /^\d+$/.test(l) ? ` style="width:${l}px"` : "";
    return hold(`<img class="pic" src="img/${encodeURIComponent(unH(f).split("/").pop())}" alt="${w || !l ? f : l}" loading="lazy"${w}>`);
  });
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, u) => {
    alt = bare(alt); u = url(u);
    if (/^https?:/i.test(u)) return hold(`<img class="pic ext" src="${u}" alt="${alt}" loading="lazy">`);
    let p = unH(u); try { p = decodeURIComponent(p); } catch (e) {}
    return hold(`<img class="pic" src="img/${encodeURIComponent(p.split("/").pop())}" alt="${alt}" loading="lazy">`);
  });
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, (_, t, l) => wl(bare(t), l, hold)).replace(/\[\[([^\]]+)\]\]/g, (_, t) => wl(bare(t), t, hold));
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, l, u) => hold(`<a href="${url(u)}" target="_blank" rel="noopener">`) + l + "</a>");
  s = s.replace(/==(.+?)==/g, "<mark>$1</mark>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![\w*])/g, "$1<em>$2</em>");
  s = s.replace(/\\([~_#])/g, "$1");
  s = s.replace(/(^|[^"'>\x03])(https?:\/\/[^\s<\x02]+)/g, (_, p, u) => p + hold(`<a href="${u}" target="_blank" rel="noopener">${u}</a>`));
  s = s.replace(/\[\^([^\]\s]+)\]:?/g, '<sup class="fn">$1</sup>');
  return back(s);
}

function renderMd(src) {
  const out = [], lines = String(src || "").replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, m => m.replace(/[^\n]/g, ""))   /* 맨 위 frontmatter는 그리지 않는다(줄 번호는 그대로) */.split(/\r?\n/);
  let open = 0, base = 0; const li = [], ANS = new Set();
  const closeTo = n => { while (open > n) { if (li[open - 1]) out.push("</li>"); out.push("</ul>"); li[open - 1] = false; open--; } };
  const item = (d, html, i, no) => {
    if (open === 0) base = d;
    d = Math.max(0, d - base);
    if (open > d + 1) closeTo(d + 1);
    while (open < d + 1) { if (open > 0 && !li[open - 1]) { out.push("<li>"); li[open - 1] = true; } out.push("<ul>"); open++; li[open - 1] = false; }
    if (li[open - 1]) out.push("</li>");
    out.push(no ? `<li data-line="${i}" class="ol"><span class="no">${no}</span>${html}` : `<li data-line="${i}">${html}`); li[open - 1] = true;
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) { closeTo(0); continue; }
    const fm = raw.match(/^\s*(```|~~~)\s*([\w+-]*)/);   // 코드 블록
    if (fm) {
      closeTo(0); const i0 = i, code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fm[1]); i++) code.push(lines[i]);
      out.push(`<pre data-line="${i0}"${fm[2] ? ` data-lang="${escH(fm[2])}"` : ""}><code>${escH(code.join("\n"))}</code></pre>`); continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(raw)) { closeTo(0); out.push(`<hr data-line="${i}">`); continue; }
    let m = raw.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (m) { closeTo(0); const h = Math.min(4, m[1].length + 1); out.push(`<h${h} data-line="${i}" data-lv="${m[1].length}" data-raw-h="${escH(m[2])}">${inline(m[2])}</h${h}>`); continue; }
    if (/^\s*>/.test(raw)) {
      closeTo(0); const qs = [], i0 = i;
      while (i < lines.length && /^\s*>/.test(lines[i])) { qs.push(inline(lines[i].replace(/^\s*>\s?/, ""))); i++; }
      i--; out.push(`<blockquote data-line="${i0}">${qs.join("<br>")}</blockquote>`); continue;
    }
    if (/^\s*\|/.test(raw)) {
      closeTo(0); const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { const cells = lines[i].trim().replace(/\\\|/g, "\x01").replace(/^\||\|$/g, "").split("|").map(c => c.trim().replace(/\x01/g, "\\|")); if (!cells.every(c => /^:?-{2,}:?$/.test(c))) rows.push({ i, cells }); i++; }
      i--;
      out.push(`<div class="tblwrap" data-tline="${rows[0] ? rows[0].i : i}"><table>${rows.map((r, k) => `<tr data-line="${r.i}">${r.cells.map(c => `<${k ? "td" : "th"}>${inline(c).replace(/\\\|/g, "|")}</${k ? "td" : "th"}>`).join("")}</tr>`).join("")}</table></div>`);
      continue;
    }
    m = raw.match(/^([ \t]*)(?:([-*+]|\d+[.)])\s+)?(.*)$/);
    const ind = m[1], d = (ind.match(/\t/g) || []).length + Math.floor(ind.replace(/\t/g, "").length / 2);
    if (d === 0 && !m[2]) { closeTo(0); out.push(`<p data-line="${i}">${inline(m[3])}</p>`); continue; }
    const cb = m[2] && m[3].match(/^\[([ xX])\]\s+(.*)$/);   // - [ ] 할 일: 누르면 그 줄만 바로 저장한다(edit.js의 cbToggle)
    const tx = ANS.has(i) ? '<mark class="ans">' + inline(cb ? cb[2] : m[3]) + "</mark>" : inline(cb ? cb[2] : m[3]);
    item(d, cb ? `<input type="checkbox" class="cb" data-line="${i}"${cb[1] === " " ? "" : " checked"}>` + tx : tx, i, /^\d/.test(m[2] || "") ? m[2] : "");
  }
  closeTo(0);
  return out.join("");
}

function setSec(h, on) { if (h && h._sec) { h._sec.hidden = !on; h.setAttribute("aria-expanded", String(on)); } }

function fold(root, editable) {
  const stack = [], heads = [];
  [...root.children].forEach(el => {
    const lv = +el.dataset.lv || 0;
    if (lv) while (stack.length && stack[stack.length - 1].lv >= lv) stack.pop();
    (stack.length ? stack[stack.length - 1].box : root).appendChild(el);
    if (lv) { const box = document.createElement("div"); box.className = "sec"; box.hidden = true; box._h = el; el.after(box); el._sec = box; stack.push({ lv, box }); heads.push(el); }
  });
  heads.forEach(h => {
    if (editable && !h.closest(".sub")) {
      const eb = document.createElement("button");
      eb.type = "button"; eb.className = "hedit"; eb.dataset.hedit = h.dataset.line;
      eb.title = "이 섹션 편집"; eb.setAttribute("aria-label", "이 섹션 편집");
      eb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
      h.appendChild(eb);
    }
    if (!h._sec.firstChild) { h._sec.remove(); h._sec = null; h.classList.add("empty"); return; }
    h.classList.add("tg"); h.tabIndex = 0; h.setAttribute("role", "button"); h.setAttribute("aria-expanded", "false");
  });
  const top = [...root.children].filter(el => el.classList.contains("tg"));
  if (top.length === 1) setSec(top[0], true);
  if (editable) {
    root.querySelectorAll(".tblwrap").forEach(tw => {
      if (tw.closest(".sub")) return;
      // 표 아래 단추 줄: 행·열 더하기와 행·열 메뉴(js/table.js의 tcOp·tcMenu)
      const tb = document.createElement("div");
      tb.className = "tbar2";
      tb.innerHTML = '<button type="button" data-tc="row">＋ 행</button><button type="button" data-tc="col">＋ 열</button><button type="button" data-tc="menu" title="행·열 넣기·옮기기·지우기">행·열 ⋯</button>';
      tw.append(tb);
    });
  }
  if (!editable) root.querySelectorAll("input.cb").forEach(c => { c.disabled = true; });
  root.querySelectorAll("li").forEach(li => {
    if (![...li.children].some(c => c.tagName === "UL" || c.tagName === "OL")) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "bt";
    li.classList.add("kids"); li.prepend(b); li._key = li.textContent.replace(/\s+/g, " ").trim().slice(0, 200); shut(li, SHUT.has(li._key), true);
  });
}

let SHUT = new Set(); try { SHUT = new Set(JSON.parse(localStorage.getItem("vault:shut") || "[]")); } catch (e) {}
function shut(li, on, quiet) {
  li.classList.toggle("shut", on); const b = li.querySelector(":scope > .bt");
  if (b) { b.setAttribute("aria-expanded", String(!on)); b.setAttribute("aria-label", on ? "펴기" : "접기"); }
  if (quiet || !li._key) return;
  on ? SHUT.add(li._key) : SHUT.delete(li._key);
  try { localStorage.setItem("vault:shut", JSON.stringify([...SHUT].slice(-2000))); } catch (e) {}
}

function unfold(el) {
  for (let s = el.parentElement && el.parentElement.closest(".sec"); s; s = s.parentElement && s.parentElement.closest(".sec")) setSec(s._h, true);
  for (let l = el.parentElement && el.parentElement.closest("li.shut"); l; l = l.parentElement && el.parentElement.closest("li.shut")) shut(l, false);
  if (el._sec) setSec(el, true);
}
