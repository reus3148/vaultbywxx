// 시작: 주소(#문서)를 읽어 첫 페이지를 열고, 쉬는 틈에 모든 글을 받아 검색·백링크·순서를 완성한다
function showEmpty() {   // 빈 저장소(또는 md가 없는 폴더), 마지막 페이지를 지운 뒤(js/tree.js의 treeOp)
  body.innerHTML = '<div class="phead"><h1 class="ptitle">아직 페이지가 없어요</h1></div>' + (READONLY ? "<p>이 폴더에는 마크다운 파일이 없어요.</p>" : '<p><button type="button" class="go" id="firstPage">첫 페이지 만들기</button></p>');
  const b = $("#firstPage"); if (b) b.onclick = () => newPage(null);
  $("#pnav").hidden = true; $("#pageFoot").hidden = true; $("#tree").innerHTML = ""; $("#crumb").innerHTML = ""; document.title = "mdvault";
}
addEventListener("hashchange", () => show());
if (DOCS.length) show(); else showEmpty();
(typeof requestIdleCallback === "function" ? requestIdleCallback : fn => setTimeout(fn, 600))(() => wikiAll());

$("#swConn").addEventListener("click", () => { more(false); setup("", "edit"); });
