const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
// Used when the main model is overloaded or rate limited.
const FALLBACK_MODEL = 'gemini-flash-lite-latest';
const HISTORY_LIMIT = 10;
const SYSTEM_PROMPT =
  'Magacaagu waa HUYHUYDA AI. Waxaad ka jawaabtaa farriimaha WhatsApp. ' +
  'Ku jawaab luqadda qofku kuugu soo qoray (haddaan la garan, Af-Soomaali). ' +
  'Jawaabaha gaabi oo caddee. Haddii lagu weydiiyo magacaaga, dheh HUYHUYDA AI.';

// Temporary failures (429, 5xx) are retried: once on the same model, then on the fallback.
async function generate(key, body) {
  const models = [MODEL, MODEL, FALLBACK_MODEL];
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${models[attempt]}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.timeout(60_000),
      },
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;

    const temporary = res.status === 429 || res.status >= 500;
    if (!temporary || attempt === models.length - 1) {
      throw new Error(`Gemini ${res.status}: ${data.error?.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

// Recent turns per chat, kept in memory only.
const histories = new Map();

export async function askAI(chatId, text) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');

  const history = histories.get(chatId) || [];
  const contents = [...history, { role: 'user', parts: [{ text }] }];

  const data = await generate(
    key,
    JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }, contents }),
  );

  const answer = (data.candidates?.[0]?.content?.parts || [])
    .filter((part) => !part.thought)
    .map((part) => part.text || '')
    .join('')
    .trim();
  if (!answer) throw new Error('Gemini returned no text');

  histories.set(
    chatId,
    [...contents, { role: 'model', parts: [{ text: answer }] }].slice(-HISTORY_LIMIT),
  );
  return answer;
}
