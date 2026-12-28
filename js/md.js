// 마크다운 본문 그리기(renderMd) · 제목·불릿 접기(fold)
const escH = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const unH = s => s.replace(/&(amp|lt|gt|quot);/g, (_, c) => ({ amp: "&", lt: "<", gt: ">", quot: '"' }[c]));

// 파일이 없는 [[이름]]과 #태그도 페이지다(Logseq의 태그): 누르면 그 이름을 쓴 줄을 모아 보인다(nav.js의 ghostDoc). 날짜와 첨부 파일 이름은 빼고 글자로 둔다
const ghostName = k => !!k && k[0] !== "@" && !/^\d{4}-\d{2}-\d{2}$/.test(k) && !/\.[A-Za-z0-9]{2,5}$/.test(k);
const tagHref = k => "#" + k.split("/").map(encodeURIComponent).join("/");
// #태그: 줄 처음이나 빈칸 뒤. 숫자뿐이면 태그가 아니다(#1). [[이름]]과 같은 것이라 같은 페이지로 간다
const TAG_RE = /(^|\s|<br>)#(?!\d+(?![\p{L}\p{N}\p{M}_\/-]))([\p{L}\p{N}\p{M}\p{Extended_Pictographic}_\/-]+)/gu;
const TAG_OK = /^(?!\d+$)[\p{L}\p{N}\p{M}\p{Extended_Pictographic}_\/-]+$/u;   // #로 쓸 수 있는 이름(빈칸·점이 없고 숫자뿐이 아닌 것)
// 원문 한 줄의 #태그 이름들. 코드·[[링크]]·(주소) 안의 #은 태그가 아니다. #과일/사과는 윗 태그 #과일에도 든다
function tagsIn(raw) {
  const out = [];
  if (!raw.includes("#")) return out;
  const s = raw.replace(/`[^`]+`/g, " ").replace(/\[\[[^\]]*\]\]/g, " ").replace(/\]\([^)]*\)/g, "] ");
  for (const m of s.matchAll(TAG_RE)) { const seg = m[2].split("/").filter(Boolean); for (let i = seg.length; i > 0; i--) out.push(seg.slice(0, i).join("/")); }
  return out;
}
function wl(target, label, hold, embed) {   // [[링크]]: 본문을 지닌 문서(따로 받는 위키 문서 포함)면 단추(.wl), 파일이 없으면 태그 페이지로 가는 링크(.tagl). 여는 태그는 hold로 치워 둔다(아래 inline). embed는 ![[노트]]: 없는 문서면 null
  const [n, h = ""] = unH(target).replace(/\\$/, "").split("#"), key = n.trim();
  if (!key && h.trim()) {   // [[#제목]]: 같은 문서 안의 제목으로 간다(어느 문서인지는 누를 때 정한다: find.js의 linkDoc)
    return hold(`<button type="button" class="wl go" data-self data-f="" data-h="${escH(h.trim())}">`) + (label === target ? escH(h.trim()) : label) + "</button>";
  }
  const f = LINKS[key];
  if (!f && !embed && ghostName(key)) return hold(`<a class="tagl" href="${tagHref(key)}">`) + label + "</a>";
  if (f && label === target && key.includes("/")) label = escH(key.split("/").pop() + (h.trim() ? "#" + h.trim() : ""));   // 이름이 겹쳐 경로로 건 링크: 화면에는 이름만
  const has = f && ((f in FILES) || (typeof WIKI === "object" && WIKI.files && WIKI.files[f]));
  return has ? hold(`<button type="button" class="wl"${embed ? " data-embed" : ""} data-f="${escH(f)}" data-h="${escH(h.trim())}" aria-expanded="false">`) + label + "</button>" : embed ? null : label;
}

// 한 줄 안의 꾸밈. 코드와, 속성이 달린 태그(그림·링크·단추)는 만드는 대로 치워 두고 자리표(\x02번호\x03)만 남겼다가 맨 끝에 되돌린다.
// 그래야 뒤의 규칙이 이미 만든 태그의 속성(alt·href·data-h) 안을 다시 고쳐 태그를 깨뜨리지 못한다(alt 속의 주소가 링크로 바뀌며 속성이 새어 나왔다).
// 속성에 넣을 글은 bare로 자리표와 태그를 걷어 낸 글자만 쓴다
const inUrl = (all, at) => /https?:\/\/\S*$/i.test(all.slice(0, at));   // 그 자리가 주소(https://…) 안인가
function inline(s) {
  const keep = [], hold = h => "\x02" + (keep.push(h) - 1) + "\x03";
  const back = t => t.replace(/\x02(\d+)\x03/g, (_, i) => keep[i]), bare = t => back(t).replace(/<[^>]*>/g, "");
  const url = u => bare(u).replace(/\\([~_#])/g, "$1");
  s = escH(String(s ?? "").replace(/[\x02\x03]/g, "")).replace(/&lt;br\s*\/?&gt;/gi, "<br>");
  s = s.replace(/`([^`]+)`/g, (_, c) => hold("<code>" + c + "</code>"));   // 코드 먼저: 코드 안의 **·==·[[ ]]·주소는 글자 그대로 둔다
  // 수식 $…$ · $$…$$: 원문 그대로 치워 둔다(안의 _·*·[[ 가 꾸밈으로 바뀌지 않게). 그리는 것은 mathRun.
  // 돈($5 … $10)과 가르려고 여는 $ 바로 뒤와 닫는 $ 바로 앞은 빈칸이 아니어야 하고, 닫는 $ 뒤에 숫자가 오면 안 된다
  s = s.replace(/(?<!\\)\$\$(?!\$)(.+?)\$\$/g, (_, t) => hold('<span class="math" data-d="1">' + back(t).trim() + "</span>"))
    .replace(/(?<![\\$])\$(?![\s$])([^$]*?)(?<![\s\\])\$(?![\d$])/g, (m, t, at, all) => inUrl(all, at) ? m : hold('<span class="math">' + back(t) + "</span>"));
  s = s.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, f, l) => {
    f = bare(f).trim().replace(/\\$/, ""); l = bare(l || "").trim();
    if (!/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(f)) return wl(f, l || f, hold, true) || `<i class="img">(첨부 ${f})</i>`;   // ![[노트]]: 그 글을 그 자리에 펼쳐 넣는다(find.js의 embeds)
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
  s = s.replace(TAG_RE, (_, p, t) => p + hold(`<a class="tagl" href="${tagHref(unH(t))}">`) + "#" + t + "</a>");
  s = s.replace(/==(.+?)==/g, "<mark>$1</mark>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![\w*])/g, "$1<em>$2</em>");
  // __굵게__ · _기울임_: 낱말 가운데의 밑줄(snake_case, 한글_한글)과 주소 속의 밑줄은 그대로 둔다
  s = s.replace(/(?<![\p{L}\p{N}_\\])__(?=[^\s_])(.+?)(?<=[^\s\\_])__(?![\p{L}\p{N}_])/gu, (m, t, at, all) => inUrl(all, at) ? m : "<b>" + t + "</b>")
    .replace(/(?<![\p{L}\p{N}_\\])_(?=[^\s_])([^_]*?)(?<=[^\s\\])_(?![\p{L}\p{N}_])/gu, (m, t, at, all) => inUrl(all, at) ? m : "<em>" + t + "</em>");
  s = s.replace(/(?<![\\~])~~(?=[^\s~])(.+?)(?<=[^\s\\~])~~(?!~)/g, "<del>$1</del>");
  s = s.replace(/\\([~_#$])/g, "$1");
  s = s.replace(/(^|[^"'>\x03])(https?:\/\/[^\s<\x02]+)/g, (_, p, u) => p + hold(`<a href="${u}" target="_blank" rel="noopener">${u}</a>`));
  s = s.replace(/\[\^([^\]\s]+)\]:?/g, '<sup class="fn">$1</sup>');
  return back(s);
}

// 콜아웃 종류 → 색 묶음과 (제목을 적지 않았을 때 보일) 이름. 모르는 종류는 note 색에 적힌 이름 그대로
const CALLOUT = {
  note: "note 노트", info: "note 정보", todo: "note 할 일", abstract: "tip 요약", summary: "tip 요약", tldr: "tip 요약", tip: "tip 팁", hint: "tip 팁", important: "tip 중요",
  success: "ok 성공", check: "ok 확인", done: "ok 완료", question: "warn 질문", help: "warn 질문", faq: "warn 질문", warning: "warn 주의", caution: "warn 주의", attention: "warn 주의",
  failure: "bad 실패", fail: "bad 실패", missing: "bad 없음", danger: "bad 위험", error: "bad 오류", bug: "bad 버그", example: "ex 예시", quote: "quote 인용", cite: "quote 인용",
};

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
    if (m) { closeTo(0); const h = Math.min(4, m[1].length + 1); out.push(`<h${h} data-line="${i}" data-lv="${m[1].length}" data-raw-h="${escH(m[2])}"><span class="ht">${inline(m[2])}</span></h${h}>`); continue; }   // 제목 줄은 flex(오른쪽에 단추)라, 글은 한 덩이(.ht)로 묶는다: 아니면 코드·링크마다 따로 칸이 되어 쪼개진다
    if (/^\s*\$\$/.test(raw)) {   // 수식 블록: 한 줄($$ … $$)이거나, $$ 줄부터 $$가 든 줄까지. 닫는 $$가 없으면 수식이 아니다(아래로 내려가 글로 그린다)
      const one = raw.match(/^\s*\$\$(.+?)\$\$\s*$/), rest = raw.replace(/^\s*\$\$/, ""); let j = i, tex = one ? one[1] : null;
      if (!one && !rest.includes("$$")) {
        const buf = [rest];
        for (j = i + 1; j < lines.length && !lines[j].includes("$$"); j++) buf.push(lines[j]);
        if (j < lines.length) tex = buf.concat(lines[j].slice(0, lines[j].indexOf("$$"))).join("\n");
      }
      if (tex != null && tex.trim()) { closeTo(0); out.push(`<div class="math" data-line="${i}" data-d="1">${escH(tex.trim())}</div>`); i = j; continue; }
    }
    if (/^\s*>/.test(raw)) {
      closeTo(0); const qs = [], i0 = i;
      while (i < lines.length && /^\s*>/.test(lines[i])) { qs.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      i--;
      const c = qs[0].match(/^\[!([^\]\s]+)\]([+-]?)[ \t]*(.*)$/);   // > [!tip] 제목: 콜아웃. ] 뒤에 +·-가 붙으면 접을 수 있다(-는 접힌 채로 시작)
      if (c) {
        const [kind, name] = (CALLOUT[c[1].toLowerCase()] || "note " + c[1]).split(/ (.*)/), text = qs.slice(1).map(inline).join("<br>"), el = c[2] ? ["details", "summary"] : ["div", "div"];
        out.push(`<${el[0]} class="callout c-${kind}" data-line="${i0}"${c[2] === "+" ? " open" : ""}><${el[1]} class="ctitle">${c[3].trim() ? inline(c[3].trim()) : escH(name)}</${el[1]}>${text ? `<div class="cbody">${text}</div>` : ""}</${el[0]}>`);
      } else out.push(`<blockquote data-line="${i0}">${qs.map(inline).join("<br>")}</blockquote>`);
      continue;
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
      // 표 아래 단추 줄(표 편집 모드에서만 보인다): 고치던 칸을 기준으로 행·열을 넣고·옮기고·지운다(js/table.js의 tcOp)
      const tb = document.createElement("div");
      tb.className = "tbar2";
      const B = (k, t, tip, cls) => `<button type="button" data-tc="${k}" title="${tip}" aria-label="${tip}"${cls ? ' class="' + cls + '"' : ""}>${t}</button>`;
      tb.innerHTML = '<span class="tgrp"><b>행</b>' + B("rowAbove", "＋ 위", "위에 행 넣기") + B("rowBelow", "＋ 아래", "아래에 행 넣기") + B("rowUp", "↑", "행 위로") + B("rowDown", "↓", "행 아래로") + B("rowDel", "지우기", "행 지우기", "bad") + "</span>"
        + '<span class="tgrp"><b>열</b>' + B("colLeft", "＋ 왼쪽", "왼쪽에 열 넣기") + B("colRight", "＋ 오른쪽", "오른쪽에 열 넣기") + B("colL", "←", "열 왼쪽으로") + B("colR", "→", "열 오른쪽으로") + B("colDel", "지우기", "열 지우기", "bad") + "</span>"
        + '<span class="tgrp">' + B("undo", "되돌리기", "되돌리기 (Ctrl+Z)") + B("menu", "⋯", "더 보기") + B("done", "완료", "표 편집 끝내기 (Esc)", "go") + "</span>";
      tw.append(tb);
    });
  }
  if (!editable) root.querySelectorAll("input.cb").forEach(c => { c.disabled = true; });
  root.querySelectorAll("li").forEach(li => {
    if (![...li.children].some(c => c.tagName === "UL" || c.tagName === "OL")) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "bt";
    li.classList.add("kids"); li.prepend(b); li._key = li.textContent.replace(/\s+/g, " ").trim().slice(0, 200); shut(li, SHUT.has(li._key), true);
  });
  mathRun(root);   // 맨 끝에: 접어 둔 불릿을 기억하는 열쇠(_key)는 수식을 그리기 전의 글로 삼는다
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
  if (el.tagName === "DETAILS") el.open = true;   // 접힌 콜아웃
}

// 수식을 그린다. KaTeX(vendor/katex)는 수식이 든 글을 처음 그릴 때에야 받는다. 받기 전이나 받지 못한 때는 원문($ 사이의 글)이 그대로 보인다
const KATEX_V = "0.19.1"; let KATEX = null;
function mathRun(root) {
  const els = [...root.querySelectorAll(".math:not(.ok)")]; if (!els.length) return;
  const draw = () => { for (const el of els) if (!el.classList.contains("ok")) try { katex.render(el.textContent, el, { displayMode: el.dataset.d === "1", throwOnError: false, strict: "ignore" }); el.classList.add("ok"); } catch (e) {} };
  if (typeof katex !== "undefined") return draw();   // 이미 받았으면 그 자리에서 그린다(다시 그릴 때 보던 자리가 밀리지 않게)
  KATEX = KATEX || new Promise((ok, no) => {
    const l = document.createElement("link"), s = document.createElement("script");
    l.rel = "stylesheet"; l.href = "vendor/katex/katex.min.css?v=" + KATEX_V; s.src = "vendor/katex/katex.min.js?v=" + KATEX_V;
    s.onload = ok; s.onerror = () => { l.remove(); s.remove(); no(); };
    document.head.append(l, s);
  });
  KATEX.then(draw, () => { KATEX = null; });
}
