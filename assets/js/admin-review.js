/**
 * Admin board — round review + data quality per person (supabase/review_rounds.sql).
 * Uses the same admin session as admin.js (sessionStorage), checked server-side by every RPC.
 */
(() => {
    const cfg = window.AsharaConfig;
    const TOKEN_KEY = 'ashara_admin_session_v1';
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = d => new Date(d).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
    const info = l => (cfg.LETTER_INFO || []).find(x => x.char === l);
    let status = 'pending';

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

    const setupMsg = '<div class="empty">شغّل ملف <b>supabase/review_rounds.sql</b> في Supabase عشان المراجعة تشتغل.</div>';

    // ── Hand drawing from one 126-number sample (mirrored, like the person saw it) ──
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
        [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

    function drawHand(canvas, sample) {
        const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
        ctx.clearRect(0, 0, W, H);
        const hands = [sample.slice(0, 63), sample.slice(63, 126)].filter(h => h.some(v => v !== 0));
        if (!hands.length) return;
        const pts = hands.flatMap(h => Array.from({ length: 21 }, (_, i) => [1 - h[3 * i], h[3 * i + 1]]));
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        const s = 0.8 * Math.min(W / (maxX - minX || 1), H / (maxY - minY || 1));
        const ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2;
        const P = ([x, y]) => [ox + (x - minX) * s, oy + (y - minY) * s];
        const css = getComputedStyle(document.documentElement);
        hands.forEach(h => {
            const p = Array.from({ length: 21 }, (_, i) => P([1 - h[3 * i], h[3 * i + 1]]));
            ctx.strokeStyle = css.getPropertyValue('--emerald').trim(); ctx.lineWidth = 3; ctx.lineCap = 'round';
            BONES.forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(...p[a]); ctx.lineTo(...p[b]); ctx.stroke(); });
            ctx.fillStyle = css.getPropertyValue('--text-main').trim();
            p.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(x, y, [4, 8, 12, 16, 20].includes(i) ? 4 : 2.5, 0, 7); ctx.fill(); });
        });
    }

    // ── Review list ──────────────────────────────────────────────────────────
    async function loadReview() {
        const list = $('review-list');
        list.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i> جاري التحميل...</div>';
        let rows;
        try { rows = await rpc('admin_list_review', { p_token: token(), p_status: status, p_limit: 100 }); }
        catch (e) { list.innerHTML = e.message === 'setup' ? setupMsg : `<div class="empty">خطأ: ${esc(e.message)}</div>`; return; }
        if (status === 'pending') updateBadge(rows.length);
        if (!rows.length) { list.innerHTML = '<div class="empty">مفيش جولات هنا ✓</div>'; return; }
        list.innerHTML = rows.map((r, i) => {
            const want = info(r.letter), saw = info(r.check_top);
            return `<div class="rv-row" data-id="${esc(r.id)}">
                <div class="rv-head">
                    <div><b>${esc(r.contributor)}</b> سجّل «<b>${esc(r.letter)}</b>» · ${esc(fmt(r.created_at))} · ${r.sample_count} عينة</div>
                    <div class="rv-saw">الموديل شاف «${esc(r.check_top || '؟')}» ${r.check_match != null ? `— اتقرت «${esc(r.letter)}» في ${Math.round(r.check_match * 100)}٪ بس` : ''}</div>
                </div>
                <div class="rv-body">
                    <figure><canvas width="170" height="170" data-i="${i}"></canvas><figcaption>إيده (أول لقطة)</figcaption>
                        ${(r.preview || []).length > 1 ? `<div class="rv-frames">${r.preview.map((_, k) => `<button class="chip ${k ? '' : 'active'}" data-k="${k}">${k + 1}</button>`).join('')}</div>` : ''}</figure>
                    <figure class="ok">${want?.image ? `<img src="${esc(want.image)}" alt="">` : ''}<figcaption>الصح: «${esc(r.letter)}»<br><small>${esc(want?.hint || '')}</small></figcaption></figure>
                    <figure class="bad">${saw?.image ? `<img src="${esc(saw.image)}" alt="">` : ''}<figcaption>الموديل شافها: «${esc(r.check_top || '؟')}»<br><small>${esc(saw?.hint || '')}</small></figcaption></figure>
                </div>
                <div class="rv-actions">
                    ${r.review_status !== 'approved' ? '<button class="btn btn-emerald" data-act="approved"><i class="fa-solid fa-check"></i> قبول (تدخل التدريب)</button>' : ''}
                    ${r.review_status !== 'rejected' ? '<button class="btn btn-danger" data-act="rejected"><i class="fa-solid fa-xmark"></i> رفض</button>' : ''}
                    ${r.review_status !== 'pending' ? '<button class="btn btn-outline" data-act="pending">رجّعها للمراجعة</button>' : ''}
                </div>
            </div>`;
        }).join('');
        list.querySelectorAll('canvas').forEach(c => drawHand(c, (rows[+c.dataset.i].preview || [])[0] || []));
        list.querySelectorAll('.rv-frames').forEach((box, i) => box.addEventListener('click', e => {
            const b = e.target.closest('[data-k]'); if (!b) return;
            box.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
            const canvas = box.parentElement.querySelector('canvas');
            drawHand(canvas, rows[+canvas.dataset.i].preview[+b.dataset.k]);
        }));
    }

    async function decide(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const row = btn.closest('.rv-row');
        btn.disabled = true;
        try {
            await rpc('admin_set_review', { p_token: token(), p_id: row.dataset.id, p_status: btn.dataset.act });
            row.classList.add('done');
            setTimeout(loadReview, 250);
            refreshBadge();
        } catch (err) {
            btn.disabled = false;
            alert('خطأ: ' + err.message);
        }
    }

    function updateBadge(n) {
        const b = $('review-badge');
        b.hidden = !n;
        b.textContent = n;
    }

    async function refreshBadge() {
        if (!token()) return;
        try { updateBadge((await rpc('admin_list_review', { p_token: token(), p_status: 'pending', p_limit: 500 })).length); } catch { }
    }

    // ── Quality per person ───────────────────────────────────────────────────
    async function loadQuality() {
        const box = $('quality-list');
        box.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i> جاري التحميل...</div>';
        let rows;
        try { rows = await rpc('admin_quality_by_person', { p_token: token() }); }
        catch (e) { box.innerHTML = e.message === 'setup' ? setupMsg : `<div class="empty">خطأ: ${esc(e.message)}</div>`; return; }
        if (!rows.length) { box.innerHTML = '<div class="empty">مفيش داتا لسه.</div>'; return; }
        box.innerHTML = `<div class="q-row q-head"><span>الشخص</span><span>الجولات</span><span>اتفحصت</span><span>اختلاف</span><span>مستنية</span><span>اتقبلت</span><span>اترفضت</span><span>الحروف اللي اختلف فيها</span></div>` +
            rows.map(r => {
                const rate = r.checked ? r.mismatched / r.checked : 0;
                const cls = !r.checked ? '' : rate >= 0.3 ? 'bad' : rate >= 0.1 ? 'warn' : 'good';
                return `<div class="q-row ${cls}">
                    <span><b>${esc(r.contributor)}</b></span>
                    <span>${r.rounds}</span>
                    <span>${r.checked || '—'}</span>
                    <span class="q-rate">${r.checked ? `${r.mismatched} (${Math.round(rate * 100)}٪)` : '—'}</span>
                    <span>${r.pending || '—'}</span>
                    <span>${r.approved || '—'}</span>
                    <span>${r.rejected || '—'}</span>
                    <span class="q-letters">${esc(r.bad_letters || '')}</span>
                </div>`;
            }).join('') +
            '<p class="muted small" style="margin-top:10px">الجولات القديمة (قبل الفحص) بتظهر في «الجولات» بس. «اختلاف» عالي ممكن يكون غلط في الإشارة، أو حرف الموديل لسه ضعيف فيه.</p>';
    }

    // ── Tabs ─────────────────────────────────────────────────────────────────
    function showTab(name) {
        document.querySelectorAll('.admin-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
        document.querySelectorAll('.admin-tab-body').forEach(s => { s.hidden = s.id !== 'tab-' + name; });
        if (name === 'review') loadReview();
        if (name === 'quality') loadQuality();
        document.dispatchEvent(new CustomEvent('admin-tab', { detail: name }));
    }

    document.querySelectorAll('.admin-tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    document.querySelectorAll('.review-filter .chip').forEach(c => c.addEventListener('click', () => {
        status = c.dataset.status;
        document.querySelectorAll('.review-filter .chip').forEach(x => x.classList.toggle('active', x === c));
        loadReview();
    }));
    $('review-list').addEventListener('click', decide);
    refreshBadge();
    setInterval(refreshBadge, 60e3);
    new MutationObserver(() => { if (!$('admin-view').hidden) refreshBadge(); })
        .observe($('admin-view'), { attributes: true, attributeFilter: ['hidden'] });
})();
