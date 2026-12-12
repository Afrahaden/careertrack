import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { URL as project, KEY } from './config.js';
const $ = id => document.getElementById(id), esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const statuses = ['Saved', 'Applied', 'Under review', 'Shortlisted', 'Assessment', 'Interview', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Cancelled', 'Closed'];
const closed = ['Accepted', 'Rejected', 'Withdrawn', 'Cancelled', 'Closed'];
const fields = [['position', 'Position title', 'text'], ['organization', 'Organization', 'text'], ['location', 'Duty station', 'text'], ['reference', 'Vacancy reference', 'text'], ['url', 'Original vacancy URL', 'url'], ['status', 'Status', 'select'], ['applied', 'Date applied', 'date'], ['deadline', 'Deadline', 'date'], ['follow_up', 'Follow-up date', 'date'], ['interview', 'Interview date', 'date'], ['assessment', 'Assessment date', 'date'], ['notes', 'Notes', 'textarea']];
let db, user, rows = [], page = 'Dashboard', current = null, view = 'table', query = '', filter = '', archive = false;
const bucket = 'careertrack-documents';
let toastTimer;
function dismissToast() {
    clearTimeout(toastTimer);
    $('message').textContent = '';
    $('toast').hidden = true;
}
function msg(text, type = 'success') {
    clearTimeout(toastTimer);
    $('toast').dataset.type = type;
    $('message').setAttribute('role', type === 'error' ? 'alert' : 'status');
    $('toast').hidden = false;
    $('message').textContent = text;
    if (type !== 'progress') {
        toastTimer = setTimeout(dismissToast, type === 'success' ? 4000 : 10000);
    }
}
$('toastClose').addEventListener('click', dismissToast);
const check = r => {
    if (r.error)
        throw r.error; return r.data;
};
const run = fn => async (...args) => {
    try {
        await fn(...args);
    }
    catch (e) {
        msg(e.message || String(e), 'error');
    }
};
const bind = (id, fn) => $(id).onclick = run(fn);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const days = d => d ? Math.round((Date.parse(today()) - Date.parse(d)) / 86400000) : null;
const media = matchMedia('(prefers-color-scheme: dark)');
function theme(v) { $('theme').value = v; document.documentElement.dataset.theme = v === 'system' ? (media.matches ? 'dark' : 'light') : v; localStorage.setItem('ct-theme', v); }
theme(localStorage.getItem('ct-theme') || 'system');
media.addEventListener('change', () => theme($('theme').value));
$('theme').onchange = run(async () => {
    theme($('theme').value); if (user)
        check(await db.from('preferences').upsert({ user_id: user.id, theme: $('theme').value }));
});
function safeUrl(v) {
    try {
        const u = new globalThis.URL(v);
        return ['https:', 'http:'].includes(u.protocol) ? u.href : '';
    }
    catch {
        return '';
    }
}
function actions() { return rows.filter(r => !r.archived && !closed.includes(r.status)).flatMap(r => [['deadline', 'Submit application'], ['follow_up', 'Follow up'], ['interview', 'Interview'], ['assessment', 'Assessment']].filter(([k]) => r[k] && (k !== 'deadline' || r.status === 'Saved')).map(([k, t]) => ({ r, t, date: r[k], delta: -days(r[k]) }))).sort((a, b) => a.date.localeCompare(b.date)); }
function actionList(a) { return a.length ? a.map(x => `<div class="line panel"><div><strong>${esc(x.t)} · ${esc(x.r.position)}</strong><br><small>${esc(x.r.organization)} · ${esc(x.date)}</small></div><span class="${x.delta < 0 ? 'overdue' : ''}">${x.delta < 0 ? `${-x.delta} days overdue` : x.delta === 0 ? 'Today' : `In ${x.delta} days`}</span><button data-open="${x.r.id}">Open</button></div>`).join('') : '<p class="muted">No pending actions.</p>'; }
function render() {
    $('heading').textContent = page;
    document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    let h = '';
    if (page === 'Dashboard') {
        const active = rows.filter(r => !r.archived && !closed.includes(r.status) && r.status !== 'Saved');
        h = `<div class="stats">${[['Total applied', rows.filter(r => r.applied).length], ['Active', active.length], ['Shortlisted / interview', active.filter(r => ['Shortlisted', 'Assessment', 'Interview'].includes(r.status)).length], ['Offers', rows.filter(r => ['Offer', 'Accepted'].includes(r.status)).length]].map(([k, v]) => `<div class="panel stat"><small>${k}</small><strong>${v}</strong></div>`).join('')}</div><h2>Needs your attention</h2>${actionList(actions().filter(x => x.delta <= 7))}<h2>Recent applications</h2>${rows.filter(r => !r.archived).slice(0, 5).map(card).join('') || '<p>No applications yet.</p>'}`;
    }
    if (page === 'Upcoming')
        h = actionList(actions());
    if (page === 'Applications') {
        h = `<div class="toolbar"><input id="search" placeholder="Search positions or employers" value="${esc(query)}"><select id="filter"><option value="">All statuses</option>${statuses.map(s => `<option ${s === filter ? 'selected' : ''}>${s}</option>`).join('')}</select><label><span>Archived <input id="archive" type="checkbox" ${archive ? 'checked' : ''}></span></label><button id="view">${view === 'table' ? 'Card view' : 'Table view'}</button></div><div id="results"></div>`;
    }
    if (page === 'Settings')
        h = `<div class="panel"><h2>Account</h2><p>${esc(user.email)}</p><button id="logout">Sign out</button></div><div class="panel"><h2>Export your records</h2><button id="csv">CSV</button> <button id="excel">Excel</button> <button id="backup">Full backup ZIP</button><p class="muted">Backups include archived applications. Keep them private.</p></div>`;
    $('content').innerHTML = h;
    if (page === 'Applications') {
        const refresh = () => { let list = rows.filter(r => r.archived === archive && (!filter || r.status === filter) && `${r.position} ${r.organization} ${r.location || ''} ${r.reference || ''}`.toLowerCase().includes(query.toLowerCase())); $('results').innerHTML = !list.length ? '<p>No matching applications.</p>' : view === 'card' ? `<div class="cards">${list.map(card).join('')}</div>` : `<div class="panel tablewrap"><table><thead><tr><th>Position / employer</th><th>Status</th><th>Applied</th><th>Deadline</th><th>Days waiting</th><th></th></tr></thead><tbody>${list.map(r => `<tr><td>${esc(r.position)}<br><small>${esc(r.organization)}</small></td><td>${quickStatus(r)}</td><td>${esc(r.applied || '—')}</td><td>${esc(r.deadline || '—')}</td><td>${days(r.applied) ?? '—'}</td><td><button data-open="${r.id}">Open</button></td></tr>`).join('')}</tbody></table></div>`; };
        $('search').oninput = e => { query = e.target.value; refresh(); };
        $('filter').onchange = e => { filter = e.target.value; refresh(); };
        $('archive').onchange = e => { archive = e.target.checked; refresh(); };
        bind('view', () => { view = view === 'table' ? 'card' : 'table'; render(); });
        refresh();
    }
    if (page === 'Settings') {
        bind('logout', async () => check(await db.auth.signOut()));
        bind('csv', exportCSV);
        bind('excel', exportExcel);
        bind('backup', backup);
    }
}
function card(r) { return `<div class="panel"><div class="line"><strong>${esc(r.position)}</strong>${quickStatus(r)}</div><p>${esc(r.organization)} · ${esc(r.location || '')}</p><small>Applied: ${esc(r.applied || '—')} · Deadline: ${esc(r.deadline || '—')}</small><div class="line"><small>${r.applied ? `${days(r.applied)} days since application` : ''}</small><button data-open="${r.id}">Open</button></div></div>`; }
// Quick status changes use the existing database status-history trigger.
function quickStatus(r) {
    return `<select class="quick-status" data-status-id="${esc(r.id)}" aria-label="Status for ${esc(r.position)}">${statuses.map(s => `<option ${s === r.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
}
let pendingStatus = false;
document.addEventListener('change', async (e) => {
    const select = e.target.closest('select[data-status-id]');
    if (!select)
        return;
    const r = rows.find(x => x.id === select.dataset.statusId);
    if (!r || !user)
        return;
    const status = select.value;
    if (pendingStatus || status === r.status) {
        select.value = r.status;
        return;
    }
    const patch = { status };
    function askDate(label, initial, required) {
        const value = prompt(label + ' (YYYY-MM-DD)' + (required ? '' : ' — leave blank if unknown'), initial || '');
        if (value === null)
            return false;
        if (!value && !required)
            return true;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
            throw Error('Enter a valid date in YYYY-MM-DD format.');
        return value;
    }
    const owner = user.id;
    pendingStatus = true;
    select.disabled = true;
    try {
        if (!r.applied && !['Saved', 'Withdrawn', 'Cancelled', 'Closed'].includes(status)) {
            const date = askDate('Date applied', today(), true);
            if (date === false)
                return;
            patch.applied = date;
        }
        if (status === 'Interview' || status === 'Assessment') {
            const key = status.toLowerCase();
            const date = askDate(status + ' date', r[key], false);
            if (date === false)
                return;
            if (typeof date === 'string')
                patch[key] = date;
        }
        const saved = check(await db.from('applications').update(patch).eq('id', r.id).eq('user_id', owner).eq('status', r.status).select().single());
        if (user?.id !== owner)
            return;
        rows = rows.map(x => x.id === saved.id ? saved : x);
        rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        // Keep an existing local edit draft consistent with the quick update.
        try {
            const key = `ct-draft:${owner}:${r.id}`;
            const draft = JSON.parse(localStorage.getItem(key) || 'null');
            if (draft)
                localStorage.setItem(key, JSON.stringify({ ...draft, ...patch }));
        }
        catch {
            msg('Status saved, but the local edit draft could not be synchronized.', 'error');
            render();
            return;
        }
        render();
        msg('Status updated to ' + status);
    }
    catch (error) {
        msg('Status update failed: ' + (error.message || String(error)), 'error');
    }
    finally {
        pendingStatus = false;
        select.disabled = false;
        select.value = rows.find(x => x.id === r.id)?.status || r.status;
    }
});
async function allRows(table, configure = q => q) {
    const out = []; for (let offset = 0; ; offset += 500) {
        const batch = check(await configure(db.from(table).select('*')).order('id').range(offset, offset + 499));
        out.push(...batch);
        if (batch.length < 500)
            return out;
    }
}
async function load() { rows = await allRows('applications'); rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at)); render(); }
let editorDirty = false, draftFailed = false, saving = false;
const draftKey = () => `ct-draft:${user?.id}:${current?.id || 'new'}`;
function saveDraft() {
    if (!user || $('editor').hidden)
        return; editorDirty = true; try {
            localStorage.setItem(draftKey(), JSON.stringify(Object.fromEntries(new FormData($('edit')))));
            draftFailed = false;
            $('draftStatus').textContent = 'Draft saved on this device';
        }
    catch {
        draftFailed = true;
        $('draftStatus').textContent = 'Draft could not be saved. Keep this page open.';
    }
}
function clearDraft() {
    try {
        localStorage.removeItem(draftKey());
    }
    catch { } editorDirty = false; draftFailed = false;
}
function closeEditor() {
    if (editorDirty && draftFailed && !confirm('Draft could not be saved. Leave anyway?'))
        return false; $('editor').hidden = true; $('workspace').hidden = !user; current = null; editorDirty = false; draftFailed = false; return true;
}
$('edit').addEventListener('input', saveDraft);
$('edit').addEventListener('change', saveDraft);
window.addEventListener('beforeunload', e => {
    if (editorDirty && draftFailed) {
        e.preventDefault();
        e.returnValue = '';
    }
});
bind('discard', () => {
    if (confirm('Discard unsaved changes?')) {
        clearDraft();
        closeEditor();
    }
});
async function open(r) {
    current = r || null; $('fields').innerHTML = fields.map(([k, l, t]) => `<label>${l}${['position', 'organization'].includes(k) ? ' *' : ''}${t === 'select' ? `<select name="${k}">${statuses.map(s => `<option ${s === (r?.status || 'Saved') ? 'selected' : ''}>${s}</option>`).join('')}</select>` : t === 'textarea' ? `<textarea name="${k}">${esc(r?.[k])}</textarea>` : `<input name="${k}" type="${t}" value="${esc(r?.[k])}" ${['position', 'organization'].includes(k) ? 'required' : ''}>`}</label>`).join(''); $('details').innerHTML = ''; $('workspace').hidden = true; $('editor').hidden = false; $('editorTitle').textContent = r ? 'Application details' : 'New application'; editorDirty = false; draftFailed = false; $('draftStatus').textContent = 'Changes are saved as a local draft.'; try {
        const draft = JSON.parse(localStorage.getItem(draftKey()) || 'null');
        if (draft) {
            for (const [k] of fields)
                if (draft[k] != null)
                    $('edit').elements.namedItem(k).value = draft[k];
            editorDirty = true;
            $('draftStatus').textContent = 'Draft restored from this device';
        }
    }
        catch { } if (r)
        await details(r);
}
async function details(r) {
    const [docs, hist] = await Promise.all([allRows('documents', q => q.eq('application_id', r.id)), allRows('history', q => q.eq('application_id', r.id))]); hist.sort((a, b) => b.created_at.localeCompare(a.created_at)); if (current?.id !== r.id)
        return; const url = safeUrl(r.url); $('details').innerHTML = `<hr><p>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open original vacancy ↗</a>` : ''}</p><p class="muted">${r.applied ? `${days(r.applied)} days since applying. ` : ''}${r.deadline ? `${Math.abs(days(r.deadline))} days ${days(r.deadline) > 0 ? 'since deadline' : 'until deadline'}.` : ''}</p><h3>Documents</h3>${docs.map(d => `<div class="line panel"><div>${esc(d.name)}<br><small>${esc(d.category)} · ${Math.ceil(d.size / 1024)} KB</small></div><button data-download="${d.id}">Download</button><button data-remove="${d.id}">Delete</button></div>`).join('')}<label>Document category<select id="category">${['CV', 'Cover letter', 'Job description', 'Confirmation', 'Certificate', 'Reference', 'Assessment', 'Interview invitation', 'Offer letter', 'Other'].map(s => `<option>${s}</option>`).join('')}</select></label><input id="files" type="file" multiple accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.txt"><button id="upload">Upload (10 MB each)</button><h3>Recruitment history</h3>${hist.map(h => `<p>${esc(h.status)} · <small>${esc(new Date(h.created_at).toLocaleString())}</small></p>`).join('')}<button id="archiveOne">${r.archived ? 'Restore' : 'Archive'}</button> <button id="deleteOne">Delete application</button>`; bind('upload', async () => {
            for (const f of $('files').files) {
                if (f.size > 10485760)
                    throw Error(`${f.name} exceeds 10 MB`);
                const path = `${user.id}/${r.id}/${crypto.randomUUID()}`;
                check(await db.storage.from(bucket).upload(path, f, { contentType: f.type || 'application/octet-stream' }));
                const res = await db.from('documents').insert({ application_id: r.id, user_id: user.id, name: f.name, category: $('category').value, path, size: f.size });
                if (res.error) {
                    await db.storage.from(bucket).remove([path]);
                    throw res.error;
                }
            } await details(r); msg('Documents uploaded');
        }); $('details').querySelectorAll('[data-download]').forEach(b => b.onclick = run(async () => { const d = docs.find(x => x.id === b.dataset.download); download(check(await db.storage.from(bucket).download(d.path)), d.name); })); $('details').querySelectorAll('[data-remove]').forEach(b => b.onclick = run(async () => {
            if (!confirm('Delete this document?'))
                return; const d = docs.find(x => x.id === b.dataset.remove); check(await db.storage.from(bucket).remove([d.path])); check(await db.from('documents').delete().eq('id', d.id)); await details(r);
        })); bind('archiveOne', async () => { check(await db.from('applications').update({ archived: !r.archived }).eq('id', r.id)); clearDraft(); closeEditor(); await load(); }); bind('deleteOne', async () => {
            if (!confirm('Permanently delete this application and its files?'))
                return; if (docs.length)
                check(await db.storage.from(bucket).remove(docs.map(d => d.path))); check(await db.from('applications').delete().eq('id', r.id)); clearDraft(); closeEditor(); await load();
        });
}
$('edit').onsubmit = run(async (e) => {
    e.preventDefault(); if (saving)
        return; saving = true; try {
            let data = Object.fromEntries(new FormData(e.target));
            for (const [k] of fields)
                if (!data[k])
                    data[k] = null;
            if (data.url && !safeUrl(data.url))
                throw Error('Use an HTTP or HTTPS vacancy link.');
            if (!data.applied && !['Saved', 'Withdrawn', 'Cancelled', 'Closed'].includes(data.status))
                throw Error('Enter the date applied.');
            if (!current && rows.some(r => (data.url && r.url === data.url) || (r.position.toLowerCase() === data.position.toLowerCase() && r.organization.toLowerCase() === data.organization.toLowerCase())) && !confirm('Possible duplicate. Save anyway?'))
                return;
            const result = current ? await db.from('applications').update(data).eq('id', current.id).select().single() : await db.from('applications').insert({ ...data, user_id: user.id }).select().single();
            const saved = check(result);
            clearDraft();
            await load();
            await open(saved);
            msg('Application saved');
        }
    finally {
        saving = false;
    }
});
function download(blob, name) { const u = globalThis.URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => globalThis.URL.revokeObjectURL(u), 1000); }
const exportRows = () => rows.map(r => Object.fromEntries([...fields.map(([k, l]) => [l, r[k] ?? '']), ['Archived', r.archived], ['Last updated', r.updated_at]]));
function exportCSV() { const data = exportRows(), keys = Object.keys(data[0] || Object.fromEntries(fields.map(([k, l]) => [l, '']))); const cell = v => '"' + String(v ?? '').replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""') + '"'; download(new Blob(['\ufeff' + [keys.map(cell).join(','), ...data.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n')], { type: 'text/csv' }), 'careertrack.csv'); }
async function exportExcel() { const X = await import('https://esm.sh/xlsx@0.18.5'); const w = X.utils.book_new(); X.utils.book_append_sheet(w, X.utils.json_to_sheet(exportRows()), 'Applications'); X.writeFile(w, 'careertrack.xlsx'); }
async function backup() {
    msg('Preparing backup…', 'progress'); const { default: JSZip } = await import('https://esm.sh/jszip@3.10.1'); const z = new JSZip(), docs = await allRows('documents'), history = await allRows('history'); z.file('records.json', JSON.stringify({ applications: rows, documents: docs, history }, null, 2)); for (const d of docs) {
        const f = check(await db.storage.from(bucket).download(d.path));
        z.file(`documents/${d.application_id}/${d.id}-${d.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`, f);
    } download(await z.generateAsync({ type: 'blob' }), 'careertrack-backup.zip'); msg('Backup prepared');
}
document.addEventListener('click', run(async (e) => {
    const b = e.target.closest('button'); if (!b)
        return; if (b.dataset.page) {
            if (!$('editor').hidden && !closeEditor())
                return;
            page = b.dataset.page;
            render();
        } if (b.dataset.open)
        await open(rows.find(r => r.id === b.dataset.open)); if (b.dataset.close)
        closeEditor();
}));
bind('add', () => open(null));
async function session(s) {
    const next = s?.user; if (user && next?.id === user.id) {
        user = next;
        return;
    } user = next; rows = []; current = null; editorDirty = false; draftFailed = false; $('editor').hidden = true; $('auth').hidden = !!user; $('workspace').hidden = !user; $('nav').hidden = !user; if (user) {
        const pref = check(await db.from('preferences').select('theme').maybeSingle());
        if (pref)
            theme(pref.theme);
        await load();
        try {
            if (localStorage.getItem(`ct-draft:${user.id}:new`))
                await open(null);
        }
        catch { }
    }
    else
        $('content').innerHTML = '';
}
async function init() {
    if (project.startsWith('YOUR_') || KEY.startsWith('YOUR_')) {
        msg('Setup required: enter your Supabase URL and publishable key in config.js.', 'error');
        return;
    } db = createClient(project, KEY); const redirect = location.origin + location.pathname.replace(/index\.html$/, ''); const creds = () => Object.fromEntries(new FormData($('login'))); $('login').onsubmit = run(async (e) => { e.preventDefault(); check(await db.auth.signInWithPassword(creds())); msg('Signed in'); }); bind('signup', async () => {
        if (!$('login').reportValidity())
            return; check(await db.auth.signUp({ ...creds(), options: { emailRedirectTo: redirect } })); msg('Check your email to confirm your account.');
    }); bind('reset', async () => {
        const email = creds().email; if (!email)
            throw Error('Enter your email first.'); check(await db.auth.resetPasswordForEmail(email, { redirectTo: redirect })); msg('Check your email for a password reset link.');
    }); db.auth.onAuthStateChange((event, s) => {
        setTimeout(run(async () => {
            if (event === 'PASSWORD_RECOVERY') {
                const password = prompt('Enter a new password (at least 8 characters)');
                if (password)
                    check(await db.auth.updateUser({ password }));
            } await session(s);
        }), 0);
    });
}
run(init)();
