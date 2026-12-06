import { describe, expect, it } from "vitest";
import {
  EFFORT_MEANING,
  MANUAL_CHECKS,
  criteriaFromAxeTags,
  en301549Clauses,
  fingerprint,
  fixabilityOf,
  getCriterion,
  groupFindings,
  isKeyJourney,
  plainRuleText,
  severityScore,
  stableClasses,
  type ElementSignature,
  type FindingInput,
} from "./index.ts";

const button: ElementSignature = {
  tag: "button",
  classes: ["icon-btn", "css-1x2y3z"],
  role: null,
  attributes: { type: "button", "aria-haspopup": "menu", "data-id": "42" },
  landmarks: ["header"],
};

describe("criteriaFromAxeTags", () => {
  it("maps three- and four-digit tags and ignores level tags", () => {
    expect(
      criteriaFromAxeTags([
        "wcag2a",
        "wcag412",
        "wcag21aa",
        "wcag1410",
        "wcag111",
        "best-practice",
      ]),
    ).toEqual(["1.1.1", "1.4.10", "4.1.2"]);
  });

  it("maps WCAG 2.2 criteria", () => {
    expect(criteriaFromAxeTags(["wcag22aa", "wcag258"])).toEqual(["2.5.8"]);
    expect(getCriterion("2.5.8")?.name).toBe("Target Size (Minimum)");
  });
});

describe("standards mapping", () => {
  it("gives EN 301 549 clauses and Understanding links", () => {
    expect(en301549Clauses(["1.1.1", "4.1.2"])).toEqual(["9.1.1.1", "9.4.1.2"]);
    expect(getCriterion("1.4.3")?.understandingUrl).toBe(
      "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html",
    );
  });
});

describe("stableClasses", () => {
  it("drops generated class names and strips CSS-module hashes", () => {
    expect(
      stableClasses(["css-1x2y3z", "sc-bdVaJa", "jsx-123", "Header_btn__a1B2c", "btn", "button2"]),
    ).toEqual(["Header_btn", "btn", "button2"]);
  });
});

describe("fingerprint", () => {
  it("ignores generated classes, ids and instance attributes", () => {
    const other = {
      ...button,
      classes: ["icon-btn", "css-9q8w7e"],
      attributes: { ...button.attributes, "data-id": "43", id: "x" },
    };
    expect(fingerprint("button-name", other)).toBe(fingerprint("button-name", button));
  });

  it("separates rules, regions and element kinds", () => {
    const base = fingerprint("button-name", button);
    expect(fingerprint("link-name", button)).not.toBe(base);
    expect(fingerprint("button-name", { ...button, landmarks: ["footer"] })).not.toBe(base);
    expect(fingerprint("button-name", { ...button, tag: "a" })).not.toBe(base);
  });
});

describe("severity", () => {
  it("adds one for key journeys and one for shared components", () => {
    expect(severityScore({ impact: "critical", keyJourney: false, pagesAffected: 1 })).toBe(4);
    expect(severityScore({ impact: "critical", keyJourney: true, pagesAffected: 1 })).toBe(5);
    expect(severityScore({ impact: "minor", keyJourney: true, pagesAffected: 3 })).toBe(3);
  });

  it("detects key journeys from page path, landmarks and forms", () => {
    expect(
      isKeyJourney({ pageUrl: "https://shop.eu/checkout", landmarks: [], inForm: false }),
    ).toBe(true);
    expect(
      isKeyJourney({ pageUrl: "https://shop.eu/about", landmarks: ["nav"], inForm: false }),
    ).toBe(true);
    expect(isKeyJourney({ pageUrl: "https://shop.eu/about", landmarks: [], inForm: false })).toBe(
      false,
    );
  });
});

describe("fixabilityOf", () => {
  it("classifies known rules and defaults to manual", () => {
    expect(fixabilityOf("image-alt")).toBe("auto");
    expect(fixabilityOf("color-contrast")).toBe("assisted");
    expect(fixabilityOf("video-caption")).toBe("manual");
  });
});

describe("groupFindings", () => {
  const finding = (key: string, overrides: Partial<FindingInput> = {}): FindingInput => ({
    key,
    ruleId: "button-name",
    resultType: "violation",
    impact: "critical",
    tags: ["wcag2a", "wcag412"],
    help: "Buttons must have discernible text",
    pageUrl: "https://shop.eu/",
    element: { ...button, inForm: false },
    ...overrides,
  });

  it("groups repeated components into one issue and counts occurrences", () => {
    const issues = groupFindings([
      finding("a"),
      finding("b", { element: { ...button, classes: ["icon-btn", "css-other1"], inForm: false } }),
      finding("c", { ruleId: "image-alt", impact: "serious", help: "Images must have alt text" }),
    ]);
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({
      ruleId: "button-name",
      occurrences: 2,
      pagesAffected: 1,
      wcagCriteria: ["4.1.2"],
      en301549Clauses: ["9.4.1.2"],
      fixability: "auto",
      findingKeys: ["a", "b"],
    });
  });

  it("lists violations before needs-review items", () => {
    const issues = groupFindings([
      finding("a", { resultType: "needs_review", impact: "critical" }),
      finding("b", { ruleId: "image-alt", impact: "minor" }),
    ]);
    expect(issues.map((i) => i.resultType)).toEqual(["violation", "needs_review"]);
  });

  it("groups page-structure rules into one issue whatever the element", () => {
    const issues = groupFindings([
      finding("a", { ruleId: "region", impact: "moderate" }),
      finding("b", {
        ruleId: "region",
        impact: "moderate",
        element: {
          tag: "div",
          classes: ["banner"],
          role: null,
          attributes: {},
          landmarks: [],
          inForm: false,
        },
      }),
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ ruleId: "region", occurrences: 2 });
  });

  it("groups one component across pages and counts the pages", () => {
    const issues = groupFindings([
      finding("a"),
      finding("b", { pageUrl: "https://shop.eu/cart" }),
      finding("c", { pageUrl: "https://shop.eu/products/1" }),
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ occurrences: 3, pagesAffected: 3 });
  });

  it("keeps dark-mode findings apart from light-mode ones", () => {
    const issues = groupFindings([
      finding("a", { ruleId: "color-contrast", impact: "serious" }),
      finding("b", { ruleId: "color-contrast", impact: "serious", colorScheme: "dark" }),
    ]);
    expect(issues.map((i) => i.colorScheme).sort()).toEqual(["dark", "light"]);
  });

  it("maps keyboard checks like axe rules", () => {
    const [issue] = groupFindings([
      finding("a", { ruleId: "kbd-focus-obscured", tags: ["wcag22aa", "wcag2411", "keyboard"] }),
    ]);
    expect(issue).toMatchObject({ wcagCriteria: ["2.4.11"], fixability: "assisted" });
  });
});

describe("plain-language texts", () => {
  it("covers the most common rules in non-technical words", () => {
    for (const rule of [
      "image-alt",
      "button-name",
      "link-name",
      "label",
      "color-contrast",
      "kbd-focus-visible",
      "kbd-focus-obscured",
      "kbd-focus-order",
      "kbd-trap",
      "kbd-click-only",
      "kbd-no-key-handler",
      "kbd-skip-link",
    ]) {
      const text = plainRuleText(rule);
      expect(text?.headline).toBeTruthy();
      expect(text?.who.length).toBeGreaterThan(0);
      // The headline is for non-experts: no rule ids, HTML tags or WCAG numbers.
      expect(text?.headline).not.toMatch(/<|wcag|aria|\d\.\d/i);
    }
    expect(plainRuleText("no-such-rule")).toBeUndefined();
  });

  it("has an effort label for every fixability", () => {
    for (const rule of ["image-alt", "color-contrast", "video-caption"]) {
      expect(EFFORT_MEANING[fixabilityOf(rule)].label).toBeTruthy();
    }
  });

  it("only refers to real WCAG 2.2 criteria in the manual checklist", () => {
    for (const check of MANUAL_CHECKS) {
      for (const id of check.criteria) expect(getCriterion(id), id).toBeDefined();
    }
  });
});
