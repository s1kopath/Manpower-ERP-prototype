# Manpower ERP Prototype

A clickable, front-end-only prototype of an ERP for a labour supply company: a business that employs workers and hires them out to client projects.

It follows one job from start to finish: a client requests workers, workers are allocated, attendance is recorded, and payroll and the client invoice are produced from the same hours.

> **Prototype with sample data.** All people, companies and document numbers are invented. The payroll file and invoices are examples, not valid bank or tax documents.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

To run it on a local server instead:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Try the demo

Press **Start demo** on the dashboard. A guided tour walks through seven steps:

1. Open the client request
2. See which workers are available
3. Allocate 10 workers
4. Record attendance
5. Check payroll
6. Create the client invoice
7. See the project margin

**Reset demo** in the top bar restores the sample data. Discussion notes are kept.

## What is included

| Area | Screens |
|---|---|
| Win work | CRM, Sales |
| Run work | Operations, Attendance, HR, Suppliers |
| Money | Payroll, Finance |
| Control | Dashboard, Administration |
| Guide | How it works, Discussion points |

Features that are not built show a "Planned for the full build" message.

## How amounts are calculated

- **Worker cost** = normal hours x cost rate + overtime hours x cost rate x overtime multiplier
- **Client billing** = the same hours x the project's billing rate for each trade, plus VAT
- **Project margin** = billing before VAT - worker cost, before overheads

The overtime multiplier (1.25) and VAT rate (5%) can be changed under **Administration > Company settings**. The multiplier is an example rule, to be confirmed.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell |
| `styles.css` | Layout and styling, including phone and print |
| `data.js` | Product name, sample data and date helpers |
| `app.js` | Calculations, screens, actions, guided tour and routing |

To rename the product, change `APP_NAME` at the top of `data.js`.

## Publish it

The site is static and works on any static host.

- **Netlify:** drag a folder containing the four files above onto https://app.netlify.com/drop.
- **GitHub Pages:** in **Settings > Pages**, deploy from the `main` branch and the `/ (root)` folder.

## Limits

- There is no backend or login. Changes are saved only in the visitor's own browser and are not shared between devices.
- Salary advances are recorded but not deducted from pay.
- The page asks search engines not to index it, but anyone with the link can open it.
