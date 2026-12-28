// 문서 안의 토글(제목과 그 아래 글)을 꾹 눌러 끌어 옮긴다(노션의 블록 옮기기처럼). 메뉴(menu.js)의 섹션·불릿 옮기기·복제·지우기도 여기서 한다.
// 제목을 0.4초 누르고 있으면 들리고, 끌면 놓일 자리가 보인다: 제목 줄의 위·아래 = 그 앞·뒤(줄), 제목 줄의 가운데 = 그 제목 아래로(줄이 칠해진다).
// 놓으면 원문에서 그 제목 줄부터 다음 같은 높이의 제목 앞까지를 그 자리로 옮기고, 놓인 자리에 맞게 제목의 높이(#의 수)를 고쳐 바로 저장한다

// 원문의 a~b줄(제목 줄부터 그 섹션의 끝 앞까지)을 at줄 앞으로 옮긴다. by = 제목의 높이를 바꿀 만큼(+면 더 깊이), heads = 그 안의 제목 줄 번호들.
// → { text, line }: 옮긴 글과, 옮겨 간 제목의 새 줄 번호. 바뀌는 것이 없으면 null
function secMoveText(text, a, b, at, by, heads) {
  const L = clean(text).replace(/\n+$/, "").split("\n");
  b = Math.min(b, L.length); at = Math.min(at, L.length);
  if (a < 0 || a >= b || (at > a && at < b) || ((at === a || at === b) && !by)) return null;
  const block = L.slice(a, b);
  for (const i of heads) if (i >= a && i < b) block[i - a] = block[i - a].replace(/^#{1,6}/, s => "#".repeat(Math.max(1, Math.min(6, s.length + by))));
  const blank = !block[block.length - 1].trim();
  while (block.length > 1 && !block[block.length - 1].trim()) block.pop();
  // 떼어 낸 자리: 섹션 끝의 빈 줄까지 함께 떼므로, 앞 글과 다음 제목이 붙지 않게 빈 줄 하나를 남긴다
  const keep = blank && a > 0 && L[a - 1].trim() && b < L.length ? 1 : 0;
  const rest = [...L.slice(0, a), ...(keep ? [""] : []), ...L.slice(b)], k = at <= a ? at : at - (b - a) + keep;
  const head = rest.slice(0, k), tail = rest.slice(k);
  while (head.length && !head[head.length - 1].trim()) head.pop();
  while (tail.length && !tail[0].trim()) tail.shift();
  const out = [...head, ...(head.length ? [""] : []), ...block, ...(tail.length ? [""] : []), ...tail];
  while (out.length && !out[out.length - 1].trim()) out.pop();   // 글의 마지막 섹션을 떼어 갔으면 그 앞의 빈 줄이 끝에 남는다
  return { text: out.join("\n") + "\n", line: head.length + (head.length ? 1 : 0) };
}

// 원문의 a~b줄을 뺀다(섹션·불릿 지우기). 뺀 자리의 앞뒤에 빈 줄이 있었으면 하나만 남긴다. → 새 글, 뺄 것이 없으면 null
function secCutText(text, a, b) {
  const L = clean(text).replace(/\n+$/, "").split("\n");
  b = Math.min(b, L.length);
  if (a < 0 || a >= b) return null;
  const head = L.slice(0, a), tail = L.slice(b), gap = (head.length && !head[head.length - 1].trim()) || (tail.length && !tail[0].trim());
  while (head.length && !head[head.length - 1].trim()) head.pop();
  while (tail.length && !tail[0].trim()) tail.shift();
  const out = [...head, ...(gap && head.length && tail.length ? [""] : []), ...tail];
  return out.length ? out.join("\n") + "\n" : "";
}
// 원문의 a~b줄(섹션)을 바로 뒤에 한 벌 더 넣는다 → { text, line }: 새 글과, 새로 생긴 제목의 줄 번호
function secDupText(text, a, b) {
  const L = clean(text).replace(/\n+$/, "").split("\n");
  b = Math.min(b, L.length);
  if (a < 0 || a >= b) return null;
  const block = L.slice(a, b), head = L.slice(0, b), tail = L.slice(b);
  while (block.length > 1 && !block[block.length - 1].trim()) block.pop();
  while (head.length && !head[head.length - 1].trim()) head.pop();
  while (tail.length && !tail[0].trim()) tail.shift();
  return { text: [...head, "", ...block, ...(tail.length ? [""] : []), ...tail].join("\n") + "\n", line: head.length + 1 };
}

const secCan = () => !!cur && EDITABLE(cur.f) && FILES[cur.f] != null && !ED && !TQDEAD && !TC && $("#edit").hidden;
// 지금 문서의 제목들(본문의 것만, 적힌 순서): { h, line, lv, end }. end = 그 섹션이 끝나는 줄(다음 같거나 더 높은 제목의 줄, 없으면 글의 끝)
function secModel() {
  const n = clean(FILES[cur.f] || "").replace(/\n+$/, "").split("\n").length;
  const S = [...$("#noteBody").querySelectorAll("[data-lv]")].filter(h => !h.closest(".sub")).map(h => ({ h, line: +h.dataset.line, lv: +h.dataset.lv }));
  S.forEach((s, i) => { const nx = S.slice(i + 1).find(x => x.lv <= s.lv); s.end = nx ? nx.line : n; });
  return S;
}
const secIn = (me, s) => s.line >= me.line && s.line < me.end;   // s가 me의 섹션 안에 있는가(me 자신도)
const secTitle = s => !!(s.h._sec && s.h._sec.classList.contains("top1"));   // 문서의 제목 노릇을 하는 하나뿐인 # (nav.js의 show): 옮기지 않고, 그 옆에도 놓지 않는다

// 놓을 수 있는 자리들: { at, lv, x, y, into }. at = 그 줄 앞에 넣는다, lv = 놓인 뒤의 제목 높이, into = 그 제목 아래로(줄 대신 그 제목을 칠한다)
function secSlots(S, me) {
  const out = [], deep = Math.max(...S.filter(s => secIn(me, s)).map(s => s.lv)) - me.lv, one = S.some(secTitle);
  const ok = lv => lv + deep <= 6 && !(one && lv === 1);   // 옮긴 뒤에도 가장 깊은 제목이 ######를 넘지 않게
  for (const s of S) {
    if (secIn(me, s)) continue;
    const r = s.h.getBoundingClientRect(), sec = s.h._sec, open = !!sec && !sec.hidden;
    if (!r.height) continue;   // 접힌 섹션 안의 제목
    const sr = open ? sec.getBoundingClientRect() : null, col = r.left + 10;   // 제목 줄은 제 칸보다 10px 왼쪽에서 시작한다(app.css의 .tg)
    if (ok(s.lv)) { out.push({ at: s.line, lv: s.lv, x: col, y: r.top - 2 }); out.push({ at: s.end, lv: s.lv, x: col, y: (open ? sr.bottom : r.bottom) + 3 }); }
    if (ok(s.lv + 1)) {
      out.push({ at: s.end, lv: s.lv + 1, y: r.top + r.height / 2, into: s.h });
      if (open) out.push({ at: s.end, lv: s.lv + 1, x: sr.left + parseFloat(getComputedStyle(sec).paddingLeft), y: sr.bottom - 8 });   // 펴 둔 섹션의 맨 끝: 그 아래의 마지막으로
    }
  }
  return out;
}

let SD = null, SDT = null;   // SD = 끄는 중의 상태, SDT = 꾹 누름을 재는 시계
function secAim() {   // 손가락 자리에 맞춰 따라다니는 이름표와 놓일 자리를 그린다
  const sd = SD, nb = $("#noteBody");
  sd.ghost.style.transform = `translate(${Math.round(sd.x + 16)}px, ${Math.round(sd.y + (sd.type === "mouse" ? 14 : -58))}px)`;   // 마우스는 화살표의 오른쪽 아래, 손가락은 가리지 않게 그 위
  let pick = null;
  if (sd.moved) {
    const all = sd.slots(); let bd = 1e9;
    for (const s of all) { const dy = Math.abs(sd.y - s.y); if (dy < bd) { bd = dy; pick = s; } }
    if (pick && sd.xpick) {   // 블록(block.js): 같은 높이에 깊이만 다른 자리가 겹친다(불릿의 끝 = 그 뒤·그 아래). 손가락의 가로 자리로 고른다
      const near = all.filter(s => Math.abs(sd.y - s.y) <= bd + 5);
      pick = near.filter(s => s.x <= sd.x - 4).sort((p, q) => q.x - p.x)[0] || near.sort((p, q) => p.x - q.x)[0];
    }
  }
  if (sd.slot && sd.slot.into && (!pick || pick.into !== sd.slot.into)) sd.slot.into.classList.remove("secin");
  sd.slot = pick;
  sd.line.hidden = !pick || !!pick.into;
  if (pick && pick.into) pick.into.classList.add("secin");
  else if (pick) { const r = nb.getBoundingClientRect(), right = r.right - parseFloat(getComputedStyle(nb).paddingRight); sd.line.style.cssText = `left:${Math.round(pick.x)}px;top:${Math.round(pick.y - 1.5)}px;width:${Math.max(40, Math.round(right - pick.x))}px`; }
}
// 든다: 따라다니는 이름표와 놓일 자리의 줄을 만들고, 손가락을 따라간다. 제목 섹션(secLift)과 블록(block.js의 blkLift)이 함께 쓴다.
// o = { els: 흐리게 할 것들, label: 이름표, slots(): 놓을 자리들, drop(자리), tap(): 손가락으로 들었다 그 자리에서 놓았을 때, xpick, moved: 이미 끌고 있다(손잡이) }
function dragLift(o, x, y, type) {
  if (SD || !secCan() || !o.els.length || !o.els[0].isConnected) return false;
  try { getSelection().removeAllRanges(); } catch (e) {}
  if (type !== "mouse" && navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
  const ghost = document.createElement("div"), line = document.createElement("div");
  ghost.className = "secghost"; ghost.textContent = o.label; line.className = "secline"; line.hidden = true;
  document.body.append(ghost, line);
  SD = { d: cur, text: FILES[cur.f], ...o, type, x0: x, y0: y, x, y, moved: !!o.moved, slot: null, ghost, line, raf: 0 };
  document.body.classList.add("secdrag"); for (const el of o.els) el.classList.add("secsrc");
  addEventListener("pointermove", sdMove, true); addEventListener("pointerup", sdUp, true); addEventListener("pointercancel", sdEnd, true);
  addEventListener("keydown", sdKey, true); addEventListener("blur", sdEnd); addEventListener("selectstart", sdStop, true);
  secAim(); SD.raf = requestAnimationFrame(sdScroll);
  return true;
}
function secLift(h, x, y, type, moved) {
  if (SD || !h.isConnected || !secCan()) return false;
  const S = secModel(), me = S.find(s => s.h === h), d = cur;
  if (!me || secTitle(me)) return false;
  return dragLift({ els: [h, h._sec].filter(Boolean), label: (h.querySelector(".ht") || h).textContent.trim(), S, me, h, moved,
    slots: () => secSlots(S, me), drop: slot => secMove(d, S, me, slot.at, slot.lv),
    tap: (px, py) => h.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: px, clientY: py })) }, x, y, type);
}
const sdStop = e => e.preventDefault();
const sdLive = () => !!SD && SD.els[0].isConnected && cur === SD.d && FILES[cur.f] === SD.text;   // 끄는 사이에 글이 다시 그려졌으면(뒤에서 받은 새 글) 그만둔다
function sdMove(e) {
  if (!sdLive()) return sdEnd();
  SD.x = e.clientX; SD.y = e.clientY;
  if (Math.abs(SD.x - SD.x0) + Math.abs(SD.y - SD.y0) > 8) SD.moved = true;
  if (SD.type === "mouse") e.preventDefault();
  secAim();
}
function sdScroll() {   // 화면의 위·아래 끝에 가까이 끌면 그쪽으로 굴린다
  if (!SD) return;
  const top = $(".bar").getBoundingClientRect().bottom, bot = $("#pnav").hidden ? innerHeight : $("#pnav").getBoundingClientRect().top, y = SD.y;
  const by = !SD.moved ? 0 : y < top + 56 ? -Math.min(18, (top + 56 - y) / 3 + 2) : y > bot - 56 ? Math.min(18, (y - bot + 56) / 3 + 2) : 0;
  if (by) { const was = scrollY; scrollBy(0, by); if (scrollY !== was) secAim(); }
  SD.raf = requestAnimationFrame(sdScroll);
}
function sdKey(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); sdEnd(); } }
function sdEnd() {
  const sd = SD; if (!sd) return null;
  SD = null; cancelAnimationFrame(sd.raf);
  removeEventListener("pointermove", sdMove, true); removeEventListener("pointerup", sdUp, true); removeEventListener("pointercancel", sdEnd, true);
  removeEventListener("keydown", sdKey, true); removeEventListener("blur", sdEnd); removeEventListener("selectstart", sdStop, true);
  sd.ghost.remove(); sd.line.remove(); document.body.classList.remove("secdrag");
  for (const el of sd.els) el.classList.remove("secsrc");
  if (sd.slot && sd.slot.into) sd.slot.into.classList.remove("secin");
  return sd;
}
function sdUp(e) {
  const live = sdLive(), sd = sdEnd();
  if (!sd || !live) return;
  if (!sd.moved) {   // 들었다가 그 자리에서 놓았다: 마우스는 그냥 누른 것(접고 펴기), 손가락은 그 제목의 메뉴(길게 누르면 뜨던 것)
    if (sd.type !== "mouse") { sdEat(400); if (sd.tap) sd.tap(sd.x, sd.y); }
    return;
  }
  sdEat(sd.type === "mouse" ? 60 : 400);   // 마우스의 click은 뗀 바로 뒤에 온다
  if (sd.slot) sd.drop(sd.slot);
}
// 끌고 난 뒤에 따라오는 누름(click) 하나는 삼킨다: 놓은 자리의 제목이 접히거나 펴지지 않게. 본문 밖(알림의 되돌리기 단추)은 건드리지 않는다
function sdEat(ms) {
  const eat = e => { if (!e.target.closest || !e.target.closest("#noteBody")) return; e.preventDefault(); e.stopPropagation(); off(); }, off = () => removeEventListener("click", eat, true);
  addEventListener("click", eat, true); setTimeout(off, ms);
}

// me 섹션을 at줄 앞으로, 제목 높이 lv로 옮긴다(화면 먼저, 저장은 뒤의 줄에서)
function secMove(d, S, me, at, lv) {
  const before = FILES[d.f], mv = secMoveText(before, me.line, me.end, at, lv - me.lv, S.filter(s => secIn(me, s)).map(s => s.line));
  if (mv) secSwap(d, before, mv.text, "섹션을 옮겼어요", mv.line, true);
}
// 메뉴의 '위로·아래로 옮기기': 같은 윗 제목 아래의 바로 앞·뒤 섹션과 자리를 바꾼다. 갈 곳이 없으면 null
function secNudgeTo(h, dir) {
  if (!secCan() || h.closest(".sub")) return null;
  const S = secModel(), i = S.findIndex(s => s.h === h), me = S[i];
  if (!me || secTitle(me)) return null;
  let to = null;
  if (dir < 0) { for (let k = i - 1; k >= 0 && S[k].lv >= me.lv; k--) if (S[k].lv === me.lv) { to = S[k]; break; } }
  else to = S.slice(i + 1).find(s => !secIn(me, s)) || null;
  if (!to || to.lv !== me.lv || secTitle(to)) return null;
  return () => { if (h.isConnected && secCan()) secMove(cur, S, me, dir < 0 ? to.line : to.end, me.lv); };   // 메뉴가 떠 있는 사이 글이 다시 그려졌으면 하지 않는다
}

// 메뉴의 섹션 복제·지우기·글 복사(menu.js). 제목 h가 옮기고 지울 수 있는 섹션이면 그 모델을, 아니면 null(읽기만·펼쳐 넣은 글·문서의 제목)
function secOf(h) {
  if (!h || !h.isConnected || !secCan() || h.closest(".sub")) return null;
  const S = secModel(), me = S.find(s => s.h === h);
  return me && !secTitle(me) ? { S, me } : null;
}
function secDelete(h) {
  const m = secOf(h); if (!m) return;
  const before = FILES[cur.f], after = secCutText(before, m.me.line, m.me.end);
  if (after != null) secSwap(cur, before, after, "섹션을 지웠어요", null, true);
}
function secDup(h) {
  const m = secOf(h); if (!m) return;
  const before = FILES[cur.f], r = secDupText(before, m.me.line, m.me.end);
  if (r) secSwap(cur, before, r.text, "섹션을 복제했어요", r.line, true);
}
// 그 제목의 섹션 원문(제목 줄부터). 고칠 수 없는 문서에서도 읽는다
function secRaw(h) {
  if (!cur || FILES[cur.f] == null || !h.isConnected || h.closest(".sub")) return "";
  const me = secModel().find(s => s.h === h);
  return me ? clean(FILES[cur.f]).split("\n").slice(me.line, me.end).join("\n").trim() : "";
}
// 불릿(딸린 불릿까지)·문단 el이 원문에서 차지하는 줄 [a, b). 본문의 줄은 저마다 data-line을 달고 있다(md.js)
function lineSpan(el) {
  const a = +el.dataset.line; let b = a;
  el.querySelectorAll("[data-line]").forEach(x => { b = Math.max(b, +x.dataset.line); });
  return [a, b + 1];
}
const lineCan = el => !!el && el.isConnected && secCan() && !el.closest(".sub") && el.dataset.line != null;
function lineDelete(el) {
  if (!lineCan(el)) return;
  const [a, b] = lineSpan(el), before = FILES[cur.f], after = secCutText(before, a, b);
  if (after != null) secSwap(cur, before, after, el.matches("li") ? "불릿을 지웠어요" : "문단을 지웠어요", null, true);
}

// 이 문서의 글을 before에서 after로 바꾼다(옮기기·복제·지우기가 모두 이 길로 간다): 화면을 먼저 바꾸고, 저장은 목록 조작·체크박스와 같은 줄(TQ)에서 보낸다.
// 그 사이 다른 곳에서 글이 바뀌어 있으면 세 글을 합치고(merge.js), 합칠 수 없으면 화면을 지금 원문으로 되돌린다. line = 옮겨 간 제목의 줄(거기를 잠깐 칠한다)
function secSwap(d, before, after, done, line, undo) {
  if (BY_F.get(d.f) !== d || FILES[d.f] !== before) return false;
  // 하위 페이지의 순서는 이 글의 링크 순서다: 페이지 줄을 옮겼으면 목록도 따라 바꾼다(gh.js의 ghReorder)
  const put = (text, at) => { FILES[d.f] = text; INDEX = null; BACKLINKS = null; if (d.c && d.c.length > 1 && ghReorder()) indexTree(); if (cur === d) { redraw(d); if (typeof at === "function") at(); else if (at != null) secFlash(at); } };
  put(after, line);
  const path = d.f + ".md"; let tried = null, again = 0, from = null;   // 경로는 바꾼 때의 것. tried = 보냈지만 대답을 못 받은 글, from = 그때 GitHub에 있던 글
  tqPush({ done: "", ui: uiSnap(), run: async () => {
    const back = (msg, now) => { if (BY_F.get(d.f) === d && FILES[d.f] === after) put(now != null ? now : before); setTimeout(() => bStat(msg, true), 0); return { quiet: true }; };
    const ok = send => {
      if (BY_F.get(d.f) === d) { keepSaved(d.f, send); if (send !== after && FILES[d.f] === after) put(send); }
      const m = !undo ? null : send === after ? { text: before, clash: [] } : merge3(after, before, send);   // 되돌린 글: 합쳤으면 그쪽에서 고친 것은 남긴다
      const u = undo && from != null && typeof UNDO !== "undefined" ? { d, path, a: from, b: send } : null;
      if (u) { UNDO.push(u); REDO.length = 0; }   // 알림이 사라진 뒤에도 Ctrl+Z · 페이지 메뉴의 '되돌리기'로 무른다(img.js의 rawUndo)
      const un = () => { if (u && UNDO.includes(u)) UNDO.splice(UNDO.indexOf(u), 1); return secSwap(d, send, m.text, "되돌렸어요") || bStat("그 사이 글이 바뀌어 되돌리지 못했어요.", true); };
      setTimeout(() => secSaid(done + (send !== after ? " · 다른 곳에서 고친 것과 합쳤어요" : ""), m && !m.clash.length ? un : null), 0);
      return { quiet: true };
    };
    const g = await getFile(path);
    if (g.j && g.j.net) return { net: true };
    if (!g.r || !g.r.ok || typeof g.j.text !== "string" || !g.j.sha) return back((g.j && g.j.error) || "바꾼 것을 저장하지 못했어요.");
    const raw = clean(g.j.text);
    if (tried != null && raw === tried) return ok(tried);   // 앞서 보낸 것이 닿아 있었다
    let send = after;
    if (raw !== before) { const m = merge3(before, after, raw); if (m.clash.length) return back("그 사이 그 부분이 바뀌어 저장하지 못했어요. 지금 글로 다시 보여 드려요.", raw); send = m.text; }
    from = raw;
    const p = await putFile(path, send, g.j.sha);
    if (p.j && p.j.net) { tried = send; return { net: true }; }
    if (p.r && p.r.status === 409 && !again++) return { conflict: true };   // 읽고 쓰는 사이에 또 바뀌었다: 한 번 더(tree.js의 tqRun)
    if (!p.r || !p.r.ok) return back((p.j && p.j.error) || "바꾼 것을 저장하지 못했어요.");
    return ok(send);
  } });
  return true;
}
function secSaid(text, undo) {   // 알림. undo가 있으면 '되돌리기' 단추를 단다
  bStat(text, false, !!undo);
  if (!undo) return;
  const u = document.createElement("button"); u.type = "button"; u.className = "undo"; u.textContent = "되돌리기";
  $("#bStat").append(u); clearTimeout(bStat.t); bStat.t = setTimeout(() => { $("#bStat").hidden = true; }, 9000);
  u.onclick = () => { clearTimeout(bStat.t); $("#bStat").hidden = true; undo(); };
}
function secFlash(line) {   // 옮겨 간 제목: 윗 제목들을 펴고, 보이는 데로 옮기고, 잠깐 칠한다
  const h = [...$("#noteBody").querySelectorAll("[data-lv]")].find(x => !x.closest(".sub") && +x.dataset.line === line);
  if (!h) return;
  for (let s = h.parentElement.closest(".sec"); s; s = s.parentElement.closest(".sec")) if (s._h) setSec(s._h, true);
  syncFold();
  requestAnimationFrame(() => { if (!h.isConnected) return; h.scrollIntoView({ block: "nearest" }); h.classList.add("hit"); setTimeout(() => h.classList.remove("hit"), 1400); });
}

{
  const nb = $("#noteBody");
  nb.addEventListener("pointerdown", e => {
    clearTimeout(SDT);
    if (SD || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const h = e.target.closest && e.target.closest("[data-lv]");
    if (!h || h.closest(".sub") || e.target.closest("a, button, input, textarea") || !secCan()) return;
    if (typeof BS !== "undefined" && BS.size > 1 && BS.has(h)) return;   // 여럿을 골라 둔 것은 block.js가 함께 든다
    const x = e.clientX, y = e.clientY, type = e.pointerType;
    const off = () => { clearTimeout(SDT); removeEventListener("pointermove", mv, true); removeEventListener("pointerup", off, true); removeEventListener("pointercancel", off, true); removeEventListener("scroll", off, true); };
    const mv = m => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 8) off(); };   // 움직였으면 꾹 누른 것이 아니다(글 고르기·굴리기)
    addEventListener("pointermove", mv, true); addEventListener("pointerup", off, true); addEventListener("pointercancel", off, true); addEventListener("scroll", off, true);
    SDT = setTimeout(() => { off(); secLift(h, x, y, type); }, 400);
  });
  // 끄는 동안에는 화면이 손가락을 따라 굴러가지 않게 한다(끝에서 굴리는 것은 sdScroll이). 처음부터 걸어 두어야 브라우저가 묻는다
  nb.addEventListener("touchmove", e => { if ((SD || LPHOLD) && e.cancelable) e.preventDefault(); }, { passive: false });   // LPHOLD = 꾹 눌러 메뉴를 띄운 손가락이 아직 닿아 있다(menu.js)
  // 안드로이드는 길게 누르면 contextmenu가 온다: 끄는 동안에는 삼키고, 그 자리에서 놓으면 sdUp이 메뉴를 띄운다
  addEventListener("contextmenu", e => { if (SD) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
