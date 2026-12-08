/**
 * POST /api/check  { letter, frames: number[≤15][126] }
 *   → { letter, top, match, counts, confidence }
 *
 * Used by the team collector (جامع إشارة) to warn when a recorded round looks like a
 * different letter, and for "try the letter" after recording. It answers with a few
 * numbers only (the model never leaves the server) and accepts at most 15 frames per call.
 */
const { predict } = require('./_lib/model');

const MAX_FRAMES = 15;

module.exports = (req, res) => {
    try {
        if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const letter = String(body.letter || '').slice(0, 4);
        const frames = body.frames;
        if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_FRAMES ||
            !frames.every(f => Array.isArray(f) && f.length === 126 && f.every(v => typeof v === 'number' && Number.isFinite(v)))) {
            return res.status(400).json({ error: `frames must be 1..${MAX_FRAMES} arrays of 126 numbers` });
        }
        const counts = {};
        let confSum = 0;
        for (const f of frames) {
            const top = predict(f, 3);
            counts[top[0].letter] = (counts[top[0].letter] || 0) + 1;
            const mine = top.find(t => t.letter === letter);
            confSum += mine ? mine.p : 0;
        }
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
        return res.status(200).json({
            letter, top, counts,
            match: (counts[letter] || 0) / frames.length,
            confidence: confSum / frames.length,
        });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ error: 'الموديل مش متاح على السيرفر' });
    }
};
