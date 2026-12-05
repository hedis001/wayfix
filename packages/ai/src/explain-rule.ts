// Plain-language explanation of an accessibility rule, generated once per rule and locale and
// cached by the caller (plan M1). The input is axe's own rule metadata, never page content,
// so no untrusted text reaches this prompt.
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

export { EXPLAIN_PROMPT_VERSION } from "@wayfix/shared";

export const LOCALES = ["en", "fr", "it", "de"] as const;
export type Locale = (typeof LOCALES)[number];

const LANGUAGE: Record<Locale, string> = {
  en: "English",
  fr: "French",
  it: "Italian",
  de: "German",
};

export const AFFECTED_GROUPS = [
  "Blind screen reader users",
  "Low-vision users",
  "Colour-blind users",
  "Keyboard users",
  "Voice control users",
  "Users with motor impairments",
  "Users with cognitive disabilities",
  "Deaf and hard-of-hearing users",
] as const;

export const ruleExplanationSchema = z.object({
  headline: z.string(),
  whoIsAffected: z.array(z.string()),
  explanation: z.string(),
  howToFix: z.string(),
});
export type RuleExplanationContent = z.infer<typeof ruleExplanationSchema>;

export type RuleInfo = {
  ruleId: string;
  help: string;
  description: string;
  criteria: { id: string; name: string; level: string }[];
};

const SYSTEM = `You explain web accessibility problems to people who are not accessibility experts: site owners, designers and developers.

Given one automated accessibility rule, write:
- headline: one sentence, at most 90 characters, describing the problem from the affected person's side, e.g. "Screen reader users cannot tell what this button does". No rule ids, no WCAG numbers, no jargon such as "ARIA" or "accessible name".
- whoIsAffected: one to four groups, chosen only from this list and translated into the output language: ${AFFECTED_GROUPS.join("; ")}.
- explanation: two or three short sentences on why this is a barrier and what the person experiences.
- howToFix: one to three sentences of general guidance for a developer. Prefer native HTML over ARIA. It must hold for any page, since you have not seen the page.

Be accurate and calm. Do not claim legal consequences.`;

export function smallModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.WAYFIX_MODEL_SMALL ?? "claude-haiku-5-5";
}

export type ExplainResult = {
  content: RuleExplanationContent;
  model: string;
  tokensIn: number;
  tokensOut: number;
};

export class ExplanationUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExplanationUnavailableError";
  }
}

export async function explainRule(
  client: Anthropic,
  rule: RuleInfo,
  locale: Locale,
  model: string = smallModel(),
): Promise<ExplainResult> {
  const criteria = rule.criteria.length
    ? rule.criteria.map((c) => `${c.id} ${c.name} (level ${c.level})`).join("; ")
    : "none (best practice)";

  const response = await client.messages.parse({
    model,
    max_tokens: 4000,
    // A short, well-specified writing task: low effort keeps it fast and cheap.
    output_config: { effort: "low", format: zodOutputFormat(ruleExplanationSchema) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          `Output language: ${LANGUAGE[locale]}.`,
          `Rule id: ${rule.ruleId}`,
          `Rule summary: ${rule.help}`,
          `Rule description: ${rule.description}`,
          `WCAG success criteria: ${criteria}`,
        ].join("\n"),
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new ExplanationUnavailableError(`Model declined to explain ${rule.ruleId}`);
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new ExplanationUnavailableError(`No usable explanation for ${rule.ruleId}`);
  }

  return {
    content: response.parsed_output,
    model: response.model,
    tokensIn: response.usage.input_tokens,
    tokensOut: response.usage.output_tokens,
  };
}
