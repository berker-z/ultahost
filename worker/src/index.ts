// Puts the dashboard behind one login and proxies the checker API.
//
//   GET  /login    login page
//   POST /login    check credentials, set the session cookie, go to /
//   POST /logout   clear the cookie
//   /api/*         proxied to CHECKER_ORIGIN with X-Checker-Token
//   /ws            websocket proxied to CHECKER_ORIGIN/ws, same header
//   /docs, /docs/* the public docs site (static assets, no login)
//   /summary/      the public executive summary (static, no login)
//   anything else  the built dashboard (static assets)
//
// Everything but /login, /docs and /summary needs a valid session.

import { loginPage } from "./login";

export interface Env {
  ASSETS: Fetcher;
  LOGIN_USER: string;
  LOGIN_PASSWORD: string;
  SESSION_SECRET: string;
  CHECKER_TOKEN: string;
  CHECKER_ORIGIN: string;
}

const COOKIE = "session";
const SESSION_TTL = 12 * 60 * 60; // seconds

// Failed logins per IP, in this isolate's memory. Best effort: isolates
// come and go and each has its own map.
const FAIL_LIMIT = 10;
const FAIL_WINDOW = 10 * 60 * 1000; // ms
const failures = new Map<string, { count: number; reset: number }>();

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/login") {
      if (request.method === "GET") {
        if (await hasSession(request, env)) return redirect("/");
        return html(loginPage());
      }
      if (request.method === "POST") return login(request, env, url);
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }

    if (url.pathname === "/logout" && request.method === "POST") {
      return redirect("/login", clearCookie(url), 303);
    }

    // The docs site is public. Only real files under docs/ are served:
    // a missing page is a 404, never the dashboard.
    if (url.pathname === "/docs") return redirect("/docs/" + url.search, undefined, 301);
    if (url.pathname.startsWith("/docs/")) return env.ASSETS.fetch(request);
    // The executive summary is public too, copied from summary/ at build time.
    if (url.pathname === "/summary") return redirect("/summary/" + url.search, undefined, 301);
    if (url.pathname.startsWith("/summary/")) return env.ASSETS.fetch(request);

    const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
    const isWs = url.pathname === "/ws";

    if (!(await hasSession(request, env))) {
      if (isApi || isWs) return Response.json({ error: "unauthorized" }, { status: 401 });
      return redirect("/login");
    }

    if (isApi || isWs) return proxy(request, env, url);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

// ---- login ----------------------------------------------------------------

async function login(request: Request, env: Env, url: URL): Promise<Response> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const now = Date.now();
  let entry = failures.get(ip);
  if (entry && entry.reset <= now) {
    failures.delete(ip);
    entry = undefined;
  }
  if (entry && entry.count >= FAIL_LIMIT) {
    const wait = Math.ceil((entry.reset - now) / 1000);
    return html(loginPage("too many attempts"), 429, { "Retry-After": String(wait) });
  }

  let user = "";
  let pass = "";
  try {
    const form = await request.formData();
    user = String(form.get("username") ?? "");
    pass = String(form.get("password") ?? "");
  } catch {
    /* not a form: falls through as wrong credentials */
  }

  // Both compared every time, so timing doesn't tell which one was wrong.
  const okUser = await safeEqual(user, env.LOGIN_USER);
  const okPass = await safeEqual(pass, env.LOGIN_PASSWORD);
  if (!(okUser && okPass)) {
    if (entry) entry.count++;
    else failures.set(ip, { count: 1, reset: now + FAIL_WINDOW });
    return html(loginPage("wrong username or password", user), 401);
  }

  failures.delete(ip);
  const exp = Math.floor(now / 1000) + SESSION_TTL;
  const value = `${exp}.${await sign(String(exp), env.SESSION_SECRET)}`;
  return redirect("/", cookie(url, value, SESSION_TTL), 303);
}

// Hashing first gives equal-length inputs, which timingSafeEqual needs.
async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b ?? "")),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

// ---- session cookie: "<exp>.<base64url HMAC-SHA256(exp)>" ----------------

function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

async function sign(data: string, secret: string): Promise<string> {
  const key = await hmacKey(secret, "sign");
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return b64url(new Uint8Array(mac));
}

async function hasSession(request: Request, env: Env): Promise<boolean> {
  const value = readCookie(request, COOKIE);
  if (!value) return false;
  const dot = value.indexOf(".");
  if (dot < 1) return false;
  const exp = value.slice(0, dot);
  if (!/^\d+$/.test(exp) || Number(exp) <= Date.now() / 1000) return false;
  const mac = fromB64url(value.slice(dot + 1));
  if (!mac) return false;
  // subtle.verify compares in constant time.
  const key = await hmacKey(env.SESSION_SECRET, "verify");
  return crypto.subtle.verify("HMAC", key, mac, new TextEncoder().encode(exp));
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

function isLocal(url: URL): boolean {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
}

function cookie(url: URL, value: string, maxAge: number): string {
  const secure = isLocal(url) ? "" : "; Secure";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function clearCookie(url: URL): string {
  return cookie(url, "", 0);
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// ---- proxy ----------------------------------------------------------------

// Forwards the request to the checker with the token. The browser's cookie
// (our session) never leaves this Worker. A websocket upgrade is just a
// fetch with the Upgrade header: the checker's 101 response, socket and
// all, goes straight back to the browser.
async function proxy(request: Request, env: Env, url: URL): Promise<Response> {
  const target = new URL(url.pathname + url.search, env.CHECKER_ORIGIN);
  const headers = new Headers(request.headers);
  headers.delete("Cookie");
  headers.delete("Host");
  headers.set("X-Checker-Token", env.CHECKER_TOKEN);

  const init: RequestInit = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;

  try {
    return await fetch(target, init);
  } catch {
    return Response.json({ error: "checker unreachable" }, { status: 502 });
  }
}

// ---- responses ------------------------------------------------------------

function redirect(location: string, setCookie?: string, status = 302): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (setCookie) headers.set("Set-Cookie", setCookie);
  return new Response(null, { status, headers });
}

function html(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      ...extra,
    },
  });
}
