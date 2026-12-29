# Build task: Manpower ERP clickable prototype

Build a clickable, front-end-only prototype of an ERP for a UAE labour supply company (a business that employs workers and hires them out to client projects). I am showing it to a client in a meeting this afternoon, to discuss the project. Work autonomously: do not stop to ask questions, make sensible choices, and list your assumptions at the end.

## What success looks like

- The client can follow one story from start to finish: client requests workers -> workers are allocated -> attendance is recorded -> payroll and invoice are produced.
- Every screen explains itself, so the client can also explore the link alone.
- It works from a public Netlify URL on a laptop and a phone.

If time runs short, protect this order: (1) the end-to-end demo story, (2) the guide, (3) dashboard, (4) remaining modules as simple list screens.

## Technical rules

- Static site: one `index.html`, one `styles.css`, one `app.js`, plus `data.js` for sample data. Plain HTML, CSS and JavaScript. No build step, backend, login or API keys.
- Use hash routes (`#/dashboard`, `#/workers`) so refresh and shared links work on Netlify.
- Keep state in memory and mirror it to localStorage inside try/catch. Add a "Reset demo" button that restores the sample data.
- All links and buttons must do something. If a feature is not built, show a short "Planned for the full build" message instead of a dead button.
- Add `<meta name="robots" content="noindex">`.

## Branding and content

- Working name: "Manpower ERP Prototype". Keep the name in one constant so I can change it.
- Design it originally. Do not copy the logo, text, screenshots or layout of Euclidz or any other vendor, and do not mention them.
- Show a small "Prototype - sample data" label on every page.
- Use only invented people, companies and document numbers. No real passport or Emirates ID numbers.
- Currency AED, dates DD MMM YYYY, English interface.
- Style: clean business software, left sidebar, top bar, readable tables, coloured status badges with text labels. On phones the sidebar becomes a menu and tables scroll inside their own container.

## Sample data

Create consistent, linked data:
- 40 workers: ID, name, nationality, trade (mason, carpenter, electrician, plumber, steel fixer, helper), status (Free, Deployed, On leave), basic hourly cost, camp and room, passport and visa expiry dates. At least 16 Free, including at least 6 masons and 5 helpers. Make 5 documents expire within 30 days of today, calculated from the current date.
- 5 clients, 6 projects, 3 suppliers, 2 camps, 4 leads, 4 quotations, 5 worker requests, 6 invoices.
- Each project has a client billing rate per hour for each trade. Overtime multiplier for cost and billing: 1.25, stored as an editable setting and labelled "example rule, to be confirmed".

Dashboard figures must be calculated from this data, never typed in by hand.

## Screens

1. **Dashboard**: total workers, deployed, free, documents expiring in 30 days, open worker requests, unpaid invoices. Workers by project, and an alerts list whose items link to the relevant record.
2. **CRM**: leads in pipeline stages, move a lead between stages, client list.
3. **Sales**: quotations with Draft / Awaiting approval / Approved states, an approve button, and "Create project" from an approved quotation.
4. **Operations**: worker requests, allocation, project mobilisation and demobilisation, free worker list. This is the core of the product, so give it the most care.
5. **Attendance**: choose project and date, enter normal and overtime hours for each worker, mark absent, save.
6. **HR**: worker list with search and filters; worker profile with documents, contract, leave, salary advance and deployment history.
7. **Payroll**: calculate from saved attendance, show the breakdown per worker, approve the run. Include a "WPS file" button that shows a preview marked "sample, not a valid bank file".
8. **Suppliers**: supplier list, workers supplied, purchase orders (LPOs).
9. **Finance**: invoices created from attendance, payment status, record a payment, simple receivables aging. VAT at 5% as an editable setting.
10. **Administration**: camps with occupancy, complaints, company settings, document expiry reminders.

## The demo story (must work completely)

1. Open request "Marina Tower: 6 masons and 4 helpers", status Open.
2. Allocation screen shows matching Free workers. Workers with an expired visa cannot be selected and the reason is shown.
3. Select 10 workers and confirm. They become Deployed, the request becomes Fulfilled, and the dashboard changes.
4. Open attendance for that project and use "Fill 8 hours for all", then add overtime for two workers and save.
5. Open payroll: those hours appear with cost = normal hours x cost rate + overtime hours x cost rate x multiplier.
6. Create the client invoice: the same hours at billing rates, plus VAT.
7. Show the project margin: billing before VAT minus worker cost, labelled "before overheads".

## The guide

- **Guided tour**: a "Start demo" button on the dashboard walks through the seven steps above. A small panel shows the step number, what to do, why it matters, with Back, Next and Exit. It must navigate to the right screen and never cover the control being explained.
- **"About this section" panel** on every module, collapsible, with four short parts: What it does / Who uses it / What comes in / Where it goes next.
- **"How it works" page**: a flow diagram of Lead -> Quotation -> Project -> Worker request -> Allocation -> Attendance -> Payroll and Invoice -> Payment. Each step links to its screen.
- **"Discussion points" page**: the questions below, each with a notes box saved in the browser and a "Copy all notes" button.

Discussion points:
1. How many workers, clients, camps and companies do you manage?
2. What do you use today, and what causes the most trouble?
3. How is attendance collected: supervisor, paper, biometric or app?
4. What are your overtime, holiday and absence rules?
5. Do clients pay hourly, daily or monthly, and do rates differ by trade or project?
6. Who approves quotations, allocations, payroll and invoices?
7. How do you work with sub-suppliers and pay them?
8. Do you need to keep an existing accounting system, or replace it?
9. Which languages are needed, including for supervisors?
10. What must be in the first release, and what can wait?

## Check before finishing

- Run the full demo story in a browser from a fresh reset, and check the payroll, invoice and VAT arithmetic by hand for one worker.
- Open every route, refresh on an inner page, and test at 390px and 1440px width.
- No console errors, dead buttons or placeholder text.

## Deploy to Netlify

- If the Netlify CLI is signed in, run `netlify deploy --prod --dir=.` from the site folder, creating a new site. Do not overwrite an existing site.
- If it is not signed in, do not ask me for credentials. Give me the finished folder and tell me to drag it onto https://app.netlify.com/drop.
- Open the live URL and repeat the demo story there.

Finish with: the live URL (or folder path), a 5-line script for presenting it, your assumptions, and anything that does not work.
