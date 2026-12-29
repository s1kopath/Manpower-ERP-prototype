/* Sample data. Every person, company and document number here is invented.
   Dates are calculated from today, so the demo always looks current. */

// Change the product name here. It is used everywhere from this one constant.
const APP_NAME = 'Manpower ERP Prototype';

const TRADES = ['Mason', 'Carpenter', 'Electrician', 'Plumber', 'Steel fixer', 'Helper'];
const LEAD_STAGES = ['New', 'Contacted', 'Site visit', 'Quotation', 'Won', 'Lost'];
const STANDARD_RATES = { 'Mason': 17, 'Carpenter': 18, 'Electrician': 21, 'Plumber': 20, 'Steel fixer': 18, 'Helper': 13 };
const MOBILISATION_STEPS = ['Accommodation confirmed', 'Transport arranged', 'Site passes issued', 'Safety gear handed over'];

/* ---------- date helpers (local time, ISO yyyy-mm-dd strings) ---------- */
const pad2 = n => String(n).padStart(2, '0');
const toISO = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => toISO(new Date());
const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);
const monthStart = offset => { const d = new Date(); return toISO(new Date(d.getFullYear(), d.getMonth() + offset, 1)); };
const monthEnd = offset => addDays(monthStart(offset + 1), -1);

function buildSeed() {
  const now = today();
  const day = n => addDays(now, n);

  const settings = { company: 'Sample Labour Supply LLC', overtime: 1.25, vat: 5, terms: 30 };

  const camps = [
    { id: 'CAMP-A', name: 'Camp A', area: 'Al Quoz', rooms: 7, beds: 4 },
    { id: 'CAMP-B', name: 'Camp B', area: 'Jebel Ali', rooms: 6, beds: 4 }
  ];

  const suppliers = [
    { id: 'S-01', name: 'Quillhand Manpower LLC', contact: 'Tomas Verrin', phone: '+971 00 000 0101', trades: 'Masons, helpers' },
    { id: 'S-02', name: 'Sunmarrow Labour Services', contact: 'Hadi Rostani', phone: '+971 00 000 0102', trades: 'Steel fixers, helpers' },
    { id: 'S-03', name: 'Corvane Workforce LLC', contact: 'Leena Marsh', phone: '+971 00 000 0103', trades: 'Electricians, plumbers' }
  ];

  const clients = [
    { id: 'C-01', name: 'Harbourfern Contracting LLC', contact: 'Omar Sallow', phone: '+971 00 000 0201', city: 'Dubai' },
    { id: 'C-02', name: 'Dunearch Builders LLC', contact: 'Priya Vantan', phone: '+971 00 000 0202', city: 'Sharjah' },
    { id: 'C-03', name: 'Bluequill Construction LLC', contact: 'Karim Osterley', phone: '+971 00 000 0203', city: 'Abu Dhabi' },
    { id: 'C-04', name: 'Sandlark Interiors LLC', contact: 'Maya Fennick', phone: '+971 00 000 0204', city: 'Dubai' },
    { id: 'C-05', name: 'Northquay Logistics LLC', contact: 'Sami Holdren', phone: '+971 00 000 0205', city: 'Dubai' }
  ];

  const rates = extra => Object.fromEntries(TRADES.map(t => [t, STANDARD_RATES[t] + extra]));
  const all = MOBILISATION_STEPS.map(() => true);
  const projects = [
    { id: 'P-01', name: 'Marina Tower', clientId: 'C-01', location: 'Dubai Marina', status: 'Mobilising', start: now, rates: rates(1), checklist: [true, true, false, false], quoteId: 'Q-101' },
    { id: 'P-02', name: 'Palm Grove Villas', clientId: 'C-01', location: 'Al Barsha', status: 'Active', start: monthStart(-2), rates: rates(0), checklist: all.slice() },
    { id: 'P-03', name: 'Airport Road Warehouse', clientId: 'C-05', location: 'Umm Ramool', status: 'Active', start: monthStart(-2), rates: rates(1), checklist: all.slice() },
    { id: 'P-04', name: 'Creekside School', clientId: 'C-02', location: 'Al Khan', status: 'Active', start: monthStart(-1), rates: rates(2), checklist: all.slice() },
    { id: 'P-05', name: 'Palmcrest Clinic Fit-out', clientId: 'C-04', location: 'Jumeirah', status: 'Active', start: addDays(monthStart(-1), 14), rates: rates(3), checklist: all.slice() },
    { id: 'P-06', name: 'Quayline Car Park', clientId: 'C-03', location: 'Al Reem', status: 'Demobilised', start: monthStart(-3), end: monthEnd(-3), rates: rates(0), checklist: all.slice() }
  ];

  /* name | nationality | trade | status or project | cost per hour | supplier | visa days | passport days */
  const people = [
    ['Rafiq Molandar', 'Bangladesh', 'Mason', 'Free', 9.5, '', 410, 900],
    ['Suresh Kandivel', 'India', 'Mason', 'Free', 10, '', 325, 1210],
    ['Imtiaz Barwala', 'Pakistan', 'Mason', 'Free', 9.5, 'S-01', 288, 640],
    ['Dil Bahadur Thokar', 'Nepal', 'Mason', 'Free', 10, '', 512, 1430],
    ['Jahid Sikandor', 'Bangladesh', 'Mason', 'Free', 9, 'S-01', 190, 720],
    ['Mahesh Pallikar', 'India', 'Mason', 'Free', 10.5, '', 604, 1105],
    ['Naveed Gulzaman', 'Pakistan', 'Mason', 'Free', 9.5, '', 233, 830],
    ['Kamal Harindar', 'Sri Lanka', 'Mason', 'Free', 9.5, '', -12, 540],
    ['Bimal Rautela', 'Nepal', 'Helper', 'Free', 6.5, '', 365, 980],
    ['Shafiul Barendra', 'Bangladesh', 'Helper', 'Free', 6.5, 'S-01', 274, 1300],
    ['Ganesh Morvekar', 'India', 'Helper', 'Free', 7, '', 451, 760],
    ['Tariq Mehrabad', 'Pakistan', 'Helper', 'Free', 6.5, '', 301, 1150],
    ['Prem Lal Basneta', 'Nepal', 'Helper', 'Free', 7, 'S-02', 556, 890],
    ['Alomgir Haoladar', 'Bangladesh', 'Helper', 'Free', 6.5, '', -5, 610],
    ['Joel Marquino', 'Philippines', 'Carpenter', 'Free', 11, '', 28, 1020],
    ['Vinod Chelakkar', 'India', 'Carpenter', 'Free', 10.5, '', 380, 700],
    ['Ariel Domingue', 'Philippines', 'Electrician', 'Free', 13, 'S-03', 420, 1340],
    ['Rashid Kohistar', 'Pakistan', 'Plumber', 'Free', 12, '', 266, 930],
    ['Nuwan Perakoon', 'Sri Lanka', 'Steel fixer', 'Free', 11, '', 347, 815],
    ['Babul Mridhar', 'Bangladesh', 'Mason', 'P-02', 9.5, '', 9, 770],
    ['Ramesh Yadappa', 'India', 'Mason', 'P-02', 10, '', 398, 1260],
    ['Sohel Talukdari', 'Bangladesh', 'Helper', 'P-02', 6.5, '', 215, 690],
    ['Hari Prasad Ghimal', 'Nepal', 'Helper', 'P-02', 7, '', 487, 1015],
    ['Rodel Santivar', 'Philippines', 'Carpenter', 'P-02', 11, '', 330, 1190],
    ['Zubair Khattar', 'Pakistan', 'Steel fixer', 'P-02', 10.5, 'S-02', 252, 860],
    ['Lokesh Vettoor', 'India', 'Steel fixer', 'P-03', 11, '', 442, 16],
    ['Faisal Durrand', 'Pakistan', 'Steel fixer', 'P-03', 10.5, 'S-02', 310, 1080],
    ['Milon Sarkaria', 'Bangladesh', 'Mason', 'P-03', 9.5, '', 575, 940],
    ['Tek Raj Adhikar', 'Nepal', 'Helper', 'P-03', 6.5, '', 198, 1370],
    ['Rubel Akandal', 'Bangladesh', 'Helper', 'P-03', 6.5, 'S-01', 429, 655],
    ['Dennis Malabay', 'Philippines', 'Electrician', 'P-04', 13, '', 21, 1125],
    ['Arun Thevaril', 'India', 'Plumber', 'P-04', 12, 'S-03', 361, 790],
    ['Chaminda Welikal', 'Sri Lanka', 'Carpenter', 'P-04', 10.5, '', 283, 1240],
    ['Yousaf Pirzaman', 'Pakistan', 'Helper', 'P-04', 7, '', 504, 875],
    ['Joseph Kuruvath', 'India', 'Electrician', 'P-05', 13.5, '', 344, 1055],
    ['Noel Batangan', 'Philippines', 'Plumber', 'P-05', 12.5, '', 467, 710],
    ['Krishna Lamsala', 'Nepal', 'Helper', 'P-05', 7, '', 229, 1290],
    ['Anwar Choudhar', 'Bangladesh', 'Mason', 'On leave', 9.5, '', 392, 26],
    ['Dinesh Polawat', 'India', 'Helper', 'On leave', 6.5, '', 318, 965],
    ['Ruwan Jayakod', 'Sri Lanka', 'Carpenter', 'On leave', 10.5, '', 536, 1165]
  ];

  const projectById = Object.fromEntries(projects.map(p => [p.id, p]));
  const formerCarPark = [0, 1, 8, 9]; // these free workers finished Quayline Car Park
  const workers = people.map((p, i) => {
    const [name, nationality, trade, place, cost, supplierId, visaDays, passportDays] = p;
    const inA = i % 20 < 11;               // 22 workers in Camp A, 18 in Camp B
    const nInCamp = inA ? Math.floor(i / 20) * 11 + i % 20 : Math.floor(i / 20) * 9 + (i % 20 - 11);
    const onProject = place.startsWith('P-') ? place : null;
    const history = [];
    if (formerCarPark.includes(i)) history.push({ projectId: 'P-06', from: monthStart(-3), to: monthEnd(-3) });
    if (onProject) history.push({ projectId: onProject, from: projectById[onProject].start, to: null });
    const n = String(i + 1).padStart(3, '0');
    return {
      id: 'W-' + n, name, nationality, trade, status: onProject ? 'Deployed' : place, projectId: onProject, cost,
      supplierId: supplierId || null,
      campId: inA ? 'CAMP-A' : 'CAMP-B', room: (inA ? 'A' : 'B') + (Math.floor(nInCamp / 4) + 1),
      passportNo: 'SAMPLE-PP-' + n, passportExpiry: day(passportDays),
      visaNo: 'SAMPLE-VS-' + n, visaExpiry: day(visaDays),
      joined: addDays(monthStart(-5), -(i * 23)), contractEnd: day(240 + i * 9),
      leave: place === 'On leave' ? [{ type: 'Annual leave', from: day(-10 + (i - 37) * 3), to: day(12 + (i - 37) * 5) }] : [],
      advances: [3, 20, 28].includes(i) ? [{ date: day(-18), amount: 500, note: 'Family expenses' }] : [],
      history
    };
  });

  /* Attendance: Monday to Saturday from three months ago until yesterday. */
  const sheets = {};
  for (let d = monthStart(-3); d < now; d = addDays(d, 1)) {
    if (fromISO(d).getDay() === 0) continue;
    const dom = +d.slice(8);
    workers.forEach((w, wi) => w.history.forEach(h => {
      if (d < h.from || (h.to && d > h.to)) return;
      const key = h.projectId + '|' + d;
      const s = sheets[key] || (sheets[key] = { projectId: h.projectId, date: d, entries: {}, invoiceId: null, runId: null });
      const absent = (wi * 7 + dom) % 29 === 0;
      s.entries[w.id] = absent ? { n: 0, ot: 0, absent: true } : { n: 8, ot: (wi + dom) % 5 === 0 ? 2 : 0, absent: false };
    }));
  }

  /* Past months are already paid through approved payroll runs. */
  const runs = [-3, -2, -1].map((m, i) => ({ id: 'PR-' + (201 + i), month: monthStart(m).slice(0, 7), approvedOn: addDays(monthStart(m + 1), 1) }));
  Object.values(sheets).forEach(s => {
    const run = runs.find(r => r.month === s.date.slice(0, 7));
    if (run) { s.runId = run.id; s.costMult = settings.overtime; }
  });

  /* Invoices take their amounts from the attendance above. paid: share of the total already received. */
  const invoicePlan = [['P-06', -3, 0.6], ['P-02', -2, 1], ['P-03', -2, 0], ['P-02', -1, 0], ['P-03', -1, 0], ['P-04', -1, 1]];
  const invoices = invoicePlan.map(([projectId, m, paid], i) => {
    const id = 'INV-' + (1001 + i), month = monthStart(m).slice(0, 7), p = projectById[projectId];
    const issued = monthStart(m + 1), byWorker = {};
    Object.values(sheets).filter(s => s.projectId === projectId && s.date.startsWith(month)).forEach(s => {
      s.invoiceId = id; s.billMult = settings.overtime;
      Object.entries(s.entries).forEach(([wid, e]) => {
        const l = byWorker[wid] || (byWorker[wid] = { workerId: wid, n: 0, ot: 0, otw: 0 });
        l.n += e.n; l.ot += e.ot; l.otw += e.ot * settings.overtime;
      });
    });
    const lines = Object.values(byWorker).map(l => {
      const trade = workers.find(w => w.id === l.workerId).trade, rate = p.rates[trade];
      return { workerId: l.workerId, projectId, trade, n: l.n, ot: l.ot, rate, amount: Math.round((l.n + l.otw) * rate * 100) / 100 };
    });
    const net = Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
    const vat = Math.round(net * settings.vat) / 100, total = Math.round((net + vat) * 100) / 100;
    const amount = paid === 1 ? total : Math.round(total * paid / 100) * 100;
    return {
      id, projectId, clientId: p.clientId, month, issued, due: addDays(issued, settings.terms), vatRate: settings.vat, multiplier: settings.overtime,
      lines, net, vat, total, payments: amount ? [{ date: addDays(issued, 20) > now ? now : addDays(issued, 20), amount, method: 'Bank transfer' }] : []
    };
  });

  const onProjectIds = id => workers.filter(w => w.projectId === id).map(w => w.id);
  const requests = [
    { id: 'R-01', projectId: 'P-01', title: 'Marina Tower: 6 masons and 4 helpers', needs: { Mason: 6, Helper: 4 }, requested: day(-2), startDate: now, allocated: [], status: 'Open', note: 'Blockwork team for levels 3 to 6. Day shift.' },
    { id: 'R-02', projectId: 'P-02', title: 'Palm Grove Villas: starting team of 6', needs: { Mason: 2, Helper: 2, Carpenter: 1, 'Steel fixer': 1 }, requested: addDays(monthStart(-2), -8), startDate: monthStart(-2), allocated: onProjectIds('P-02'), status: 'Fulfilled', note: 'Villa structure works.' },
    { id: 'R-03', projectId: 'P-03', title: 'Airport Road Warehouse: slab team of 5', needs: { Mason: 1, Helper: 2, 'Steel fixer': 2 }, requested: addDays(monthStart(-2), -6), startDate: monthStart(-2), allocated: onProjectIds('P-03'), status: 'Fulfilled', note: 'Ground slab and loading bay.' },
    { id: 'R-04', projectId: 'P-04', title: 'Creekside School: 2 extra electricians', needs: { Electrician: 2 }, requested: day(-3), startDate: day(6), allocated: [], status: 'Open', note: 'Only one electrician is free, so a supplier may be needed.' },
    { id: 'R-05', projectId: 'P-05', title: 'Palmcrest Clinic: 1 plumber and 1 carpenter', needs: { Plumber: 1, Carpenter: 1 }, requested: day(-1), startDate: day(4), allocated: [], status: 'Open', note: 'Bathroom pods, second floor.' }
  ];

  const leads = [
    { id: 'L-01', company: 'Tidewell Facades LLC', contact: 'Iris Calloway', need: '12 helpers and 4 carpenters for a facade project', stage: 'New', value: 145000, created: day(-3) },
    { id: 'L-02', company: 'Mirefield Engineering', contact: 'Adnan Quorish', need: '8 steel fixers for 3 months', stage: 'Contacted', value: 118000, created: day(-9) },
    { id: 'L-03', company: 'Copperline Projects LLC', contact: 'Rhea Dastoor', need: '6 electricians and 6 plumbers', stage: 'Site visit', value: 205000, created: day(-16) },
    { id: 'L-04', company: 'Oakspur Developments', contact: 'Henry Tolmane', need: '10 masons for a boundary wall', stage: 'Quotation', value: 74000, created: day(-22) }
  ];

  /* hours = expected hours per worker for the whole job */
  const quotations = [
    { id: 'Q-101', clientId: 'C-01', leadId: null, projectName: 'Marina Tower', location: 'Dubai Marina', lines: [{ trade: 'Mason', qty: 6, rate: 18 }, { trade: 'Helper', qty: 4, rate: 14 }], hours: 624, status: 'Approved', date: day(-14), projectId: 'P-01' },
    { id: 'Q-102', clientId: null, leadId: 'L-04', projectName: 'Oakspur Boundary Wall', location: 'Al Warqa', lines: [{ trade: 'Mason', qty: 10, rate: 17 }], hours: 416, status: 'Awaiting approval', date: day(-4), projectId: null },
    { id: 'Q-103', clientId: 'C-03', leadId: null, projectName: 'Lagoon Walk Kiosks', location: 'Al Raha', lines: [{ trade: 'Carpenter', qty: 3, rate: 19 }, { trade: 'Helper', qty: 2, rate: 14 }], hours: 208, status: 'Draft', date: day(-1), projectId: null },
    { id: 'Q-104', clientId: 'C-02', leadId: null, projectName: 'Orchard Lane Townhouses', location: 'Muwaileh', lines: [{ trade: 'Mason', qty: 1, rate: 18 }, { trade: 'Steel fixer', qty: 1, rate: 19 }], hours: 416, status: 'Approved', date: day(-6), projectId: null }
  ];

  const lpos = [
    { id: 'LPO-301', supplierId: 'S-01', description: 'Supply of masons and helpers, 3 months', amount: 48500, date: addDays(monthStart(-2), 2), status: 'Received' },
    { id: 'LPO-302', supplierId: 'S-02', description: 'Supply of 2 steel fixers and 1 helper', amount: 21800, date: addDays(monthStart(-1), 1), status: 'Issued' },
    { id: 'LPO-303', supplierId: 'S-03', description: '1 electrician for Creekside School', amount: 9400, date: day(-1), status: 'Draft' }
  ];

  const complaints = [
    { id: 'CMP-01', campId: 'CAMP-A', room: 'A3', subject: 'Air conditioning not cooling', date: day(-2), status: 'Open' },
    { id: 'CMP-02', campId: 'CAMP-B', room: 'B1', subject: 'Water heater needs repair', date: day(-5), status: 'Open' },
    { id: 'CMP-03', campId: 'CAMP-A', room: 'A5', subject: 'Morning bus arrives late', date: day(-15), status: 'Resolved' }
  ];

  return { version: 1, seededOn: now, touched: false, settings, camps, suppliers, clients, projects, workers, sheets, runs, invoices, requests, leads, quotations, lpos, complaints };
}
