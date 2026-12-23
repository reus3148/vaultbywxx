# mdvault

GitHub 저장소의 마크다운 폴더를 볼트처럼 열어 읽고 고치는 웹앱입니다. 빌드가 없고, 정적 파일 몇 개가 전부입니다. 브라우저가 GitHub API로 폴더를 직접 읽어 목록을 만들고 고친 글을 그대로 커밋합니다.

노트 저장소에는 아무것도 넣지 않습니다. GitHub로 로그인해 저장소를 고르거나, 저장소 이름과 토큰을 넣으면 됩니다.

## 되는 것

- 볼트 여러 개: 저장소 하나가 볼트 하나입니다. 목록 맨 위의 볼트 단추로 오가고 더합니다. 펴 둔 목록·마지막에 보던 문서·초안은 볼트마다 따로 기억합니다
- GitHub로 로그인(아래 '로그인 켜기'를 한 곳에 올렸을 때): 토큰을 만들어 붙이지 않고 단추 하나로 들어옵니다
- 폴더 그대로의 목록: `X.md`는 `X/` 폴더의 대문 페이지, 하위 페이지 순서는 윗 페이지의 링크 순서
- 원문 편집(파일 전체·섹션 하나), 표 편집(칸을 바로 고치기, 행·열 넣고 빼기, 엑셀에서 붙여 넣기), 체크박스
- 목록에서 새 페이지·이름 바꾸기·옮기기·삭제·순서 바꾸기. 그 페이지로 가던 `[[링크]]`는 같은 커밋에서 함께 고칩니다
- `[[위키링크]]`, 백링크, 페이지 개요, 전체 검색(Ctrl+K)
- 그림 붙여 넣기: 브라우저에서 WebP로 줄여 그림 폴더에 커밋하고 `![[이름]]`을 넣습니다
- 날짜 파일(`2026-01-01.md`)이 있는 폴더는 저널로 보고 달력에서 엽니다
- 달력과 '최근 고친 문서': 커밋 기록에서 그날 바뀐 문서를 읽어 달력에 칠하고, 날짜를 누르면 그날 고친 문서(제목까지)를 보입니다. 저널을 열면 그날 이 앱에서 고친 문서의 링크를 맨 위에 답니다
- 홈 화면에 앱으로 깔 수 있고, 인터넷이 없어도 지난번에 받은 글로 열립니다(읽기만)
- Obsidian과 같은 문법(`[[링크]]`, `![[그림]]`, `==형광펜==`)이라 같은 폴더를 Obsidian·Logseq와 함께 쓸 수 있습니다

## 쓰는 법

**토큰으로(서버 없이)**

1. 이 폴더를 아무 정적 호스팅(GitHub Pages 등)에 올리거나, 로컬에서 `python3 -m http.server`로 엽니다.
2. 첫 화면의 '토큰으로 직접 연결'에 저장소(`주인/이름`)와 토큰을 넣습니다.
   - 토큰은 [Fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)으로 만듭니다. Repository access에 노트 저장소 하나만 고르고 Permissions › Contents를 Read and write로 줍니다.
   - 공개 저장소를 읽기만 할 때는 토큰 없이 됩니다.
3. '더 보기'에서 가지, 노트 폴더(저장소의 일부만 볼 때), 저널 폴더, 그림 폴더를 정할 수 있습니다. 비우면 알아서 찾습니다.

**GitHub로 로그인**

로그인이 켜진 곳에서는 첫 화면에 'GitHub로 로그인' 단추가 뜹니다. 누르고, 볼트로 쓸 저장소를 고르면 끝입니다. 저장소를 더 열어 주려면 볼트 단추 › 볼트 더하기 › 저장소 고르기.

## 로그인 켜기

GitHub는 로그인의 마지막 단계(코드 ↔ 토큰 교환)를 브라우저에서 직접 하지 못하게 막습니다. 그래서 그 한 단계만 하는 작은 함수가 `api/[a].js`에 있습니다. 이 함수는 토큰을 받은 즉시 브라우저로 돌려주고 어디에도 두지 않으며, 글은 그 뒤로 브라우저에서 GitHub로 바로 오갑니다.

1. 이 저장소를 [Vercel](https://vercel.com)에 올립니다(설정 없이 그대로 — 정적 파일과 `api/`의 함수 하나). 주소를 `https://<앱 주소>`라 합시다.
2. [GitHub App을 만듭니다](https://github.com/settings/apps/new):
   - Homepage URL: `https://<앱 주소>`
   - Callback URL: `https://<앱 주소>/api/callback`
   - **Request user authorization (OAuth) during installation** 켜기
   - Webhook › Active 끄기
   - Repository permissions › **Contents: Read and write** (Metadata는 저절로 Read-only)
   - 다른 사람도 쓰게 하려면 Where can this GitHub App be installed? › Any account
3. 만든 뒤 그 화면에서 **Generate a new client secret**을 누르고, Vercel 프로젝트의 환경 변수에 셋을 넣고 다시 배포합니다:
   - `GITHUB_CLIENT_ID` — App의 Client ID
   - `GITHUB_CLIENT_SECRET` — 방금 만든 secret
   - `GITHUB_APP_SLUG` — App 주소의 이름(`github.com/apps/<여기>`)

GitHub App의 토큰은 사용자가 '저장소 고르기'에서 고른 저장소에만 닿습니다. 토큰은 8시간짜리이고 앱이 알아서 새로 받습니다.

## 토큰은 어디에 있나

토큰(로그인으로 받은 것이든 직접 넣은 것이든)과 설정은 그 기기 브라우저의 localStorage에만 있습니다. 토큰은 GitHub 말고 다른 곳으로 가지 않습니다(페이지의 CSP가 제 주소와 `api.github.com`·`raw.githubusercontent.com` 밖으로 나가는 요청을 막습니다). 로그인을 켠 곳에서는 만료된 토큰을 새로 받을 때만 갱신 토큰이 제 주소의 `api/refresh`를 거쳐 GitHub로 갑니다. 그래도 남의 컴퓨터에서는 다 쓴 뒤 볼트 단추 › 로그아웃(또는 볼트 설정 › 이 볼트 빼기)을 눌러 지우세요.

## 커밋

고칠 때마다 커밋 하나가 생깁니다(달력의 '고친 문서'는 모든 커밋을 보지만, 저널에 다는 링크는 `편집:`·`만듦:` 커밋이 건드린 문서만입니다): `편집: 경로`, `만듦: 경로`, `이름 바꿈: A → B`, `옮김: A → B`, `지움: 경로`, `순서 바꿈: 윗 페이지`, `그림: 이름`. 그 사이 다른 곳에서 같은 파일이 바뀌었으면 덮어쓰지 않고 알립니다.

저장하는 도중 연결이 끊기면 버리지 않고 기다렸다가, 이어지면 차례대로 다시 보냅니다(그 탭을 열어 둔 동안). 그 사이에 한 동작도 화면에 그대로 두고 줄을 세웁니다. GitHub가 거절한 때(그 사이 다른 곳에서 바뀜, 권한 없음)에만 저장되지 않은 변경을 되돌립니다.

## 개발

```bash
python3 dev/serve.py
```

앱을 `http://localhost:8787`에 띄우고 `/__gh/` 아래에서 GitHub API를 흉내 냅니다(로컬 bare git 저장소에 진짜 커밋을 만듭니다). 브라우저 콘솔에서 한 번:

```js
localStorage.setItem("mdv:cfg", JSON.stringify({ repo: "dev/notes", token: "x", api: location.origin + "/__gh" }))
```

| 파일 | 하는 일 |
| --- | --- |
| `api/[a].js` | GitHub 로그인 창구(선택): 로그인·저장소 고르기로 보내고, 코드를 토큰으로 바꿔 브라우저에 돌려줍니다 |
| `js/gh.js` | 로그인·볼트 목록, 볼트 설정, GitHub에서 폴더 읽기, 편집 API(파일·목록·그림), 고친 문서 기록(`apiLog`) |
| `sw.js` | 앱 파일을 기기에 두는 서비스 워커(온라인이면 늘 새 파일, 못 받으면 둔 것). 글·그림은 다루지 않습니다 |
| `js/md.js` | 마크다운 그리기, 제목·불릿 접기 |
| `js/nav.js` | 목록, 달력·저널·최근 고친 문서, 백링크, 페이지 열기 |
| `js/edit.js` · `js/table.js` · `js/complete.js` | 원문 편집, 표 편집, `[[`·`/` 자동완성 |
| `js/tree.js` · `js/menu.js` | 목록에서 옮기기·이름 바꾸기·삭제·순서, 우클릭 메뉴 |
| `js/find.js` · `js/img.js` | 검색·링크 이동, 그림 올리기 |

### 시험

```bash
cd dev
npm install
npx playwright install chromium
npm test
```

앱에는 빌드도 의존도 없습니다. `dev/package.json`은 시험에 쓰는 브라우저(Playwright)만 깔고, Node 20 이상·Python 3·git이 있으면 됩니다. 시험마다 `dev/serve.py`를 띄워 빈 저장소를 만들고, 진짜 브라우저로 화면을 눌러 본 뒤 저장소에 남은 커밋과 파일을 git으로 확인합니다. 올릴 때마다 GitHub Actions(`.github/workflows/test.yml`)에서도 돕니다.

| 파일 | 보는 것 |
| --- | --- |
| `dev/test/md.test.js` | 마크다운 그리기(브라우저 없이): 꾸밈·링크·그림·표, 글 속의 주소가 태그를 깨뜨리지 않는지 |
| `dev/test/read.test.js` | 읽기: 링크·제목 링크·백링크·검색·개요로 그 줄까지 가는지, 본문에 속성이 새지 않는지 |
| `dev/test/edit.test.js` | 고치기: 편집·섹션 편집·새 페이지·체크박스·표·이름 바꾸기·옮기기·삭제·되돌리기·순서가 어떤 커밋으로 남는지 |
| `dev/test/net.test.js` | 저장하는 도중 연결이 끊긴 때: 기다렸다 차례대로 보내는지, 대답만 못 받은 저장이 두 번 되지 않는지 |

## 아직 없는 것

- GitHub 말고 다른 git 호스팅(GitLab, Gitea)
- 오프라인에서 고치기(읽기는 지난번에 받은 글로 됩니다. 쓰던 중에 끊긴 저장은 기다렸다 보내지만, 탭을 닫으면 편집 창의 초안만 남습니다)
- 화면 글은 한국어뿐입니다

## 라이선스

MIT
