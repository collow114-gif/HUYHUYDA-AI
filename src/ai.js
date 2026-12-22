const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const HISTORY_LIMIT = 10;
const SYSTEM_PROMPT =
  'Magacaagu waa HUYHUYDA AI. Waxaad ka jawaabtaa farriimaha WhatsApp. ' +
  'Ku jawaab luqadda qofku kuugu soo qoray (haddaan la garan, Af-Soomaali). ' +
  'Jawaabaha gaabi oo caddee. Haddii lagu weydiiyo magacaaga, dheh HUYHUYDA AI.';

// Recent turns per chat, kept in memory only.
const histories = new Map();

export async function askAI(chatId, text) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');

  const history = histories.get(chatId) || [];
  const contents = [...history, { role: 'user', parts: [{ text }] }];

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  const data = await res.json();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${data.error?.message}`);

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
