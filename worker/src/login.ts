// The login page, in the dashboard's copland/nord look: one pane with a
// rule header, two inputs and a text button.

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function loginPage(error?: string, user = ""): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>customer-vps · sign in</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root {
    --surface: #262b35; --raised: #313847; --ink: #d8dee9; --bright: #eceff4;
    --muted: #616e88; --faint: #4c566a; --accent: #88c0d0; --blue: #81a1c1; --red: #bf616a;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  html { font-size: 15px; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: var(--surface); color: var(--ink);
    font-family: "JetBrains Mono", monospace; -webkit-font-smoothing: antialiased;
  }
  ::selection { background: var(--accent); color: var(--surface); }
  .pane { width: min(26rem, calc(100vw - 2rem)); border: 1px solid rgb(76 86 106 / .5); }
  .pane:focus-within { border-color: rgb(136 192 208 / .4); }
  .rule { display: flex; align-items: center; gap: .65rem; padding: .75rem 1rem 0; white-space: nowrap; user-select: none; }
  .rule .dash { color: var(--faint); }
  .rule .title { font-size: 1.125rem; letter-spacing: .14em; color: var(--blue); transition: color .15s; }
  .pane:focus-within .title { color: var(--accent); }
  .rule .line { flex: 1; border-top: 1px solid rgb(76 86 106 / .5); }
  form { display: grid; gap: .9rem; padding: 1.25rem 1rem 1rem; }
  label { display: grid; gap: .35rem; font-size: .75rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
  input {
    font: inherit; font-size: 1rem; text-transform: none; letter-spacing: normal;
    color: var(--bright); background: transparent; padding: .45rem .6rem;
    border: 1px solid var(--faint); border-radius: 0; outline: none;
  }
  input:focus { border-color: var(--accent); background: var(--raised); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 1.75rem; }
  .err { color: var(--red); font-size: .85rem; }
  button {
    font: inherit; color: var(--blue); background: none; border: 0; padding: .25rem 0;
    cursor: pointer; margin-left: auto;
  }
  button:hover, button:focus-visible { color: var(--accent); outline: none; }
</style>
</head>
<body>
<main class="pane">
  <div class="rule" aria-hidden="true"><span class="dash">──</span><span class="title">SIGN IN</span><span class="line"></span></div>
  <form method="post" action="/login">
    <label>username<input name="username" autocomplete="username" autocapitalize="off" spellcheck="false" value="${esc(user)}" required${user ? "" : " autofocus"}></label>
    <label>password<input name="password" type="password" autocomplete="current-password" required${user ? " autofocus" : ""}></label>
    <div class="row">${error ? `<span class="err" role="alert">${esc(error)}</span>` : ""}<button type="submit">[ sign in ]</button></div>
  </form>
</main>
</body>
</html>`;
}
