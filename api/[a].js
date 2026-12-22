// GitHub 로그인 창구(선택): 앱을 Vercel 같은 곳에 올리고 GitHub App의 값을 환경 변수로 넣으면 'GitHub로 로그인'이 켜진다.
// 여기서 하는 일은 로그인 순간의 코드 ↔ 토큰 교환뿐이다(GitHub가 이 교환을 브라우저에서 직접 하지 못하게 막는다).
// 토큰은 받은 즉시 브라우저로 돌려주고 어디에도 두지 않는다. 글은 그 뒤로 브라우저에서 GitHub로 바로 오간다.
//
//   GITHUB_CLIENT_ID      GitHub App의 Client ID
//   GITHUB_CLIENT_SECRET  GitHub App의 Client secret
//   GITHUB_APP_SLUG       GitHub App의 주소 이름(github.com/apps/<여기>) — 저장소를 고르는 화면으로 보낼 때 쓴다
//
//   GET  /api/auth      로그인을 쓸 수 있는지
//   GET  /api/login     GitHub 로그인 화면으로
//   GET  /api/install   저장소를 고르는(앱을 설치하는) 화면으로
//   GET  /api/callback  GitHub가 돌려보내는 곳(App의 Callback URL) → 앱으로, 토큰은 주소의 # 뒤에
//   POST /api/refresh   만료된 토큰 새로 받기 { refresh_token }
const crypto = require("crypto");

const ID = process.env.GITHUB_CLIENT_ID || "", SECRET = process.env.GITHUB_CLIENT_SECRET || "", SLUG = process.env.GITHUB_APP_SLUG || "";
const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const origin = req => (req.headers["x-forwarded-proto"] || "https").split(",")[0] + "://" + (req.headers["x-forwarded-host"] || req.headers.host);
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (res, v, age) => res.setHeader("Set-Cookie", "mdv_login=" + v + "; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age);
const go = (res, to) => { res.statusCode = 302; res.setHeader("Location", to); res.setHeader("Cache-Control", "no-store"); res.end(); };
const json = (res, obj, status = 200) => { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); };

async function exchange(params) {
  const r = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: ID, client_secret: SECRET, ...params }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) return { error: j.error_description || j.error || "GitHub가 토큰을 주지 않았어요." };
  const now = Math.floor(Date.now() / 1000);
  return { token: j.access_token, ...(j.refresh_token ? { refresh: j.refresh_token, exp: now + (j.expires_in || 28800), rexp: now + (j.refresh_token_expires_in || 15552000) } : {}) };
}

module.exports = async (req, res) => {
  const url = new URL(req.url, origin(req)), a = url.pathname.split("/").pop(), base = origin(req);
  const on = !!(ID && SECRET);
  if (a === "auth") return json(res, on ? { ok: true, slug: SLUG } : { ok: false });
  if (!on) return json(res, { error: "로그인이 설정되지 않았어요." }, 503);

  if (a === "login") {
    const state = b64u(crypto.randomBytes(16)), verifier = b64u(crypto.randomBytes(32));
    setCookie(res, state + "." + verifier, 600);
    const q = new URLSearchParams({ client_id: ID, redirect_uri: base + "/api/callback", state, code_challenge: b64u(crypto.createHash("sha256").update(verifier).digest()), code_challenge_method: "S256" });
    return go(res, "https://github.com/login/oauth/authorize?" + q);
  }
  if (a === "install") return go(res, SLUG ? "https://github.com/apps/" + encodeURIComponent(SLUG) + "/installations/new" : base + "/");

  if (a === "callback") {
    const [state, verifier] = (cookies(req).mdv_login || "").split(".");
    const code = url.searchParams.get("code");
    setCookie(res, "", 0);
    // 저장소를 고른 뒤(앱 설치 뒤)에는 GitHub가 state 없이 돌려보낸다: 로그인을 처음부터 다시 한다(이미 허락했으니 바로 돌아온다)
    if (!code || !state || url.searchParams.get("state") !== state) return go(res, url.searchParams.get("error") ? base + "/#autherr=" + encodeURIComponent(url.searchParams.get("error_description") || url.searchParams.get("error")) : base + "/api/login");
    const t = await exchange({ code, redirect_uri: base + "/api/callback", code_verifier: verifier });
    if (t.error) return go(res, base + "/#autherr=" + encodeURIComponent(t.error));
    return go(res, base + "/#auth=" + b64u(JSON.stringify(t)));
  }

  if (a === "refresh" && req.method === "POST") {
    if (req.headers.origin && req.headers.origin !== base) return json(res, { error: "forbidden" }, 403);
    let body = req.body;
    if (typeof body === "string") try { body = JSON.parse(body); } catch (e) { body = null; }
    if (!body || typeof body.refresh_token !== "string") return json(res, { error: "bad request" }, 400);
    const t = await exchange({ grant_type: "refresh_token", refresh_token: body.refresh_token });
    return json(res, t, t.error ? 401 : 200);
  }
  return json(res, { error: "not found" }, 404);
};
