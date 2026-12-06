// Hand-written, plain-language texts for the most common axe rules. The full report's summary
// for non-experts uses them, so it reads well even when AI explanations are off or not yet
// generated. AI explanations (packages/ai), when present, take precedence in the report.
import type { Impact } from "./severity.ts";

export type AffectedGroup =
  | "Blind screen reader users"
  | "Low-vision users"
  | "Colour-blind users"
  | "Keyboard users"
  | "Voice control users"
  | "Users with motor impairments"
  | "Users with cognitive disabilities"
  | "Deaf and hard-of-hearing users";

export type PlainRuleText = {
  /** What a visitor experiences, in one short sentence without jargon. */
  headline: string;
  who: AffectedGroup[];
  /** Why it is a barrier, for an owner or manager. */
  why: string;
  /** General guidance for a developer; holds for any page. */
  fix: string;
};

const SR = "Blind screen reader users";
const LV = "Low-vision users";
const CB = "Colour-blind users";
const KB = "Keyboard users";
const VC = "Voice control users";
const MOTOR = "Users with motor impairments";
const COG = "Users with cognitive disabilities";

const RULES: Record<string, PlainRuleText> = {
  "image-alt": {
    headline: "Images have no text description",
    who: [SR],
    why: "Screen readers announce these images as a file name or skip them, so blind visitors miss the information or the purpose of the image.",
    fix: 'Give every meaningful <img> an alt attribute that says what the image shows or does. Use alt="" for purely decorative images.',
  },
  "input-image-alt": {
    headline: "Image buttons have no text description",
    who: [SR, VC],
    why: "A button made of an image gives no name to assistive technology, so people cannot tell what it does or say it to activate it.",
    fix: 'Add an alt attribute to <input type="image"> that describes the action, such as "Search".',
  },
  "svg-img-alt": {
    headline: "Graphics have no text description",
    who: [SR],
    why: "Screen readers cannot describe these graphics, so their information is lost.",
    fix: 'Give SVGs with role="img" an accessible name with a <title> element, aria-label or aria-labelledby.',
  },
  "role-img-alt": {
    headline: "Graphics have no text description",
    who: [SR],
    why: "Elements presented as images have no text alternative, so screen reader users miss their meaning.",
    fix: 'Give elements with role="img" an accessible name with aria-label or aria-labelledby.',
  },
  "button-name": {
    headline: "Buttons don't say what they do",
    who: [SR, VC],
    why: 'Screen readers announce only "button", so blind visitors must guess what it does. Voice control users cannot name it to press it.',
    fix: "Give every button visible text, or an aria-label when it only contains an icon.",
  },
  "link-name": {
    headline: "Links don't say where they go",
    who: [SR, VC],
    why: 'Screen readers announce only "link", often followed by a web address, so visitors cannot tell where it leads.',
    fix: "Put descriptive text inside every link. For image links, give the image alt text that names the destination.",
  },
  label: {
    headline: "Form fields have no label",
    who: [SR, VC, COG],
    why: "Without a label, people using a screen reader do not know what to type, and placeholder text alone disappears as soon as they start typing.",
    fix: "Connect a visible <label> to each field with for/id, or wrap the field in the label.",
  },
  "select-name": {
    headline: "Drop-down menus have no label",
    who: [SR, VC],
    why: "Screen reader users hear a list of options without knowing what they are choosing.",
    fix: "Connect a visible <label> to each <select> with for/id, or give it an aria-label.",
  },
  "color-contrast": {
    headline: "Text is hard to read against its background",
    who: [LV, CB],
    why: "Low-contrast text is hard or impossible to read for people with low vision, colour blindness, or anyone on a phone in sunlight.",
    fix: "Make text reach a contrast ratio of at least 4.5:1 with its background (3:1 for large text). Adjust the text or background colour.",
  },
  "link-in-text-block": {
    headline: "Links in text can only be spotted by their colour",
    who: [CB, LV],
    why: "People who cannot tell the colours apart cannot see where the links are.",
    fix: "Underline links inside paragraphs, or give them another visual cue besides colour.",
  },
  "html-has-lang": {
    headline: "The page doesn't declare its language",
    who: [SR],
    why: "Screen readers may read the text with the wrong accent and pronunciation, which makes it hard to understand.",
    fix: 'Add a lang attribute to the <html> element, such as lang="en" or lang="fr".',
  },
  "html-lang-valid": {
    headline: "The page declares a language that doesn't exist",
    who: [SR],
    why: "Screen readers cannot pick the right voice and pronunciation for the text.",
    fix: 'Use a valid language code in the lang attribute, such as "en", "fr", "it" or "de".',
  },
  "valid-lang": {
    headline: "Parts of the page declare an invalid language",
    who: [SR],
    why: "Screen readers cannot switch to the right pronunciation for those parts.",
    fix: "Use valid language codes in lang attributes on elements.",
  },
  "document-title": {
    headline: "The page has no title",
    who: [SR, COG],
    why: "The title is the first thing screen readers announce and what appears in browser tabs and bookmarks. Without it, visitors cannot tell pages apart.",
    fix: "Give every page a unique, descriptive <title>.",
  },
  region: {
    headline: "Parts of the page sit outside the main page areas",
    who: [SR],
    why: "Screen reader users jump between areas such as header, navigation and main content. Content outside those areas is easy to miss.",
    fix: "Place all content inside landmark elements: <header>, <nav>, <main>, <aside> and <footer>.",
  },
  "landmark-one-main": {
    headline: "The page has no main content area",
    who: [SR, KB],
    why: "Screen reader and keyboard users cannot jump straight to the main content and must go through everything before it.",
    fix: "Wrap the page's main content in one <main> element.",
  },
  "page-has-heading-one": {
    headline: "The page has no main heading",
    who: [SR, COG],
    why: "Screen reader users often start from the main heading to understand what a page is about.",
    fix: "Add one <h1> that describes the page's purpose.",
  },
  "heading-order": {
    headline: "Headings skip levels",
    who: [SR],
    why: "Screen reader users navigate by headings; skipped levels make the structure of the page confusing.",
    fix: "Use heading levels in order (h1, then h2, then h3) without skipping levels.",
  },
  "empty-heading": {
    headline: "Some headings are empty",
    who: [SR],
    why: "Screen readers announce a heading with no text, which is confusing when navigating by headings.",
    fix: "Remove empty heading elements or give them text.",
  },
  bypass: {
    headline: "There is no way to skip repeated content",
    who: [KB, SR],
    why: "Keyboard users must tab through the whole menu on every page before reaching the content.",
    fix: 'Add a "Skip to content" link at the top of the page, or use landmarks such as <main>.',
  },
  "target-size": {
    headline: "Some buttons and links are too small to tap",
    who: [MOTOR],
    why: "Small, crowded targets are hard to hit for people with tremors or limited dexterity, and for anyone on a phone.",
    fix: "Make interactive targets at least 24 by 24 CSS pixels, or leave enough space around them.",
  },
  "frame-title": {
    headline: "Embedded content has no title",
    who: [SR],
    why: "Screen reader users cannot tell what an embedded frame, such as a map or video, contains.",
    fix: "Give every <iframe> a title attribute that describes its content.",
  },
  "duplicate-id-aria": {
    headline: "Labels point to the wrong element",
    who: [SR],
    why: "Two elements share an id that labels or descriptions refer to, so assistive technology may announce the wrong text.",
    fix: "Make every id unique on the page.",
  },
  "aria-allowed-attr": {
    headline: "Some elements use accessibility attributes incorrectly",
    who: [SR],
    why: "Invalid ARIA attributes can make screen readers announce wrong or confusing information.",
    fix: "Remove ARIA attributes that are not allowed on the element's role.",
  },
  "aria-required-attr": {
    headline: "Some interactive widgets are missing required information",
    who: [SR],
    why: "Screen readers cannot announce the state of these widgets, such as whether something is checked or expanded.",
    fix: "Add the ARIA attributes the role requires, or use the native HTML element instead.",
  },
  "aria-valid-attr-value": {
    headline: "Some accessibility attributes have invalid values",
    who: [SR],
    why: "Assistive technology may ignore or misread these attributes.",
    fix: "Give ARIA attributes valid values, and make sure referenced ids exist.",
  },
  "aria-hidden-focus": {
    headline: "Hidden content can still be reached by keyboard",
    who: [KB, SR],
    why: "Keyboard users land on elements that screen readers say nothing about, which is disorienting.",
    fix: 'Remove focusable elements from aria-hidden containers, or make them unfocusable with tabindex="-1".',
  },
  "nested-interactive": {
    headline: "Controls are nested inside other controls",
    who: [SR, KB],
    why: "Screen readers may not announce the inner control, and keyboard users may not reach it.",
    fix: "Do not put buttons or links inside other buttons or links.",
  },
  "scrollable-region-focusable": {
    headline: "Scrolling areas can't be scrolled with a keyboard",
    who: [KB],
    why: "Keyboard users cannot reach or read the content inside these scrolling areas.",
    fix: 'Make scrollable areas focusable with tabindex="0" and give them an accessible name.',
  },
  list: {
    headline: "Lists are built incorrectly",
    who: [SR],
    why: "Screen readers cannot tell how many items a list has or move through it properly.",
    fix: "Put only <li> elements directly inside <ul> and <ol>.",
  },
  listitem: {
    headline: "List items sit outside a list",
    who: [SR],
    why: "Screen readers cannot announce them as part of a list.",
    fix: "Put every <li> inside a <ul> or <ol>.",
  },
  "meta-viewport": {
    headline: "Zooming is blocked on mobile",
    who: [LV],
    why: "People with low vision cannot enlarge the page on their phone to read it.",
    fix: "Remove user-scalable=no and maximum-scale values below 2 from the viewport meta tag.",
  },
  "autocomplete-valid": {
    headline: "Form fields don't let the browser fill them in",
    who: [COG, MOTOR],
    why: "Autofill saves typing for people who find it slow or hard to remember details.",
    fix: 'Use valid autocomplete values such as "email", "name" or "postal-code".',
  },
  tabindex: {
    headline: "The keyboard focus order is forced",
    who: [KB],
    why: "Positive tabindex values make the keyboard jump around the page in an unexpected order.",
    fix: 'Remove positive tabindex values; use the document order, and tabindex="0" only where needed.',
  },
  "td-headers-attr": {
    headline: "Table cells point to the wrong headers",
    who: [SR],
    why: "Screen reader users hear the wrong column or row headers for table data.",
    fix: "Make the headers attribute of each cell refer to header cells in the same table.",
  },
  "th-has-data-cells": {
    headline: "Table headers have no data",
    who: [SR],
    why: "Screen readers cannot relate these headers to any data, which makes the table confusing.",
    fix: "Make sure each table header describes at least one data cell, or remove it.",
  },
  "meta-refresh": {
    headline: "The page reloads or redirects by itself",
    who: [SR, COG, KB],
    why: "An automatic refresh interrupts people who read or navigate slowly and moves them away without warning.",
    fix: "Remove the timed meta refresh, or let the user control it.",
  },
  "kbd-focus-visible": {
    headline: "Keyboard users can't see where they are on the page",
    who: [KB, LV],
    why: "People who use a keyboard instead of a mouse rely on a visible outline to know which link or button is active. Without it, they are navigating blind.",
    fix: "Give every focusable element a clear :focus-visible style, such as a 2px outline with good contrast. Never remove the outline without a replacement.",
  },
  "kbd-focus-obscured": {
    headline: "Sticky bars hide the item keyboard users are on",
    who: [KB, LV],
    why: "When a cookie banner, sticky header or chat widget covers the active element, keyboard users cannot see what they are about to press.",
    fix: "Add scroll-padding to the page for sticky headers and footers, or make banners dismissible and keep them out of the way of focused content.",
  },
  "kbd-focus-order": {
    headline: "The keyboard moves through the page in a confusing order",
    who: [KB, SR, COG],
    why: "If pressing Tab jumps around the page instead of following what people see, they lose their place and may miss content.",
    fix: "Make the source order match the visual order, and avoid positive tabindex values or CSS that reorders interactive content.",
  },
  "kbd-trap": {
    headline: "Keyboard users get stuck and cannot leave part of the page",
    who: [KB, SR],
    why: "Someone who cannot use a mouse is trapped: they cannot reach the rest of the page, and often have to leave the site.",
    fix: "Make sure Tab and Shift+Tab can always move focus out of every component. Only modal dialogs should keep focus inside, and they must close with Escape.",
  },
  "kbd-click-only": {
    headline: "Some controls only work with a mouse",
    who: [KB, SR, VC, MOTOR],
    why: "Elements that react to clicks but cannot be reached with the keyboard are unusable for keyboard, switch and many screen reader users.",
    fix: 'Use a real <button> or <a href> for anything clickable. If a custom element is unavoidable, add tabindex="0", a role and keyboard handlers.',
  },
  "kbd-no-key-handler": {
    headline: "Custom buttons don't work with the Enter or Space key",
    who: [KB, SR],
    why: "Keyboard users can reach these controls, but pressing Enter or Space does nothing, so they cannot use them.",
    fix: "Replace the custom control with a native <button>, or handle Enter and Space in a keydown handler as a button would.",
  },
  "kbd-skip-link": {
    headline: "Keyboard users must go through the whole menu on every page",
    who: [KB],
    why: "Without a skip link, people who navigate with the keyboard press Tab many times on every page before reaching the content.",
    fix: 'Add a "Skip to main content" link as the first focusable element, visible when focused, pointing to the <main> element.',
  },
  "duplicate-id": {
    headline: "Some elements share the same id",
    who: [SR],
    why: "Duplicate ids can make labels and relationships point to the wrong element.",
    fix: "Make every id unique on the page.",
  },
};

/** What each impact level means for a visitor, for the non-technical summary. */
export const IMPACT_MEANING: Record<Impact, string> = {
  critical: "Blocks some people from using the page at all.",
  serious: "Makes important tasks very hard for some people.",
  moderate: "Causes frustration or slows some people down.",
  minor: "A small annoyance, worth fixing when convenient.",
};

/** Plain wording for the effort a fix takes, by fixability. */
export const EFFORT_MEANING = {
  auto: { label: "Quick fix", detail: "A small markup change a developer can make directly." },
  assisted: {
    label: "Needs a design decision",
    detail: "The fix touches layout, colour or structure and needs someone to choose how.",
  },
  manual: {
    label: "Needs a specialist",
    detail: "Requires reviewing how the feature works, often with testing by a person.",
  },
} as const;

export function plainRuleText(ruleId: string): PlainRuleText | undefined {
  return RULES[ruleId];
}
