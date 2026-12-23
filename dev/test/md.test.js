// 본문 그리기(js/md.js): 브라우저 없이 그 파일만 불러 한 줄·한 문서를 그려 본다
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

const ctx = {   // md.js가 바깥에서 읽는 것들
  LINKS: { "노트": "노트", "순환기": "필기/내과/순환기", "필기/내과/순환기": "필기/내과/순환기" },
  FILES: { "노트": "x", "필기/내과/순환기": "x" }, WIKI: { files: {} },
  localStorage: { getItem: () => null, setItem() {} },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "js", "md.js"), "utf8") + "\nthis.inline = inline; this.renderMd = renderMd;", ctx);
const { inline, renderMd } = ctx;
const A = u => `<a href="${u}" target="_blank" rel="noopener">`;
const WL = (f, h = "") => `<button type="button" class="wl" data-f="${f}" data-h="${h}" aria-expanded="false">`;

test("꾸밈: 굵게·형광펜·기울임·코드·줄바꿈", () => {
  assert.equal(inline("**굵게** ==형광== *기울임* `코드`"), "<b>굵게</b> <mark>형광</mark> <em>기울임</em> <code>코드</code>");
  assert.equal(inline("줄<br>바꿈<br/>둘"), "줄<br>바꿈<br>둘");
  assert.equal(inline("2 * 3 * 4 와 a*b*c"), "2 * 3 * 4 와 a*b*c");
  assert.equal(inline("\\# 샵 \\_ 밑줄 \\~ 물결"), "# 샵 _ 밑줄 ~ 물결");
});

test("HTML은 글자로만 보인다", () => {
  assert.equal(inline('a < b & "c"'), "a &lt; b &amp; &quot;c&quot;");
  assert.equal(inline("<script>alert(1)</script> <b>x</b>"), "&lt;script&gt;alert(1)&lt;/script&gt; &lt;b&gt;x&lt;/b&gt;");
  assert.equal(inline("[x](javascript:alert(1)) ![y](javascript:alert(1))").includes("<a"), false);
});

test("[[링크]]: 있는 문서는 단추, 없는 문서는 글자", () => {
  assert.equal(inline("[[노트]]"), WL("노트") + "노트</button>");
  assert.equal(inline("[[노트|다른 이름]]"), WL("노트") + "다른 이름</button>");
  assert.equal(inline("[[노트#제목|이름]]"), WL("노트", "제목") + "이름</button>");
  assert.equal(inline("[[필기/내과/순환기#심근염]]"), WL("필기/내과/순환기", "심근염") + "순환기#심근염</button>");   // 경로로 건 링크: 화면에는 이름만
  assert.equal(inline("[[#제목]]"), '<button type="button" class="wl go" data-self data-f="" data-h="제목">제목</button>');
  assert.equal(inline("[[없는 문서]] [[없는 문서|이름]]"), "없는 문서 이름");
  assert.equal(inline("**[[노트]]** [[노트|==형광 이름==]]"), "<b>" + WL("노트") + "노트</button></b> " + WL("노트") + "<mark>형광 이름</mark></button>");
});

test("그림: ![[이름]]·![설명](주소)", () => {
  assert.equal(inline("![[그림.png]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="그림.png" loading="lazy">');
  assert.equal(inline("![[폴더/그림.png|300]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="폴더/그림.png" loading="lazy" style="width:300px">');
  assert.equal(inline("![[그림.png|설명]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="설명" loading="lazy">');
  assert.equal(inline("![[노트]]"), '<i class="img">(첨부 노트)</i>');
  assert.equal(inline("![설명](https://a.com/b.png)"), '<img class="pic ext" src="https://a.com/b.png" alt="설명" loading="lazy">');
  assert.equal(inline("![설명](그림/b%20c.png)"), '<img class="pic" src="img/b%20c.png" alt="설명" loading="lazy">');
});

test("주소: [글](주소)와 맨 주소", () => {
  assert.equal(inline("[**굵은** 링크](https://a.com/b?c=1&d=2)"), A("https://a.com/b?c=1&amp;d=2") + "<b>굵은</b> 링크</a>");
  assert.equal(inline("글 https://a.com/b 글"), "글 " + A("https://a.com/b") + "https://a.com/b</a> 글");
  assert.equal(inline("[https://a.com](https://b.com)"), A("https://b.com") + "https://a.com</a>");
  assert.equal(inline("[![설명](https://a.com/b.png)](https://a.com)"), A("https://a.com") + '<img class="pic ext" src="https://a.com/b.png" alt="설명" loading="lazy"></a>');
  assert.equal(inline("https://a.com/a\\_b"), A("https://a.com/a_b") + "https://a.com/a_b</a>");
});

test("주소 안의 ==·**·*는 꾸밈이 아니다", () => {
  assert.equal(inline("[x](https://a.com/a==b==/**c**/*d*)"), A("https://a.com/a==b==/**c**/*d*") + "x</a>");
});

test("코드 안은 글자 그대로", () => {
  assert.equal(inline("`**굵게 아님** ==형광 아님== *a*`"), "<code>**굵게 아님** ==형광 아님== *a*</code>");
  assert.equal(inline("`[[노트]] ![[그림.png]] https://a.com`"), "<code>[[노트]] ![[그림.png]] https://a.com</code>");
});

// 그림 설명·링크 제목 안의 주소가 자동 링크로 바뀌며 속성을 깨뜨려, 뒤의 글자가 style·onerror 속성으로 읽혔다
test("속성 안의 글은 다시 꾸미지 않는다(태그가 깨지지 않는다)", () => {
  assert.equal(inline("![x https://e/onerror=alert(1)//](https://a/b.png)"), '<img class="pic ext" src="https://a/b.png" alt="x https://e/onerror=alert(1)//" loading="lazy">');
  assert.equal(inline("![[그림.png|x https://e/style=position:fixed//]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="x https://e/style=position:fixed//" loading="lazy">');
  assert.equal(inline("[[노트#x https://e/onclick=alert(1)//|이름]]"), WL("노트", "x https://e/onclick=alert(1)//") + "이름</button>");
  assert.equal(inline("[[노트#**굵게**|이름]]"), WL("노트", "**굵게**") + "이름</button>");
  assert.equal(inline("![**굵은** 설명](https://a.com/b.png)"), '<img class="pic ext" src="https://a.com/b.png" alt="**굵은** 설명" loading="lazy">');
  for (const s of ["![a \"b\" https://e/x=1//](https://a/b.png)", "[[노트#\" onclick=\"x|이름]]", "[x](https://a.com/\"onmouseover=\"x)"]) {
    for (const t of inline(s).match(/<[^>]*>/g) || []) {   // 태그마다: 따옴표는 짝이 맞고, 따옴표 밖에 on…= 속성이 없다
      assert.equal((t.match(/"/g) || []).length % 2, 0, "따옴표가 짝이 맞지 않는 태그: " + t);
      assert.equal(/\son\w+=/.test(t.replace(/"[^"]*"/g, '""')), false, "속성이 새어 나온 태그: " + t);
    }
  }
});

test("자리표로 쓰는 글자를 글에 넣어도 섞이지 않는다", () => {
  assert.equal(inline("\x020\x03 `x`"), "0 <code>x</code>");
});

test("문서: 머리 줄·제목·불릿·체크박스·표·코드 블록", () => {
  const out = renderMd("---\ntitle: x\n---\n# 제목 [[노트]]\n\n- 불릿\n\t- 하위\n- [ ] 할 일\n- [x] 한 일\n\n| 가 | 나 |\n| --- | --- |\n| a\\|b | `c` |\n\n> 인용\n\n```js\nconst a = `**x**`;\n```\n1. 하나\n");
  assert.equal(out.includes("title"), false, "머리 줄(frontmatter)은 그리지 않는다");
  for (const part of [
    '<h2 data-line="3" data-lv="1" data-raw-h="제목 [[노트]]">제목 ' + WL("노트") + "노트</button></h2>",   // 줄 번호는 머리 줄을 센 원문 그대로
    '<ul><li data-line="5">불릿<ul><li data-line="6">하위</li></ul></li>',
    '<li data-line="7"><input type="checkbox" class="cb" data-line="7">할 일</li>',
    '<li data-line="8"><input type="checkbox" class="cb" data-line="8" checked>한 일</li>',
    '<div class="tblwrap" data-tline="10"><table><tr data-line="10"><th>가</th><th>나</th></tr><tr data-line="12"><td>a|b</td><td><code>c</code></td></tr></table></div>',
    '<blockquote data-line="14">인용</blockquote>',
    '<pre data-line="16" data-lang="js"><code>const a = `**x**`;</code></pre>',
    '<li data-line="19" class="ol"><span class="no">1.</span>하나</li>',
  ]) assert.ok(out.includes(part), "없음: " + part + "\n— 그린 것: " + out);
});
