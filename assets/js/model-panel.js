/**
 * Dashboard panel: letter-model accuracy (assets/data/model-info.json)
 * and the model-tester access log (Supabase table model_access_log).
 */
(() => {
    const $ = id => document.getElementById(id);
    const pct = v => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmtDate = d => new Date(d).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

    function device(ua) {
        ua = ua || '';
        const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows'
            : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '—';
        const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox'
            : /Safari\//.test(ua) ? 'Safari' : '';
        return br ? `${os} · ${br}` : os;
    }

    async function loadModelInfo() {
        try {
            const info = await (await fetch('assets/data/model-info.json', { cache: 'no-cache' })).json();
            $('model-test-acc').textContent = pct(info.test_accuracy);
            $('model-val-acc').textContent = pct(info.val_accuracy);
            $('model-classes').textContent = info.num_classes;
            $('model-trained').textContent = new Date(info.trained_at).toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'medium' });

            $('model-data').textContent = info.training_data || '—';
            $('model-letters').innerHTML = (info.labels || []).map(l => `<span>${esc(l)}</span>`).join('');

            // Real accuracy (people the model never saw) when the training app measured it
            if (info.unseen_people_accuracy != null) {
                $('model-test-acc').textContent = pct(info.unseen_people_accuracy);
                $('model-test-label').textContent = 'الدقة مع ناس جداد';
                if (info.samples) {
                    $('model-classes').textContent = Number(info.samples).toLocaleString('en');
                    $('model-classes-label').textContent = `عينة تدريب من ${info.people} شخص`;
                }
            } else {
                $('model-test-label').textContent = 'دقة الموديل (Test)';
            }
            // Accuracy on the people it was trained on, and the phase target (shown as a target, not a result)
            const goal = info.target || {};
            if (info.same_people_accuracy != null) {
                $('model-val-acc').textContent = pct(info.same_people_accuracy);
                $('model-val-label').textContent = 'الدقة على نفس الناس';
            }
            if (goal.new_people != null) $('model-test-label').textContent += ` · ${goal.label || 'الهدف'}: ${pct(goal.new_people)}`;
            if (goal.same_people != null && info.same_people_accuracy != null) $('model-val-label').textContent += ` · ${goal.label || 'الهدف'}: ${pct(goal.same_people)}`;
            renderLetterErrors(info);
        } catch (e) {
            console.warn('model-info.json not available', e);
        }
    }

    async function loadHistory() {
        let h;
        try { h = await (await fetch('assets/data/model-history.json', { cache: 'no-cache' })).json(); }
        catch { return; }
        $('history-card').hidden = false;
        $('history-methods').innerHTML = Object.entries(h.methods).map(([k, m]) =>
            `<div class="method m-${k}"><b>${esc(m.label)}</b><span>${esc(m.explain)}</span></div>`).join('');
        const day = d => new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'medium' });
        $('history-list').innerHTML = [...h.models].reverse().map(m => {
            const main = m.results[0];
            return `<div class="h-row${m.current ? ' current' : ''}">
                <div class="h-date">${day(m.date)}${m.current ? '<span class="h-badge">الحالي</span>' : ''}</div>
                <div class="h-main">
                    <div class="h-title">${esc(m.name)} <span class="h-meta">· ${esc(m.data)}${m.samples ? ` · ${Number(m.samples).toLocaleString('en')} عينة` : ''}${m.people ? ` · ${m.people} شخص` : ''} · ${m.classes} حرف</span></div>
                    <div class="h-results">${m.results.map(r =>
                        `<span class="h-res m-${r.method}" title="${esc(h.methods[r.method].explain)}">
                            <b>${(r.accuracy * 100).toFixed(1)}%</b> ${esc(r.note)} <i>${esc(h.methods[r.method].label)}</i></span>`).join('')}</div>
                    ${m.target ? `<div class="h-target">🎯 ${esc(m.target.label || 'الهدف')}: ناس جداد ${pct(m.target.new_people)} · نفس الناس ${pct(m.target.same_people)}</div>` : ''}
                    ${m.notes ? `<div class="h-notes">${esc(m.notes)}</div>` : ''}
                </div>
                <div class="h-big m-${main.method}"><b>${(main.accuracy * 100).toFixed(1)}%</b><span>${esc(h.methods[main.method].label)}</span></div>
            </div>`;
        }).join('');
    }

    function renderLetterErrors(info) {
        const rows = info.per_letter || [];
        if (!rows.length) return;
        $('letter-errors-card').hidden = false;
        $('letter-errors-sub').textContent = `على ${info.test_people || '؟'} أشخاص الموديل ما شافهمش قبل كده`;
        const level = err => err >= 0.35 ? 'bad' : err >= 0.2 ? 'warn' : err >= 0.1 ? 'mid' : 'good';
        $('letter-errors').innerHTML = [...rows].sort((a, b) => a.acc - b.acc).map(r => {
            const err = 1 - r.acc;
            return `<div class="le-cell le-${level(err)}" title="${esc(r.confused_with?.length ? 'بيتلخبط مع ' + r.confused_with.join('، ') : '')}">
                <span class="le-char">${esc(r.letter)}</span>
                <span class="le-err">${Math.round(err * 100)}%</span>
                <span class="le-bar"><span style="width:${Math.min(100, err * 100)}%"></span></span>
                <span class="le-conf">${r.confused_with?.length ? '↔ ' + r.confused_with.map(esc).join(' ') : '✓'}</span>
            </div>`;
        }).join('');
        $('top-confusions').innerHTML = (info.confusions || []).length
            ? '<b>أكتر لخبطة:</b> ' + info.confusions.slice(0, 6).map(c => `<span>${esc(c.true)} ← اتقرت ${esc(c.pred)}</span>`).join('')
            : '';
    }

    async function loadAccessLog() {
        const cfg = window.AsharaConfig;
        const body = $('access-log-body');
        try {
            const url = `${cfg.SUPABASE_URL}/rest/v1/model_access_log?select=tester_name,success,user_agent,created_at&order=created_at.desc&limit=200`;
            const r = await fetch(url, { headers: { apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${cfg.SUPABASE_KEY}` } });
            if (r.status === 404 || r.status === 400) throw new Error('setup');
            if (!r.ok) throw new Error(r.status);
            const rows = await r.json();
            renderSecurity(rows);
            body.innerHTML = rows.length ? rows.map(row => {
                const blocked = (row.user_agent || '').startsWith('[blocked]');
                const status = row.success
                    ? '<span class="status-tag ok"><i class="fa-solid fa-check"></i> دخول ناجح</span>'
                    : blocked
                        ? '<span class="status-tag blocked"><i class="fa-solid fa-ban"></i> مقفول مؤقتاً</span>'
                        : '<span class="status-tag fail"><i class="fa-solid fa-xmark"></i> محاولة فاشلة</span>';
                return `<tr><td>${esc(row.tester_name)}</td><td>${status}</td><td>${esc(device(row.user_agent))}</td><td>${fmtDate(row.created_at)}</td></tr>`;
            }).join('') : '<tr><td colspan="4" class="empty-cell">لسه محدش دخل يجرب الموديل.</td></tr>';
        } catch (e) {
            const msg = e.message === 'setup'
                ? 'جدول السجل مش موجود — شغّل ملف supabase/model_access.sql في Supabase.'
                : 'تعذر تحميل سجل الدخول.';
            body.innerHTML = `<tr><td colspan="4" class="empty-cell">${msg}</td></tr>`;
            $('security-summary').innerHTML = `<p class="muted">${msg}</p>`;
        }
    }

    function renderSecurity(rows) {
        const dayAgo = Date.now() - 24 * 3600e3;
        const recent = rows.filter(r => new Date(r.created_at).getTime() > dayAgo);
        const ok = recent.filter(r => r.success);
        const failed = recent.filter(r => !r.success);
        const people = new Set(ok.map(r => r.tester_name));
        const failedNames = [...new Set(failed.map(r => r.tester_name))];
        const alert = failed.length
            ? `<div class="security-alert"><i class="fa-solid fa-triangle-exclamation"></i> ${failed.length} محاولة فاشلة من: ${failedNames.map(esc).join('، ')}</div>`
            : '<div class="security-ok"><i class="fa-solid fa-circle-check"></i> مفيش محاولات دخول فاشلة</div>';
        $('security-summary').innerHTML =
            `<div class="security-stats">` +
            `<div><div class="sv">${ok.length}</div><div class="sl">دخول ناجح</div></div>` +
            `<div><div class="sv">${people.size}</div><div class="sl">شخص جرّب</div></div>` +
            `<div><div class="sv ${failed.length ? 'bad' : ''}">${failed.length}</div><div class="sl">محاولة فاشلة</div></div>` +
            `</div>${alert}` +
            `<p class="muted small">الدخول بالاسم + كود شخصي فقط. الموديل نفسه بيشتغل على السيرفر ومحدش بينزّله.</p>`;
    }

    // ── Phase 2: needed letters and how many NEW people recorded each ────────
    async function loadNeededLetters() {
        const cfg = window.AsharaConfig;
        let pr;
        try { pr = await (await fetch('assets/data/letter-priority.json', { cache: 'no-cache' })).json(); }
        catch { return; }
        const section = $('needed-section');
        section.hidden = false;
        $('phase-title').textContent = `${pr.phase_name} — الحروف المطلوبة`;
        $('phase-sub').textContent = `من ${pr.phase_start_label}: الهدف ${pr.goal_new_people} شخص جديد لكل حرف. الأرقام دي بتحسب بس اللي اتسجل من بداية المرحلة.`;

        let rows = [];
        try {
            const url = `${cfg.SUPABASE_URL}/rest/v1/letter_samples?select=contributor,letter,sample_count&created_at=gte.${encodeURIComponent(pr.phase_start)}&limit=10000`;
            const r = await fetch(url, { headers: { apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${cfg.SUPABASE_KEY}` } });
            if (r.ok) rows = (await r.json()).filter(x => !String(x.contributor || '').startsWith('__'));
        } catch { }

        const people = new Set(rows.map(x => x.contributor.trim()));
        const byLetter = {};
        for (const x of rows) {
            const b = byLetter[x.letter] ||= { people: new Set(), samples: 0 };
            b.people.add(x.contributor.trim());
            b.samples += Number(x.sample_count || 0);
        }
        $('phase-people').textContent = people.size;
        $('phase-samples').textContent = rows.reduce((s, x) => s + Number(x.sample_count || 0), 0).toLocaleString('en');

        const goal = pr.goal_new_people;
        const entries = Object.entries(pr.letters).sort((a, b) => b[1].error - a[1].error);
        $('phase-done').textContent = `${entries.filter(([l]) => (byLetter[l]?.people.size || 0) >= goal).length} / ${entries.length}`;
        $('needed-table').innerHTML = entries.map(([letter, p]) => {
            const lv = pr.levels[p.level] || { label: p.level, color: 'amber' };
            const n = byLetter[letter]?.people.size || 0;
            const pct = Math.min(100, Math.round(n / goal * 100));
            return `<div class="nt-row lvl-${lv.color}">
                <span class="nt-char">${esc(letter)}</span>
                <div class="nt-info">
                    <div><span class="nt-level">${esc(lv.label)}</span> الموديل بيغلط ${Math.round(p.error * 100)}%${p.confused_with?.length ? ` · بيتلخبط مع ${p.confused_with.map(esc).join('، ')}` : ''}</div>
                    ${p.note ? `<div class="nt-note">${esc(p.note)}</div>` : ''}
                </div>
                <div class="nt-progress">
                    <div class="nt-count"><b>${n}</b> / ${goal} شخص جديد</div>
                    <div class="progress-bar-container" style="height: 8px;"><div class="progress-bar-fill" style="width: ${pct}%"></div></div>
                </div>
            </div>`;
        }).join('');
    }

    document.addEventListener('DOMContentLoaded', () => {
        loadNeededLetters();
        loadModelInfo();
        loadHistory();
        loadAccessLog();
        const refresh = $('btn-refresh-data');
        if (refresh) refresh.addEventListener('click', loadAccessLog);
        setInterval(loadAccessLog, 60e3);
    });
})();
