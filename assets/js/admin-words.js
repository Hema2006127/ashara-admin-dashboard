/**
 * Admin board — «الكلمات»: the team app's word recordings (Supabase table word_clips,
 * supabase/word_clips.sql), per phase: summary, each person, each word.
 * word_clips is publicly readable (no pictures in it), so plain REST reads are enough.
 */
(() => {
    const cfg = window.AsharaConfig;
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tz = { timeZone: 'Africa/Cairo' };
    const fmtDate = d => d ? new Date(d).toLocaleString('ar-EG-u-nu-latn', { ...tz, dateStyle: 'medium', timeStyle: 'short' }) : '—';
    const TEAM_TARGET = 3;                   // same as the public dashboard: people per word
    const GOOD = new Set(['ok', 'approved']);

    let site = null;                         // word-phase.json (the current phase)
    let latest = null;                       // newest team-app version (team-app.json)
    let phase = null, rows = null;
    let sortKey = 'clips', sortDir = -1;
    let person = null;                       // key of the person shown in the profile
    const fmtDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { ...tz, weekday: 'long', day: 'numeric', month: 'long' });
    const ver = v => String(v || '').split('.').map(Number);
    const older = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
    const verTag = v => !v ? '' : (latest && older(v, latest)
        ? `<span class="tag tag-warn" title="أحدث نسخة ${esc(latest)} — هتتحدّث لوحدها أول ما يفتح البرنامج">v${esc(v)} قديمة</span>`
        : `<span class="tag tag-new">v${esc(v)}</span>`);

    async function get(path) {
        const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/${path}`,
            { headers: { apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${cfg.SUPABASE_KEY}` } });
        if (!r.ok) throw new Error(r.status === 404 ? 'setup' : String(r.status));
        return r.json();
    }

    async function getAll(path) {
        const out = [], step = 1000;
        for (; ;) {
            const batch = await get(`${path}&limit=${step}&offset=${out.length}`);
            out.push(...batch);
            if (batch.length < step) return out;
        }
    }

    async function init() {
        if (!site) {
            try { site = await (await fetch('assets/data/word-phase.json', { cache: 'no-cache' })).json(); }
            catch { site = {}; }
        }
        try { latest = (await (await fetch('assets/data/team-app.json', { cache: 'no-cache' })).json()).version || null; }
        catch { latest = null; }
        let phases = new Set(site.phase != null ? [Number(site.phase)] : []);
        try { (await get('word_clips?select=phase&limit=5000')).forEach(r => r.phase != null && phases.add(Number(r.phase))); }
        catch { }
        phases = [...phases].sort((a, b) => b - a);
        const sel = $('aw-phase');
        sel.innerHTML = phases.map(p => `<option value="${p}">${p === Number(site.phase) && site.phase_name ? esc(site.phase_name) : `المرحلة ${p}`}</option>`).join('')
            || '<option value="">—</option>';
        if (phase == null || !phases.includes(phase)) phase = phases[0] ?? null;
        sel.value = phase ?? '';
    }

    // Words, parts and reps of the selected phase: from the site for the current phase,
    // otherwise rebuilt from the recordings themselves.
    function meta() {
        if (site && Number(site.phase) === phase && site.words) {
            const parts = (site.parts && site.parts.length) ? site.parts : [{ name: 'الكلمات', words: Object.keys(site.words) }];
            return { words: site.words, parts, reps: site.reps || 3, name: site.phase_name, start: site.phase_start };
        }
        const words = {};
        (rows || []).forEach(r => { words[r.sign_id] ||= { ar: r.word || r.sign_id, en: '' }; });
        const ids = Object.keys(words).sort();
        return { words, parts: [{ name: 'كل الكلمات', words: ids }], reps: (site && site.reps) || 3, name: `المرحلة ${phase}`, start: null };
    }

    async function load() {
        const peopleBox = $('aw-people'), wordsBox = $('aw-words');
        peopleBox.innerHTML = wordsBox.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i> جاري التحميل...</div>';
        try {
            await init();
            rows = phase == null ? [] : (await getAll(
                `word_clips?select=id,created_at,contributor,sign_id,word,phase,review_status,app_version&phase=eq.${phase}&order=created_at.asc`))
                .filter(r => !String(r.contributor || '').startsWith('__'));
        } catch (e) {
            const msg = e.message === 'setup'
                ? 'شغّل ملف <b>supabase/word_clips.sql</b> في Supabase عشان التبويب ده يشتغل.'
                : `خطأ: ${esc(e.message)}`;
            $('aw-summary').innerHTML = '';
            peopleBox.innerHTML = wordsBox.innerHTML = `<div class="empty">${msg}</div>`;
            return;
        }
        const m = meta();
        $('aw-title').textContent = m.name || 'مرحلة الكلمات';
        $('aw-sub').textContent = `${Object.keys(m.words).length} كلمة في ${m.parts.length} أجزاء · المطلوب من كل شخص ${m.reps} تسجيلات لكل كلمة` +
            (m.start ? ` · بدأت ${fmtDate(m.start)}` : '');
        const partSel = $('aw-part'), keep = partSel.value;
        partSel.innerHTML = '<option value="">كل الأجزاء</option>' +
            m.parts.map((p, k) => `<option value="${k}">${esc(p.name || `الجزء ${k + 1}`)}</option>`).join('');
        partSel.value = keep && Number(keep) < m.parts.length ? keep : '';
        render();
    }

    function stats() {
        const m = meta();
        const good = rows.filter(r => GOOD.has(r.review_status));
        const people = {}, words = {};
        for (const r of rows) {
            const key = String(r.contributor).trim().toLowerCase();
            const p = people[key] ||= { key, name: String(r.contributor).trim(), clips: 0, deleted: 0, rejected: 0, perWord: {}, first: null, last: null, version: null, days: {} };
            if (r.app_version) p.version = r.app_version;          // rows are oldest → newest: ends on the latest
            if (r.review_status === 'deleted') { p.deleted++; continue; }
            if (r.review_status === 'rejected') { p.rejected++; continue; }
            p.clips++;
            p.perWord[r.sign_id] = (p.perWord[r.sign_id] || 0) + 1;
            if (!p.first || r.created_at < p.first) p.first = r.created_at;
            if (!p.last || r.created_at > p.last) p.last = r.created_at;
            const day = new Date(r.created_at).toLocaleDateString('en-CA', tz);
            const dd = p.days[day] ||= { n: 0, from: r.created_at, to: r.created_at };
            dd.n++; dd.to = r.created_at;
            const w = words[r.sign_id] ||= { clips: 0, people: new Set() };
            w.clips++; w.people.add(key);
        }
        for (const p of Object.values(people)) {
            p.wordsDone = Object.keys(m.words).filter(id => (p.perWord[id] || 0) >= m.reps).length;
            p.partsDone = m.parts.filter(pt => (pt.words || []).length && pt.words.every(id => (p.perWord[id] || 0) >= m.reps)).length;
        }
        return { m, good, people: Object.values(people).filter(p => p.clips || p.deleted || p.rejected), words };
    }

    function render() {
        const { m, good, people, words } = stats();
        const ids = Object.keys(m.words);
        const active = people.filter(p => p.clips);
        const deleted = rows.filter(r => r.review_status === 'deleted').length;
        const doneTeam = ids.filter(id => (words[id]?.people.size || 0) >= TEAM_TARGET).length;
        const today = new Date().toLocaleDateString('en-CA', tz);
        const todayN = good.filter(r => new Date(r.created_at).toLocaleDateString('en-CA', tz) === today).length;
        $('aw-summary').innerHTML = `
            <div class="ps-card"><b>${active.length}</b><span>شخص سجّل</span></div>
            <div class="ps-card"><b>${good.length.toLocaleString('en')}</b><span>تسجيل (${todayN} النهارده)</span></div>
            <div class="ps-card"><b>${ids.filter(id => words[id]).length}<small> / ${ids.length}</small></b><span>كلمة اتسجلت مرة على الأقل</span></div>
            <div class="ps-card"><b>${doneTeam}<small> / ${ids.length}</small></b><span>كلمة سجّلها ${TEAM_TARGET} أشخاص أو أكتر</span></div>
            <div class="ps-card"><b>${active.filter(p => p.wordsDone === ids.length && ids.length).length}</b><span>شخص خلّص كل الكلمات</span></div>
            <div class="ps-card"><b>${deleted}</b><span>تسجيل مسحه صاحبه</span></div>`;
        renderPeople(people, m, ids.length);
        renderWords(words, m);
        renderProfile(people, m);
    }

    // ── One person's profile: every word, per part ─────────────────────────
    function renderProfile(people, m) {
        const sel = $('aw-person'), box = $('aw-profile');
        const list = [...people].sort((a, b) => b.clips - a.clips || a.name.localeCompare(b.name));
        if (!list.length) {
            sel.innerHTML = '';
            box.innerHTML = '<div class="empty">لسه محدش سجّل كلمات في المرحلة دي.</div>';
            return;
        }
        if (!person || !list.some(p => p.key === person)) person = list[0].key;
        sel.innerHTML = list.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${p.clips})</option>`).join('');
        sel.value = person;
        const p = list.find(x => x.key === person);
        const ids = Object.keys(m.words), n = ids.length;
        const pct = n ? Math.round(p.wordsDone / n * 100) : 0;
        const days = Object.entries(p.days).sort((a, b) => b[0].localeCompare(a[0]));
        const fmtT = d => new Date(d).toLocaleTimeString('ar-EG-u-nu-latn', { ...tz, hour: 'numeric', minute: '2-digit' });
        const parts = m.parts.map((pt, k) => {
            const ws = pt.words || [];
            const done = ws.filter(id => (p.perWord[id] || 0) >= m.reps).length;
            const cells = ws.map(id => {
                const c = p.perWord[id] || 0, w = m.words[id] || {};
                const cls = c >= m.reps ? 'full' : c ? 'part' : 'none';
                return `<span class="pl-cell aw-cell ${cls}" title="${esc(w.en || id)} · ${c}/${m.reps}">${esc(w.ar || id)}<small>${c ? `${c}/${m.reps}` : ''}</small></span>`;
            }).join('');
            return `<div class="aw-part">
                <div class="aw-part-head"><b>${esc(pt.name || `الجزء ${k + 1}`)}</b>
                    <span class="muted small">${done} / ${ws.length}${done === ws.length && ws.length ? ' ✓' : ''}</span></div>
                <div class="aw-cells">${cells}</div>
            </div>`;
        }).join('');
        box.innerHTML = `<article class="person">
            <header class="p-head">
                <div class="p-name">
                    <span class="p-avatar">${esc(p.name[0].toUpperCase())}</span>
                    <div>
                        <b>${esc(p.name)}</b> ${verTag(p.version)}
                        ${p.rejected ? `<span class="tag tag-bad">${p.rejected} اترفضت</span>` : ''}
                        ${p.deleted ? `<span class="tag">${p.deleted} مسحها</span>` : ''}
                        <div class="muted small">أول تسجيل ${esc(fmtDate(p.first))} · آخر تسجيل ${esc(fmtDate(p.last))}</div>
                    </div>
                </div>
                <div class="p-nums">
                    <div><b>${p.wordsDone}</b><span>كلمة خلصت</span></div>
                    <div><b>${n - p.wordsDone}</b><span>فاضل</span></div>
                    <div><b>${p.partsDone}<small> / ${m.parts.length}</small></b><span>جزء خلص</span></div>
                    <div><b>${p.clips}</b><span>تسجيل</span></div>
                </div>
            </header>
            <div class="p-bar"><i style="width:${pct}%"></i></div>
            <p class="muted small people-legend">
                <span class="pl-cell full">✓</span> خلّص الكلمة (${m.reps} تسجيلات)
                <span class="pl-cell part">1</span> بدأها ومكمّلش
                <span class="pl-cell none">&nbsp;</span> ما سجّلهاش
            </p>
            ${parts}
            <details class="p-days">
                <summary>سجّل إمتى — ${days.length} ${days.length === 1 ? 'يوم' : 'أيام'}</summary>
                <div class="pd-row pd-head"><span>اليوم</span><span>من</span><span>لحد</span><span>تسجيلات</span><span></span></div>
                ${days.map(([d, v]) => `<div class="pd-row"><span>${esc(fmtDay(d))}</span><span>${esc(fmtT(v.from))}</span><span>${esc(fmtT(v.to))}</span><span>${v.n}</span><span></span></div>`).join('')}
            </details>
        </article>`;
    }

    function renderPeople(people, m, nWords) {
        const box = $('aw-people');
        if (!people.length) {
            box.innerHTML = '<div class="empty">لسه محدش سجّل كلمات في المرحلة دي.</div>';
            return;
        }
        const val = { clips: p => p.clips, words: p => p.wordsDone, parts: p => p.partsDone, last: p => p.last || '', first: p => p.first || '', name: p => p.name.toLowerCase(), deleted: p => p.deleted, version: p => ver(p.version).map(x => String(x).padStart(4, '0')).join('.') };
        const sorted = [...people].sort((a, b) => {
            const x = val[sortKey](a), y = val[sortKey](b);
            return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
        });
        const th = (key, label) => `<th class="sortable${sortKey === key ? ' sorted' : ''}" data-sort="${key}">${label}${sortKey === key ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</th>`;
        box.innerHTML = `<table class="aw-table"><thead><tr>
                ${th('name', 'الاسم')}${th('clips', 'تسجيلات')}${th('words', 'كلمات خلصت')}${th('parts', 'أجزاء خلصت')}
                ${th('first', 'أول تسجيل')}${th('last', 'آخر تسجيل')}${th('deleted', 'مسحها')}${th('version', 'النسخة')}
            </tr></thead><tbody>${sorted.map(p => {
                const pct = nWords ? Math.round(p.wordsDone / nWords * 100) : 0;
                return `<tr>
                    <td><a href="#aw-profile-panel" class="aw-person-link" data-person="${esc(p.key)}"><b>${esc(p.name)}</b></a>${p.rejected ? ` <span class="tag tag-bad">${p.rejected} اترفضت</span>` : ''}</td>
                    <td class="num">${p.clips}</td>
                    <td class="num">${p.wordsDone} / ${nWords}<span class="aw-mini"><i style="width:${pct}%"></i></span></td>
                    <td class="num">${p.partsDone} / ${m.parts.length}</td>
                    <td class="num">${esc(fmtDate(p.first))}</td>
                    <td class="num">${esc(fmtDate(p.last))}</td>
                    <td class="num">${p.deleted || ''}</td>
                    <td class="num">${verTag(p.version) || '—'}</td>
                </tr>`;
            }).join('')}</tbody></table>`;
    }

    function renderWords(words, m) {
        const box = $('aw-words');
        const k = $('aw-part').value;
        const partOf = {};
        m.parts.forEach((p, i) => (p.words || []).forEach(id => { partOf[id] = i; }));
        let ids = Object.keys(m.words);
        if (k !== '') ids = ids.filter(id => partOf[id] === Number(k));
        if (!ids.length) { box.innerHTML = '<div class="empty">مفيش كلمات.</div>'; return; }
        const n = id => words[id]?.people.size || 0, c = id => words[id]?.clips || 0;
        ids.sort((a, b) => n(a) - n(b) || c(a) - c(b) || a.localeCompare(b));
        box.innerHTML = `<table class="aw-table"><thead><tr>
                <th>الجزء</th><th>الكلمة</th><th>رقم KArSL</th><th>تسجيلات</th><th>أشخاص (الهدف ${TEAM_TARGET})</th>
            </tr></thead><tbody>${ids.map(id => {
                const w = m.words[id] || {}, people = n(id);
                const pct = Math.min(100, Math.round(people / TEAM_TARGET * 100));
                const part = m.parts[partOf[id]];
                return `<tr>
                    <td class="muted small">${esc(part ? (part.name || `الجزء ${partOf[id] + 1}`) : '—')}</td>
                    <td class="aw-word">${esc(w.ar || id)}${w.en ? `<small>${esc(w.en)}</small>` : ''}</td>
                    <td class="num muted">${esc(id)}</td>
                    <td class="num${c(id) ? '' : ' zero'}">${c(id)}</td>
                    <td class="num">${people}<span class="aw-mini"><i style="width:${pct}%"></i></span></td>
                </tr>`;
            }).join('')}</tbody></table>`;
    }

    document.addEventListener('admin-tab', e => { if (e.detail === 'words') load(); });
    $('aw-phase').addEventListener('change', e => { phase = e.target.value === '' ? null : Number(e.target.value); load(); });
    $('aw-refresh').addEventListener('click', load);
    $('aw-part').addEventListener('change', () => { if (rows) renderWords(stats().words, meta()); });
    $('aw-person').addEventListener('change', e => {
        person = e.target.value;
        if (rows) { const { people, m } = stats(); renderProfile(people, m); }
    });
    $('aw-people').addEventListener('click', e => {
        const link = e.target.closest('[data-person]');
        if (link && rows) {
            e.preventDefault();
            person = link.dataset.person;
            const { people, m } = stats();
            renderProfile(people, m);
            $('aw-profile-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        const th = e.target.closest('th[data-sort]');
        if (!th || !rows) return;
        const key = th.dataset.sort;
        sortDir = key === sortKey ? -sortDir : (key === 'name' ? 1 : -1);
        sortKey = key;
        const { people, m } = stats();
        renderPeople(people, m, Object.keys(m.words).length);
    });
})();
