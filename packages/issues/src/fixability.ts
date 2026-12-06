// Fixability decides what the fix engine attempts (plan section 7).
export type Fixability = "auto" | "assisted" | "manual";

const AUTO = new Set([
  // Text alternatives
  "image-alt",
  "input-image-alt",
  "role-img-alt",
  "svg-img-alt",
  "area-alt",
  "object-alt",
  // Names and labels
  "label",
  "select-name",
  "input-button-name",
  "button-name",
  "link-name",
  "frame-title",
  "document-title",
  "aria-command-name",
  "aria-input-field-name",
  "aria-toggle-field-name",
  "aria-meter-name",
  "aria-progressbar-name",
  "aria-tooltip-name",
  "aria-dialog-name",
  // Language
  "html-has-lang",
  "html-lang-valid",
  "valid-lang",
  "html-xml-lang-mismatch",
  // ARIA validity
  "aria-allowed-attr",
  "aria-required-attr",
  "aria-valid-attr",
  "aria-valid-attr-value",
  "aria-roles",
  "aria-allowed-role",
  "aria-hidden-body",
  "aria-hidden-focus",
  "aria-deprecated-role",
  "aria-prohibited-attr",
  // Ids, structure
  "duplicate-id",
  "duplicate-id-aria",
  "duplicate-id-active",
  "landmark-one-main",
  "empty-heading",
  "empty-table-header",
  "list",
  "listitem",
  "definition-list",
  "dlitem",
  "autocomplete-valid",
  "meta-viewport",
]);

const ASSISTED = new Set([
  "color-contrast",
  "color-contrast-enhanced",
  "link-in-text-block",
  "heading-order",
  "page-has-heading-one",
  "region",
  "target-size",
  "scrollable-region-focusable",
  "nested-interactive",
  "bypass",
  "skip-link",
  "tabindex",
  "meta-refresh",
  "landmark-banner-is-top-level",
  "landmark-complementary-is-top-level",
  "landmark-contentinfo-is-top-level",
  "landmark-main-is-top-level",
  "landmark-no-duplicate-banner",
  "landmark-no-duplicate-contentinfo",
  "landmark-no-duplicate-main",
  "landmark-unique",
  "th-has-data-cells",
  "td-headers-attr",
  // Keyboard checks
  "kbd-focus-visible",
  "kbd-focus-obscured",
  "kbd-click-only",
  "kbd-no-key-handler",
  "kbd-skip-link",
]);

export function fixabilityOf(ruleId: string): Fixability {
  if (AUTO.has(ruleId)) return "auto";
  if (ASSISTED.has(ruleId)) return "assisted";
  return "manual";
}
