"""로컬 확인용 서버: 앱 파일을 내주고, /__gh/ 아래에서 GitHub API를 흉내 낸다(로컬 bare git 저장소에 진짜 커밋을 만든다).

    python3 dev/serve.py [포트=8787] [bare 저장소 경로=/tmp/mdvault-dev.git]

'GitHub로 로그인'을 누르면 가짜 로그인이 되고 저장소 dev/notes · dev/second가 보인다(둘째는 <경로>-second.git에 생긴다).
토큰으로 붙어 보려면 브라우저 콘솔에서:
    localStorage.setItem("mdv:cfg", JSON.stringify({repo: "dev/notes", token: "x", api: location.origin + "/__gh"}))
"""
import base64, json, os, re, subprocess, sys, tempfile, threading, urllib.parse
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
GITDIR = sys.argv[2] if len(sys.argv) > 2 else os.path.join(tempfile.gettempdir(), "mdvault-dev.git")
BR = "main"
ENV = {**os.environ, "GIT_AUTHOR_NAME": "dev", "GIT_AUTHOR_EMAIL": "dev@example.com", "GIT_COMMITTER_NAME": "dev", "GIT_COMMITTER_EMAIL": "dev@example.com"}


_tl = threading.local()   # 요청마다 고른 저장소


def gd():
    return getattr(_tl, "d", GITDIR)


def use(name):
    _tl.d = GITDIR if name == "notes" else (GITDIR[:-4] if GITDIR.endswith(".git") else GITDIR) + "-" + name + ".git"
    if not os.path.isdir(_tl.d):
        subprocess.run(["git", "init", "-q", "--bare", "-b", BR, _tl.d], check=True)


def git(*a, inp=None, env=None, check=True):
    r = subprocess.run(["git", "--git-dir", gd(), "-c", "core.quotepath=off", *a], input=inp, capture_output=True, env=env or ENV)
    if check and r.returncode:
        raise RuntimeError(r.stderr.decode())
    return r.stdout


if not os.path.isdir(GITDIR):
    subprocess.run(["git", "init", "-q", "--bare", "-b", BR, GITDIR], check=True)


def head():
    r = subprocess.run(["git", "--git-dir", gd(), "rev-parse", "-q", "--verify", "refs/heads/" + BR], capture_output=True)
    return r.stdout.decode().strip() or None


def ls(tree):
    out = []
    for rec in git("ls-tree", "-r", "-l", "-z", tree).decode().split("\0"):
        if rec:
            meta, path = rec.split("\t", 1)
            mode, typ, sha, size = meta.split()
            out.append({"path": path, "mode": mode, "type": typ, "sha": sha, **({"size": int(size)} if size.isdigit() else {})})
    return out


GQL_CUT = 100_000   # GraphQL의 Blob.text는 큰 글을 자른다(isTruncated). 진짜 GitHub의 기준은 이와 다를 수 있다


def graphql(body):
    """글 여러 개를 한 번에: repository(owner, name) { b0: object(oid: "…") { ... on Blob { text isTruncated } } … }"""
    use(body["variables"]["n"])
    rep = {}
    for alias, oid in re.findall(r'(\w+):object\(oid:"([0-9a-f]+)"\)', body["query"]):
        r = subprocess.run(["git", "--git-dir", gd(), "cat-file", "blob", oid], capture_output=True)
        if r.returncode:
            rep[alias] = None
            continue
        try:
            text = r.stdout.decode("utf-8")
            rep[alias] = {"text": text[:GQL_CUT], "isTruncated": len(text) > GQL_CUT}
        except UnicodeDecodeError:   # 이진 파일
            rep[alias] = {"text": None, "isTruncated": False}
    return {"data": {"repository": rep}}


def mktree(base, changes):
    with tempfile.TemporaryDirectory() as td:
        env = {**ENV, "GIT_INDEX_FILE": os.path.join(td, "index")}
        if base:
            git("read-tree", base, env=env)
        for c in changes:
            if c.get("sha") is None and "content" not in c:
                git("update-index", "--index-info", inp=("0 " + "0" * 40 + "\t" + c["path"] + "\n").encode(), env=env)
                continue
            sha = c.get("sha") or git("hash-object", "-w", "--stdin", inp=c["content"].encode()).decode().strip()
            git("update-index", "--add", "--cacheinfo", f"{c.get('mode', '100644')},{sha},{c['path']}", env=env)
        return git("write-tree", env=env).decode().strip()


def commit(tree, parents, msg):
    a = ["commit-tree", tree, "-m", msg]
    for p in parents:
        a += ["-p", p]
    return git(*a).decode().strip()


def cinfo(sha):
    tree, parents, date, msg = git("show", "-s", "--format=%T%n%P%n%cI%n%B", sha).decode().split("\n", 3)
    return {"sha": sha, "commit": {"message": msg.rstrip("\n"), "tree": {"sha": tree}, "committer": {"date": date}}, "tree": {"sha": tree}, "parents": [{"sha": p} for p in parents.split()], "committer": {"date": date}}


def compare(base, head_):
    mb = git("merge-base", base, head_).decode().strip()
    files = []
    recs = git("diff", "--name-status", "-z", "--no-renames", mb, head_).decode().split("\0")
    for st, path in zip(recs[0::2], recs[1::2]):
        patch = git("diff", "--no-renames", mb, head_, "--", path).decode("utf-8", "replace")
        at = patch.find("\n@@")
        files.append({"filename": path, "status": {"A": "added", "D": "removed"}.get(st, "modified"), "patch": patch[at + 1:] if at >= 0 else ""})
    return {"files": files}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def out(self, obj, status=200, raw=None):
        body = raw if raw is not None else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/octet-stream" if raw is not None else "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def api(self, method):
        u = urllib.parse.urlsplit(self.path)
        parts = u.path.split("/")[2:]  # repos, o, r, ...
        if parts[:2] == ["user", "installations"]:   # 로그인한 사람이 앱에 열어 준 저장소
            if not self.headers.get("Authorization"):
                return self.out({"message": "Requires authentication"}, 401)
            if len(parts) == 2:
                return self.out({"installations": [{"id": 1}]})
            return self.out({"repositories": [{"full_name": "dev/notes", "private": True, "pushed_at": "2026-12-22T00:00:00Z"}, {"full_name": "dev/second", "private": False, "pushed_at": "2026-12-01T00:00:00Z"}]})
        if parts == ["graphql"] and method == "POST":
            if not self.headers.get("Authorization"):
                return self.out({"message": "Requires authentication"}, 401)
            return self.out(graphql(json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))))
        if len(parts) < 3 or parts[0] != "repos":
            return self.out({"message": "Not Found"}, 404)
        use(parts[2])
        rest = [urllib.parse.unquote(x) for x in parts[3:]]
        body = {}
        n = int(self.headers.get("Content-Length") or 0)
        if n:
            body = json.loads(self.rfile.read(n))
        if method != "GET" and not self.headers.get("Authorization"):
            return self.out({"message": "Requires authentication"}, 401)
        h = head()
        if not rest:
            return self.out({"default_branch": BR, "permissions": {"push": True}, "size": 1 if h else 0})
        if rest[0] == "commits" and method == "GET" and len(rest) == 1:   # 목록: since·until·page
            if not h:
                return self.out({"message": "Git Repository is empty."}, 409)
            q = urllib.parse.parse_qs(u.query)
            a = ["rev-list", h]
            for k in ("since", "until"):
                if q.get(k):
                    a.append("--" + k + "=" + q[k][0])
            shas = git(*a).decode().split()
            n, pg = int((q.get("per_page") or ["30"])[0]), int((q.get("page") or ["1"])[0])
            return self.out([cinfo(x) for x in shas[(pg - 1) * n:pg * n]])
        if rest[0] == "compare" and method == "GET":
            b, _, hd = "/".join(rest[1:]).partition("...")
            return self.out(compare(b, hd))
        if rest[0] == "commits" and method == "GET":
            return self.out(cinfo(h)) if h else self.out({"message": "Git Repository is empty."}, 409)
        if rest[0] == "contents":
            path = "/".join(rest[1:])
            cur = {e["path"]: e for e in ls(h)}.get(path) if h else None
            if method == "GET":
                if not cur:
                    return self.out({"message": "Not Found"}, 404)
                data = git("cat-file", "blob", cur["sha"])
                return self.out({"sha": cur["sha"], "size": len(data), "encoding": "base64", "content": base64.encodebytes(data).decode()})
            if method == "PUT":
                if cur and body.get("sha") != cur["sha"]:
                    return self.out({"message": "sha mismatch"}, 409 if body.get("sha") else 422)
                if not cur and body.get("sha"):
                    return self.out({"message": "sha mismatch"}, 409)
                sha = git("hash-object", "-w", "--stdin", inp=base64.b64decode(body["content"])).decode().strip()
                tree = mktree(cinfo(h)["tree"]["sha"] if h else None, [{"path": path, "sha": sha}])
                c = commit(tree, [h] if h else [], body.get("message", "update"))
                git("update-ref", "refs/heads/" + BR, c)
                return self.out({"content": {"sha": sha, "path": path}, "commit": {"sha": c}}, 200 if cur else 201)
            if method == "DELETE":
                if not cur or body.get("sha") != cur["sha"]:
                    return self.out({"message": "conflict"}, 409)
                tree = mktree(cinfo(h)["tree"]["sha"], [{"path": path, "sha": None}])
                c = commit(tree, [h], body.get("message", "delete"))
                git("update-ref", "refs/heads/" + BR, c)
                return self.out({"commit": {"sha": c}})
        if rest[0] == "git":
            kind = rest[1]
            if kind == "trees" and method == "GET":
                if not h:
                    return self.out({"message": "Git Repository is empty."}, 409)
                ref = "/".join(rest[2:])
                tree = git("rev-parse", (("refs/heads/" + ref) if ref == BR else ref) + "^{tree}").decode().strip()
                return self.out({"sha": tree, "tree": ls(tree), "truncated": False})
            if kind == "trees" and method == "POST":
                return self.out({"sha": mktree(body.get("base_tree"), body["tree"])}, 201)
            if kind == "blobs" and method == "GET":
                return self.out(None, raw=git("cat-file", "blob", rest[2]))
            if kind == "commits" and method == "GET":
                return self.out(cinfo(rest[2]))
            if kind == "commits" and method == "POST":
                return self.out(cinfo(commit(body["tree"], body.get("parents", []), body["message"])), 201)
            if kind == "refs" and method == "PATCH":
                new = body["sha"]
                if h and h not in [p["sha"] for p in cinfo(new)["parents"]]:
                    return self.out({"message": "Update is not a fast forward"}, 422)
                git("update-ref", "refs/heads/" + BR, new)
                return self.out({"object": {"sha": new}})
        return self.out({"message": "Not Found"}, 404)

    def handle_any(self, method):
        if self.path.startswith("/__gh/"):
            try:
                return self.api(method)
            except Exception as e:  # noqa
                return self.out({"message": str(e)}, 500)
        path = self.path.split("?")[0]
        if path == "/api/auth":   # 로그인 창구 흉내(진짜는 api/[a].js)
            return self.out({"ok": True, "slug": "dev", "api": "/__gh"})
        if path in ("/api/login", "/api/install"):
            self.send_response(302)
            self.send_header("Location", "/" if path == "/api/install" else "/#auth=" + base64.urlsafe_b64encode(json.dumps({"token": "dev"}).encode()).decode().rstrip("="))
            self.end_headers()
            return
        if method == "GET":
            return super().do_GET()
        self.send_error(405)

    def do_GET(self): self.handle_any("GET")
    def do_PUT(self): self.handle_any("PUT")
    def do_POST(self): self.handle_any("POST")
    def do_PATCH(self): self.handle_any("PATCH")
    def do_DELETE(self): self.handle_any("DELETE")


if __name__ == "__main__":
    print(f"http://localhost:{PORT}  (저장소: {GITDIR})")
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
