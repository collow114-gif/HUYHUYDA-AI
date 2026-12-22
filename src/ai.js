const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
// Used when the main model is overloaded or rate limited.
const FALLBACK_MODEL = 'gemini-flash-lite-latest';
const HISTORY_LIMIT = 10;
const TEAM_PLAYERS = [
  'Suusaaye',
  'MBaroow',
  'Shiqey Sharkey',
  'Ataf',
  'Koronto',
  'Abshir Kooli',
  'Guuleed',
  'Cali',
  'Muxumed Xasn',
  'Zakrya Dqow',
  'Bele',
  'Feesalow',
  'Gaduudoow',
  'Samatar',
  'Xusen Malaay',
  'Daud Hormuud',
  'Guuma',
  'Cakahey',
  'Yarìisow',
  'Kakane',
  'Abti Cali',
  'Yamal',
];
const TEAM_INFO =
  'Garoonka rasmiga ah waa Gaxsha Stadium. Ciyaaraha joogtada ahi waa Isniinta ' +
  '18:20 iyo Talaadada 15:30, waqtiga Geeska Afrika (Africa/Mogadishu, UTC+3). ' +
  'Botku wuxuu xasuusin diraa 8 saacadood ka hor ciyaarahan. Kabtannadu waa ' +
  'Captain Baroow iyo Captain Suusaaye. Maamulka sare waa Sharkey, Koronto, ' +
  'Yariisow Duqow iyo Gatusa.';
const SYSTEM_PROMPT =
  'Magacaagu waa HUYHUYDA AI. Waxaad ka jawaabtaa farriimaha WhatsApp. ' +
  'Ku jawaab luqadda qofku kuugu soo qoray (haddaan la garan, Af-Soomaali). ' +
  'Jawaabaha gaabi oo caddee. Haddii lagu weydiiyo magacaaga, dheh HUYHUYDA AI. ' +
  'Xeerarka kooxda HUYHUYDA: (1) dagaal ama gacan-qaad waa $5, ka saarid degdeg ah ' +
  'ee kulanka iyo ganaax labanlaab haddii la celiyo; (2) muranka garsooraha waa $3 ' +
  'iyo ka saarid ku-meel-gaar ah 10 daqiiqo ama kulan; (3) maqnaansho ogeysiis la\'aan ' +
  'waa $3, isagoo labanlaabmi kara; (4) anshax-xumo guud waa $3, digniin rasmi ah ' +
  'ama ganaax dheeraad ah haddii la sii wado; (5) daahitaanka lacagta bisha/garoonka ' +
  'waa $2, lama saarayo safka rasmiga ah ilaa la bixiyo. ' +
  `Ciyaartoyda Teamka Huy Huyda waa: ${TEAM_PLAYERS.join(', ')}. ` +
  'Aqoonso magacyadan marka farriimaha lagu xuso. Haddii lagu weydiiyo liiska, ' +
  'u sheeg ciyaartoyda magacyadooda. Higgaad u dhow si taxaddar leh ula xiriiri ' +
  'magac liiska ku jira; haddii aadan hubin ciyaaryahanka loola jeedo, weydii xaqiijin.';
const FULL_SYSTEM_PROMPT = `${SYSTEM_PROMPT}\n${TEAM_INFO}`;

// Timeouts, network errors, 429 and 5xx are temporary: move on to the fallback model.
async function generate(key, body) {
  const models = [MODEL, FALLBACK_MODEL, FALLBACK_MODEL];
  for (let attempt = 0; ; attempt++) {
    const model = models[attempt];
    let error;
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body,
          signal: AbortSignal.timeout(20_000),
        },
      );
      const data = await res.json().catch((err) => {
        if (res.ok) throw err;
        return {};
      });
      if (res.ok) return data;

      error = new Error(`Gemini ${res.status}: ${data.error?.message}`);
      if (res.status !== 429 && res.status < 500) throw Object.assign(error, { permanent: true });
    } catch (err) {
      if (err.permanent) throw err;
      error = err;
    }
    console.warn(`${model} failed: ${error.message}`);
    if (attempt === models.length - 1) throw error;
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
    JSON.stringify({ systemInstruction: { parts: [{ text: FULL_SYSTEM_PROMPT }] }, contents }),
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
