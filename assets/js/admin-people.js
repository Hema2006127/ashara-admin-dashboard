/**
 * Admin board — "الناس الجديدة": who recorded since the start of a phase, how many letters
 * each person finished / has left, and each day they recorded (supabase/people_progress.sql).
 */
(() => {
    const cfg = window.AsharaConfig;
    const TOKEN_KEY = 'ashara_admin_session_v1';
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tz = { timeZone: 'Africa/Cairo' };
    const fmtDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { ...tz, weekday: 'long', day: 'numeric', month: 'long' });
    const fmtTime = d => new Date(d).toLocaleTimeString('ar-EG-u-nu-latn', { ...tz, hour: 'numeric', minute: '2-digit' });
    const fmtDate = d => new Date(d).toLocaleString('ar-EG-u-nu-latn', { ...tz, dateStyle: 'medium', timeStyle: 'short' });
    const ago = d => {
        const m = (Date.now() - new Date(d)) / 60000;
        return m < 60 ? `من ${Math.max(1, Math.round(m))} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`;
    };
    const PER_ROUND = cfg.SAMPLES_PER_ROUND || 50;
    let prio = null, who = 'new', rows = null;

    const token = () => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } };

    async function rpc(fn, params) {
        const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
            method: 'POST',
            headers: { apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${cfg.SUPABASE_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
        });
        const t = await r.text();
        const data = t ? JSON.parse(t) : null;
        if (!r.ok) throw new Error(r.status === 404 ? 'setup' : (data && data.message) || r.status);
        return data;
    }

    async function loadPriority() {
        if (prio) return prio;
        try { prio = await (await fetch('assets/data/letter-priority.json', { cache: 'no-cache' })).json(); }
        catch { prio = {}; }
        const input = $('people-since');
        if (!input.value) input.value = (prio.phase_start ? new Date(prio.phase_start) : new Date(Date.now() - 7 * 864e5))
            .toLocaleDateString('en-CA', tz);                        // yyyy-mm-dd in Cairo time
        return prio;
    }

    // Same rule as the team app: needed letters 2 rounds, the rest 1 round
    const target = l => {
        const r = (prio && prio.rounds) || { default: 1, priority: 2 };
        return PER_ROUND * ((prio && prio.letters && prio.letters[l]) ? r.priority : r.default);
    };

    function sinceISO() {
        // Midnight Cairo of the chosen day (Cairo = UTC+2)
        return new Date($('people-since').value + 'T00:00:00+02:00').toISOString();
    }

    async function load() {
        const list = $('people-list');
        list.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i> جاري التحميل...</div>';
        await loadPriority();
        try { rows = await rpc('admin_people_progress', { p_token: token(), p_since: sinceISO() }); }
        catch (e) {
            $('people-summary').innerHTML = '';
            list.innerHTML = e.message === 'setup'
                ? '<div class="empty">شغّل ملف <b>supabase/people_progress.sql</b> في Supabase عشان التبويب ده يشتغل.</div>'
                : `<div class="empty">خطأ: ${esc(e.message)}</div>`;
            return;
        }
        render();
    }

    function progress(r) {
        const letters = r.letters || {};
        const done = cfg.LETTERS.filter(l => (letters[l] || 0) >= target(l));
        const started = cfg.LETTERS.filter(l => letters[l] && !done.includes(l));
        const missing = cfg.LETTERS.filter(l => !letters[l]);
        return { done, started, missing };
    }

    function render() {
        const all = rows || [];
        const shown = who === 'new' ? all.filter(r => r.is_new) : all;
        const newOnes = all.filter(r => r.is_new);
        const goal = (prio && (prio.goal_new_people_total || prio.goal_new_people)) || 0;
        const finished = newOnes.filter(r => progress(r).done.length === cfg.LETTERS.length).length;
        const today = new Date().toLocaleDateString('en-CA', tz);
        const activeToday = all.filter(r => r.days && r.days[today]).length;
        $('people-summary').innerHTML = `
            <div class="ps-card"><b>${newOnes.length}${goal ? `<small> / ${goal}</small>` : ''}</b><span>ناس جديدة</span></div>
            <div class="ps-card"><b>${finished}</b><span>جداد خلّصوا كل الحروف</span></div>
            <div class="ps-card"><b>${all.length - newOnes.length}</b><span>ناس قديمة سجّلت تاني</span></div>
            <div class="ps-card"><b>${activeToday}</b><span>سجّلوا النهارده</span></div>
            <div class="ps-card"><b>${all.reduce((a, r) => a + Number(r.samples || 0), 0).toLocaleString('en')}</b><span>عينة في الفترة دي</span></div>`;

        const list = $('people-list');
        if (!shown.length) {
            list.innerHTML = `<div class="empty">${who === 'new' ? 'مفيش ناس جديدة من اليوم ده لسه.' : 'محدش سجّل من اليوم ده.'}</div>`;
            return;
        }
        list.innerHTML = shown.map((r, i) => {
            const { done, started, missing } = progress(r);
            const total = cfg.LETTERS.length, pct = Math.round(done.length / total * 100);
            const prof = [r.age_range && `السن: ${r.age_range}`, r.gender, r.handedness && `بيكتب بـ${r.handedness === 'الاتنين' ? 'الإيدين' : 'الإيد ال' + r.handedness}`,
                r.first_time === true ? 'قال: أول مرة يسجّل' : r.first_time === false ? 'قال: سجّل قبل كده' : null].filter(Boolean);
            const days = Object.entries(r.days || {}).sort((a, b) => b[0].localeCompare(a[0]));
            const cells = cfg.LETTERS.map(l => {
                const n = (r.letters || {})[l] || 0, t = target(l);
                const cls = n >= t ? 'full' : n ? 'part' : 'none';
                const need = prio && prio.letters && prio.letters[l] ? ' need' : '';
                return `<span class="pl-cell ${cls}${need}" title="${esc(l)}: ${n}/${t} عينة">${esc(l)}<small>${n ? Math.round(n / PER_ROUND) : ''}</small></span>`;
            }).join('');
            return `<article class="person ${r.is_new ? 'is-new' : ''}">
                <header class="p-head">
                    <div class="p-name">
                        <span class="p-avatar">${esc((r.contributor || '?')[0].toUpperCase())}</span>
                        <div>
                            <b>${esc(r.contributor)}</b>
                            ${r.is_new ? '<span class="tag tag-new">جديد</span>' : `<span class="tag">قديم · أول جولة ${esc(fmtDate(r.first_ever))}</span>`}
                            ${r.pending ? `<span class="tag tag-warn">${r.pending} مستنية مراجعة</span>` : ''}
                            ${r.rejected ? `<span class="tag tag-bad">${r.rejected} اترفضت</span>` : ''}
                            <div class="muted small">${prof.length ? esc(prof.join(' · ')) : 'ما ملاش بياناته (السن/النوع/الإيد)'}</div>
                        </div>
                    </div>
                    <div class="p-nums">
                        <div><b>${done.length}</b><span>حرف خلص</span></div>
                        <div><b>${total - done.length}</b><span>فاضل</span></div>
                        <div><b>${r.rounds}</b><span>جولة</span></div>
                        <div><b>${Number(r.samples).toLocaleString('en')}</b><span>عينة</span></div>
                    </div>
                </header>
                <div class="p-bar"><i style="width:${pct}%"></i></div>
                <div class="p-meta muted small">
                    آخر تسجيل ${esc(ago(r.last_round))} (${esc(fmtDate(r.last_round))})
                    ${started.length ? ` · بدأ ومكمّلش: <b>${esc(started.join(' '))}</b>` : ''}
                    ${missing.length && missing.length < total ? ` · ما سجّلش: <b>${esc(missing.join(' '))}</b>` : ''}
                </div>
                <div class="pl-grid">${cells}</div>
                <details class="p-days">
                    <summary>تفاصيل الدخول — ${days.length} ${days.length === 1 ? 'يوم' : 'أيام'}</summary>
                    <div class="pd-row pd-head"><span>اليوم</span><span>من</span><span>لحد</span><span>جولات</span><span>الحروف</span></div>
                    ${days.map(([d, v]) => `<div class="pd-row"><span>${esc(fmtDay(d))}</span><span>${esc(fmtTime(v.from))}</span><span>${esc(fmtTime(v.to))}</span><span>${v.rounds}</span><span class="pd-letters">${esc(v.letters)}</span></div>`).join('')}
                    ${r.profile_at ? `<div class="muted small" style="margin-top:6px">آخر تحديث لبياناته في البرنامج: ${esc(fmtDate(r.profile_at))}</div>` : ''}
                </details>
            </article>`;
        }).join('');
    }

    document.addEventListener('admin-tab', e => { if (e.detail === 'people') load(); });
    $('people-since').addEventListener('change', load);
    document.querySelectorAll('.people-filter .chip').forEach(c => c.addEventListener('click', () => {
        who = c.dataset.who;
        document.querySelectorAll('.people-filter .chip').forEach(x => x.classList.toggle('active', x === c));
        render();
    }));
})();
