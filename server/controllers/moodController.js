const { parseMood } = require('../services/aiService');
const { searchTracks } = require('../services/musicApi');
const MoodLog = require('../models/MoodLog');

const guiMoodMap = {
  chill: 'chill relaxing mix',
  happy: 'upbeat happy pop',
  sad: 'melancholic sad songs',
  focused: 'study focus instrumental',
  sleepy: 'calm sleepy ambient',
  energetic: 'energetic workout music',
  romantic: 'romantic love songs',
  nostalgic: 'nostalgic throwback hits',
  rainy: 'rainy day acoustic',
  cozy: 'cozy warm indie',
  anxious: 'calming peaceful music',
  angry: 'angry intense rock',
};

const aiCache = new Map();
const AI_CACHE_TTL = 10 * 60 * 1000;

const getParsedMood = async (prompt) => {
  const cached = aiCache.get(prompt);
  if (cached) return cached;
  const parsed = await parseMood(prompt);
  aiCache.set(prompt, parsed);
  setTimeout(() => aiCache.delete(prompt), AI_CACHE_TTL);
  return parsed;
};

const recommendByGui = async (req, res) => {
  try {
    const { mood } = req.params;
    const page = parseInt(req.query.page) || 0;
    const normalizedMood = mood.toLowerCase().trim();
    const searchQuery = guiMoodMap[normalizedMood] || `${normalizedMood} music`;

    const tracks = await searchTracks(searchQuery, 30);

    const pageSize = 15;
    const start = page * pageSize;
    const paginated = tracks.slice(start, start + pageSize);
    const hasMore = tracks.length > start + pageSize;

    const tracksWithStreams = paginated.map((t) => ({
      ...t,
      streamUrl: null,
    }));

    if (req.user) {
      await MoodLog.create({
        userId: req.user.id,
        inputType: 'gui_click',
        rawInput: normalizedMood,
        parsedTags: [normalizedMood],
      });
    }

    res.json({
      mood: normalizedMood,
      page,
      hasMore,
      count: tracksWithStreams.length,
      tracks: tracksWithStreams,
    });
  } catch (error) {
    console.error('Error in recommendByGui:', error.message);
    res.status(502).json({ error: 'Music API unavailable, try again later' });
  }
};

const recommendByText = async (req, res) => {
  try {
    const { prompt } = req.body;
    const page = parseInt(req.query.page) || 0;

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Prompt is required and must be a string' });
    }

    let parsed = null;
    try {
      parsed = await getParsedMood(prompt);
    } catch (aiError) {
      console.error('AI parsing failed, falling back to raw prompt query:', aiError.message);
    }

    const tagList = Array.isArray(parsed?.tags) ? parsed.tags.filter((t) => typeof t === 'string') : [];
    const searchQuery = typeof parsed?.searchQuery === 'string' ? parsed.searchQuery.trim() : '';
    const query = searchQuery || (tagList.length > 0 ? tagList.slice(0, 2).join(' ') : prompt);

    const tracks = await searchTracks(query, 30);

    const pageSize = 15;
    const start = page * pageSize;
    const paginated = tracks.slice(start, start + pageSize);
    const hasMore = tracks.length > start + pageSize;

    const tracksWithStreams = paginated.map((t) => ({
      ...t,
      streamUrl: null,
    }));

    if (req.user) {
      await MoodLog.create({
        userId: req.user.id,
        inputType: 'text_description',
        rawInput: prompt,
        parsedTags: tagList,
      });
    }

    res.json({
      parsed: parsed || { tags: tagList, searchQuery: query },
      page,
      hasMore,
      count: tracksWithStreams.length,
      tracks: tracksWithStreams,
    });
  } catch (error) {
    console.error('Error in recommendByText:', error.message);
    res.status(502).json({ error: 'Failed to get recommendations' });
  }
};

module.exports = { recommendByGui, recommendByText };
