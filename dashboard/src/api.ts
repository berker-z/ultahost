// Where the checker lives. VITE_CHECKER_URL=same-origin means this page is
// served next to /api and /ws (the Worker in production, Vite's proxy in
// dev), which add the checker token; anything else is the checker's URL.
const RAW = import.meta.env.VITE_CHECKER_URL as string | undefined;

export const SAME_ORIGIN = RAW === "same-origin";

export const CHECKER_URL = SAME_ORIGIN ? "" : RAW ?? `${location.protocol}//${location.hostname}:8787`;

// Shown while waiting for the first snapshot.
export const CHECKER_LABEL = SAME_ORIGIN ? `${location.host}/api` : CHECKER_URL;

export const WS_URL = SAME_ORIGIN
  ? `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`
  : `${CHECKER_URL.replace(/^http/, "ws")}/ws`;

// fetch() against the checker. Behind the login gate a 401 means the
// session is gone, so go and log in again.
export async function api(path: string, init?: RequestInit) {
  const r = await fetch(`${CHECKER_URL}${path}`, init);
  if (r.status === 401 && SAME_ORIGIN) {
    location.href = "/login";
    throw new Error("unauthorized");
  }
  return r;
}

export async function logout() {
  await fetch("/logout", { method: "POST" }).catch(() => {});
  location.href = "/login";
}
