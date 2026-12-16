type Child = Node | string | null | undefined | false;

/** Tiny hyperscript helper so UI code stays readable without a framework. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | EventListener | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === false) continue;
    if (key.startsWith("on") && typeof val === "function") node.addEventListener(key.slice(2).toLowerCase(), val as EventListener);
    else if (val === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(val));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return node;
}

export function html(strings: TemplateStringsArray, ...vals: unknown[]): string {
  return strings.reduce((acc, s, i) => acc + s + (i < vals.length ? String(vals[i]) : ""), "");
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

/** Build a pressed-state segmented control; returns the root element. */
export function segmented<T extends string>(
  label: string, options: { value: T; text: string }[], initial: T, onChange: (v: T) => void,
): HTMLElement {
  const root = h("div", { class: "seg", role: "group", "aria-label": label });
  const buttons = options.map((o) => {
    const b = h("button", { type: "button", "aria-pressed": String(o.value === initial) }, o.text);
    b.addEventListener("click", () => {
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      onChange(o.value);
    });
    return b;
  });
  root.append(...buttons);
  return root;
}
