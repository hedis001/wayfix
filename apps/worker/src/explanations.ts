// Fills the per-rule explanation cache. Best effort: an audit never fails because the model is
// unavailable; the report then shows axe's own rule text instead.
import {
  Anthropic,
  EXPLAIN_PROMPT_VERSION,
  explainRule,
  smallModel,
  type Locale,
} from "@wayfix/ai";
import { and, eq, inArray, ruleExplanations, type Db } from "@wayfix/db";
import { getCriterion } from "@wayfix/issues";

export type RuleToExplain = {
  ruleId: string;
  help: string;
  description: string;
  wcagCriteria: string[];
};

let client: Anthropic | null = null;
let warned = false;

function aiEnabled(): boolean {
  return (process.env.WAYFIX_AI ?? "on") !== "off";
}

export async function ensureExplanations(
  db: Db,
  rules: RuleToExplain[],
  locale: Locale,
): Promise<void> {
  if (!aiEnabled() || rules.length === 0) return;

  const ruleIds = [...new Set(rules.map((r) => r.ruleId))];
  const cached = await db
    .select({ ruleId: ruleExplanations.ruleId })
    .from(ruleExplanations)
    .where(
      and(
        inArray(ruleExplanations.ruleId, ruleIds),
        eq(ruleExplanations.locale, locale),
        eq(ruleExplanations.promptVersion, EXPLAIN_PROMPT_VERSION),
      ),
    );
  const have = new Set(cached.map((c) => c.ruleId));
  const missing = ruleIds
    .filter((id) => !have.has(id))
    .flatMap((id) => rules.filter((r) => r.ruleId === id).slice(0, 1));
  if (missing.length === 0) return;

  client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
  const api = client;
  const model = smallModel();

  // A few at a time; stop early if the first calls show the API is unavailable.
  let succeeded = 0;
  let failed = 0;
  for (let i = 0; i < missing.length; i += 4) {
    if (failed > 0 && succeeded === 0) break;
    const batch = missing.slice(i, i + 4);
    await Promise.all(
      batch.map(async (rule) => {
        try {
          const result = await explainRule(
            api,
            {
              ruleId: rule.ruleId,
              help: rule.help,
              description: rule.description,
              criteria: rule.wcagCriteria.map((id) => {
                const c = getCriterion(id);
                return { id, name: c?.name ?? "", level: c?.level ?? "" };
              }),
            },
            locale,
            model,
          );
          await db
            .insert(ruleExplanations)
            .values({
              ruleId: rule.ruleId,
              locale,
              promptVersion: EXPLAIN_PROMPT_VERSION,
              headline: result.content.headline,
              whoIsAffected: result.content.whoIsAffected,
              explanation: result.content.explanation,
              howToFix: result.content.howToFix,
              model: result.model,
              tokensIn: result.tokensIn,
              tokensOut: result.tokensOut,
            })
            .onConflictDoNothing();
          succeeded++;
        } catch (err) {
          failed++;
          if (!warned) {
            warned = true;
            console.warn(
              `[worker] plain-language explanations unavailable, using axe rule text (${(err as Error).message})`,
            );
          }
        }
      }),
    );
  }
}
