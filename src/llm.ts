// The optional AI layer. Two small jobs, both with a plain fallback:
//   1. warm()          lightly rewrites a reply so it sounds friendly, not robotic
//   2. parseWishlist() turns "um a cozy scarf, anything by Sally Rooney and good coffee pls" into a clean list
//
// The rules of the game NEVER depend on the AI. If there is no key, the call is slow,
// or the answer looks wrong, we just use the original text.
//
// Privacy: we never send who-has-whom to the AI. Messages that reveal a match are sent as-is.

import { config } from './config';

async function chat(system: string, user: string, maxTokens = 200): Promise<string | null> {
  if (!config.openaiApiKey) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openaiApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.openaiModel,
        temperature: 0.7,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return json?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Make a reply warmer. `mustKeep` lists words that have to survive the rewrite
 * (names, commands like YES or BOUGHT, dates, budgets). If any go missing we use the original.
 */
export async function warm(text: string, mustKeep: string[] = []): Promise<string> {
  const out = await chat(
    'You rewrite text messages for a cheerful Secret Santa text-message host. Keep it about the same length, ' +
      'casual and kind, at most one emoji. Keep every fact, name, number and every UPPERCASE command word exactly as written. Reply with the message only.',
    text,
  );
  if (!out || out.length > text.length * 2 + 120) return text;
  const words = [...mustKeep, ...(text.match(/\b[A-Z]{3,}\b/g) ?? [])];
  return words.every((w) => out.includes(w)) ? out : text;
}

/** Plain, no-AI wish list splitter. Splits on new lines, commas, semicolons and " and ". */
export function splitList(raw: string): string[] {
  return raw
    .split(/\n|,|;|\s+and\s+|\s*&\s*/i)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').replace(/^(honestly|maybe|um+|uh+|like|also|and|pls|please)\b[\s,]*/i, '').trim())
    .filter((s) => s.length > 1)
    .slice(0, 10);
}

export async function parseWishlist(raw: string): Promise<string[]> {
  const out = await chat(
    'Extract gift ideas from a casual text message. Reply ONLY with a JSON array of short strings (max 8 items). ' +
      'Keep brands, sizes and colours. Drop filler words. If there are no gift ideas, reply [].',
    raw,
    150,
  );
  if (out) {
    try {
      const parsed = JSON.parse(out.replace(/^```(json)?|```$/g, '').trim());
      if (Array.isArray(parsed) && parsed.length && parsed.every((x) => typeof x === 'string')) {
        return parsed.map((s: string) => s.trim()).filter(Boolean).slice(0, 8);
      }
    } catch {
      /* fall through to the plain splitter */
    }
  }
  return splitList(raw);
}
