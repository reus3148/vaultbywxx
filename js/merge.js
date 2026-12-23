// 세 글 합치기(줄 단위): 같은 글(base)에서 갈라진 두 글 — 내가 고친 글(mine)과 그 사이 다른 곳에서 고친 글(theirs) — 을 한 글로 모은다.
// 저장하려는데 파일이 그 사이 바뀌어 있을 때(edit.js의 edSave), 낡은 원문 위에 쓴 초안을 되살릴 때(place) 쓴다

// a의 줄마다 b에서 짝이 되는 줄 번호(없으면 -1): 두 글에 같은 차례로 들어 있는 줄들을 되도록 많이 잇는다(Myers).
// 앞뒤의 같은 줄은 먼저 떼어 내고, 가운데가 너무 다르면(고친 줄이 2000을 넘으면) 가운데는 짝이 없는 것으로 친다
function lineMatch(a, b) {
  const n = a.length, m = b.length, out = new Int32Array(n).fill(-1);
  let s = 0; while (s < n && s < m && a[s] === b[s]) { out[s] = s; s++; }
  let e = 0; while (e < n - s && e < m - s && a[n - 1 - e] === b[m - 1 - e]) { out[n - 1 - e] = m - 1 - e; e++; }
  const N = n - s - e, M = m - s - e;
  if (!N || !M) return out;
  const max = Math.min(N + M, 2000), off = max + 1, v = new Int32Array(2 * max + 3), trace = [];
  let D = -1;
  walk: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));   // 이 걸음을 떼기 전의 v(대각선 -d-1 … d+1): 되짚어 갈 때 쓴다
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1, y = x - k;
      while (x < N && y < M && a[s + x] === b[s + y]) { x++; y++; }
      v[off + k] = x;
      if (x >= N && y >= M) { D = d; break walk; }
    }
  }
  if (D < 0) return out;
  let x = N, y = M;
  for (let d = D; d > 0; d--) {
    const t = trace[d], o = d + 1, k = x - y;
    const pk = k === -d || (k !== d && t[o + k - 1] < t[o + k + 1]) ? k + 1 : k - 1, px = t[o + pk], py = px - pk;
    while (x > px && y > py) { x--; y--; out[s + x] = s + y; }
    x = px; y = py;
  }
  while (x > 0 && y > 0) { x--; y--; out[s + x] = s + y; }
  return out;
}

// → { text, clash }. 두 쪽 다 그대로 둔 줄을 기둥으로 삼아, 기둥 사이의 토막마다:
//  · 한쪽만 고쳤으면 고친 쪽, 둘이 똑같이 고쳤으면 그것
//  · 같은 자리에 둘 다 새로 넣기만 했으면 둘 다(그쪽 것 먼저, 내 것 다음)
//  · 같은 줄을 서로 다르게 고쳤으면 합칠 수 없다: 둘 다 넣고(그쪽 것 먼저) 내 것의 자리를 clash에 적는다([첫 줄, 끝 줄 다음] — text의 줄 번호)
// 끝의 빈 줄은 견주지 않고, text는 줄바꿈 하나로 끝난다
function merge3(base, mine, theirs) {
  const lines = t => { t = String(t == null ? "" : t).replace(/\r\n/g, "\n").replace(/\n+$/, ""); return t ? t.split("\n") : []; };
  const O = lines(base), A = lines(mine), B = lines(theirs), ma = lineMatch(O, A), mb = lineMatch(O, B), out = [], clash = [];
  const same = (p, q) => p.length === q.length && p.every((l, i) => l === q[i]), add = p => { for (const l of p) out.push(l); };
  const put = (o, a, b) => {
    if (same(a, o)) return add(b);
    if (same(b, o) || same(a, b)) return add(a);
    let s = 0, e = 0;   // 두 쪽에 똑같이 든 앞뒤 줄은 한 번만
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    add(b.slice(0, b.length - e));
    if (o.length) clash.push([out.length, out.length + a.length - s - e]);
    add(a.slice(s));
  };
  let io = 0, ia = 0, ib = 0;
  for (let o = 0; o <= O.length; o++) {
    const end = o === O.length;
    if (!end && (ma[o] < 0 || mb[o] < 0)) continue;
    const ea = end ? A.length : ma[o], eb = end ? B.length : mb[o];
    put(O.slice(io, o), A.slice(ia, ea), B.slice(ib, eb));
    if (!end) out.push(O[o]);
    io = o + 1; ia = ea + 1; ib = eb + 1;
  }
  return { text: out.join("\n").replace(/\n*$/, "\n"), clash };
}

// 합치지 못한 첫 곳(내 글)의 글자 자리 [처음, 끝, 모두 몇 곳]: 편집 창에서 그 부분을 골라 보여 준다
function clashPick(m) {
  const L = m.text.split("\n"), [a, b] = m.clash[0], at = k => L.slice(0, k).reduce((n, l) => n + l.length + 1, 0);
  return [at(a), Math.max(at(a), at(b) - 1), m.clash.length];
}
