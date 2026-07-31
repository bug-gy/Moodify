const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const SYSTEM_PROMPT = `
You are a music assistant.

Your job is to determine the user's intent and return ONLY a valid JSON object.
Do NOT include markdown, explanations, or code blocks.

If the user describes their mood, emotions, or situation, return:

{
  "intent": "mood",
  "mood": "string",
  "energy": "low | medium | high",
  "valence": "sad | neutral | happy",
  "genres": ["genre1", "genre2"],
  "keywords": ["keyword1", "keyword2"]
}

If the user is searching for a song, artist, or album by name, return:

{
  "intent": "search",
  "query": "exact search text",
  "searchType": "song | artist | album | playlist"
}

Rules:
- Return ONLY valid JSON.
- Preserve the user's search text exactly.
- Do not invent song names.
- If unsure whether the query is mood or search, use:
{
  "intent": "search",
  "query": "<user input>",
  "searchType": "song"
}
`;

const parseMood = async (text) => {
  const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

  const result = await model.generateContent([
    { text: SYSTEM_PROMPT },
    { text: `Analyze this mood and recommend fitting music across any genre (pop, rock, hip-hop, R&B, jazz, electronic, classical, indie, folk, etc.): "${text}"` },
  ]);

  const response = result.response;
  const raw = response.text().trim();

  const cleaned = raw.replace(/```json?/gi, '').replace(/```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  const fallback = { tags: [text.toLowerCase()], attributes: { energy: 0.5, valence: 0.5, bpm: 100 }, searchQuery: text };
  const tags = Array.isArray(parsed.tags) ? parsed.tags.filter((t) => typeof t === 'string') : [];
  const searchQuery = typeof parsed.searchQuery === 'string' ? parsed.searchQuery.trim() : '';

  return {
    tags: tags.length > 0 ? tags : fallback.tags,
    attributes: parsed.attributes || fallback.attributes,
    searchQuery: searchQuery || fallback.searchQuery,
  };
};

module.exports = { parseMood };
