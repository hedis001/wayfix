// Uses recorded responses, so CI is deterministic and free (plan section 15).
import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { explainRule, ExplanationUnavailableError, type RuleInfo } from "./explain-rule.ts";

const rule: RuleInfo = {
  ruleId: "button-name",
  help: "Buttons must have discernible text",
  description: "Ensure buttons have discernible text",
  criteria: [{ id: "4.1.2", name: "Name, Role, Value", level: "A" }],
};

const recorded = {
  headline: "Screen reader users cannot tell what this button does",
  whoIsAffected: ["Blind screen reader users", "Voice control users"],
  explanation: "The button has no text a screen reader can announce. People hear only 'button'.",
  howToFix: "Give the button visible text, or an aria-label when it only shows an icon.",
};

function fakeClient(response: object) {
  const calls: unknown[] = [];
  const client = {
    messages: {
      parse: async (params: unknown) => {
        calls.push(params);
        return response;
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

describe("explainRule", () => {
  it("returns the parsed explanation with usage", async () => {
    const { client, calls } = fakeClient({
      stop_reason: "end_turn",
      parsed_output: recorded,
      model: "claude-haiku-5-5",
      usage: { input_tokens: 420, output_tokens: 90 },
    });

    const result = await explainRule(client, rule, "fr", "claude-haiku-5-5");

    expect(result).toEqual({
      content: recorded,
      model: "claude-haiku-5-5",
      tokensIn: 420,
      tokensOut: 90,
    });
    const params = calls[0] as { model: string; messages: { content: string }[] };
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.messages[0]?.content).toContain("Output language: French.");
    expect(params.messages[0]?.content).toContain("4.1.2 Name, Role, Value (level A)");
  });

  it("treats refusals and unparsed output as unavailable", async () => {
    for (const response of [
      { stop_reason: "refusal", parsed_output: null },
      { stop_reason: "max_tokens", parsed_output: null },
    ]) {
      const { client } = fakeClient({ ...response, model: "m", usage: {} });
      await expect(explainRule(client, rule, "en")).rejects.toBeInstanceOf(
        ExplanationUnavailableError,
      );
    }
  });
});
