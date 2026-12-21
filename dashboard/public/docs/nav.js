// Lists the current page's sections under its nav link and marks the one in view.
(() => {
  const here = document.querySelector('nav a[aria-current="page"]');
  const heads = [...document.querySelectorAll("main h2[id]")];
  if (!here || heads.length === 0) return;
  const toc = document.createElement("div");
  toc.className = "toc";
  for (const h of heads) {
    const a = document.createElement("a");
    a.href = `#${h.id}`;
    a.textContent = h.textContent.toLowerCase();
    toc.append(a);
  }
  here.after(toc);
  const links = [...toc.children];
  const mark = () => {
    let i = 0;
    heads.forEach((h, n) => { if (h.getBoundingClientRect().top < 120) i = n; });
    links.forEach((a, n) => a.classList.toggle("on", n === i));
  };
  addEventListener("scroll", mark, { passive: true });
  mark();
})();
