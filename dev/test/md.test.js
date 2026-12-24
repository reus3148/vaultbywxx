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
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "js", "md.js"), "utf8") + "\nthis.inline = inline; this.renderMd = renderMd; this.tagsIn = tagsIn;", ctx);
const { inline, renderMd, tagsIn } = ctx;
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

test("[[링크]]: 있는 문서는 단추, 없는 문서는 태그 페이지로 가는 링크(날짜·첨부 이름은 글자)", () => {
  assert.equal(inline("[[노트]]"), WL("노트") + "노트</button>");
  assert.equal(inline("[[노트|다른 이름]]"), WL("노트") + "다른 이름</button>");
  assert.equal(inline("[[노트#제목|이름]]"), WL("노트", "제목") + "이름</button>");
  assert.equal(inline("[[필기/내과/순환기#심근염]]"), WL("필기/내과/순환기", "심근염") + "순환기#심근염</button>");   // 경로로 건 링크: 화면에는 이름만
  assert.equal(inline("[[#제목]]"), '<button type="button" class="wl go" data-self data-f="" data-h="제목">제목</button>');
  const G = (k, l = k) => `<a class="tagl" href="#${k.split("/").map(encodeURIComponent).join("/")}">${l}</a>`;
  assert.equal(inline("[[없는 문서]] [[없는 문서|이름]]"), G("없는 문서") + " " + G("없는 문서", "이름"));
  assert.equal(inline("[[2026-01-01]] [[자료.pdf]]"), "2026-01-01 자료.pdf");
  assert.equal(inline("`[[없는 문서]] #태그`"), "<code>[[없는 문서]] #태그</code>");   // 코드 안은 글자 그대로
  assert.equal(inline("**[[노트]]** [[노트|==형광 이름==]]"), "<b>" + WL("노트") + "노트</button></b> " + WL("노트") + "<mark>형광 이름</mark></button>");
});

test("그림: ![[이름]]·![설명](주소)", () => {
  assert.equal(inline("![[그림.png]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="그림.png" loading="lazy">');
  assert.equal(inline("![[폴더/그림.png|300]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="폴더/그림.png" loading="lazy" style="width:300px">');
  assert.equal(inline("![[그림.png|설명]]"), '<img class="pic" src="img/%EA%B7%B8%EB%A6%BC.png" alt="설명" loading="lazy">');
  assert.equal(inline("![[파일.pdf]]"), '<i class="img">(첨부 파일.pdf)</i>');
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
    '<h2 data-line="3" data-lv="1" data-raw-h="제목 [[노트]]"><span class="ht">제목 ' + WL("노트") + "노트</button></span></h2>",   // 줄 번호는 머리 줄을 센 원문 그대로
    '<ul><li data-line="5">불릿<ul><li data-line="6">하위</li></ul></li>',
    '<li data-line="7"><input type="checkbox" class="cb" data-line="7">할 일</li>',
    '<li data-line="8"><input type="checkbox" class="cb" data-line="8" checked>한 일</li>',
    '<div class="tblwrap" data-tline="10"><table><tr data-line="10"><th>가</th><th>나</th></tr><tr data-line="12"><td>a|b</td><td><code>c</code></td></tr></table></div>',
    '<blockquote data-line="14">인용</blockquote>',
    '<pre data-line="16" data-lang="js"><code>const a = `**x**`;</code></pre>',
    '<li data-line="19" class="ol"><span class="no">1.</span>하나</li>',
  ]) assert.ok(out.includes(part), "없음: " + part + "\n— 그린 것: " + out);
});

const EMB = (f, h = "") => `<button type="button" class="wl" data-embed data-f="${f}" data-h="${h}" aria-expanded="false">`;
const TAG = t => `<a class="tagl" href="#${t.split("/").map(encodeURIComponent).join("/")}">#${t}</a>`;   // #태그는 [[태그]]와 같은 곳으로 간다
const M = (t, d) => `<span class="math"${d ? ' data-d="1"' : ""}>${t}</span>`;

test("취소선과 밑줄 꾸밈: ~~취소~~ · _기울임_ · __굵게__", () => {
  assert.equal(inline("~~취소~~ _기울임_ __굵게__"), "<del>취소</del> <em>기울임</em> <b>굵게</b>");
  assert.equal(inline("**굵고 _기운_ 글** ~~==둘 다==~~"), "<b>굵고 <em>기운</em> 글</b> <del><mark>둘 다</mark></del>");
  assert.equal(inline("(_괄호 안_), \"_따옴표 안_\""), "(<em>괄호 안</em>), &quot;<em>따옴표 안</em>&quot;");
  // 낱말 가운데의 밑줄, 빈칸과 붙은 밑줄·물결, 하나뿐인 물결은 그대로
  for (const t of ["snake_case_name", "한글_가운데_밑줄", "_앞에만 붙은_글", "a _ b _ c", "1~2시간 ~ 3~4시간", "10 ~~ 20 ~~ 30", "~~~"]) assert.equal(inline(t), t, t);
  assert.equal(inline("\\_밑줄\\_ \\~\\~물결\\~\\~ \\$5"), "_밑줄_ ~~물결~~ $5");
  assert.equal(inline("https://a.com/_b_/__c__/x 와 _d_"), A("https://a.com/_b_/__c__/x") + "https://a.com/_b_/__c__/x</a> 와 <em>d</em>");
  assert.equal(inline("`~~코드~~ _안_`"), "<code>~~코드~~ _안_</code>");
});

test("#태그: 줄 처음이나 빈칸 뒤, 숫자뿐이면 아니다", () => {
  assert.equal(inline("#태그 글 #a/b-c_d #2024-결산"), TAG("태그") + " 글 " + TAG("a/b-c_d") + " " + TAG("2024-결산"));
  assert.equal(inline("끝에 #태그."), "끝에 " + TAG("태그") + ".");
  assert.equal(inline("줄<br>#둘째"), "줄<br>" + TAG("둘째"));
  for (const t of ["#1 순위", "C# 언어", "a#b", "# 빈칸 뒤", "## 둘", "\\#태그"]) assert.equal(inline(t).includes("<button"), false, t);
  assert.equal(inline("\\#태그"), "#태그");
  assert.equal(inline("https://a.com/#/b #c"), A("https://a.com/#/b") + "https://a.com/#/b</a> " + TAG("c"));
  assert.equal(inline("[[노트#제목]] [[#제목]]").includes('class="tag"'), false);
  assert.equal(inline("`#코드`"), "<code>#코드</code>");
  assert.equal(inline("#_밑_줄_"), TAG("_밑_줄_"));   // 태그 안의 밑줄은 꾸밈이 아니다
  assert.equal(renderMd("## 제목 #태그"), '<h3 data-line="0" data-lv="2" data-raw-h="제목 #태그"><span class="ht">제목 ' + TAG("태그") + "</span></h3>");
  // 원문 한 줄의 태그 이름(백링크·자동완성): 코드·링크·주소 안의 #은 빼고, 아래 태그는 윗 태그에도 든다
  assert.deepEqual([...tagsIn("- 글 #투자 `#코드` [[노트#제목]] [글](https://a.com/#x) #과일/사과 #1")], ["투자", "과일/사과", "과일"]);
  assert.deepEqual([...tagsIn("## 제목")], []);
  assert.equal(renderMd("#제목아님"), '<p data-line="0">' + TAG("제목아님") + "</p>");
});

test("수식: $…$ · $$…$$는 원문 그대로 둔다(안의 _·*·[[ 가 꾸밈이 되지 않는다)", () => {
  assert.equal(inline("값 $a_1 + b_2 = *c*$ 끝"), "값 " + M("a_1 + b_2 = *c*") + " 끝");
  assert.equal(inline("함수$f(x)$는"), "함수" + M("f(x)") + "는");
  assert.equal(inline("$$\\sum_{i=1}^n x_i$$"), M("\\sum_{i=1}^n x_i", 1));
  assert.equal(inline("$a < b$ & $[[노트]]$"), M("a &lt; b") + " &amp; " + M("[[노트]]"));
  assert.equal(inline("$<img src=x onerror=alert(1)>$"), M("&lt;img src=x onerror=alert(1)&gt;"));
  // 돈: 여는 $ 뒤·닫는 $ 앞이 빈칸이거나, 닫는 $ 뒤가 숫자면 수식이 아니다
  for (const t of ["$5 주고 $10 받음", "$5-$10", "가격은 $5, 세금은 $2.", "US$ 5", "$ x $", "$", "$$"]) assert.equal(inline(t), t, t);
  assert.equal(inline("\\$5 와 \\$x\\$"), "$5 와 $x$");
  assert.equal(inline("`$x$`"), "<code>$x$</code>");
  assert.equal(inline("https://a.com/?q=$b$c"), A("https://a.com/?q=$b$c") + "https://a.com/?q=$b$c</a>");
});

test("수식 블록: 한 줄이거나 $$ 줄부터 $$ 줄까지. 닫는 $$가 없으면 글이다", () => {
  assert.equal(renderMd("$$a_1 < b$$"), '<div class="math" data-line="0" data-d="1">a_1 &lt; b</div>');
  assert.equal(renderMd("글\n$$\na = b \\\\\n_c_ = *d*\n$$\n- 뒤"), '<p data-line="0">글</p><div class="math" data-line="1" data-d="1">a = b \\\\\n_c_ = *d*</div><ul><li data-line="5">뒤</li></ul>');
  assert.equal(renderMd("$$\n닫지 않은 수식\n- 줄"), '<p data-line="0">$$</p><p data-line="1">닫지 않은 수식</p><ul><li data-line="2">줄</li></ul>');
  assert.equal(renderMd("$$x$$ 뒤에 글"), '<p data-line="0">' + M("x", 1) + " 뒤에 글</p>");
  assert.equal(renderMd("```\n$$\nx\n$$\n```"), '<pre data-line="0"><code>$$\nx\n$$</code></pre>');
});

test("콜아웃: > [!종류] 제목, 접기(+·-), 그냥 인용문", () => {
  assert.equal(renderMd("> [!tip] **제목**\n> 첫 줄\n> _둘째_ 줄"), '<div class="callout c-tip" data-line="0"><div class="ctitle"><b>제목</b></div><div class="cbody">첫 줄<br><em>둘째</em> 줄</div></div>');
  assert.equal(renderMd("> [!WARNING]\n> 글"), '<div class="callout c-warn" data-line="0"><div class="ctitle">주의</div><div class="cbody">글</div></div>');
  assert.equal(renderMd("> [!note]- 접힌 것\n> 글"), '<details class="callout c-note" data-line="0"><summary class="ctitle">접힌 것</summary><div class="cbody">글</div></details>');
  assert.equal(renderMd("> [!bug]+\n> 글"), '<details class="callout c-bad" data-line="0" open><summary class="ctitle">버그</summary><div class="cbody">글</div></details>');
  assert.equal(renderMd("> [!모르는것] "), '<div class="callout c-note" data-line="0"><div class="ctitle">모르는것</div></div>');
  assert.equal(renderMd("글\n> [!todo] 할 일\n\n- 뒤"), '<p data-line="0">글</p><div class="callout c-note" data-line="1"><div class="ctitle">할 일</div></div><ul><li data-line="3">뒤</li></ul>');
  // 종류 자리에 넣은 글이 태그 밖으로 새지 않는다
  const bad = renderMd('> [!x"onmouseover="alert(1)] <img src=x onerror=alert(1)>\n> 글');
  assert.equal(bad, '<div class="callout c-note" data-line="0"><div class="ctitle">&lt;img src=x onerror=alert(1)&gt;</div><div class="cbody">글</div></div>');
  assert.equal(renderMd('> [!<b>"x"</b>]'), '<div class="callout c-note" data-line="0"><div class="ctitle">&lt;b&gt;&quot;x&quot;&lt;/b&gt;</div></div>');
  assert.equal(renderMd("> 그냥 인용\n> [!tip] 둘째 줄"), '<blockquote data-line="0">그냥 인용<br>[!tip] 둘째 줄</blockquote>');
});

test("![[노트]]: 있는 문서는 펼쳐 넣을 단추, 없는 것은 첨부로", () => {
  assert.equal(inline("![[노트]]"), EMB("노트") + "노트</button>");
  assert.equal(inline("![[노트#제목]] ![[노트#제목|이름]]"), EMB("노트", "제목") + "노트#제목</button> " + EMB("노트", "제목") + "이름</button>");
  assert.equal(inline("![[필기/내과/순환기]]"), EMB("필기/내과/순환기") + "순환기</button>");
  assert.equal(inline("![[없는 문서]]"), '<i class="img">(첨부 없는 문서)</i>');
  assert.equal(inline("[[노트]]"), WL("노트") + "노트</button>");
});

