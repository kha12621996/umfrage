// Kleine DOM-Hilfen. Texte aus der Ablage werden ausschließlich als Text gesetzt, nie als HTML.

type Kind = Node | string | number | null | undefined | false;
type Attribute = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attribute: Attribute | null = null,
  ...kinder: (Kind | Kind[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attribute) {
    for (const [name, wert] of Object.entries(attribute)) {
      if (wert === null || wert === undefined || wert === false) continue;
      if (name.startsWith("on") && typeof wert === "function") {
        el.addEventListener(name.slice(2), wert);
      } else if (name === "class") {
        el.className = String(wert);
      } else if (wert === true) {
        el.setAttribute(name, "");
      } else {
        el.setAttribute(name, String(wert));
      }
    }
  }
  anhaengen(el, kinder);
  return el;
}

function anhaengen(el: Node, kinder: (Kind | Kind[])[]): void {
  for (const k of kinder) {
    if (Array.isArray(k)) anhaengen(el, k);
    else if (k === null || k === undefined || k === false) continue;
    else el.appendChild(typeof k === "object" ? k : document.createTextNode(String(k)));
  }
}

export function ersetzen(ziel: Element, ...kinder: (Kind | Kind[])[]): void {
  ziel.replaceChildren();
  anhaengen(ziel, kinder);
}

let ansageTimer: ReturnType<typeof setTimeout> | undefined;
/** Kurze Rückmeldung, auch für Screenreader. */
export function ansage(text: string): void {
  const el = document.getElementById("ansage");
  if (!el) return;
  el.textContent = text;
  clearTimeout(ansageTimer);
  ansageTimer = setTimeout(() => (el.textContent = ""), 3500);
}

let feldZaehler = 0;
export function feldId(praefix: string): string {
  feldZaehler += 1;
  return `${praefix}-${feldZaehler}`;
}
