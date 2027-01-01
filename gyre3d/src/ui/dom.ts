type Kid = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;
/** h("button.primary", { onclick }, "Kick off") */
export const h = <K extends keyof HTMLElementTagNameMap>(sel: K | `${K}.${string}`, props: Props | null = null, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] => {
	const [tag, ...cls] = (sel as string).split("."), el = document.createElement(tag) as HTMLElementTagNameMap[K]; if (cls.length) el.className = cls.join(" ");
	for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith("on")) (el as any)[k.toLowerCase()] = v; else if (k === "style") el.style.cssText = v as string; else if (k in el && k !== "list" && k !== "form") (el as any)[k] = v; else el.setAttribute(k, v === true ? "" : String(v)); }
	for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c)); return el;
};
const NS = "http://www.w3.org/2000/svg";
export const svg = (tag: string, a: Record<string, string | number>, ...kids: Node[]): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
/** Write only what changed: these run every frame. */
export const put = (el: Element & { _t?: string }, s: string): void => { if (el._t !== s) { el._t = s; el.textContent = s; } };
export const flag = (el: Element, c: string, on: boolean): void => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
/** A sector of a ring, degrees clockwise from twelve. */
export const sector = (r0: number, r1: number, a: number, b: number): string => { const p = (r: number, d: number): string => `${(Math.sin((d * Math.PI) / 180) * r).toFixed(2)} ${(-Math.cos((d * Math.PI) / 180) * r).toFixed(2)}`, big = b - a > 180 ? 1 : 0; return `M${p(r1, a)}A${r1} ${r1} 0 ${big} 1 ${p(r1, b)}L${p(r0, b)}A${r0} ${r0} 0 ${big} 0 ${p(r0, a)}Z`; };
