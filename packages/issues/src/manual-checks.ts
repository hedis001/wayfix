// WCAG criteria that automated checks cannot verify on their own (plan section 6, "manual review
// checklist"). The report lists them so readers know the scan is not the whole story.

export type ManualCheck = {
  /** WCAG success criteria the check covers. */
  criteria: string[];
  /** A question a person can answer by looking at the page. */
  question: string;
  /** How to check it, in plain words. */
  how: string;
};

export const MANUAL_CHECKS: readonly ManualCheck[] = [
  {
    criteria: ["2.1.1", "2.1.2", "2.4.7"],
    question: "Can everything be used with the keyboard alone?",
    how: "Put the mouse away and use Tab, Shift+Tab, Enter, Space and the arrow keys. Every menu, button and form should work, the focus should always be visible, and you should never get stuck.",
  },
  {
    criteria: ["2.4.3", "1.3.2"],
    question: "Does the reading and focus order make sense?",
    how: "Tab through the page and check the focus moves in a logical order that matches what you see.",
  },
  {
    criteria: ["1.1.1"],
    question: "Is the text describing each image accurate?",
    how: "The scan finds images with no description, but only a person can judge whether an existing description is correct and useful.",
  },
  {
    criteria: ["1.2.1", "1.2.2", "1.2.3", "1.2.5"],
    question: "Do videos have captions, and audio a transcript?",
    how: "Play each video and check captions are available and accurate; check audio-only content has a text version.",
  },
  {
    criteria: ["1.4.4", "1.4.10"],
    question: "Can the page be zoomed to 200% and 400% without losing content?",
    how: "Zoom the browser to 200%, then 400%. Nothing should be cut off or overlap, and you should not need to scroll sideways to read text.",
  },
  {
    criteria: ["1.4.12"],
    question: "Does the page still work with larger text spacing?",
    how: "Increase line, letter and word spacing (a browser bookmarklet helps). Text should not be cut off or overlap.",
  },
  {
    criteria: ["1.4.13"],
    question: "Can pop-ups that appear on hover or focus be dismissed and read?",
    how: "Hover over and focus elements with tooltips or menus. They should stay visible while you move to them and close with Escape.",
  },
  {
    criteria: ["3.3.1", "3.3.3"],
    question: "Are form errors explained clearly?",
    how: "Submit forms with mistakes. Each error should be described in text next to the field, with a suggestion to fix it.",
  },
  {
    criteria: ["2.2.1", "2.2.2"],
    question: "Can moving content and time limits be paused or extended?",
    how: "Check carousels, animations and session time-outs: they should be pausable, or give enough time.",
  },
  {
    criteria: ["3.2.3", "3.2.4", "3.2.6"],
    question: "Are navigation and help placed consistently across pages?",
    how: "Compare several pages: menus, search and help links should appear in the same place and have the same names.",
  },
  {
    criteria: ["3.3.8"],
    question: "Can people sign in without solving a puzzle or remembering a code?",
    how: "Check sign-in allows password managers and paste, and that any test such as a CAPTCHA has an accessible alternative.",
  },
];
