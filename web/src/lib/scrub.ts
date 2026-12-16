import { pointer, type ScaleLinear } from "d3";

/**
 * Makes an SVG chart "scrubbable" by mouse, finger or keyboard along its x axis.
 * onYear is called with the nearest index; onLeave when the pointer leaves
 * (mouse only; on touch the readout stays until the next tap).
 */
export function attachScrub(opts: {
  svg: SVGSVGElement;
  x: ScaleLinear<number, number>;
  years: number[];
  marginLeft: number;
  onIndex: (i: number, ev: { clientX: number; clientY: number } | null) => void;
  onLeave: () => void;
}): () => void {
  const { svg, x, years, marginLeft, onIndex, onLeave } = opts;
  let current = years.length - 1;

  const fromEvent = (e: PointerEvent) => {
    const [px] = pointer(e, svg);
    const yr = x.invert(px - marginLeft);
    let i = Math.round(yr - years[0]);
    i = Math.max(0, Math.min(years.length - 1, i));
    current = i;
    onIndex(i, { clientX: e.clientX, clientY: e.clientY });
  };
  const move = (e: PointerEvent) => fromEvent(e);
  const leave = (e: PointerEvent) => { if (e.pointerType === "mouse") onLeave(); };
  const key = (e: KeyboardEvent) => {
    let i = current;
    if (e.key === "ArrowRight") i += 1;
    else if (e.key === "ArrowLeft") i -= 1;
    else if (e.key === "PageUp") i += 10;
    else if (e.key === "PageDown") i -= 10;
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = years.length - 1;
    else if (e.key === "Escape") { onLeave(); return; }
    else return;
    e.preventDefault();
    current = Math.max(0, Math.min(years.length - 1, i));
    const rect = svg.getBoundingClientRect();
    onIndex(current, { clientX: rect.left + marginLeft + x(years[current]), clientY: rect.top + rect.height / 3 });
  };

  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", leave);
  svg.addEventListener("keydown", key);
  svg.addEventListener("blur", onLeave);
  return () => {
    svg.removeEventListener("pointermove", move);
    svg.removeEventListener("pointerdown", move);
    svg.removeEventListener("pointerleave", leave);
    svg.removeEventListener("keydown", key);
    svg.removeEventListener("blur", onLeave);
  };
}
