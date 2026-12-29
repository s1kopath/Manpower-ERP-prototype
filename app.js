'use strict';
/* ============================================================
   1. State and storage
   ============================================================ */
const STORE = 'mpe-state', NOTES = 'mpe-notes', UI = 'mpe-ui';
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: memory only */ } };

let S = load(STORE);
// Untouched sample data from an earlier day is rebuilt so its dates stay current.
if (!S || S.version !== 1 || (!S.touched && S.seededOn !== today())) S = buildSeed();
let notes = load(NOTES) || {};
let ui = Object.assign({ tour: null, aboutClosed: {} }, load(UI) || {});
const drafts = {};                    // unsaved attendance, kept while moving between screens
let picked = new Set(), pickedFor = null;
const filters = { q: '', trade: '', status: '', invoice: '' };
let justAllocated = null;

const commit = () => { S.touched = true; save(STORE, S); };
const saveUi = () => save(UI, ui);

/* ============================================================
   2. Helpers and calculations
   ============================================================ */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (a, f) => r2(a.reduce((t, x) => t + f(x), 0));
const num = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = n => (n < 0 ? '-' : '') + 'AED ' + num(Math.abs(n));
const hrs = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const date = iso => iso ? iso.slice(8) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : '-';
const monthName = m => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
const thisMonth = () => today().slice(0, 7);
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && toISO(fromISO(s)) === s;

const find = (list, id) => S[list].find(x => x.id === id);
const worker = id => find('workers', id), project = id => find('projects', id), client = id => find('clients', id);
const nextId = (list, prefix, width = 2) => prefix + String(Math.max(0, ...S[list].map(x => +x.id.replace(/\D/g, ''))) + 1).padStart(width, '0');

const docsOf = w => [{ w, kind: 'Passport', field: 'passportExpiry', no: w.passportNo, expiry: w.passportExpiry }, { w, kind: 'Visa', field: 'visaExpiry', no: w.visaNo, expiry: w.visaExpiry }]
  .map(d => ({ ...d, days: daysBetween(today(), d.expiry) }));
const allDocs = () => S.workers.flatMap(docsOf).sort((a, b) => a.days - b.days);
const expiringDocs = () => allDocs().filter(d => d.days >= 0 && d.days <= 30);
const expiredDocs = () => allDocs().filter(d => d.days < 0);
const blockReason = w => { const d = docsOf(w).find(x => x.days < 0); return d ? `${d.kind} expired ${date(d.expiry)}` : ''; };

const byStatus = s => S.workers.filter(w => w.status === s);
const openRequests = () => S.requests.filter(r => r.status !== 'Fulfilled');
const remaining = r => Object.fromEntries(Object.entries(r.needs).map(([t, n]) => [t, n - r.allocated.filter(id => worker(id).trade === t).length]));
const needText = needs => Object.entries(needs).map(([t, n]) => plural(n, t.toLowerCase())).join(', ');

const sheetKey = (pid, d) => pid + '|' + d;
const sheetsOf = f => Object.values(S.sheets).filter(f);
const rosterOn = (pid, d) => S.workers.filter(w => w.history.some(h => h.projectId === pid && h.from <= d && (!h.to || h.to >= d)));
const lockOf = s => s && (s.invoiceId ? 'invoice ' + s.invoiceId : s.runId ? 'approved payroll ' + s.runId : '');

/* One rule for both sides: hours x rate + overtime hours x rate x multiplier.
   kind 'cost' uses the worker's cost rate; kind 'bill' uses the project's client rate for the trade.
   Locked sheets keep the multiplier that applied when they were approved or invoiced. */
function hourLines(sheets, kind) {
  const by = {};
  sheets.forEach(s => {
    const mult = (kind === 'cost' ? s.costMult : s.billMult) ?? S.settings.overtime;
    Object.entries(s.entries).forEach(([wid, e]) => {
      const w = worker(wid), key = wid + s.projectId;
      const l = by[key] || (by[key] = { workerId: wid, projectId: s.projectId, trade: w.trade, n: 0, ot: 0, otw: 0, absent: 0, days: 0, mult,
        rate: kind === 'cost' ? w.cost : project(s.projectId).rates[w.trade] });
      l.n += e.n; l.ot += e.ot; l.otw += e.ot * mult;
      e.absent ? l.absent++ : l.days++;
    });
  });
  return Object.values(by).map(l => ({ ...l, normalAmt: r2(l.n * l.rate), otAmt: r2(l.otw * l.rate), amount: r2((l.n + l.otw) * l.rate) }))
    .sort((a, b) => a.projectId.localeCompare(b.projectId) || a.workerId.localeCompare(b.workerId));
}
const groupBy = (a, f) => a.reduce((m, x) => ((m[f(x)] ||= []).push(x), m), {});
function margin(pid) {
  const sheets = sheetsOf(s => s.projectId === pid);
  // Grouped exactly as payroll runs and invoices are, so all screens agree to the fils.
  const total = (kind, key) => sum(Object.values(groupBy(sheets, s => (s[key] || 'open') + s.date.slice(0, 7))), g => sum(hourLines(g, kind), l => l.amount));
  const bill = total('bill', 'invoiceId'), cost = total('cost', 'runId');
  return { bill, cost, profit: r2(bill - cost), pct: bill ? (bill - cost) / bill * 100 : 0, sheets: sheets.length };
}
const uninvoiced = (pid, m) => sheetsOf(s => s.projectId === pid && s.date.startsWith(m) && !s.invoiceId);
const paidOn = i => sum(i.payments, p => p.amount);
const balance = i => r2(i.total - paidOn(i));
const invStatus = i => balance(i) <= 0 ? 'Paid' : i.due < today() ? 'Overdue' : paidOn(i) ? 'Part paid' : 'Unpaid';
const quoteTotal = q => sum(q.lines, l => l.qty * l.rate * q.hours);
const quoteClient = q => q.clientId ? client(q.clientId).name : find('leads', q.leadId).company;

/* ============================================================
   3. Shared pieces of HTML
   ============================================================ */
const TONE = { Free: 'ok', Active: 'ok', Fulfilled: 'ok', Approved: 'ok', Paid: 'ok', Won: 'ok', Received: 'ok', Resolved: 'ok', Valid: 'ok', Invoiced: 'ok',
  Deployed: 'info', Issued: 'info', Mobilising: 'info', 'Part filled': 'warn', Open: 'warn', 'Awaiting approval': 'warn', 'Part paid': 'warn', 'Expires soon': 'warn', 'On leave': 'warn', Unpaid: 'warn',
  Overdue: 'bad', Expired: 'bad', Absent: 'bad', Lost: 'bad' };
const badge = t => `<span class="badge ${TONE[t] || 'plain'}">${esc(t)}</span>`;
const docBadge = d => badge(d.days < 0 ? 'Expired' : d.days <= 30 ? 'Expires soon' : 'Valid');
const link = (to, text) => `<a href="#/${to}">${esc(text)}</a>`;
const wLink = id => link('hr/' + id, worker(id).name);
const pLink = id => link('operations/project/' + id, project(id).name);
const btn = (action, text, data = {}, cls = '') => `<button type="button" class="btn ${cls}" data-action="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${esc(text)}</button>`;
const go = (to, text, cls = '') => `<a class="btn ${cls}" href="#/${to}">${esc(text)}</a>`;
const planned = text => btn('planned', text, { feature: text }, 'quiet');
/* heads starting with # are right-aligned number columns */
const table = (heads, rows, { empty = 'Nothing to show here yet.', foot = '', id = '' } = {}) => rows.length ? `<div class="tbl" ${id ? `id="${id}"` : ''} tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table><thead><tr>${heads.map(h => `<th scope="col" class="${h[0] === '#' ? 'r' : ''}">${esc(h.replace(/^#/, ''))}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(r => { const cells = Array.isArray(r) ? r : r.cells; return `<tr class="${r.cls || ''}" ${r.attr || ''}>${cells.map((c, i) => `<td class="${heads[i][0] === '#' ? 'r' : ''}">${c}</td>`).join('')}</tr>`; }).join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>` : `<p class="empty">${esc(empty)}</p>`;
const card = (title, body, extra = '', attr = '') => `<section class="card" ${attr}><div class="card-head"><h2>${esc(title)}</h2><div class="acts">${extra}</div></div>${body}</section>`;
const facts = list => `<dl class="facts">${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const head = (title, sub = '', acts = '') => `<div class="head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="acts">${acts}</div></div>`;
const crumb = (to, text) => `<a class="crumb" href="#/${to}">&larr; ${esc(text)}</a>`;
const tabs = (items, cur) => `<nav class="tabs" aria-label="Section pages">${items.map(([to, t]) => `<a href="#/${to}" ${to === cur ? 'aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
const options = (list, cur) => list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
const kpi = (label, value, to, note = '') => `<a class="kpi" href="#/${to}"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></a>`;
const missing = () => head('Record not found', 'This link points to something that is not in the sample data. It may have been cleared by a demo reset.', go('dashboard', 'Go to dashboard', 'primary'));

const ABOUT = {
  dashboard: ['Shows the state of the whole business on one screen, calculated live from the other modules.', 'Owner, general manager and department heads.', 'Workers, requests, documents and invoices from every module.', 'Click any figure or alert to open the records behind it.'],
  crm: ['Tracks possible clients from first contact to a won deal, and keeps the client list.', 'Sales team and management.', 'Enquiries from calls, visits and referrals.', 'A serious lead gets a quotation in Sales.'],
  sales: ['Prepares quotations with trades, quantities and hourly rates, and gets them approved.', 'Sales team prepares; a manager approves.', 'Leads and clients from CRM.', 'An approved quotation becomes a project in Operations.'],
  operations: ['Matches free workers to client requests, and controls projects from mobilisation to demobilisation.', 'Operations manager and coordinators.', 'Projects from Sales, worker requests from clients, and free workers from HR.', 'Allocated workers appear on the attendance sheet of their project.'],
  attendance: ['Records normal hours, overtime and absence for each worker, each day, on each project.', 'Site supervisors or timekeepers.', 'The workers allocated to the project in Operations.', 'Saved hours feed both Payroll and client invoices.'],
  hr: ['Holds each worker\'s file: documents, contract, leave, salary advances and deployment history.', 'HR team and PRO (the person who handles government paperwork).', 'New workers and workers from suppliers.', 'Workers with valid documents become available to Operations.'],
  payroll: ['Turns saved attendance into worker cost, with a clear breakdown for each person.', 'Payroll officer prepares; finance manager approves.', 'Saved hours from Attendance and cost rates from HR.', 'An approved run is ready for the salary file and for project margin.'],
  suppliers: ['Manages companies that supply extra workers, and the purchase orders (LPOs) sent to them.', 'Operations and procurement.', 'Requests that your own free workers cannot fill.', 'Supplied workers are deployed like your own; LPO costs go to Finance.'],
  finance: ['Creates client invoices from attendance, records payments and shows who owes money.', 'Accounts team and owner.', 'Saved hours from Attendance and billing rates from the project.', 'Payments update receivables and the dashboard.'],
  admin: ['Looks after camps, complaints, company settings and document reminders.', 'Admin team, camp managers and system owner.', 'Worker rooms and documents from HR, and complaints from camps.', 'Settings such as overtime and VAT are used by Payroll and Finance.']
};
function about(mod) {
  const open = ui.tour === null && !(ui.aboutClosed[mod] ?? matchMedia('(max-width: 760px)').matches);
  return `<details class="about" data-about="${mod}" ${open ? 'open' : ''}><summary>About this section</summary><div>${['What it does', 'Who uses it', 'What comes in', 'Where it goes next'].map((t, i) => `<p><b>${t}</b>${esc(ABOUT[mod][i])}</p>`).join('')}</div></details>`;
}

/* ============================================================
   4. Screens
   ============================================================ */
const V = {};

V.dashboard = () => {
  const free = byStatus('Free').length, dep = byStatus('Deployed').length, soon = expiringDocs(), gone = expiredDocs();
  const unpaid = S.invoices.filter(i => balance(i) > 0), open = openRequests();
  const teams = S.projects.filter(p => p.status !== 'Demobilised').map(p => ({ p, n: S.workers.filter(w => w.projectId === p.id).length }));
  const max = Math.max(1, ...teams.map(t => t.n));
  const alerts = [
    ...open.map(r => ['Open', `${r.title}`, `Worker request, starts ${date(r.startDate)}`, 'operations/request/' + r.id]),
    ...gone.map(d => ['Expired', `${d.w.name}: ${d.kind.toLowerCase()}`, `Expired ${date(d.expiry)}. Cannot be allocated.`, 'hr/' + d.w.id]),
    ...S.invoices.filter(i => invStatus(i) === 'Overdue').map(i => ['Overdue', `${i.id}: ${money(balance(i))}`, `${client(i.clientId).name}, due ${date(i.due)}`, 'finance/invoice/' + i.id]),
    ...S.quotations.filter(q => q.status === 'Awaiting approval').map(q => ['Awaiting approval', `${q.id}: ${q.projectName}`, `Quotation, ${money(quoteTotal(q))}`, 'sales/' + q.id]),
    ...soon.map(d => ['Expires soon', `${d.w.name}: ${d.kind.toLowerCase()}`, `Expires ${date(d.expiry)}, ${d.days === 0 ? 'today' : 'in ' + plural(d.days, 'day')}`, 'hr/' + d.w.id])
  ];
  return `<section class="hero" id="hero"><div><h1>From client request to paid invoice, in one system</h1><p>Follow one job from start to finish: Marina Tower needs 6 masons and 4 helpers. Seven steps, about five minutes.</p></div>
    <div class="acts">${btn('tour-start', 'Start demo', {}, 'accent big')}${go('how-it-works', 'See how it works', 'ghost')}</div></section>
  ${about('dashboard')}
  <div class="kpis" id="kpis">
    ${kpi('Total workers', S.workers.length, 'hr', byStatus('On leave').length + ' on leave')}
    ${kpi('Deployed', dep, 'hr/status/Deployed', Math.round(dep / S.workers.length * 100) + '% of all workers')}
    ${kpi('Free', free, 'operations/free', 'Costing money while idle')}
    ${kpi('Documents expiring', soon.length, 'admin/documents', `Within 30 days, plus ${gone.length} expired`)}
    ${kpi('Open worker requests', open.length, 'operations', plural(open.reduce((a, r) => a + Object.values(remaining(r)).reduce((x, y) => x + y, 0), 0), 'worker') + ' still needed')}
    ${kpi('Unpaid invoices', unpaid.length, 'finance/unpaid', money(sum(unpaid, balance)))}
  </div>
  <div class="cols">
    ${card('Workers by project', `<ul class="bars">${teams.map(t => `<li><a href="#/operations/project/${t.p.id}">${esc(t.p.name)}</a><span class="bar"><i style="width:${t.n / max * 100}%"></i></span><b>${t.n}</b></li>`).join('')}</ul>`, go('operations/projects', 'All projects', 'small'))}
    ${card('Needs attention', `<ul class="alerts">${alerts.map(a => `<li><a href="#/${a[3]}">${badge(a[0])}<span><b>${esc(a[1])}</b><small>${esc(a[2])}</small></span></a></li>`).join('')}</ul>`, `<span class="muted">${plural(alerts.length, 'item')}</span>`)}
  </div>`;
};

/* ---------- CRM ---------- */
V.crm = (sub, id) => {
  if (sub === 'client') {
    const c = client(id); if (!c) return missing();
    const ps = S.projects.filter(p => p.clientId === id), inv = S.invoices.filter(i => i.clientId === id);
    return crumb('crm/clients', 'All clients') + head(esc(c.name), `${esc(c.city)} client`) +
      card('Contact', facts([['Contact person', esc(c.contact)], ['Phone (sample)', esc(c.phone)], ['Outstanding', money(sum(inv, balance))]])) +
      card('Projects', table(['Project', 'Location', 'Status', '#Workers now'], ps.map(p => [pLink(p.id), esc(p.location), badge(p.status), S.workers.filter(w => w.projectId === p.id).length]))) +
      card('Invoices', invoiceTable(inv));
  }
  const t = tabs([['crm', 'Lead pipeline'], ['crm/clients', 'Clients']], sub === 'clients' ? 'crm/clients' : 'crm');
  if (sub === 'clients') return head('CRM', 'Clients and possible clients') + about('crm') + t + card('Clients', table(['Client', 'Contact', 'City', '#Projects', '#Outstanding'],
    S.clients.map(c => [link('crm/client/' + c.id, c.name), esc(c.contact), esc(c.city), S.projects.filter(p => p.clientId === c.id).length, money(sum(S.invoices.filter(i => i.clientId === c.id), balance))])));
  return head('CRM', 'Clients and possible clients', btn('lead-new', 'Add lead', {}, 'primary')) + about('crm') + t +
    `<div class="board">${LEAD_STAGES.map((st, si) => { const ls = S.leads.filter(l => l.stage === st); return `<section class="lane"><h2>${st} <span>${ls.length}</span></h2>${ls.map(l => {
      const q = S.quotations.find(x => x.leadId === l.id);
      return `<article class="lead"><b>${esc(l.company)}</b><p>${esc(l.need)}</p><small>${esc(l.contact)} | ${money(l.value)}</small>
      <label class="sr" for="st-${l.id}">Stage for ${esc(l.company)}</label><select id="st-${l.id}" data-change="lead-stage" data-id="${l.id}">${options(LEAD_STAGES, st)}</select>
      <div class="acts">${si < 4 ? btn('lead-next', 'Move to ' + LEAD_STAGES[si + 1], { id: l.id }, 'small') : ''}${q ? go('sales/' + q.id, 'Open ' + q.id, 'small') : st !== 'Lost' ? btn('quote-new', 'Create quotation', { lead: l.id }, 'small') : ''}</div></article>`; }).join('') || '<p class="empty">No leads</p>'}</section>`; }).join('')}</div>`;
};

/* ---------- Sales ---------- */
V.sales = id => {
  if (id) {
    const q = find('quotations', id); if (!q) return missing();
    const acts = q.status === 'Draft' ? btn('quote-submit', 'Send for approval', { id }, 'primary') : q.status === 'Awaiting approval' ? btn('quote-return', 'Return to draft', { id }) + btn('quote-approve', 'Approve quotation', { id }, 'primary')
      : q.projectId ? go('operations/project/' + q.projectId, 'Open project', 'primary') : btn('quote-project', 'Create project', { id }, 'primary');
    return crumb('sales', 'All quotations') + head(`${q.id}: ${esc(q.projectName)}`, `${esc(quoteClient(q))} | ${date(q.date)}`, acts) +
      card('Quotation', facts([['Status', badge(q.status)], ['Location', esc(q.location)], ['Expected hours per worker', hrs(q.hours)]]) +
        table(['Trade', '#Workers', '#Rate per hour', '#Expected hours', '#Amount'], q.lines.map(l => [l.trade, l.qty, money(l.rate), hrs(l.qty * q.hours), money(l.qty * l.rate * q.hours)]),
          { foot: `<tr><td colspan="4">Estimated total before VAT</td><td class="r">${money(quoteTotal(q))}</td></tr>` })) +
      `<p class="hint">Draft, then Awaiting approval, then Approved. Only an approved quotation can become a project.</p>`;
  }
  return head('Sales', 'Quotations and approvals', btn('quote-new', 'New quotation', {}, 'primary')) + about('sales') +
    card('Quotations', table(['Number', 'Client or lead', 'Project', 'Date', '#Estimate', 'Status', 'Action'], S.quotations.map(q => [link('sales/' + q.id, q.id), esc(quoteClient(q)), esc(q.projectName), date(q.date), money(quoteTotal(q)), badge(q.status),
      q.status === 'Awaiting approval' ? btn('quote-approve', 'Approve', { id: q.id }, 'small') : q.status === 'Approved' && !q.projectId ? btn('quote-project', 'Create project', { id: q.id }, 'small') : go('sales/' + q.id, 'Open', 'small')])));
};

/* ---------- Operations ---------- */
const opsTabs = cur => tabs([['operations', 'Worker requests'], ['operations/projects', 'Projects'], ['operations/free', 'Free workers']], cur);
V.operations = (sub, id) => {
  if (sub === 'request') return requestView(id);
  if (sub === 'project') return projectView(id);
  const top = head('Operations', 'Put the right workers on the right project', btn('request-new', 'New worker request', {}, 'primary')) + about('operations');
  if (sub === 'projects') return top + opsTabs('operations/projects') + card('Projects', table(['Project', 'Client', 'Location', 'Started', '#Workers', 'Status'], S.projects.map(p =>
    [pLink(p.id), link('crm/client/' + p.clientId, client(p.clientId).name), esc(p.location), date(p.start), S.workers.filter(w => w.projectId === p.id).length, badge(p.status)])));
  if (sub === 'free') {
    const list = byStatus('Free').filter(w => !filters.trade || w.trade === filters.trade);
    return top + opsTabs('operations/free') + card(`Free workers (${list.length})`, `<div class="filters"><label>Trade<select id="f-trade" data-change="filter" data-key="trade">${options([['', 'All trades'], ...TRADES], filters.trade)}</select></label></div>` +
      table(['Worker', 'Trade', 'Nationality', 'Camp and room', '#Cost per hour', 'Can be allocated?'], list.map(w => { const b = blockReason(w); return [wLink(w.id), w.trade, w.nationality, `${find('camps', w.campId).name}, ${w.room}`, money(w.cost), b ? `${badge('Expired')} <span class="why">${b}</span>` : 'Yes']; }), { empty: 'No free workers in this trade.' }));
  }
  return top + opsTabs('operations') + card('Worker requests', table(['Request', 'Action', 'Status', 'Allocated', 'Start date', 'Client'], S.requests.map(r => {
    const need = Object.values(r.needs).reduce((a, b) => a + b, 0);
    return { attr: `data-tour="${r.id}"`, cells: [link('operations/request/' + r.id, r.title), go('operations/request/' + r.id, r.status === 'Fulfilled' ? 'View' : 'Allocate workers', r.status === 'Fulfilled' ? 'small' : 'small primary'), badge(r.status), `${r.allocated.length} of ${need}`, date(r.startDate), esc(client(project(r.projectId).clientId).name)] };
  })));
};

function requestView(id) {
  const r = find('requests', id); if (!r) return missing();
  const p = project(r.projectId), left = remaining(r), done = r.status === 'Fulfilled';
  if (pickedFor !== id) { picked = new Set(); pickedFor = id; }
  const chosen = t => [...picked].filter(w => worker(w).trade === t).length;
  let html = crumb('operations', 'All worker requests') + head(esc(r.title), `${esc(client(p.clientId).name)} | ${pLink(p.id)}`) +
    card('Request', facts([['Status', badge(r.status)], ['Needed', needText(r.needs)], ['Requested', date(r.requested)], ['Start date', date(r.startDate)], ['Note', esc(r.note)]]));
  if (justAllocated && justAllocated.id === id) html += `<section class="success" id="alloc-done"><h2>${plural(justAllocated.n, 'worker')} deployed to ${esc(p.name)}</h2>
    <p>Free workers: ${justAllocated.free} to <b>${byStatus('Free').length}</b>. Deployed: ${justAllocated.dep} to <b>${byStatus('Deployed').length}</b>. The dashboard has already changed.</p>
    <div class="acts">${go('attendance/' + p.id + '/' + today(), 'Record attendance', 'primary')}${go('dashboard', 'See dashboard')}</div></section>`;
  if (r.allocated.length) html += card(`Allocated workers (${r.allocated.length})`, table(['Worker', 'Trade', 'Status now', 'Current project'], r.allocated.map(w => [wLink(w), worker(w).trade, badge(worker(w).status), worker(w).projectId ? pLink(worker(w).projectId) : '-'])));
  if (done) return html;
  if (p.status === 'Demobilised') return html + `<p class="empty">This project has been demobilised, so workers can no longer be allocated to it.</p>`;
  const rows = [], gaps = [];
  Object.entries(left).forEach(([t, n]) => {
    if (n <= 0) return;
    const free = byStatus('Free').filter(w => w.trade === t), usable = free.filter(w => !blockReason(w));
    if (usable.length < n) gaps.push(`${plural(n, t.toLowerCase())} needed, ${usable.length} available`);
    free.sort((a, b) => !!blockReason(a) - !!blockReason(b)).forEach(w => {
      const b = blockReason(w), full = !picked.has(w.id) && chosen(t) >= n;
      rows.push({ cls: b ? 'blocked' : picked.has(w.id) ? 'on' : '', cells: [
        `<input type="checkbox" id="pick-${w.id}" data-change="pick" data-id="${w.id}" ${picked.has(w.id) ? 'checked' : ''} ${b || full ? 'disabled' : ''} aria-label="Select ${esc(w.name)}">`,
        wLink(w.id), w.trade,
        b ? `${badge('Expired')} <span class="why">${b}. Cannot be selected.</span>` : full ? `<span class="muted">Enough ${t.toLowerCase()}s selected</span>` : `Visa valid to ${date(w.visaExpiry)}`,
        w.nationality, `${find('camps', w.campId).name}, ${w.room}`, money(w.cost)] });
    });
  });
  const target = Object.values(left).reduce((a, b) => a + b, 0);
  return html + `<section class="card" id="match"><div class="card-head"><h2>Matching free workers</h2></div>
    <div class="allocbar" id="alloc-bar"><div class="counts">${Object.entries(left).filter(x => x[1] > 0).map(([t, n]) => `<span class="${chosen(t) >= n ? 'full' : ''}"><b>${chosen(t)} / ${n}</b> ${t.toLowerCase()}s</span>`).join('')}</div>
    <div class="acts">${btn('auto-pick', 'Select suggested workers', { id })}<button type="button" class="btn primary" id="confirm-alloc" data-action="allocate" data-id="${id}" ${picked.size ? '' : 'disabled'}>Confirm ${picked.size ? plural(picked.size, 'worker') : 'allocation'}</button></div></div>
    ${gaps.length ? `<p class="notice">Not enough free workers: ${esc(gaps.join('; '))}. You can allocate part of the team now, or ${link('suppliers', 'ask a supplier')}.</p>` : ''}
    ${picked.size && picked.size < target ? `<p class="hint">Confirming now fills ${picked.size} of ${target}. The request stays open for the rest.</p>` : ''}
    ${table(['Select', 'Worker', 'Trade', 'Documents', 'Nationality', 'Camp and room', '#Cost per hour'], rows, { empty: 'No free workers match this request. Demobilise workers from another project or ask a supplier.' })}</section>`;
}

function projectView(id) {
  const p = project(id); if (!p) return missing();
  const team = S.workers.filter(w => w.projectId === id), m = margin(id), reqs = S.requests.filter(r => r.projectId === id);
  const months = [...new Set(sheetsOf(s => s.projectId === id && !s.invoiceId).map(s => s.date.slice(0, 7)))].sort();
  const acts = p.status === 'Demobilised' ? '' : btn('request-new', 'Request workers', { project: id }) + go(`attendance/${id}/${today()}`, 'Record attendance', 'primary');
  return crumb('operations/projects', 'All projects') + head(esc(p.name), `${link('crm/client/' + p.clientId, client(p.clientId).name)} | ${esc(p.location)}`, acts) +
    card('Project margin', m.sheets ? `<div class="margin"><div><span>Billing before VAT</span><b>${money(m.bill)}</b></div><i>minus</i><div><span>Worker cost</span><b>${money(m.cost)}</b></div><i>equals</i><div class="res"><span>Margin, before overheads</span><b>${money(m.profit)}</b><small>${m.pct.toFixed(1)}% of billing</small></div></div>
      <p class="hint">Based on all saved attendance for this project, invoiced or not. Before overheads means food, camp, transport, visas and office costs are not included.</p>` : `<p class="empty">The margin appears after attendance is saved.</p>`,
      months.map(x => go(`finance/new/${id}/${x}`, `Invoice ${monthName(x)}`, 'small')).join(''), 'id="margin"') +
    `<div class="cols">${card('Mobilisation', facts([['Status', badge(p.status)], ['Started', date(p.start)], ['Ended', date(p.end)]]) + `<ul class="checks">${MOBILISATION_STEPS.map((s, i) => `<li><label><input type="checkbox" id="mob-${i}" data-change="mob" data-id="${id}" data-i="${i}" ${p.checklist[i] ? 'checked' : ''} ${p.status === 'Demobilised' ? 'disabled' : ''}> ${s}</label></li>`).join('')}</ul>`)}
    ${card('Client billing rates', table(['Trade', '#Per hour', '#Overtime per hour'], TRADES.map(t => [t, money(p.rates[t]), money(r2(p.rates[t] * S.settings.overtime))])))}</div>` +
    card(`Workers on this project (${team.length})`, table(['Worker', 'Trade', 'Since', 'Action'], team.map(w => [wLink(w.id), w.trade, date(w.history[w.history.length - 1].from), btn('demob', 'Demobilise', { id: w.id }, 'small')]), { empty: 'No workers are on this project now.' }),
      p.status === 'Demobilised' ? '' : btn('demob-all', team.length ? 'Demobilise whole project' : 'Close project', { id }, 'small')) +
    card('Worker requests', table(['Request', 'Allocated', 'Status'], reqs.map(r => [link('operations/request/' + r.id, r.title), r.allocated.length, badge(r.status)]), { empty: 'No worker requests for this project.' }));
}

/* ---------- Attendance ---------- */
function draftFor(pid, d) {
  const key = sheetKey(pid, d), saved = S.sheets[key];
  const dr = drafts[key] || (drafts[key] = { dirty: false, entries: JSON.parse(JSON.stringify(saved ? saved.entries : {})) });
  rosterOn(pid, d).forEach(w => { dr.entries[w.id] ||= { n: 0, ot: 0, absent: false }; });
  return dr;
}
const clash = (wid, pid, d) => sheetsOf(s => s.date === d && s.projectId !== pid && s.entries[wid] && !s.entries[wid].absent && s.entries[wid].n + s.entries[wid].ot > 0)[0];
V.attendance = (pid, d) => {
  pid = pid && project(pid) ? pid : 'P-02';
  if (!isDay(d) || d > today()) d = today();
  const sheet = S.sheets[sheetKey(pid, d)], lock = lockOf(sheet), dr = draftFor(pid, d);
  const ids = Object.keys(dr.entries).sort();
  const rows = ids.map(wid => { const w = worker(wid), e = dr.entries[wid], c = clash(wid, pid, d), off = lock || c ? 'disabled' : '';
    return { cls: e.absent ? 'absent' : '', attr: `data-row="${wid}"`, cells: [wLink(wid), w.trade,
      `<input class="hrs" type="number" id="n-${wid}" data-input="hours" data-w="${wid}" data-f="n" min="0" max="8" step="0.5" value="${e.n}" ${off} ${e.absent ? 'disabled' : ''} aria-label="Normal hours, ${esc(w.name)}">`,
      `<input class="hrs" type="number" id="ot-${wid}" data-input="hours" data-w="${wid}" data-f="ot" min="0" max="8" step="0.5" value="${e.ot}" ${off} ${e.absent ? 'disabled' : ''} aria-label="Overtime hours, ${esc(w.name)}">`,
      `<label class="chk"><input type="checkbox" id="ab-${wid}" data-change="absent" data-w="${wid}" ${e.absent ? 'checked' : ''} ${off}> Absent</label>`, c ? `<span class="why">Already has hours on ${esc(project(c.projectId).name)}</span>` : ''] }; });
  const t = f => ids.reduce((a, w) => a + dr.entries[w][f], 0);
  return head('Attendance', 'Daily hours by project') + about('attendance') +
    `<section class="card" id="att"><div class="filters"><label>Project<select id="att-p" data-change="att-go">${options(S.projects.map(p => [p.id, p.name]), pid)}</select></label>
    <label>Date<input type="date" id="att-d" data-change="att-go" value="${d}" max="${today()}"></label><p class="muted">${date(d)}<br>${sheet ? 'Saved' : 'Not saved yet'}${dr.dirty ? ', <b>unsaved changes</b>' : ''}</p></div>
    ${lock ? `<p class="notice">This day is locked because it is part of ${lock}. In the full build, corrections would go through an approval.</p>` : ids.length ? `<div class="allocbar" id="att-bar"><div class="counts"><span><b id="tot-n">${hrs(t('n'))}</b> normal</span><span><b id="tot-ot">${hrs(t('ot'))}</b> overtime</span></div><div class="acts">${btn('fill8', 'Fill 8 hours for all', { p: pid, d })}${btn('att-save', 'Save attendance', { p: pid, d }, 'primary')}</div></div>` : ''}
    ${table(['Worker', 'Trade', 'Normal hours', 'Overtime hours', 'Absence', 'Note'], rows, { empty: 'No workers were on this project on this date. Allocate workers in Operations, or choose another date.' })}
    ${sheet ? `<p class="acts end">${go(`payroll/${d.slice(0, 7)}/${pid}`, 'See these hours in payroll')}</p>` : ''}</section>`;
};

/* ---------- HR ---------- */
V.hr = (id, val) => {
  if (id === 'status') { filters.status = decodeURIComponent(val || ''); id = null; }
  if (id) return workerView(id);
  const q = filters.q.trim().toLowerCase();
  const list = S.workers.filter(w => (!q || (w.id + ' ' + w.name + ' ' + w.nationality).toLowerCase().includes(q)) && (!filters.trade || w.trade === filters.trade) && (!filters.status || w.status === filters.status));
  return head('HR', 'Worker files and documents', planned('Add worker')) + about('hr') + card(`Workers (${list.length} of ${S.workers.length})`,
    `<div class="filters"><label>Search<input type="search" id="f-q" data-input="filter" data-key="q" value="${esc(filters.q)}" placeholder="Name, ID or nationality"></label>
    <label>Trade<select id="f-trade" data-change="filter" data-key="trade">${options([['', 'All trades'], ...TRADES], filters.trade)}</select></label>
    <label>Status<select id="f-status" data-change="filter" data-key="status">${options([['', 'All statuses'], 'Free', 'Deployed', 'On leave'], filters.status)}</select></label>${btn('filter-clear', 'Clear filters')}</div>` +
    table(['ID', 'Name', 'Trade', 'Nationality', 'Status', 'Project', 'Camp and room', 'Visa expiry', 'Passport expiry'], list.map(w => { const [ps, vs] = docsOf(w), cell = x => date(x.expiry) + (x.days <= 30 ? ' ' + docBadge(x) : '');
      return [w.id, wLink(w.id), w.trade, w.nationality, badge(w.status), w.projectId ? pLink(w.projectId) : '-', `${find('camps', w.campId).name}, ${w.room}`, cell(vs), cell(ps)]; }), { empty: 'No workers match these filters.' }));
};
function workerView(id) {
  const w = worker(id); if (!w) return missing();
  return crumb('hr', 'All workers') + head(esc(w.name), `${w.id} | ${w.trade} | ${w.nationality}`, w.status === 'On leave' ? btn('leave-end', 'Return from leave', { id }, 'primary') : btn('leave-new', 'Record leave', { id })) +
    card('Summary', facts([['Status', badge(w.status)], ['Current project', w.projectId ? pLink(w.projectId) : 'None'], ['Camp and room', link('admin', `${find('camps', w.campId).name}, ${w.room}`)], ['Employed through', w.supplierId ? link('suppliers/' + w.supplierId, find('suppliers', w.supplierId).name) : 'Own worker']])) +
    card('Documents', table(['Document', 'Number', 'Expiry', 'Status', 'Action'], docsOf(w).map(d => [d.kind, d.no, date(d.expiry), docBadge(d), btn('doc-renew', 'Record renewal', { id, field: d.field, kind: d.kind }, 'small')])), planned('Upload document')) +
    `<div class="cols">${card('Contract', facts([['Joined', date(w.joined)], ['Contract ends', date(w.contractEnd)], ['Cost per hour', money(w.cost)], ['Overtime cost per hour', money(r2(w.cost * S.settings.overtime))]]))}
    ${card('Leave', table(['Type', 'From', 'To'], w.leave.map(l => [esc(l.type), date(l.from), date(l.to)]), { empty: 'No leave recorded.' }))}</div>` +
    card('Salary advances', table(['Date', 'Note', '#Amount'], w.advances.map(a => [date(a.date), esc(a.note), money(a.amount)]), { empty: 'No salary advances.' }) + '<p class="hint">Advances are recorded here. Deducting them from pay is planned for the full build.</p>', btn('advance-new', 'Record advance', { id }, 'small')) +
    card('Deployment history', table(['Project', 'From', 'To'], w.history.slice().reverse().map(h => [pLink(h.projectId), date(h.from), h.to ? date(h.to) : 'Now']), { empty: 'Not deployed yet.' }));
}

/* ---------- Payroll ---------- */
const allMonths = () => [...new Set([thisMonth(), ...Object.values(S.sheets).map(s => s.date.slice(0, 7))])].sort().reverse();
V.payroll = (m, pid) => {
  const months = allMonths(); if (!months.includes(m)) m = thisMonth();
  if (!project(pid)) pid = '';
  const inScope = s => s.date.startsWith(m) && (!pid || s.projectId === pid);
  const open = sheetsOf(s => inScope(s) && !s.runId), runs = S.runs.filter(r => r.month === m);
  const anyOpen = sheetsOf(s => s.date.startsWith(m) && !s.runId).length;
  const block = (title, sheets, status, acts) => { const ls = hourLines(sheets, 'cost'); return card(title, `<p class="line">${badge(status)} ${plural(sheets.length, 'daily sheet')}, ${plural(new Set(ls.map(l => l.workerId)).size, 'worker')}</p>` + table(['Worker', ...(pid ? [] : ['Project']), '#Normal hours', '#Cost rate', '#Normal cost', '#Overtime hours', '#Overtime rate', '#Overtime cost', '#Total cost', 'Paid through'],
    ls.map(l => [wLink(l.workerId), ...(pid ? [] : [pLink(l.projectId)]), hrs(l.n), num(l.rate), num(l.normalAmt), hrs(l.ot), l.ot ? num(l.otw / l.ot * l.rate) : num(l.rate * S.settings.overtime), num(l.otAmt), `<b>${num(l.amount)}</b>`, worker(l.workerId).supplierId ? 'Supplier' : 'Salary file']),
    { foot: `<tr><td colspan="${pid ? 1 : 2}">Total (AED)</td><td class="r">${hrs(sum(ls, l => l.n))}</td><td colspan="2"></td><td class="r">${hrs(sum(ls, l => l.ot))}</td><td colspan="2"></td><td class="r">${num(sum(ls, l => l.amount))}</td><td></td></tr>` }), acts); };
  return head('Payroll', 'Worker cost, calculated from saved attendance', btn('wps', 'WPS file', { m, p: pid })) + about('payroll') +
    `<div class="card filters" id="pay-top"><label>Month<select id="pay-m" data-change="pay-go">${options(months.map(x => [x, monthName(x)]), m)}</select></label>
    <label>Project<select id="pay-p" data-change="pay-go">${options([['', 'All projects'], ...S.projects.map(p => [p.id, p.name])], pid)}</select></label>
    <p class="muted">Cost = normal hours x rate + overtime hours x rate x ${S.settings.overtime}<br>Overtime ${S.settings.overtime} is an example rule, to be confirmed.</p></div>
    <div id="pay">${open.length ? block('Hours waiting for approval', open, 'Open', btn('pay-approve', 'Approve run (all projects)', { m }, 'primary')) : ''}
    ${runs.map(r => ({ r, s: sheetsOf(s => s.runId === r.id && inScope(s)) })).filter(x => x.s.length).map(({ r, s }) => block(`Payroll run ${r.id}, approved ${date(r.approvedOn)}`, s, 'Approved', '')).join('')}
    ${!open.length && !sheetsOf(inScope).length ? `<div class="card"><p class="empty">No saved attendance for this month${pid ? ' and project' : ''}.</p>${go('attendance' + (pid ? '/' + pid : ''), 'Record attendance')}</div>` : ''}</div>
    ${pid ? `<p class="acts end">${anyOpen && open.length ? '<span class="muted">The project filter changes the view only. Approval covers every project in the month.</span>' : ''}${uninvoiced(pid, m).length ? go(`finance/new/${pid}/${m}`, 'Create client invoice from these hours', 'primary') : ''}</p>` : ''}`;
};

/* ---------- Suppliers ---------- */
const lpoTable = list => table(['LPO', 'Supplier', 'Description', 'Date', '#Amount', 'Status', 'Action'], list.map(l => [l.id, link('suppliers/' + l.supplierId, find('suppliers', l.supplierId).name), esc(l.description), date(l.date), money(l.amount), badge(l.status),
  l.status === 'Received' ? '-' : btn('lpo-next', l.status === 'Draft' ? 'Issue' : 'Mark received', { id: l.id }, 'small')]), { empty: 'No purchase orders yet.' });
V.suppliers = id => {
  if (id) {
    const s = find('suppliers', id); if (!s) return missing();
    return crumb('suppliers', 'All suppliers') + head(esc(s.name), esc(s.trades), btn('lpo-new', 'New LPO', { supplier: id }, 'primary')) + card('Contact', facts([['Contact person', esc(s.contact)], ['Phone (sample)', esc(s.phone)]])) +
      card('Workers supplied', table(['Worker', 'Trade', 'Status', 'Project'], S.workers.filter(w => w.supplierId === id).map(w => [wLink(w.id), w.trade, badge(w.status), w.projectId ? pLink(w.projectId) : '-']))) + card('Purchase orders (LPOs)', lpoTable(S.lpos.filter(l => l.supplierId === id)));
  }
  return head('Suppliers', 'Companies that supply extra workers', btn('lpo-new', 'New LPO', {}, 'primary')) + about('suppliers') +
    card('Suppliers', table(['Supplier', 'Contact', 'Trades', '#Workers supplied', '#Deployed now', '#LPO value'], S.suppliers.map(s => { const ws = S.workers.filter(w => w.supplierId === s.id); return [link('suppliers/' + s.id, s.name), esc(s.contact), esc(s.trades), ws.length, ws.filter(w => w.status === 'Deployed').length, money(sum(S.lpos.filter(l => l.supplierId === s.id), l => l.amount))]; }))) +
    card('Purchase orders (LPOs)', lpoTable(S.lpos));
};

/* ---------- Finance ---------- */
const invoiceTable = list => table(['Invoice', 'Client', 'Project', 'Period', 'Due', '#Total', '#Balance', 'Status'], list.slice().reverse().map(i => [link('finance/invoice/' + i.id, i.id), esc(client(i.clientId).name), pLink(i.projectId), monthName(i.month), date(i.due), money(i.total), money(balance(i)), badge(invStatus(i))]), { empty: 'No invoices to show.' });
const billRows = ls => ls.map(l => [wLink(l.workerId), l.trade, hrs(l.n), hrs(l.ot), num(l.rate), `<b>${num(l.amount)}</b>`]);
const billHeads = ['Worker', 'Trade', '#Normal hours', '#Overtime hours', '#Billing rate', '#Amount'];
const billFoot = (net, rate, vat, total, more = '') => `<tr><td colspan="5">Billing before VAT</td><td class="r">${num(net)}</td></tr><tr><td colspan="5">VAT ${rate}%</td><td class="r">${num(vat)}</td></tr><tr class="grand"><td colspan="5">Total (AED)</td><td class="r">${num(total)}</td></tr>${more}`;
function invoiceSums(pid, m) {
  const lines = hourLines(uninvoiced(pid, m), 'bill'), net = sum(lines, l => l.amount), vat = r2(net * S.settings.vat / 100);
  return { lines, net, vat, total: r2(net + vat) };
}
V.finance = (sub, a, b) => {
  if (sub === 'invoice') {
    const i = find('invoices', a); if (!i) return missing();
    const c = client(i.clientId);
    return crumb('finance', 'All invoices') + head(`Invoice ${i.id}`, `${pLink(i.projectId)} | ${monthName(i.month)}`, btn('print', 'Print') + (balance(i) > 0 ? btn('pay-new', 'Record payment', { id: i.id }, 'primary') : '')) +
      `<section class="card invoice" id="invoice"><div class="inv-top"><div><b>${esc(S.settings.company)}</b><br>Tax number: sample only</div><div><span>Billed to</span><br><b>${esc(c.name)}</b><br>${esc(c.city)}</div></div>
      ${facts([['Status', badge(invStatus(i))], ['Issued', date(i.issued)], ['Due', date(i.due)], ['Overtime multiplier', String(i.multiplier)]])}
      ${table(billHeads, billRows(i.lines), { foot: billFoot(i.net, i.vatRate, i.vat, i.total, `<tr><td colspan="5">Paid</td><td class="r">${num(paidOn(i))}</td></tr><tr class="grand"><td colspan="5">Balance due</td><td class="r">${num(balance(i))}</td></tr>`) })}
      <p class="hint">Prototype sample. Not a valid tax invoice.</p></section>` +
      card('Payments', table(['Date', 'Method', '#Amount'], i.payments.map(p => [date(p.date), esc(p.method), money(p.amount)]), { empty: 'No payments recorded yet.' }), go('operations/project/' + i.projectId, 'See project margin', 'small'));
  }
  if (sub === 'new') {
    const p = project(a); if (!p || !/^\d{4}-\d{2}$/.test(b || '')) return missing();
    const x = invoiceSums(a, b), days = uninvoiced(a, b);
    if (!x.net) return crumb('finance', 'Finance') + head('Nothing to invoice', `${esc(p.name)} has no uninvoiced hours in ${monthName(b)}.`, go('attendance/' + a, 'Record attendance', 'primary'));
    return crumb('finance', 'Finance') + head('New client invoice', `${pLink(a)} | ${monthName(b)}`) + `<section class="card" id="inv-new"><div class="card-head"><h2>Hours at client billing rates</h2><div class="acts">${btn('invoice-create', 'Create invoice', { p: a, m: b }, 'primary')}</div></div>
      <p class="line">${plural(days.length, 'daily sheet')} from Attendance. Amount = normal hours x rate + overtime hours x rate x ${S.settings.overtime}.</p>${table(billHeads, billRows(x.lines), { foot: billFoot(x.net, S.settings.vat, x.vat, x.total) })}</section>`;
  }
  const ready = S.projects.flatMap(p => allMonths().filter(m => uninvoiced(p.id, m).length).map(m => ({ p, m, x: invoiceSums(p.id, m) }))).filter(r => r.x.net);
  const buckets = [['Not due yet', -1e9, 0], ['1 to 30 days late', 1, 30], ['31 to 60 days late', 31, 60], ['Over 60 days late', 61, 1e9]].map(([t, lo, hi]) => { const l = S.invoices.filter(i => { const d = daysBetween(i.due, today()); return balance(i) > 0 && d >= lo && d <= hi; }); return [t, sum(l, balance), l.length]; });
  if (sub === 'unpaid') filters.invoice = 'open';
  const list = S.invoices.filter(i => !filters.invoice || (filters.invoice === 'open' ? balance(i) > 0 : invStatus(i) === filters.invoice));
  return head('Finance', 'Client invoices and money owed to you') + about('finance') +
    card('Receivables aging', `<div class="aging">${buckets.map(([t, v, n], i) => `<div class="${i > 1 && v ? 'late' : ''}"><span>${t}</span><b>${money(v)}</b><small>${plural(n, 'invoice')}</small></div>`).join('')}</div>`, `<b>Total ${money(sum(buckets, x => x[1]))}</b>`) +
    card('Invoices', `<div class="filters"><label>Status<select id="f-inv" data-change="filter" data-key="invoice">${options([['', 'All invoices'], ['open', 'All with a balance'], 'Unpaid', 'Part paid', 'Overdue', 'Paid'], filters.invoice)}</select></label></div>` + invoiceTable(list)) +
    card('Ready to invoice', table(['Project', 'Period', '#Before VAT', '#With VAT', 'Action'], ready.map(r => [pLink(r.p.id), monthName(r.m), money(r.x.net), money(r.x.total), go(`finance/new/${r.p.id}/${r.m}`, 'Review and create', 'small primary')]), { empty: 'All saved hours have been invoiced.' })) +
    card('Margin by project, before overheads', table(['Project', '#Billing before VAT', '#Worker cost', '#Margin', '#Margin %'], S.projects.map(p => ({ p, m: margin(p.id) })).filter(x => x.m.sheets).map(({ p, m }) => [pLink(p.id), money(m.bill), money(m.cost), money(m.profit), m.pct.toFixed(1) + '%'])));
};

/* ---------- Administration ---------- */
V.admin = sub => {
  const cur = 'admin' + (['complaints', 'settings', 'documents'].includes(sub) ? '/' + sub : '');
  const top = head('Administration', 'Camps, complaints, settings and reminders') + about('admin') + tabs([['admin', 'Camps'], ['admin/complaints', 'Complaints'], ['admin/documents', 'Document reminders'], ['admin/settings', 'Company settings']], cur);
  if (sub === 'complaints') return top + card('Complaints', table(['Number', 'Camp and room', 'Complaint', 'Date', 'Status', 'Action'], S.complaints.map(c => [c.id, `${find('camps', c.campId).name}, ${esc(c.room)}`, esc(c.subject), date(c.date), badge(c.status), c.status === 'Open' ? btn('complaint-close', 'Mark resolved', { id: c.id }, 'small') : '-'])), btn('complaint-new', 'Add complaint', {}, 'small primary'));
  if (sub === 'documents') return top + card('Expired or expiring within 30 days', table(['Worker', 'Document', 'Expiry', 'Days left', 'Status', 'Action'], [...expiredDocs(), ...expiringDocs()].map(d => [wLink(d.w.id), d.kind, date(d.expiry), d.days < 0 ? plural(-d.days, 'day') + ' ago' : d.days, docBadge(d), btn('doc-renew', 'Record renewal', { id: d.w.id, field: d.field, kind: d.kind }, 'small')]), { empty: 'No documents need attention.' }), planned('Send email reminders'));
  if (sub === 'settings') { const s = S.settings; return top + card('Company settings', `<form class="form" data-form="settings">
    <label>Company name<input name="company" id="set-c" required maxlength="60" value="${esc(s.company)}"></label>
    <label>Overtime multiplier<input name="overtime" id="set-o" type="number" min="1" max="3" step="0.05" required value="${s.overtime}"><small>Example rule, to be confirmed. Used for cost and billing.</small></label>
    <label>VAT rate (%)<input name="vat" id="set-v" type="number" min="0" max="25" step="0.5" required value="${s.vat}"><small>Used on new invoices only.</small></label>
    <label>Payment terms (days)<input name="terms" id="set-t" type="number" min="0" max="180" step="1" required value="${s.terms}"></label>
    <button class="btn primary">Save settings</button></form><p class="hint">Approved payroll runs and existing invoices keep the rules they were created with.</p>`); }
  return top + S.camps.map(c => { const ws = S.workers.filter(w => w.campId === c.id), cap = c.rooms * c.beds;
    return card(`${c.name}, ${c.area}`, `<p class="line"><b>${ws.length} of ${cap} beds used</b>, ${cap - ws.length} free</p><span class="bar wide"><i style="width:${ws.length / cap * 100}%"></i></span><ul class="rooms">${Array.from({ length: c.rooms }, (_, i) => { const room = c.id.slice(-1) + (i + 1), n = ws.filter(w => w.room === room).length; return `<li><b>${room}</b><span>${n} of ${c.beds} beds</span></li>`; }).join('')}</ul>`); }).join('');
};

/* ---------- Guide pages ---------- */
const FLOW = [['Lead', 'A possible client asks for workers.', 'crm'], ['Quotation', 'Trades, numbers and hourly rates, approved by a manager.', 'sales'], ['Project', 'The approved quotation becomes a live project.', 'operations/projects'], ['Worker request', 'The client says who is needed and when.', 'operations'],
  ['Allocation', 'Free workers with valid documents are assigned.', 'operations/request/R-01'], ['Attendance', 'Hours, overtime and absence are saved each day.', 'attendance/P-01']];
V['how-it-works'] = () => head('How it works', 'One job, from first contact to money in the bank. Click any step to open its screen.', btn('tour-start', 'Start demo', {}, 'accent')) +
  `<ol class="flow">${FLOW.map(([t, d, to], i) => `<li><a href="#/${to}"><i>${i + 1}</i><b>${t}</b><span>${d}</span></a></li>`).join('')}
  <li class="split"><p>The same hours are used twice</p><a href="#/payroll"><i>7</i><b>Payroll</b><span>What the workers cost you.</span></a><a href="#/finance"><i>7</i><b>Invoice</b><span>What the client pays you, plus VAT.</span></a></li>
  <li><a href="#/finance/unpaid"><i>8</i><b>Payment</b><span>Money received, and who still owes you.</span></a></li></ol>
  ${card('Supporting modules', `<ul class="plainlist"><li>${link('hr', 'HR')} keeps worker files and documents valid, so workers can be allocated.</li><li>${link('suppliers', 'Suppliers')} fill the gap when you do not have enough free workers.</li><li>${link('admin', 'Administration')} runs camps, complaints and the rules for overtime and VAT.</li><li>${link('dashboard', 'Dashboard')} brings all of it together.</li></ul>`)}`;

const QUESTIONS = ['How many workers, clients, camps and companies do you manage?', 'What do you use today, and what causes the most trouble?', 'How is attendance collected: supervisor, paper, biometric or app?', 'What are your overtime, holiday and absence rules?', 'Do clients pay hourly, daily or monthly, and do rates differ by trade or project?', 'Who approves quotations, allocations, payroll and invoices?', 'How do you work with sub-suppliers and pay them?', 'Do you need to keep an existing accounting system, or replace it?', 'Which languages are needed, including for supervisors?', 'What must be in the first release, and what can wait?'];
V.discussion = () => head('Discussion points', 'Your answers decide what the full system should do. Notes stay in this browser only; nobody else can see them.', btn('notes-copy', 'Copy all notes', {}, 'primary')) +
  `<ol class="questions">${QUESTIONS.map((q, i) => `<li class="card"><label for="note-${i}">${i + 1}. ${esc(q)}</label><textarea id="note-${i}" data-input="note" data-i="${i}" rows="3" placeholder="Write notes here">${esc(notes[i] || '')}</textarea></li>`).join('')}</ol>`;

/* ============================================================
   5. Dialogs and messages
   ============================================================ */
const dlg = $('#dialog');
let onSubmit = null, toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3800); }
function openDialog(title, body, acts) {
  dlg.innerHTML = `<form method="dialog" class="form"><h2>${esc(title)}</h2>${body}<div class="acts end">${acts || '<button class="btn primary" value="close" formnovalidate>Close</button>'}</div></form>`;
  if (!dlg.open) dlg.showModal();
}
function ask(title, text, yes, fn) { onSubmit = fn; openDialog(title, `<p>${esc(text)}</p>`, `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${esc(yes)}</button>`); }
/* fields: [name, label, type, extra] where extra = {value, options, min, max, step, optional} */
function formDialog(title, fields, yes, fn) {
  onSubmit = fn;
  openDialog(title, fields.map(([n, label, type, x = {}]) => {
    const at = `name="${n}" id="d-${n}" ${x.optional ? '' : 'required'}`;
    const input = type === 'select' ? `<select ${at}>${options(x.options, x.value)}</select>` : `<input type="${type}" ${at} value="${esc(x.value ?? '')}" ${['min', 'max', 'step'].filter(k => x[k] !== undefined).map(k => `${k}="${x[k]}"`).join(' ')} ${type === 'text' ? 'maxlength="90" pattern=".*\\S.*" title="Please enter some text"' : ''}>`;
    return `<label>${esc(label)}${input}</label>`;
  }).join(''), `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${esc(yes)}</button>`);
}
dlg.addEventListener('close', () => {
  const fn = onSubmit; onSubmit = null;
  if (dlg.returnValue === 'ok' && fn) fn(Object.fromEntries(new FormData($('form', dlg))));
  dlg.returnValue = '';
});

/* ============================================================
   6. Actions
   ============================================================ */
const nav = to => { if (location.hash === '#/' + to) render(); else location.hash = '#/' + to; };
const done = msg => { commit(); render(); if (msg) toast(msg); };

function allocate(id) {
  const r = find('requests', id), left = remaining(r), before = { free: byStatus('Free').length, dep: byStatus('Deployed').length };
  const ids = [...picked].filter(w => worker(w).status === 'Free' && !blockReason(worker(w)) && left[worker(w).trade]-- > 0);
  if (!ids.length) return;
  ids.forEach(wid => { const w = worker(wid); w.status = 'Deployed'; w.projectId = r.projectId; w.history.push({ projectId: r.projectId, from: today(), to: null }); r.allocated.push(wid); });
  r.status = Object.values(remaining(r)).every(n => n <= 0) ? 'Fulfilled' : 'Part filled';
  const p = project(r.projectId); if (p.status === 'Mobilising') p.status = 'Active';
  delete drafts[sheetKey(p.id, today())];
  justAllocated = { id, n: ids.length, ...before }; picked = new Set();
  done(`${plural(ids.length, 'worker')} deployed. Request ${r.status.toLowerCase()}.`);
  scrollToEl($('#alloc-done'));
}
function autoPick(id) {
  picked = new Set(); pickedFor = id;
  Object.entries(remaining(find('requests', id))).forEach(([t, n]) => byStatus('Free').filter(w => w.trade === t && !blockReason(w)).slice(0, Math.max(0, n)).forEach(w => picked.add(w.id)));
}
function fill8(pid, d) { const dr = draftFor(pid, d); Object.entries(dr.entries).forEach(([wid, e]) => { if (!e.absent && !clash(wid, pid, d)) e.n = 8; }); dr.dirty = true; }
function saveSheet(pid, d) {
  const key = sheetKey(pid, d); if (lockOf(S.sheets[key])) return;
  const entries = draftFor(pid, d).entries;
  if (!Object.values(entries).some(e => e.absent || e.n || e.ot)) return toast('Enter hours or mark an absence before saving.');
  S.sheets[key] = { projectId: pid, date: d, invoiceId: null, runId: null, entries: JSON.parse(JSON.stringify(entries)) };
  delete drafts[key];
  done(`Attendance saved for ${project(pid).name}, ${date(d)}.`);
}
function createInvoice(pid, m) {
  const days = uninvoiced(pid, m), x = invoiceSums(pid, m); if (!x.net) return;
  const id = nextId('invoices', 'INV-', 4);
  days.forEach(s => { s.invoiceId = id; s.billMult = S.settings.overtime; });
  S.invoices.push({ id, projectId: pid, clientId: project(pid).clientId, month: m, issued: today(), due: addDays(today(), S.settings.terms), vatRate: S.settings.vat, multiplier: S.settings.overtime, lines: x.lines.map(({ workerId, projectId, trade, n, ot, rate, amount }) => ({ workerId, projectId, trade, n, ot, rate, amount })), net: x.net, vat: x.vat, total: x.total, payments: [] });
  commit(); toast(`${id} created: ${money(x.total)}.`); nav('finance/invoice/' + id);
}
function demob(w) { const h = w.history[w.history.length - 1]; h.to = today(); w.status = 'Free'; w.projectId = null; }
const setLeadStage = (id, stage) => { const l = find('leads', id); l.stage = stage; done(`${l.company} moved to ${stage}.`); };
function resetAll() {
  S = buildSeed(); Object.keys(drafts).forEach(k => delete drafts[k]); picked = new Set(); pickedFor = null; justAllocated = null;
  Object.assign(filters, { q: '', trade: '', status: '', invoice: '' }); save(STORE, S);
}
const contacts = { P: () => S.projects.filter(p => p.status !== 'Demobilised').map(p => [p.id, p.name]) };

const A = {
  skip: () => $('#main').focus(),
  menu: () => { const o = document.body.classList.toggle('menu'); $('#menu-btn').setAttribute('aria-expanded', o); if (o) $('#sidebar a').focus(); },
  'close-menu': () => closeMenu(),
  planned: d => openDialog('Planned for the full build', `<p>"${esc(d.feature)}" is not part of this prototype. It is planned for the full build, and we can discuss how it should work for you.</p>`),
  print: () => window.print(),
  reset: () => ask('Reset demo?', 'This restores the original sample data and clears every change made in this browser. Your discussion notes are kept.', 'Reset demo', () => { resetAll(); ui.tour = null; saveUi(); nav('dashboard'); toast('Sample data restored.'); }),

  'lead-next': d => setLeadStage(d.id, LEAD_STAGES[LEAD_STAGES.indexOf(find('leads', d.id).stage) + 1]),
  'lead-new': () => formDialog('Add lead', [['company', 'Company', 'text'], ['contact', 'Contact person', 'text'], ['need', 'What they need', 'text'], ['value', 'Estimated value (AED)', 'number', { min: 0, step: 1, value: 50000 }]], 'Add lead', f => { S.leads.push({ id: nextId('leads', 'L-'), ...f, value: +f.value, stage: 'New', created: today() }); done('Lead added.'); }),

  'quote-new': d => {
    const lead = d.lead && find('leads', d.lead);
    formDialog('New quotation', [...(lead ? [] : [['clientId', 'Client', 'select', { options: S.clients.map(c => [c.id, c.name]) }]]), ['projectName', 'Project name', 'text', { value: lead ? lead.company + ' project' : '' }], ['location', 'Location', 'text', { value: 'Dubai' }],
      ['t1', 'Trade', 'select', { options: TRADES }], ['q1', 'Number of workers', 'number', { min: 1, max: 200, step: 1, value: 4 }], ['r1', 'Client rate per hour (AED)', 'number', { min: 1, max: 200, step: 0.5, value: 17 }],
      ['t2', 'Second trade (optional)', 'select', { options: [['', 'None'], ...TRADES], optional: true }], ['q2', 'Number of workers, second trade', 'number', { min: 1, max: 200, step: 1, value: 2 }], ['r2', 'Client rate per hour, second trade (AED)', 'number', { min: 1, max: 200, step: 0.5, value: 13 }],
      ['hours', 'Expected hours per worker', 'number', { min: 1, max: 5000, step: 1, value: 208 }]], 'Save draft', f => {
      const id = nextId('quotations', 'Q-', 3), lines = [{ trade: f.t1, qty: +f.q1, rate: +f.r1 }];
      if (f.t2 && f.t2 !== f.t1) lines.push({ trade: f.t2, qty: +f.q2, rate: +f.r2 });
      S.quotations.push({ id, clientId: lead ? null : f.clientId, leadId: lead ? lead.id : null, projectName: f.projectName, location: f.location, lines, hours: +f.hours, status: 'Draft', date: today(), projectId: null });
      if (lead) lead.stage = 'Quotation';
      commit(); nav('sales/' + id); toast(`${id} saved as a draft.`);
    });
  },
  'quote-submit': d => { find('quotations', d.id).status = 'Awaiting approval'; done(`${d.id} sent for approval.`); },
  'quote-return': d => { find('quotations', d.id).status = 'Draft'; done(`${d.id} returned to draft.`); },
  'quote-approve': d => { find('quotations', d.id).status = 'Approved'; done(`${d.id} approved. You can now create the project.`); },
  'quote-project': d => {
    const q = find('quotations', d.id), id = nextId('projects', 'P-'); if (q.projectId) return;
    if (!q.clientId) { const l = find('leads', q.leadId); q.clientId = nextId('clients', 'C-'); S.clients.push({ id: q.clientId, name: l.company, contact: l.contact, phone: 'To be added', city: 'Dubai' }); l.stage = 'Won'; }
    S.projects.push({ id, name: q.projectName, clientId: q.clientId, location: q.location, status: 'Mobilising', start: today(), rates: { ...STANDARD_RATES, ...Object.fromEntries(q.lines.map(l => [l.trade, l.rate])) }, checklist: MOBILISATION_STEPS.map(() => false), quoteId: q.id });
    q.projectId = id;
    const rid = nextId('requests', 'R-'), needs = Object.fromEntries(q.lines.map(l => [l.trade, l.qty]));
    S.requests.push({ id: rid, projectId: id, title: `${q.projectName}: ${needText(needs)}`, needs, requested: today(), startDate: addDays(today(), 7), allocated: [], status: 'Open', note: `Created from quotation ${q.id}.` });
    commit(); nav('operations/project/' + id); toast(`Project created, with worker request ${rid} from the quotation.`);
  },

  'request-new': d => formDialog('New worker request', [['projectId', 'Project', 'select', { options: contacts.P(), value: d.project }], ['trade', 'Trade', 'select', { options: TRADES }], ['qty', 'Number of workers', 'number', { min: 1, max: 200, step: 1, value: 2 }], ['startDate', 'Start date', 'date', { value: addDays(today(), 3), min: today() }], ['note', 'Note', 'text', { optional: true }]], 'Create request', f => {
    const id = nextId('requests', 'R-'), needs = { [f.trade]: +f.qty };
    S.requests.push({ id, projectId: f.projectId, title: `${project(f.projectId).name}: ${needText(needs)}`, needs, requested: today(), startDate: f.startDate, allocated: [], status: 'Open', note: f.note || '-' });
    commit(); nav('operations/request/' + id); toast('Worker request created.');
  }),
  'auto-pick': d => { autoPick(d.id); render(); },
  allocate: d => allocate(d.id),
  demob: d => { const w = worker(d.id), p = project(w.projectId); ask('Demobilise worker?', `${w.name} leaves ${p.name} today and becomes Free. Saved hours are kept.`, 'Demobilise', () => { demob(w); done(`${w.name} is now Free.`); }); },
  'demob-all': d => { const p = project(d.id); ask('Demobilise project?', `All workers on ${p.name} become Free today and the project is closed. Saved hours can still be paid and invoiced.`, 'Demobilise project', () => { S.workers.filter(w => w.projectId === d.id).forEach(demob); p.status = 'Demobilised'; p.end = today(); done(`${p.name} demobilised.`); }); },

  fill8: d => { fill8(d.p, d.d); render(); toast('8 normal hours filled. Add overtime, then save.'); },
  'att-save': d => saveSheet(d.p, d.d),

  'filter-clear': () => { Object.assign(filters, { q: '', trade: '', status: '' }); nav('hr'); },
  'doc-renew': d => formDialog(`Record ${d.kind.toLowerCase()} renewal`, [['expiry', 'New expiry date', 'date', { value: addDays(today(), d.kind === 'Visa' ? 730 : 3650), min: addDays(today(), 1) }]], 'Save renewal', f => { worker(d.id)[d.field] = f.expiry; done(`${d.kind} updated for ${worker(d.id).name}.`); }),
  'leave-new': d => { const w = worker(d.id); if (w.status === 'Deployed') return openDialog('Worker is on a project', `<p>${esc(w.name)} is deployed to ${esc(project(w.projectId).name)}. In this prototype, demobilise the worker first, then record leave.</p>`);
    formDialog('Record leave', [['type', 'Leave type', 'select', { options: ['Annual leave', 'Sick leave', 'Unpaid leave'] }], ['to', 'Return date', 'date', { value: addDays(today(), 30), min: today() }]], 'Start leave today', f => { w.leave.push({ type: f.type, from: today(), to: f.to }); w.status = 'On leave'; done(`${w.name} is on leave.`); }); },
  'leave-end': d => { const w = worker(d.id), l = w.leave[w.leave.length - 1]; if (l && l.to > today()) l.to = today(); w.status = 'Free'; done(`${w.name} is back and Free.`); },
  'advance-new': d => formDialog('Record salary advance', [['amount', 'Amount (AED)', 'number', { min: 1, max: 10000, step: 1, value: 300 }], ['note', 'Reason', 'text']], 'Save advance', f => { worker(d.id).advances.push({ date: today(), amount: +f.amount, note: f.note }); done('Salary advance recorded.'); }),

  'pay-approve': d => ask('Approve payroll run?', `This approves all saved ${monthName(d.m)} hours that are not yet approved, for every project, and locks those days. Hours saved later go into the next run.`, 'Approve run', () => {
    const id = nextId('runs', 'PR-', 3); sheetsOf(s => s.date.startsWith(d.m) && !s.runId).forEach(s => { s.runId = id; s.costMult = S.settings.overtime; });
    S.runs.push({ id, month: d.m, approvedOn: today() }); done(`Payroll run ${id} approved.`); }),
  wps: d => {
    const by = groupBy(hourLines(sheetsOf(s => s.date.startsWith(d.m) && (!d.p || s.projectId === d.p)), 'cost').filter(l => !worker(l.workerId).supplierId), l => l.workerId);
    const rows = Object.entries(by).map(([id, ls]) => `SAMPLE,${id},${worker(id).name},${d.m},${sum(ls, l => l.amount).toFixed(2)}`);
    openDialog('WPS file preview', `<p class="notice"><b>Sample, not a valid bank file.</b> WPS is the UAE Wage Protection System. The real file needs your bank's format and approval.</p><pre>${esc(['TYPE,WORKER,NAME,MONTH,AMOUNT_AED', ...rows].join('\n'))}</pre><p class="hint">${rows.length ? 'Workers from suppliers are left out because the supplier pays them.' : 'No saved hours for this month yet.'}</p>`);
  },

  'lpo-new': d => formDialog('New purchase order (LPO)', [['supplierId', 'Supplier', 'select', { options: S.suppliers.map(s => [s.id, s.name]), value: d.supplier }], ['description', 'Description', 'text'], ['amount', 'Amount (AED)', 'number', { min: 1, step: 1, value: 10000 }]], 'Save draft', f => { S.lpos.push({ id: nextId('lpos', 'LPO-', 3), ...f, amount: +f.amount, date: today(), status: 'Draft' }); done('LPO saved as a draft.'); }),
  'lpo-next': d => { const l = find('lpos', d.id); l.status = l.status === 'Draft' ? 'Issued' : 'Received'; done(`${l.id}: ${l.status.toLowerCase()}.`); },

  'invoice-create': d => createInvoice(d.p, d.m),
  'pay-new': d => { const i = find('invoices', d.id), b = balance(i); formDialog(`Record payment for ${i.id}`, [['amount', `Amount (AED), balance ${num(b)}`, 'number', { min: 0.01, max: b, step: 0.01, value: b }], ['date', 'Date received', 'date', { value: today(), max: today(), min: i.issued }], ['method', 'Method', 'select', { options: ['Bank transfer', 'Cheque', 'Cash'] }]], 'Record payment', f => { i.payments.push({ ...f, amount: r2(+f.amount) }); done(`Payment recorded. ${i.id} is ${invStatus(i).toLowerCase()}.`); }); },

  'complaint-new': () => formDialog('Add complaint', [['campId', 'Camp', 'select', { options: S.camps.map(c => [c.id, c.name]) }], ['room', 'Room', 'text', { value: 'A1' }], ['subject', 'Complaint', 'text']], 'Add complaint', f => { S.complaints.push({ id: nextId('complaints', 'CMP-'), ...f, date: today(), status: 'Open' }); done('Complaint added.'); }),
  'complaint-close': d => { find('complaints', d.id).status = 'Resolved'; done(`${d.id} resolved.`); },

  'notes-copy': async () => {
    const text = `${APP_NAME}: discussion notes, ${date(today())}\n\n` + QUESTIONS.map((q, i) => `${i + 1}. ${q}\n${(notes[i] || '').trim() || '(no notes)'}`).join('\n\n');
    try { await navigator.clipboard.writeText(text); toast('All notes copied.'); }
    catch (e) { openDialog('Copy your notes', `<p>The browser did not allow automatic copying. Select the text below and copy it.</p><textarea rows="12" readonly>${esc(text)}</textarea>`); $('textarea', dlg).select(); }
  },

  'tour-start': () => {
    const start = () => { ui.tour = 0; saveUi(); justAllocated = null; nav(TOUR[0].route()); };
    if (find('requests', 'R-01').status === 'Open' && !drafts[sheetKey('P-01', today())] && project('P-01').status === 'Mobilising') return start();
    ask('Start the demo again?', 'The Marina Tower story has already been used in this browser. Restore the sample data to run it from the beginning. Your discussion notes are kept.', 'Restore and start', () => { resetAll(); start(); });
  },
  'tour-back': () => moveTour(-1),
  'tour-next': () => { const s = TOUR[ui.tour]; if (s.done && !s.done()) { tourMsg = s.todo; return drawTour(); } moveTour(1); },
  'tour-do': () => { TOUR[ui.tour].auto(); drawTour(); },
  'tour-show': () => nav(TOUR[ui.tour].route()),
  'tour-exit': () => { ui.tour = null; saveUi(); render(); toast('Demo closed. Start it again from the dashboard.'); },
  'tour-finish': () => { ui.tour = null; saveUi(); nav('discussion'); }
};

const C = { // select, checkbox and date changes
  filter: el => { filters[el.dataset.key] = el.value; if (/^#\/(hr\/status|finance\/unpaid)/.test(location.hash)) nav(location.hash.split('/')[1]); else render(); },
  'lead-stage': el => setLeadStage(el.dataset.id, el.value),
  pick: el => { el.checked ? picked.add(el.dataset.id) : picked.delete(el.dataset.id); render(); },
  mob: el => { project(el.dataset.id).checklist[+el.dataset.i] = el.checked; done(); },
  'att-go': () => nav(`attendance/${$('#att-p').value}/${$('#att-d').value || today()}`),
  absent: el => { const dr = currentDraft(), e = dr.entries[el.dataset.w]; e.absent = el.checked; if (e.absent) e.n = e.ot = 0; dr.dirty = true; render(); },
  'pay-go': () => nav(`payroll/${$('#pay-m').value}/${$('#pay-p').value}`)
};
const currentDraft = () => draftFor($('#att-p').value, $('#att-d').value);
const I = { // typing
  filter: el => { filters[el.dataset.key] = el.value; render(); },
  note: el => { notes[el.dataset.i] = el.value; save(NOTES, notes); },
  hours: el => {
    const dr = currentDraft(), v = Math.min(8, Math.max(0, Math.round((+el.value || 0) * 2) / 2));
    dr.entries[el.dataset.w][el.dataset.f] = v; dr.dirty = true;
    ['n', 'ot'].forEach(f => { $('#tot-' + f).textContent = hrs(Object.values(dr.entries).reduce((a, e) => a + e[f], 0)); });
  }
};
document.addEventListener('click', e => {
  if (e.target.closest('#sidebar a')) closeMenu();
  const el = e.target.closest('[data-action]'); if (!el) return;
  if (el.tagName === 'A') e.preventDefault();
  A[el.dataset.action](el.dataset);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.change) C[el.dataset.change](el);
  if (el.dataset.input === 'hours') { const v = currentDraft().entries[el.dataset.w][el.dataset.f]; if (+el.value !== v) toast('Hours are limited to 0 to 8 in half-hour steps. Extra time goes in Overtime.'); el.value = v; }
});
document.addEventListener('input', e => { const f = e.target.dataset.input; if (f) I[f](e.target); });
document.addEventListener('toggle', e => { const m = e.target.dataset?.about; if (m && ui.tour === null) { ui.aboutClosed[m] = !e.target.open; saveUi(); } }, true);
document.addEventListener('submit', e => { if (e.target.dataset.form !== 'settings') return; e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); S.settings = { company: f.company.trim() || S.settings.company, overtime: +f.overtime, vat: +f.vat, terms: +f.terms }; done('Settings saved.'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

/* ============================================================
   7. Guided tour
   ============================================================ */
let tourMsg = '';
const storySheets = () => sheetsOf(s => s.projectId === 'P-01');
const storyMonth = () => (storySheets()[0]?.date || today()).slice(0, 7);
const storyInvoice = () => S.invoices.find(i => i.projectId === 'P-01');
const TOUR = [
  { title: 'Open the client request', route: () => 'operations', at: '[data-tour="R-01"]', what: 'Find "Marina Tower: 6 masons and 4 helpers" and open it.', why: 'Every job starts with a clear request, not a phone call someone may forget.' },
  { title: 'See who is available', route: () => 'operations/request/R-01', at: '#match', what: 'Only free masons and helpers are listed. Look for the greyed-out workers: their visa has expired.', why: 'The system stops you from sending a worker with expired papers to a site.' },
  { title: 'Allocate 10 workers', route: () => 'operations/request/R-01', at: () => find('requests', 'R-01').status === 'Fulfilled' ? '#alloc-done' : '#alloc-bar', what: 'Tick 6 masons and 4 helpers, or press "Select suggested workers". Then confirm.', why: 'Workers become Deployed, the request is Fulfilled and the dashboard updates at once.',
    done: () => find('requests', 'R-01').status === 'Fulfilled', todo: 'Allocate all 10 workers first, or press "Do it for me".', auto: () => { autoPick('R-01'); allocate('R-01'); } },
  { title: 'Record attendance', route: () => 'attendance/P-01/' + (storySheets()[0]?.date || today()), at: '#att', what: 'Press "Fill 8 hours for all", type overtime for two workers, then save.', why: 'Hours are entered once and used for both salaries and the client invoice.',
    done: () => storySheets().length > 0, todo: 'Save the attendance first, or press "Do it for me".', auto: () => { const d = today(); if (!Object.values(draftFor('P-01', d).entries).some(e => e.n)) fill8('P-01', d); const es = Object.values(draftFor('P-01', d).entries); if (!es.some(e => e.ot)) es.slice(0, 2).forEach(e => { e.ot = 2; }); saveSheet('P-01', d); } },
  { title: 'Check payroll', route: () => `payroll/${storyMonth()}/P-01`, at: '#pay', what: 'The hours you saved are already here. Cost = normal hours x rate + overtime hours x rate x multiplier.', why: 'No retyping from paper, so fewer salary mistakes and disputes.' },
  { title: 'Create the client invoice', route: () => storyInvoice() ? 'finance/invoice/' + storyInvoice().id : `finance/new/P-01/${storyMonth()}`, at: () => storyInvoice() ? '#invoice' : '#inv-new', what: 'The same hours, now at the client\'s billing rates, plus VAT. Press "Create invoice".', why: 'You bill every hour worked, and you can bill it the same day.',
    done: () => !!storyInvoice(), todo: 'Create the invoice first, or press "Do it for me".', auto: () => createInvoice('P-01', storyMonth()) },
  { title: 'See what the job earns', route: () => 'operations/project/P-01', at: '#margin', what: 'Billing before VAT, minus worker cost, gives the project margin before overheads.', why: 'You see which projects make money while there is still time to act.' }
];
function moveTour(by) { tourMsg = ''; ui.tour += by; saveUi(); nav(TOUR[ui.tour].route()); }
function scrollToEl(el) {
  if (!el) return;
  const top = $('#topbar').offsetHeight + 12, tour = $('#tour'), bottom = !tour.hidden && getComputedStyle(tour).bottom === '0px' && innerWidth <= 1000 ? tour.offsetHeight : 0;
  const r = el.getBoundingClientRect(), room = innerHeight - top - bottom;
  window.scrollTo({ top: Math.max(0, scrollY + r.top - top - (r.height < room ? Math.min(60, (room - r.height) / 2) : 0)), behavior: 'instant' });
}
function drawTour(scroll) {
  const el = $('#tour'), on = ui.tour !== null && !!TOUR[ui.tour];
  document.body.classList.toggle('touring', on); el.hidden = !on;
  $$('.spot').forEach(x => x.classList.remove('spot'));
  if (!on) { document.body.style.removeProperty('--tour-h'); return; }
  const s = TOUR[ui.tour], here = location.hash.replace(/\/$/, '') === '#/' + s.route(), ok = s.done && s.done(), last = ui.tour === TOUR.length - 1;
  if (ok) tourMsg = '';
  el.innerHTML = `<div class="t-top"><span>Step ${ui.tour + 1} of ${TOUR.length}</span>${btn('tour-exit', 'Exit', {}, 'link')}</div><div class="t-bar"><i style="width:${(ui.tour + 1) / TOUR.length * 100}%"></i></div>
    <h2>${s.title}</h2><p><b>What to do</b>${esc(s.what)}</p><p><b>Why it matters</b>${esc(s.why)}</p>
    ${ok ? '<p class="t-ok">Done. Press Next to continue.</p>' : tourMsg ? `<p class="t-msg" role="alert">${esc(tourMsg)}</p>` : ''}
    ${!here ? btn('tour-show', 'Return to this step\'s screen', {}, 'accent') : s.auto && !ok ? btn('tour-do', 'Do it for me', {}, 'ghost') : ''}
    <div class="t-nav">${ui.tour ? btn('tour-back', 'Back', {}, 'ghost') : '<span></span>'}${last ? btn('tour-finish', 'Finish', {}, 'accent') : btn('tour-next', 'Next', {}, 'accent')}</div>`;
  document.body.style.setProperty('--tour-h', el.offsetHeight + 'px');
  if (here) { const t = $(typeof s.at === 'function' ? s.at() : s.at) || $('#main .card'); if (t) { t.classList.add('spot'); if (scroll) scrollToEl(t); } }
}

/* ============================================================
   8. Frame and routing
   ============================================================ */
const MENU = [['', [['dashboard', 'Dashboard', 'M3 12h7V3H3zM14 21h7v-9h-7zM14 8h7V3h-7zM3 21h7v-5H3z']]],
  ['Win work', [['crm', 'CRM', 'M4 20c0-4 3-6 6-6s6 2 6 6M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 8h4M19 6v4'], ['sales', 'Sales', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3']]],
  ['Run work', [['operations', 'Operations', 'M3 18h18M5 18v-3a7 7 0 0 1 14 0v3M10 8.500V5h4v3.500'], ['attendance', 'Attendance', 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4'], ['hr', 'HR', 'M3 5h18v14H3zM8.500 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4M5.500 16c0-3 6-3 6 0M14 10h4M14 14h4'], ['suppliers', 'Suppliers', 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4']]],
  ['Money', [['payroll', 'Payroll', 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 9v0M18 15v0'], ['finance', 'Finance', 'M4 20V10M10 20V4M16 20v-8M21 20H3']]],
  ['Control', [['admin', 'Administration', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4']]],
  ['Guide', [['how-it-works', 'How it works', 'M4 4h6v6H4zM14 14h6v6h-6zM10 7h7v7'], ['discussion', 'Discussion points', 'M4 4h16v12H10l-5 4v-4H4z']]]];
function closeMenu() { document.body.classList.remove('menu'); $('#menu-btn')?.setAttribute('aria-expanded', 'false'); }
function drawFrame(mod) {
  $('#sidebar').innerHTML = `<a class="brand" href="#/dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M5 18v-3a7 7 0 0 1 14 0v3M10 8.500V5h4v3.500"/></svg><span>${esc(APP_NAME)}</span></a><nav>${MENU.map(([g, items]) => `${g ? `<h3>${g}</h3>` : ''}${items.map(([k, t, d]) => `<a href="#/${k}" ${k === mod ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${t}</a>`).join('')}`).join('')}</nav>`;
  $('#topbar').innerHTML = `<button type="button" class="btn" id="menu-btn" data-action="menu" aria-expanded="false" aria-controls="sidebar">Menu</button><span class="sample">Prototype - sample data</span><span class="co">${esc(S.settings.company)}</span>${btn('reset', 'Reset demo')}`;
}
let lastHash = null, lastMod = null;
function render() {
  const hash = location.hash, moved = hash !== lastHash; lastHash = hash;
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean), mod = parts[0] || 'dashboard', main = $('#main');
  if (mod !== lastMod) { Object.assign(filters, { q: '', trade: '', status: '', invoice: '' }); lastMod = mod; }
  // Opening the request from the list moves the tour on by itself.
  if (moved && ui.tour === 0 && hash === '#/operations/request/R-01') { ui.tour = 1; saveUi(); }
  if (moved && justAllocated && !hash.includes('request/' + justAllocated.id)) justAllocated = null;
  const act = document.activeElement, keep = !moved && act?.id && main.contains(act) ? act.id : null, caret = keep && act.type === 'search' ? act.selectionStart : null;
  const scrolls = moved ? [] : $$('.tbl', main).map(t => t.scrollLeft);
  drawFrame(mod);
  main.innerHTML = Object.hasOwn(V, mod) ? V[mod](...parts.slice(1)) : head('Page not found', 'This address does not match any screen.', go('dashboard', 'Go to dashboard', 'primary'));
  document.title = `${($('h1', main)?.textContent || '')} | ${APP_NAME}`;
  if (moved) { closeMenu(); window.scrollTo(0, 0); if (act !== document.body) main.focus({ preventScroll: true }); }
  else { $$('.tbl', main).forEach((t, i) => { t.scrollLeft = scrolls[i] || 0; }); if (keep) { const f = $('#' + keep); f?.focus({ preventScroll: true }); if (caret !== null) f?.setSelectionRange(caret, caret); } }
  if (moved) tourMsg = '';
  drawTour(moved);
}
addEventListener('hashchange', render);
addEventListener('resize', () => { if (ui.tour !== null) document.body.style.setProperty('--tour-h', $('#tour').offsetHeight + 'px'); });
if (!location.hash) history.replaceState(null, '', '#/dashboard');
render();
