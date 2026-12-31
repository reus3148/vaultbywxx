// 원문 편집 창에 그림 넣기(붙여 넣기 · 끌어다 놓기 · /그림 · 그림 단추) & 우클릭 그림 지우기·되돌리기(Ctrl+Z)
const IMG_MAX = 1600, IMG_CAP = 2200000;
const IMGLOCAL = {};
const UPLOADED = new Set();
const imgStat = (t, bad, keep) => {
  if (!$("#edit").hidden) return eStat(t, bad);
  bStat(t, bad, true);
  if (!keep && !bad) setTimeout(() => { if ($("#bStat").textContent === t) bStat(""); }, 6000);
};
const imgName = ext => {
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return `그림 ${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
};
const toBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));

async function imgShrink(file) {
  const keep = /gif|svg/.test(file.type) || (file.type === "image/webp" && file.size < 400000);
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
  const w = bmp.width, h = bmp.height;
  if (keep && Math.max(w, h) <= IMG_MAX && file.size <= IMG_CAP) return { blob: file, ext: file.type.split("/")[1].replace("svg+xml", "svg") };
  const shot = file.type === "image/png";
  let side = IMG_MAX, q = shot ? 0.92 : 0.85, out = null;
  for (let tries = 0; tries < 6; tries++) {
    const s = Math.min(1, side / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(bmp, 0, 0, c.width, c.height);
    let b = await toBlob(c, "image/webp", q);
    if (!b || b.type !== "image/webp") b = await toBlob(c, "image/jpeg", q);
    out = { blob: b, ext: b.type === "image/webp" ? "webp" : "jpg" };
    if (b.size <= IMG_CAP) break;
    side = Math.round(side * 0.8); q = Math.max(0.6, q - 0.08);
  }
  if (bmp.close) bmp.close();
  if (out && out.blob.size >= file.size && file.size <= IMG_CAP && Math.max(w, h) <= IMG_MAX && /png|jpe?g|webp/.test(file.type)) {
    return { blob: file, ext: file.type.split("/")[1].replace("jpeg", "jpg") };
  }
  return out;
}

const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });
async function imgUpload(file) {
  const { blob, ext } = await imgShrink(file);
  if (!blob || blob.size > IMG_CAP) throw new Error("그림이 너무 커요.");
  const data = await b64(blob);
  let name = imgName(ext);
  for (let n = 2; n < 6; n++) {
    let r, j = {};
    try { r = await apiFetch("/api/img", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, data }) }); j = await r.json(); } catch (e) {}
    if (r && r.ok) break;
    if (r && r.status === 409) { name = name.replace(/( \d)?\.(\w+)$/, ` ${n}.$2`); continue; }
    throw new Error(j.error || "그림을 올리지 못했어요.");
  }
  IMGLOCAL[name] = URL.createObjectURL(blob);
  try { const c = await caches.open("mdv-up"); await c.put("/img/" + encodeURIComponent(name), new Response(blob, { headers: { "Content-Type": blob.type } })); } catch (e) {}
  return { name, kb: Math.round(blob.size / 1024), was: Math.round(file.size / 1024) };
}

async function imgInsert(t, files) {
  files = [...files].filter(f => /^image\//.test(f.type));
  if (!files.length) return;
  const at = [t.selectionStart, t.selectionEnd], ed0 = ED, v0 = t.value;
  imgStat("그림 올리는 중… (" + files.length + "장)", false, true);
  const got = [];
  for (const f of files) { try { got.push(await imgUpload(f)); } catch (e) { imgStat(e.message || "그림을 올리지 못했어요.", true); return; } }
  got.forEach(g => UPLOADED.add(g.name));   // 글에 들어가지 못한 그림은 다음 저장 때 imgSync가 지운다
  // #eText는 숨기기만 하는 고정 요소라 isConnected로는 알 수 없다: 올리는 동안 편집 창이 닫혔거나 다른 문서·범위로 바뀌었는지 본다
  if (ED !== ed0 || !ED || $("#edit").hidden || t.disabled) { imgStat("올렸지만 편집 창이 바뀌어 넣지 못했어요. 다시 넣어 주세요: " + got.map(g => g.name).join(", "), true); return; }
  if (t.value === v0) { t.focus(); t.setSelectionRange(at[0], at[1]); }   // 그 사이 글을 쳤으면 지금 커서 자리에
  const a = t.selectionStart, b = t.selectionEnd, v = t.value, s = got.map(g => `![[${g.name}]]`).join(" ");
  const out = (a && v[a - 1] !== "\n" ? "\n" : "") + s + (v[b] !== undefined && v[b] !== "\n" ? "\n" : "");
  taRep(t, out, a, b);
  imgStat("그림 넣음 · " + got.map(g => g.was + " → " + g.kb + " KB").join(", ") + "");
}

function imgPick(t) {
  const i = document.createElement("input");
  i.type = "file"; i.accept = "image/*"; i.multiple = true;
  i.onchange = () => imgInsert(t, i.files);
  i.click();
}

const imgTarget = e => { const t = e.target; return t && t.tagName === "TEXTAREA" && t.id === "eText" && !t.disabled ? t : null; };
document.addEventListener("paste", e => {
  const t = imgTarget(e), fs = e.clipboardData && [...e.clipboardData.files].filter(f => /^image\//.test(f.type));
  if (!t || !fs || !fs.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); imgInsert(t, fs);
}, true);
document.addEventListener("dragover", e => { if (imgTarget(e) && e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault(); }, true);
document.addEventListener("drop", e => {
  const t = imgTarget(e), fs = e.dataTransfer && [...e.dataTransfer.files].filter(f => /^image\//.test(f.type));
  if (!t || !fs || !fs.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); imgInsert(t, fs);
}, true);
document.addEventListener("error", async e => {
  const im = e.target;
  if (!im || im.tagName !== "IMG" || !im.classList.contains("pic") || im.dataset.up) return;
  const m = (im.getAttribute("src") || "").match(/(?:^|\/)img\/([^?#]+)$/); if (!m) return;
  im.dataset.up = "1";
  const name = decodeURIComponent(m[1]);
  let u = IMGLOCAL[name];
  if (!u) try { const r = await (await caches.open("mdv-up")).match("/img/" + encodeURIComponent(name)); if (r) u = IMGLOCAL[name] = URL.createObjectURL(await r.blob()); } catch (_) {}
  if (!u) u = await ghImg(name);   // 저장소에 있는 그림: 이름으로 찾아 GitHub에서 받는다
  if (u) { im.dataset.name = name; im.src = u; }
}, true);

CMDS.push({ k: "그림", a: "image img 사진 이미지 picture", f: t => imgPick(t) });
$("#eTools").addEventListener("click", e => { const b = e.target.closest('button[data-t="img"]'); if (b && !ta.disabled) imgPick(ta); });

// ---- 그림 지우기·되돌리기 ----
const SITEIMG = /^그림 \d{8}-\d{6}( \d)?\.(webp|jpe?g|png|gif)$/i;
const IMGREF = /!\[\[([^\]|]+?\.(?:webp|jpe?g|png|gif))\s*(?:\\?\|[^\]]*)?\]\]/gi;
const refs = t => new Set([...(t || "").matchAll(IMGREF)].map(m => m[1].trim().replace(/\\$/, "").split("/").pop()));
const delSet = () => { try { return new Set(JSON.parse(localStorage.getItem("mdv:imgdel") || "[]")); } catch (e) { return new Set(); } };
const delSave = s => { try { localStorage.setItem("mdv:imgdel", JSON.stringify([...s].slice(-200))); } catch (e) {} };

async function imgBlob(name) {
  try { const r = await (await caches.open("mdv-up")).match("/img/" + encodeURIComponent(name)); if (r) return await r.blob(); } catch (e) {}
  try {
    const b = await ghImgBlob(name);
    if (b) {
      try { await (await caches.open("mdv-up")).put("/img/" + encodeURIComponent(name), new Response(b, { headers: { "Content-Type": b.type } })); } catch (_) {}
      return b;
    }
  } catch (e) {}
  return null;
}

async function imgSync(f, before, after) {
  const now = refs(after), gone = [...new Set([...refs(before), ...UPLOADED])].filter(n => SITEIMG.test(n) && !now.has(n));
  const dels = delSet(), back = [...now].filter(n => dels.has(n));
  for (const n of back) {
    const b = await imgBlob(n); if (!b) continue;
    let r = null; try { r = await apiFetch("/api/img", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n, data: await b64(b) }) }); } catch (e) {}
    if (r && (r.ok || r.status === 409)) { dels.delete(n); UPLOADED.add(n); }
  }
  if (gone.length && await wikiAll()) {   // 글을 다 받지 못했으면 지우지 않는다: 받지 못한 글이 그 그림을 쓰고 있을 수 있다
    for (const n of gone) {
      if (Object.entries(FILES).some(([k, v]) => k !== f && typeof v === "string" && refs(v).has(n))) { UPLOADED.delete(n); continue; }
      if (!(await imgBlob(n))) continue;
      let r = null; try { r = await apiFetch("/api/img?name=" + encodeURIComponent(n), { method: "DELETE" }); } catch (e) {}
      if (r && (r.ok || r.status === 404)) { dels.add(n); UPLOADED.delete(n); }
    }
  }
  delSave(dels);
}

const UNDO = [], REDO = [];
const strip = (t, name) => t.split("\n").map(l => {
  const x = l.replace(IMGREF, (m, n) => n.trim().replace(/\\$/, "").split("/").pop() === name ? "\u0000" : m);
  if (x === l) return l;
  return /^[ \t]*(?:[-*+][ \t]+)?(?:\u0000[ \t]*)+$/.test(x) ? null : x.replace(/[ \t]*\u0000/g, "");
}).filter(l => l !== null).join("\n");

async function rawSave(d, path, from, to) {
  await tqIdle();
  const { r: r0, j: j0 } = await getFile(path);
  if (!r0 || !r0.ok || typeof j0.text !== "string") return bStat((j0 && j0.error) || "불러오지 못했어요.", true), false;
  const raw = j0.text.replace(/\r\n/g, "\n");
  if (from != null && raw !== from) return bStat("그 사이 이 노트가 바뀌어 되돌리지 못했어요.", true), false;
  const text = typeof to === "function" ? to(raw) : to;
  if (text === raw) return bStat("글에서 그 그림을 찾지 못했어요.", true), false;
  const { r, j } = await putFile(path, text, j0.sha);
  if (!r || !r.ok) return bStat((j && j.error) || "저장하지 못했어요.", true), false;
  keepSaved(d.f, text);
  FILES[d.f] = clean(text); INDEX = null; BACKLINKS = null;
  const y = scrollY; redraw(d); scrollTo(0, y);
  imgSync(d.f, raw, text);
  return { raw, text };
}

async function imgRemove(d, name) {
  bStat("그림을 지우는 중…", false, true);
  const path = d.f + ".md", got = await rawSave(d, path, null, raw => strip(raw, name));
  if (!got) return;
  UNDO.push({ d, path, a: got.raw, b: got.text }); REDO.length = 0;
  bStat("그림을 지웠어요 (Ctrl+Z로 되돌리기)");
}

async function rawUndo(back) {
  const s = back ? UNDO : REDO, u = s.pop(); if (!u) return false;
  bStat(back ? "되돌리는 중…" : "다시 하는 중…", false, true);
  const ok = await rawSave(u.d, u.path, back ? u.b : u.a, back ? u.a : u.b);
  if (ok) { (back ? REDO : UNDO).push(u); bStat(back ? "되돌렸어요" : "다시 했어요"); } else s.push(u);
  return true;
}

const anyModalOpen = () => !$("#edit").hidden || !$("#tEd").hidden || !$("#dayV").hidden;
addEventListener("keydown", e => {
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (!mod || !(e.code === "KeyZ" || e.code === "KeyY") || e.isComposing || anyModalOpen()) return;
  if (e.target.closest && e.target.closest("input, textarea")) return;
  const back = !(e.code === "KeyY" || e.shiftKey);
  if (!(back ? UNDO : REDO).length) return;
  e.preventDefault(); rawUndo(back);
});

body.addEventListener("contextmenu", e => {
  const im = e.target.closest("img.pic"); if (!im || e.shiftKey) return;
  e.preventDefault(); e.stopImmediatePropagation(); cmClose();
  const m = (im.getAttribute("src") || "").match(/(?:^|\/)img\/([^?#]+)$/), name = im.dataset.name || (m ? decodeURIComponent(m[1]) : "");
  const d = cur, can = d && EDITABLE(d.f) && name && !im.closest("div.sub");
  cmShow(e.clientX, e.clientY, name || "그림", [
    { t: "크게 보기", f: () => picOpen(im) },
    { t: "그림 링크 복사", f: () => copyText("![[" + name + "]]").then(ok => bStat(ok ? "복사했어요" : "복사하지 못했어요.", !ok)) },
    can ? "-" : null,
    can ? { t: "그림 지우기", danger: 1, f: () => imgRemove(d, name) } : null,
  ]);
}, true);

// ---- 그림 크게 보기 (#picV) ----
// 새 탭을 열지 않는다: 깔아 쓰는 앱(PWA)에서는 새 탭이 앱 밖의 브라우저로 나가 버린다.
// 처음에는 화면에 맞춰 보이고, 화면보다 큰 그림은 누르면 그 자리를 원래 크기로 본다(한 번 더 누르면 다시 맞춘다). 바깥·닫기 단추·Esc로 닫는다
const PV = $("#picV"), PVI = PV.querySelector("img");
const picBig = () => PVI.naturalWidth > PVI.clientWidth + 1 || PVI.naturalHeight > PVI.clientHeight + 1;
const picCan = () => PV.classList.toggle("can", PV.classList.contains("zoom") || picBig());
function picOpen(im) {
  PV.classList.remove("zoom", "can");
  PVI.src = im.currentSrc || im.src; PVI.alt = im.alt || "";
  PV.hidden = false; PV._back = document.activeElement;
  PV.querySelector("button").focus({ preventScroll: true });
  if (PVI.complete) picCan();
}
function picClose() {
  if (PV.hidden) return;
  PV.hidden = true; PVI.removeAttribute("src");
  const b = PV._back; PV._back = null;
  if (b && b.focus && document.contains(b)) b.focus({ preventScroll: true });
}
PVI.addEventListener("load", picCan);
addEventListener("resize", () => { if (!PV.hidden) picCan(); });
PV.addEventListener("click", e => {
  if (e.target !== PVI) { picClose(); return; }
  if (PV.classList.contains("zoom")) { PV.classList.remove("zoom"); picCan(); return; }
  if (!picBig()) { picClose(); return; }
  const r = PVI.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  PV.classList.add("zoom", "can");
  PV.scrollLeft = PVI.offsetLeft + PVI.offsetWidth * fx - PV.clientWidth / 2;   // 누른 자리가 화면 가운데에 오게
  PV.scrollTop = PVI.offsetTop + PVI.offsetHeight * fy - PV.clientHeight / 2;
});
PV.addEventListener("contextmenu", e => { if (!e.shiftKey) { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener("keydown", e => {
  if (PV.hidden) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); picClose(); return; }
  if (!/^(Arrow|Page|Home|End|Tab| )/.test(e.key) && !e.ctrlKey && !e.metaKey) return;
  if (e.key === "Tab") { e.preventDefault(); return; }
  e.stopImmediatePropagation();   // 뒤의 글을 건드리는 글쇠(Ctrl+Z, 블록 옮기기…)는 그림을 보는 동안 듣지 않는다
}, true);
addEventListener("hashchange", picClose);
addEventListener("popstate", picClose);
