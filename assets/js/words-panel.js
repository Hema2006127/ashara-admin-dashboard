/**
 * Dashboard panel: the WORDS collection phase (team app «الكلمات» tab).
 * Phase from assets/data/word-phase.json (made by tools/make_word_phase.py in the models repo),
 * recordings from the Supabase table word_clips (supabase/word_clips.sql, publicly readable).
 */
(() => {
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const TEAM_TARGET = 3;          // a word is "done" for the team when this many different people recorded it
    const FEWEST = 12;              // how many of the least-recorded words to list

    async function fetchClips(phase) {
        const cfg = window.AsharaConfig;
        const rows = [], step = 1000;
        for (; ;) {
            const url = `${cfg.SUPABASE_URL}/rest/v1/word_clips?select=contributor,sign_id&phase=eq.${phase}` +
                `&review_status=in.(ok,approved)&order=created_at.asc&limit=${step}&offset=${rows.length}`;
            const r = await fetch(url, { headers: { apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${cfg.SUPABASE_KEY}` } });
            if (!r.ok) throw new Error(r.status === 404 ? 'setup' : String(r.status));
            const batch = await r.json();
            rows.push(...batch);
            if (batch.length < step) break;
        }
        return rows.filter(x => !String(x.contributor || '').startsWith('__'));
    }

    async function load() {
        let ph;
        try { ph = await (await fetch('assets/data/word-phase.json', { cache: 'no-cache' })).json(); }
        catch { return; }
        if (!ph || !ph.words) return;
        $('words-section').hidden = false;
        const words = ph.words, ids = Object.keys(words);
        const parts = (ph.parts && ph.parts.length) ? ph.parts : [{ name: 'الكلمات', words: ids }];
        const start = ph.phase_start ? new Date(ph.phase_start).toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'medium' }) : '';
        $('wp-title').textContent = ph.phase_name || `المرحلة ${ph.phase}`;
        $('wp-sub').textContent = `${ids.length} كلمة في ${parts.length} أجزاء · كل شخص بيسجّل كل كلمة ${ph.reps || 3} مرات` +
            (start ? ` · من ${start}` : '') + ` · الهدف ${TEAM_TARGET} أشخاص مختلفين لكل كلمة.`;
        $('wp-done-label').textContent = `كلمات سجّلها ${TEAM_TARGET} أشخاص أو أكتر`;

        let rows = [];
        try { rows = await fetchClips(ph.phase); }
        catch (e) {
            $('wp-parts').innerHTML = `<p class="muted">${e.message === 'setup'
                ? 'جدول الكلمات مش موجود — شغّل supabase/word_clips.sql في Supabase.' : 'تعذر تحميل تسجيلات الكلمات.'}</p>`;
            return;
        }
        const people = new Set(), byWord = {};
        for (const x of rows) {
            const name = String(x.contributor).trim().toLowerCase();
            people.add(name);
            const w = byWord[x.sign_id] ||= { clips: 0, people: new Set() };
            w.clips++; w.people.add(name);
        }
        const nPeople = id => byWord[id]?.people.size || 0;
        const done = id => nPeople(id) >= TEAM_TARGET;
        $('wp-people').textContent = people.size;
        $('wp-clips').textContent = rows.length.toLocaleString('en');
        $('wp-done').textContent = `${ids.filter(done).length} / ${ids.length}`;
        $('wp-covered').textContent = `${ids.filter(id => byWord[id]).length} / ${ids.length}`;

        $('wp-parts').innerHTML = parts.map((p, k) => {
            const ws = (p.words || []).filter(id => words[id]);
            const d = ws.filter(done).length;
            const pct = ws.length ? Math.round(d / ws.length * 100) : 0;
            const clips = ws.reduce((s, id) => s + (byWord[id]?.clips || 0), 0);
            return `<div class="wp-part${d === ws.length && ws.length ? ' full' : ''}">
                <div class="wp-part-head"><b>${esc(p.name || `الجزء ${k + 1}`)}</b><span>${d} / ${ws.length} كلمة · ${clips} تسجيل</span></div>
                <div class="progress-bar-container" style="height: 8px;"><div class="progress-bar-fill" style="width: ${pct}%"></div></div>
                <div class="wp-part-words">${ws.map(id => `<span class="${done(id) ? 'ok' : nPeople(id) ? 'some' : ''}" title="${nPeople(id)} شخص">${esc(words[id].ar)}</span>`).join('')}</div>
            </div>`;
        }).join('');

        const fewest = [...ids].sort((a, b) => nPeople(a) - nPeople(b) || (byWord[a]?.clips || 0) - (byWord[b]?.clips || 0)).slice(0, FEWEST);
        $('wp-fewest').innerHTML = rows.length
            ? fewest.map(id => `<div class="wp-few-row"><span>${esc(words[id].ar)}</span><small>${esc(words[id].en || '')}</small>
                <b>${nPeople(id)} / ${TEAM_TARGET} شخص</b></div>`).join('')
            : '<p class="muted">لسه محدش سجّل كلمات — أول ما التيم يبدأ من برنامج «جامع إشارة» (تبويب الكلمات) هتظهر هنا.</p>';
    }

    document.addEventListener('DOMContentLoaded', () => {
        load();
        const refresh = $('btn-refresh-data');
        if (refresh) refresh.addEventListener('click', load);
    });
})();
