// One shared tooltip. Works with mouse, touch and keyboard: on touch devices it
// stays until the next tap elsewhere, because there is no "hover" to leave.
const tip = () => document.getElementById("tooltip") as HTMLElement;

export function showTip(content: string, clientX: number, clientY: number): void {
  const el = tip();
  el.innerHTML = content;
  el.hidden = false;
  const pad = 12;
  const { width, height } = el.getBoundingClientRect();
  let x = clientX + 16;
  let y = clientY - height - 14;
  if (x + width + pad > window.innerWidth) x = clientX - width - 16;
  if (x < pad) x = pad;
  if (y < pad) y = clientY + 20;
  if (y + height + pad > window.innerHeight) y = window.innerHeight - height - pad;
  el.style.left = `${Math.max(pad, x)}px`;
  el.style.top = `${Math.max(pad, y)}px`;
}

export function hideTip(): void {
  tip().hidden = true;
}

// tap outside any chart closes the tooltip (touch)
document.addEventListener("pointerdown", (e) => {
  if (!(e.target as Element).closest?.(".chart")) hideTip();
});
