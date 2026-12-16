/** Calls render(width) now and whenever the container's width changes. */
export function responsive(container: HTMLElement, render: (width: number) => void): () => void {
  let last = 0;
  let frame = 0;
  const run = () => {
    const w = Math.floor(container.getBoundingClientRect().width);
    if (w > 0 && w !== last) { last = w; render(w); }
  };
  const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(run); });
  ro.observe(container);
  run();
  return () => ro.disconnect();
}

export const isNarrow = (width: number) => width < 560;

/** Run `start` the first time `el` approaches the viewport (keeps first paint light). */
export function whenVisible(el: Element, start: () => void): void {
  if (!("IntersectionObserver" in window)) { start(); return; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); start(); }
  }, { rootMargin: "400px 0px" });
  io.observe(el);
}

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
