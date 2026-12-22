const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const INSTRUCTION =
  'You are HUYHUYDA-AI, a helpful assistant in a WhatsApp chat. ' +
  'Answer in the same language as the message (often Somali). Keep answers short and clear.';

export async function askAI(question) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCTION }] },
        contents: [{ role: 'user', parts: [{ text: question }] }],
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );

  const data = await res.json();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${data.error?.message}`);

  const answer = data.candidates?.[0]?.content?.parts
    ?.filter((part) => !part.thought)
    .map((part) => part.text || '')
    .join('')
    .trim();
  if (!answer) throw new Error('Gemini returned no answer');
  return answer;
}
