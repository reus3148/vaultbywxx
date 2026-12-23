// 세 글 합치기(js/merge.js): 브라우저 없이 그 파일만 불러 본다
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "js", "merge.js"), "utf8") + "\nthis.lineMatch = lineMatch; this.merge3 = merge3; this.clashPick = clashPick;", ctx);
const { lineMatch, merge3, clashPick } = ctx;
const T = (...l) => l.join("\n") + "\n";
const merged = (o, a, b) => { const m = merge3(o, a, b); assert.deepEqual([...m.clash], [], "합쳐져야 한다: " + JSON.stringify(m)); return m.text; };

test("줄 잇기: 같은 차례로 든 줄을 되도록 많이 잇는다", () => {
  const match = (a, b) => [...lineMatch(a.split(""), b.split(""))];
  assert.deepEqual(match("abc", "abc"), [0, 1, 2]);
  assert.deepEqual(match("abc", ""), [-1, -1, -1]);
  assert.deepEqual(match("", "abc"), []);
  assert.deepEqual(match("abcd", "axcd"), [0, -1, 2, 3]);
  assert.deepEqual(match("abcabba", "cbabac").filter(x => x >= 0).length, 4);   // 교과서의 예: 가장 긴 것은 넷
  // 아무 글이나: 이은 줄은 서로 같고, 차례가 엇갈리지 않으며, 수는 가장 긴 것과 같다
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const lcs = (a, b) => { const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0)); for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) t[i][j] = a[i - 1] === b[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]); return t[a.length][b.length]; };
  for (let k = 0; k < 300; k++) {
    const a = Array.from({ length: rnd(30) }, () => "abcd"[rnd(4)]), b = Array.from({ length: rnd(30) }, () => "abcd"[rnd(4)]), m = [...lineMatch(a, b)];
    let last = -1, n = 0;
    m.forEach((j, i) => { if (j < 0) return; assert.equal(a[i], b[j]); assert.ok(j > last, "차례"); last = j; n++; });
    assert.equal(n, lcs(a, b), a.join("") + " / " + b.join(""));
  }
});

test("서로 다른 곳을 고쳤으면 둘 다 산다", () => {
  const O = T("# 제목", "", "- 하나", "- 둘", "- 셋", "", "## 아래", "", "- 넷");
  assert.equal(merged(O, O.replace("- 하나", "- 하나 고침"), O.replace("- 넷", "- 넷 고침")), O.replace("- 하나", "- 하나 고침").replace("- 넷", "- 넷 고침"));
  assert.equal(merged(O, O.replace("- 넷\n", "- 넷\n- 다섯\n"), O.replace("# 제목", "# 새 제목").replace("- 둘\n", "")), T("# 새 제목", "", "- 하나", "- 셋", "", "## 아래", "", "- 넷", "- 다섯"));
  assert.equal(merged(O, O, O.replace("- 셋", "- 3")), O.replace("- 셋", "- 3"));   // 나는 그대로
  assert.equal(merged(O, O.replace("- 셋", "- 3"), O), O.replace("- 셋", "- 3"));   // 그쪽은 그대로
  assert.equal(merged(O, O.replace("- 셋", "- 3"), O.replace("- 셋", "- 3")), O.replace("- 셋", "- 3"));   // 둘이 똑같이 고쳤다
  assert.equal(merged(O, "", O.replace("- 셋", "- 셋")), "\n");   // 내가 다 지웠고 그쪽은 그대로
});

test("같은 자리에 둘 다 넣기만 했으면 둘 다 둔다(그쪽 먼저)", () => {
  const O = T("- 하나", "- 둘");
  assert.equal(merged(O, O + "- 내 줄\n", O + "- 그쪽 줄\n"), T("- 하나", "- 둘", "- 그쪽 줄", "- 내 줄"));
  assert.equal(merged(O, T("- 하나", "- 내 줄", "- 둘"), T("- 하나", "- 그쪽 줄", "- 둘")), T("- 하나", "- 그쪽 줄", "- 내 줄", "- 둘"));
  assert.equal(merged(O, O + "- 우유\n- 달걀\n", O + "- 우유\n"), O + "- 우유\n- 달걀\n");   // 똑같이 넣은 줄은 한 번만
  assert.equal(merged(O, O + "\n- 내 줄\n", O + "\n- 그쪽 줄\n"), T("- 하나", "- 둘", "", "- 그쪽 줄", "- 내 줄"));
  assert.equal(merged(O, O + "- 가\n\n- 나\n", O + "- 다\n\n- 라\n"), T("- 하나", "- 둘", "- 다", "", "- 라", "- 가", "", "- 나"));   // 넣은 덩어리끼리 섞이지 않는다
  assert.equal(merged("", "- 내가 만든 글\n", "- 그쪽이 만든 글\n"), T("- 그쪽이 만든 글", "- 내가 만든 글"));   // 둘이 같은 이름의 새 글을 만들었다
});

test("같은 줄을 서로 다르게 고쳤으면 둘 다 넣고 그 자리를 알려 준다", () => {
  const O = T("- 하나", "- 둘", "- 셋");
  let m = merge3(O, O.replace("- 둘", "- 내 둘"), O.replace("- 둘", "- 그쪽 둘"));
  assert.equal(m.text, T("- 하나", "- 그쪽 둘", "- 내 둘", "- 셋"));
  assert.deepEqual(Array.from(m.clash, c => [...c]), [[2, 3]]);
  assert.deepEqual([...clashPick(m)], [m.text.indexOf("- 내 둘"), m.text.indexOf("- 내 둘") + "- 내 둘".length, 1]);
  // 붙어 있는 두 줄(사이에 안 바뀐 줄이 없다)도 합치지 않는다
  m = merge3(O, O.replace("- 하나", "- 내 하나"), O.replace("- 둘", "- 그쪽 둘"));
  assert.equal(m.clash.length, 1);
  assert.equal(m.text, T("- 하나", "- 그쪽 둘", "- 내 하나", "- 둘", "- 셋"));
  // 나는 지우고 그쪽은 고쳤다: 그쪽 글이 남고, 고를 글은 없다
  m = merge3(O, O.replace("- 둘\n", ""), O.replace("- 둘", "- 그쪽 둘"));
  assert.equal(m.text, T("- 하나", "- 그쪽 둘", "- 셋"));
  assert.deepEqual(Array.from(m.clash, c => [...c]), [[2, 2]]);
  assert.deepEqual([...clashPick(m)].slice(0, 2), [m.text.indexOf("- 셋"), m.text.indexOf("- 셋")]);
  // 두 곳
  const P = T("- 1", "- 2", "- 3", "- 4", "- 5");
  m = merge3(P, P.replace("- 1", "- 1a").replace("- 5", "- 5a"), P.replace("- 1", "- 1b").replace("- 5", "- 5b"));
  assert.equal(m.text, T("- 1b", "- 1a", "- 2", "- 3", "- 4", "- 5b", "- 5a"));
  assert.deepEqual(Array.from(m.clash, c => [...c]), [[1, 2], [6, 7]]);
  assert.equal(clashPick(m)[2], 2);
});

test("아무 글이나: 한쪽이 그대로면 다른 쪽이 그대로 나오고, 둘이 같으면 그것이 나온다", () => {
  let seed = 11; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const text = () => T(...Array.from({ length: 1 + rnd(25) }, () => "- " + "가나다라마"[rnd(5)]));
  const edit = t => { const L = t.split("\n").slice(0, -1); for (let k = rnd(4); k > 0; k--) { const i = rnd(L.length + 1), w = rnd(3); if (w === 0) L.splice(i, 0, "- 새 " + rnd(9)); else if (w === 1 && L.length > 1) L.splice(Math.min(i, L.length - 1), 1); else L[Math.min(i, L.length - 1)] = "- 고침 " + rnd(9); } return T(...L); };
  for (let k = 0; k < 300; k++) {
    const O = text(), A = edit(O), B = edit(O);
    assert.equal(merged(O, A, O), A); assert.equal(merged(O, O, B), B); assert.equal(merged(O, A, A), A);
    const m = merge3(O, A, B), lines = m.text.split("\n");   // 어느 쪽이 새로 넣은 줄도 빠지지 않는다
    for (const l of [...A.split("\n"), ...B.split("\n")]) if (/새|고침/.test(l)) assert.ok(lines.includes(l), JSON.stringify({ O, A, B, got: m.text, l }));
  }
});

test("끝의 빈 줄과 줄바꿈 글자(CRLF)는 견주지 않는다", () => {
  assert.equal(merged("- 하나\n- 둘", "- 하나\n- 둘\n- 셋\n", "- 영\r\n- 하나\r\n- 둘\r\n\r\n"), T("- 영", "- 하나", "- 둘", "- 셋"));
  assert.equal(merged("", "", ""), "\n");
});

test("긴 글도 합친다(5천 줄), 아주 다른 글은 합치지 못한 것으로 친다", () => {
  const O = Array.from({ length: 5000 }, (_, i) => "- 줄 " + i), A = O.slice(), B = O.slice();
  A[10] = "- 내가 고친 줄"; A.splice(2500, 0, "- 내가 넣은 줄"); B[4990] = "- 그쪽이 고친 줄"; B.splice(100, 3);
  const t0 = Date.now(), text = merged(T(...O), T(...A), T(...B)).split("\n");
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(text.length - 1, 5000 + 1 - 3);
  assert.deepEqual([text[10], text[4990 + 1 - 3], text.includes("- 내가 넣은 줄"), text.includes("- 줄 101")], ["- 내가 고친 줄", "- 그쪽이 고친 줄", true, false]);
  const X = Array.from({ length: 3000 }, (_, i) => "- 내 줄 " + i), Y = Array.from({ length: 3000 }, (_, i) => "- 그쪽 줄 " + i);
  const m = merge3(T(...O), T(...X), T(...Y));
  assert.equal(m.clash.length, 1);
  assert.equal(m.text.split("\n").length - 1, 6000);
});
