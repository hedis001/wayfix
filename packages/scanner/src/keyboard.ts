// Keyboard checks (plan section 6, layer 2): press Tab through the page like a keyboard user and
// look for what axe cannot see in a static DOM. Results use axe-style tags ("wcag247") so the
// issues package maps them to WCAG and EN 301 549 like any other rule.
import type { Page } from "playwright";

export type KeyboardRuleId =
  | "kbd-focus-visible"
  | "kbd-focus-obscured"
  | "kbd-focus-order"
  | "kbd-trap"
  | "kbd-click-only"
  | "kbd-no-key-handler"
  | "kbd-skip-link";

export type KeyboardRule = {
  help: string;
  description: string;
  helpUrl: string;
  tags: string[];
  impact: "critical" | "serious" | "moderate" | "minor";
};

const UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/";

export const KEYBOARD_RULES: Record<KeyboardRuleId, KeyboardRule> = {
  "kbd-focus-visible": {
    help: "Elements must show where keyboard focus is",
    description:
      "Ensures every element that receives keyboard focus changes visibly, so keyboard users can see where they are.",
    helpUrl: `${UNDERSTANDING}focus-visible.html`,
    tags: ["wcag2aa", "wcag247", "keyboard"],
    impact: "serious",
  },
  "kbd-focus-obscured": {
    help: "Focused elements must not be hidden behind sticky content",
    description:
      "Ensures an element that receives keyboard focus is not entirely covered by sticky headers, footers or banners.",
    helpUrl: `${UNDERSTANDING}focus-not-obscured-minimum.html`,
    tags: ["wcag22aa", "wcag2411", "keyboard"],
    impact: "serious",
  },
  "kbd-focus-order": {
    help: "Keyboard focus should follow the visual reading order",
    description:
      "Flags places where keyboard focus jumps far back up the page, which often means the focus order does not match what users see.",
    helpUrl: `${UNDERSTANDING}focus-order.html`,
    tags: ["wcag2a", "wcag243", "keyboard"],
    impact: "moderate",
  },
  "kbd-trap": {
    help: "Keyboard focus must not get stuck",
    description:
      "Ensures keyboard users can move focus away from every part of the page with the Tab key.",
    helpUrl: `${UNDERSTANDING}no-keyboard-trap.html`,
    tags: ["wcag2a", "wcag212", "keyboard"],
    impact: "critical",
  },
  "kbd-click-only": {
    help: "Clickable elements must be reachable with the keyboard",
    description:
      "Finds elements that react to mouse clicks but cannot receive keyboard focus, so keyboard users cannot use them.",
    helpUrl: `${UNDERSTANDING}keyboard.html`,
    tags: ["wcag2a", "wcag211", "keyboard"],
    impact: "serious",
  },
  "kbd-no-key-handler": {
    help: "Custom controls must work with Enter and Space",
    description:
      "Finds focusable custom controls that handle clicks but no key presses, so Enter and Space do nothing.",
    helpUrl: `${UNDERSTANDING}keyboard.html`,
    tags: ["wcag2a", "wcag211", "keyboard"],
    impact: "serious",
  },
  "kbd-skip-link": {
    help: "Pages with long navigation should start with a skip link",
    description:
      "Checks whether keyboard users can jump past repeated navigation to the main content.",
    helpUrl: `${UNDERSTANDING}bypass-blocks.html`,
    tags: ["wcag2a", "wcag241", "keyboard"],
    impact: "moderate",
  },
};

export type KeyboardFinding = {
  ruleId: KeyboardRuleId;
  resultType: "violation" | "needs_review";
  /** CSS selector unique in the top document. */
  selector: string;
  html: string;
  failureSummary: string;
  raw: Record<string, unknown>;
};

export type KeyboardResult = {
  findings: KeyboardFinding[];
  /** Distinct elements reached with Tab. */
  tabStops: number;
  /** Why the walk ended: wrapped back to the start, hit the step limit, a trap, or time. */
  ended: "wrapped" | "limit" | "trap" | "modal" | "timeout";
};

type Stop = {
  id: number;
  selector: string;
  html: string;
  /** Position in the viewport and in the document, null when it has no size. */
  rect: { x: number; y: number; width: number; height: number } | null;
  docTop: number | null;
  visible: boolean;
  inViewport: boolean;
  obscuredBy: string | null;
  inModal: boolean;
  inMain: boolean;
  isSkipLink: boolean;
  isBody: boolean;
  signature: string;
};

export type KeyboardOptions = {
  maxSteps?: number;
  /** Stop after this long; keyboard checks must not blow the per-page budget. */
  timeBudgetMs?: number;
  /** Most focus-visibility comparisons (two screenshots each), one per element type. */
  maxVisibilityChecks?: number;
};

/** Hides carets and stops transitions so screenshots only differ by the focus indicator. */
const STABLE_STYLE = `*, *::before, *::after {
  caret-color: transparent !important;
  transition: none !important;
  animation: none !important;
  scroll-behavior: auto !important;
}`;

export async function runKeyboardChecks(
  page: Page,
  options: KeyboardOptions = {},
): Promise<KeyboardResult> {
  const started = Date.now();
  const budget = options.timeBudgetMs ?? 15_000;
  const maxVisibilityChecks = options.maxVisibilityChecks ?? 25;
  const findings: KeyboardFinding[] = [];

  await page.addStyleTag({ content: STABLE_STYLE });
  await page.evaluate(installHelpers);
  const focusableCount = await page.evaluate(() => window.__wayfix?.focusableCount() ?? 0);
  const maxSteps = options.maxSteps ?? Math.min(150, focusableCount + 10);

  // Start from the top of the document, as a user arriving on the page would.
  await page.evaluate(() => window.__wayfix?.resetFocus());

  const stops: Stop[] = [];
  const seen = new Map<number, number>(); // element id -> first step index
  const checkedSignatures = new Set<string>();
  let visibilityChecks = 0;
  let ended: KeyboardResult["ended"] = "limit";
  let previous: Stop | null = null;
  let sameCount = 0;
  // The screenshot of the last focused element, waiting for its unfocused counterpart.
  let pendingShot: { clip: Clip; png: Buffer } | null = null;

  for (let step = 0; step < maxSteps; step++) {
    if (Date.now() - started > budget) {
      ended = "timeout";
      break;
    }
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => window.__wayfix?.current() ?? null);

    // Compare the previous element focused vs. now unfocused (see checkFocusVisible).
    if (
      previous &&
      previous.id !== stop?.id &&
      pendingShot &&
      visibilityChecks < maxVisibilityChecks
    ) {
      visibilityChecks++;
      const failure = await compareUnfocused(page, previous, pendingShot);
      if (failure) findings.push(failure);
    }
    pendingShot = null;

    if (!stop || stop.isBody) {
      ended = "wrapped";
      break;
    }
    if (previous && stop.id === previous.id) {
      sameCount++;
      if (sameCount >= 2) {
        if (!stop.inModal)
          findings.push(trapFinding(stop, "Pressing Tab leaves focus on this element."));
        ended = stop.inModal ? "modal" : "trap";
        break;
      }
      continue;
    }
    sameCount = 0;

    const firstSeen = seen.get(stop.id);
    if (firstSeen !== undefined) {
      // Focus came back to an element without passing the end of the page.
      const cycle = stops.slice(firstSeen);
      if (firstSeen === 0) {
        ended = "wrapped";
      } else if (cycle.every((s) => s.inModal)) {
        ended = "modal";
      } else {
        ended = "trap";
        findings.push(
          trapFinding(
            stop,
            `Focus keeps cycling through ${cycle.length} element${cycle.length === 1 ? "" : "s"} and never reaches the rest of the page.`,
          ),
        );
      }
      break;
    }
    seen.set(stop.id, stops.length);
    stops.push(stop);

    // Focus visible: capture the element focused; the unfocused shot is taken after the next Tab.
    if (!checkedSignatures.has(stop.signature) && visibilityChecks < maxVisibilityChecks) {
      checkedSignatures.add(stop.signature);
      if (!stop.visible || !stop.rect || !stop.inViewport) {
        visibilityChecks++;
        findings.push({
          ruleId: "kbd-focus-visible",
          resultType: "violation",
          selector: stop.selector,
          html: stop.html,
          failureSummary: "The element receives keyboard focus but stays off screen or invisible.",
          raw: { reason: "not-visible", rect: stop.rect },
        });
      } else {
        pendingShot = await shotOf(page, stop.rect);
      }
    }

    if (stop.obscuredBy) {
      findings.push({
        ruleId: "kbd-focus-obscured",
        resultType: "violation",
        selector: stop.selector,
        html: stop.html,
        failureSummary: `When focused, the element is completely covered by ${stop.obscuredBy}.`,
        raw: { obscuredBy: stop.obscuredBy },
      });
    }
    previous = stop;
  }

  findings.push(...focusOrderFindings(stops));
  findings.push(...(await skipLinkFindings(page, stops)));
  findings.push(...(await clickOnlyFindings(page)));
  await page.evaluate(() => window.__wayfix?.resetFocus()).catch(() => undefined);

  return { findings: dedupe(findings), tabStops: stops.length, ended };
}

type Clip = { x: number; y: number; width: number; height: number };

async function shotOf(page: Page, rect: NonNullable<Stop["rect"]>) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const pad = 4;
  const x = Math.max(0, Math.floor(rect.x - pad));
  const y = Math.max(0, Math.floor(rect.y - pad));
  const clip = {
    x,
    y,
    width: Math.min(viewport.width - x, Math.ceil(rect.width + pad * 2)),
    height: Math.min(viewport.height - y, Math.ceil(rect.height + pad * 2), 400),
  };
  if (clip.width < 2 || clip.height < 2) return null;
  try {
    return { clip, png: await page.screenshot({ clip, type: "png" }) };
  } catch {
    return null;
  }
}

/**
 * Focus visible, by pixels: the element was captured while focused; Tab has moved focus on, so
 * capture it again unfocused. Identical pixels mean focus made no visible difference. The
 * element must not have moved, or the comparison says nothing.
 */
async function compareUnfocused(
  page: Page,
  stop: Stop,
  focused: { clip: Clip; png: Buffer },
): Promise<KeyboardFinding | null> {
  const rect = await page.evaluate((id) => window.__wayfix?.rectOf(id) ?? null, stop.id);
  if (!rect || !stop.rect) return null;
  if (Math.abs(rect.x - stop.rect.x) > 1 || Math.abs(rect.y - stop.rect.y) > 1) return null;
  let unfocused: Buffer;
  try {
    unfocused = await page.screenshot({ clip: focused.clip, type: "png" });
  } catch {
    return null;
  }
  if (!unfocused.equals(focused.png)) return null;
  return {
    ruleId: "kbd-focus-visible",
    resultType: "violation",
    selector: stop.selector,
    html: stop.html,
    failureSummary:
      "Nothing changes on screen when this element receives keyboard focus (no outline, underline or colour change).",
    raw: { reason: "no-visual-change", clip: focused.clip },
  };
}

function trapFinding(stop: Stop, summary: string): KeyboardFinding {
  return {
    ruleId: "kbd-trap",
    resultType: "violation",
    selector: stop.selector,
    html: stop.html,
    failureSummary: summary,
    raw: {},
  };
}

/** Large backward jumps: focus moving more than a screen up the page between two Tab presses. */
function focusOrderFindings(stops: Stop[]): KeyboardFinding[] {
  const jumps: { from: Stop; to: Stop; distance: number }[] = [];
  const visible = stops.filter((s) => s.visible && s.docTop !== null && !s.isSkipLink);
  for (let i = 1; i < visible.length; i++) {
    const from = visible[i - 1];
    const to = visible[i];
    if (!from || !to || from.docTop === null || to.docTop === null) continue;
    const distance = from.docTop - to.docTop;
    if (distance > 600) jumps.push({ from, to, distance });
  }
  return jumps
    .sort((a, b) => b.distance - a.distance)
    .slice(0, 3)
    .map(({ from, to, distance }) => ({
      ruleId: "kbd-focus-order" as const,
      resultType: "needs_review" as const,
      selector: to.selector,
      html: to.html,
      failureSummary: `After ${describe(from)}, focus jumps ${Math.round(distance)} pixels back up the page to this element. Check that this order makes sense.`,
      raw: { from: from.selector, distance },
    }));
}

async function skipLinkFindings(page: Page, stops: Stop[]): Promise<KeyboardFinding[]> {
  const first = stops[0];
  if (!first || first.isSkipLink) return [];
  const firstInMain = stops.findIndex((s) => s.inMain);
  const hasMain = await page.evaluate(() => window.__wayfix?.hasMain() ?? false);
  // Without a main area, axe's "bypass" and "landmark-one-main" rules already report it.
  if (!hasMain || firstInMain < 5) return [];
  return [
    {
      ruleId: "kbd-skip-link",
      resultType: "needs_review",
      selector: first.selector,
      html: first.html,
      failureSummary: `Keyboard users press Tab ${firstInMain} times before reaching the main content, and the page has no skip link.`,
      raw: { stopsBeforeMain: firstInMain },
    },
  ];
}

async function clickOnlyFindings(page: Page): Promise<KeyboardFinding[]> {
  const candidates = await page.evaluate(() => window.__wayfix?.clickCandidates() ?? []);
  const findings: KeyboardFinding[] = [];
  for (const c of candidates) {
    if (c.kind === "unfocusable") {
      findings.push({
        ruleId: "kbd-click-only",
        resultType: c.evidence === "cursor" ? "needs_review" : "violation",
        selector: c.selector,
        html: c.html,
        failureSummary:
          c.evidence === "cursor"
            ? "The element looks clickable (pointer cursor) but cannot receive keyboard focus. If it does something when clicked, keyboard users cannot use it."
            : "The element responds to clicks but cannot receive keyboard focus, so keyboard users cannot use it.",
        raw: { evidence: c.evidence },
      });
    } else {
      findings.push({
        ruleId: "kbd-no-key-handler",
        resultType: "violation",
        selector: c.selector,
        html: c.html,
        failureSummary:
          "The element can be focused and handles clicks, but nothing handles the Enter or Space key.",
        raw: { evidence: c.evidence },
      });
    }
  }
  return findings;
}

function describe(stop: Stop): string {
  const text = stop.html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return text ? `"${text}"` : "the previous element";
}

function dedupe(findings: KeyboardFinding[]): KeyboardFinding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.ruleId}|${f.selector}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------------------------------------------------------------------------------------------
// In-page helpers, installed once per page with page.evaluate(installHelpers).

type ClickCandidate = {
  kind: "unfocusable" | "no-key-handler";
  evidence: "onclick" | "framework" | "cursor";
  selector: string;
  html: string;
};

declare global {
  interface Window {
    __wayfix?: {
      focusableCount(): number;
      resetFocus(): void;
      current(): Stop | null;
      rectOf(id: number): { x: number; y: number } | null;
      hasMain(): boolean;
      clickCandidates(): ClickCandidate[];
    };
  }
}

function installHelpers(): void {
  if (window.__wayfix) return;
  const ids = new WeakMap<Element, number>();
  const byId = new Map<number, Element>();
  let nextId = 1;
  const idOf = (el: Element) => {
    let id = ids.get(el);
    if (id === undefined) {
      id = nextId++;
      ids.set(el, id);
      byId.set(id, el);
    }
    return id;
  };

  const FOCUSABLE =
    'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]';
  const INTERACTIVE = `${FOCUSABLE}, label, option, video[controls], audio[controls]`;

  const cssEscape = (s: string) => CSS.escape(s);

  /** A selector that matches exactly this element in the top document. */
  const uniqueSelector = (el: Element): string => {
    if (el.id) {
      const sel = `#${cssEscape(el.id)}`;
      try {
        if (document.querySelectorAll(sel).length === 1) return sel;
      } catch {
        // fall through to the path
      }
    }
    const parts: string[] = [];
    for (
      let node: Element | null = el;
      node && node !== document.documentElement;
      node = node.parentElement
    ) {
      const parent: Element | null = node.parentElement;
      const tag = node.tagName.toLowerCase();
      if (!parent) {
        parts.unshift(tag);
        break;
      }
      const tagName = node.tagName;
      const same = Array.from(parent.children).filter((c) => c.tagName === tagName);
      parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
      if (node.id && document.querySelectorAll(`#${cssEscape(node.id)}`).length === 1) {
        parts[0] = `#${cssEscape(node.id)}`;
        break;
      }
    }
    return parts.join(" > ");
  };

  const outerHtml = (el: Element) => {
    const clone = el.cloneNode(true) as Element;
    const html = clone.outerHTML;
    return html.length > 400 ? `${html.slice(0, 400)}…` : html;
  };

  const isRendered = (el: Element) => {
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  };

  const inModal = (el: Element) => {
    if (el.closest('[aria-modal="true"]')) return true;
    const dialog = el.closest("dialog[open]");
    try {
      return !!dialog?.matches(":modal");
    } catch {
      return false;
    }
  };

  const isMain = (el: Element) => !!el.closest('main, [role="main"]');

  const fixedAncestor = (el: Element): Element | null => {
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const pos = getComputedStyle(n).position;
      if (pos === "fixed" || pos === "sticky") return n;
    }
    return null;
  };

  const label = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute("role");
    const name =
      el.getAttribute("aria-label") ||
      el.id ||
      (el.className && typeof el.className === "string" ? el.className.split(/\s+/)[0] : "");
    return `a ${role ?? tag}${name ? ` (${name})` : ""}`;
  };

  /** Covered when every sample point inside the element hits a fixed or sticky element. */
  const obscuredBy = (el: Element, r: DOMRect): string | null => {
    const candidates: [number, number][] = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 2, r.top + 2],
      [r.right - 2, r.top + 2],
      [r.left + 2, r.bottom - 2],
      [r.right - 2, r.bottom - 2],
    ];
    const points = candidates.filter(
      ([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
    );
    if (points.length === 0) return null;
    let cover: Element | null = null;
    for (const [x, y] of points) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return null;
      const fixed = fixedAncestor(hit);
      if (!fixed || fixed.contains(el)) return null;
      cover = fixed;
    }
    return cover ? label(cover) : null;
  };

  const signature = (el: Element) => {
    const classes =
      typeof el.className === "string" ? el.className.trim().split(/\s+/).sort().join(".") : "";
    return `${el.tagName}|${el.getAttribute("role") ?? ""}|${classes}`;
  };

  const frameworkHandlers = (el: Element): { click: boolean; key: boolean } => {
    const anyEl = el as unknown as Record<string, unknown>;
    let click = false;
    let key = false;
    for (const k of Object.keys(anyEl)) {
      if (k.startsWith("__reactProps$")) {
        const props = anyEl[k] as Record<string, unknown> | undefined;
        if (props) {
          click ||= typeof props.onClick === "function" || typeof props.onMouseDown === "function";
          key ||= ["onKeyDown", "onKeyUp", "onKeyPress"].some(
            (p) => typeof props[p] === "function",
          );
        }
      }
    }
    const vue = anyEl._vei as Record<string, unknown> | undefined;
    if (vue) {
      click ||= "onClick" in vue || "onMousedown" in vue;
      key ||= "onKeydown" in vue || "onKeyup" in vue;
    }
    return { click, key };
  };

  window.__wayfix = {
    focusableCount: () =>
      Array.from(document.querySelectorAll(FOCUSABLE)).filter(
        (el) => (el as HTMLElement).tabIndex >= 0 && isRendered(el),
      ).length,

    resetFocus: () => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.scrollTo(0, 0);
      // Move the sequential focus starting point to the top of the document.
      const marker = document.createElement("span");
      marker.tabIndex = -1;
      document.body.prepend(marker);
      marker.focus({ preventScroll: true });
      marker.remove();
    },

    current: () => {
      let el = document.activeElement;
      // Focus inside an iframe shows as the iframe; inside shadow DOM, descend to the element.
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      if (!el || el === document.body || el === document.documentElement) {
        return { id: 0, isBody: true } as Stop;
      }
      const r = el.getBoundingClientRect();
      const hasSize = r.width >= 1 && r.height >= 1;
      const style = getComputedStyle(el);
      const visible = hasSize && style.visibility !== "hidden" && Number(style.opacity) !== 0;
      const inViewport =
        hasSize && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      const href = el.getAttribute("href") ?? "";
      let isSkipLink = false;
      if (el.tagName === "A" && href.startsWith("#") && href.length > 1) {
        try {
          isSkipLink = !!document.getElementById(decodeURIComponent(href.slice(1)));
        } catch {
          isSkipLink = false;
        }
      }
      return {
        id: idOf(el),
        selector: uniqueSelector(el),
        html: outerHtml(el),
        rect: hasSize ? { x: r.left, y: r.top, width: r.width, height: r.height } : null,
        docTop: hasSize ? r.top + scrollY : null,
        visible,
        inViewport,
        obscuredBy: visible && inViewport ? obscuredBy(el, r) : null,
        inModal: inModal(el),
        inMain: isMain(el),
        isSkipLink,
        isBody: false,
        signature: signature(el),
      };
    },

    rectOf: (id) => {
      const el = byId.get(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top };
    },

    hasMain: () => !!document.querySelector('main, [role="main"]'),

    clickCandidates: () => {
      const out: ClickCandidate[] = [];
      const all = Array.from(document.body.querySelectorAll("*"));
      for (const el of all) {
        if (out.length >= 30) break;
        if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
        const interactive = el.matches(INTERACTIVE) || !!el.parentElement?.closest(INTERACTIVE);
        const native = el.matches(
          "a[href], button, input, select, textarea, summary, label, option, iframe, video, audio",
        );
        const { click, key } = frameworkHandlers(el);
        const onclickAttr = el.hasAttribute("onclick");

        if (el.matches("[tabindex]") && !native && (el as HTMLElement).tabIndex >= 0) {
          // Focusable custom control: needs a key handler as well as a click handler.
          const ownKeyAttr =
            el.hasAttribute("onkeydown") ||
            el.hasAttribute("onkeyup") ||
            el.hasAttribute("onkeypress");
          if ((click || onclickAttr) && !key && !ownKeyAttr && isRendered(el)) {
            out.push({
              kind: "no-key-handler",
              evidence: onclickAttr ? "onclick" : "framework",
              selector: uniqueSelector(el),
              html: outerHtml(el),
            });
          }
          continue;
        }
        if (interactive || !isRendered(el)) continue;
        if (el.querySelector(INTERACTIVE)) continue;

        let evidence: ClickCandidate["evidence"] | null = null;
        if (onclickAttr) evidence = "onclick";
        else if (click) evidence = "framework";
        else if (
          getComputedStyle(el).cursor === "pointer" &&
          (!el.parentElement || getComputedStyle(el.parentElement).cursor !== "pointer")
        ) {
          evidence = "cursor";
        }
        if (!evidence) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;
        out.push({
          kind: "unfocusable",
          evidence,
          selector: uniqueSelector(el),
          html: outerHtml(el),
        });
      }
      return out;
    },
  };
}
