# DocuLedger

A secure web app for managing supplier invoices and credit notes. Staff upload a document, AI reads the main details, and the document goes through a 3-stage approval before it is counted in reports. Home and Insights pages show charts and AI-written insights.

**Live site:** https://doculedger-akd9.onrender.com

The site runs on a free Render plan, so if nobody has used it for 15 minutes the first page load takes about a minute to wake up.

<a id="video-demonstration"></a>
## 🎥 Video Demonstration

<a href="https://youtu.be/yzIARk7yKy4?si=OVvOj5A-ViywJMOM" target="_blank">
  <img src="https://img.shields.io/badge/Watch%20Demo%20Video-FF0000?style=for-the-badge&logo=youtube&logoColor=white&labelColor=FF0000" alt="Watch Demo Video" />
</a>

## Test logins

All five accounts use the same password, which is in my submission email (it is not stored in this repo). Only one person can use an account at a time (see "One person per account" below).

| Role | Email | What it can do |
| --- | --- | --- |
| Admin | admin@doculedger.test | Everything: upload, approve any stage, delete any document, see all reports |
| Viewer | viewer@doculedger.test | Upload documents, track them, resubmit rejected ones, see reports and insights. Cannot approve |
| Reviewer | reviewer@doculedger.test | Approves or rejects at **stage 1** |
| Manager | manager@doculedger.test | Approves or rejects at **stage 2** |
| Finance | finance@doculedger.test | Approves or rejects at **stage 3** (final) |

**Quick way to try it:**
1. Log in as **viewer**, open **Documents**, upload an invoice PDF (rand invoices only). The details the AI read are shown and cannot be edited. Click **Submit for approval**.
2. Log in as **reviewer**. A popup and the bell in the top bar tell you a document is waiting. Open it and approve. Do the same as **manager**, then **finance**.
3. Try rejecting at any stage. A reason is required and the document returns to the uploader, who can resubmit it as it is or delete it.
4. Log in as any role and look at **Home** (blocks, charts and two AI insights), **Reports** (filters, charts, PDF and Excel downloads) and **Insights** (all the AI insights).

## What it does

- **Login and roles.** Five roles, enforced on the server. Hiding a button is never the only protection. A login lasts one hour.
- **One person per account.** While someone is actively using an account, a second login is refused. Logging out frees it at once, and a closed tab frees it by itself after about 2 minutes.
- **Home.** Summary blocks (what is waiting for you, approved, rejected, net spend, net VAT), a monthly spend chart, a status chart and the latest AI insights.
- **Documents and upload.** The upload box and the document list are on one page. Accepts invoices and credit notes only (PDF, PNG or JPG, max 4 MB). Other file types, other documents and oversized files are rejected.
- **AI extraction.** Gemini reads the file and fills in vendor, invoice number, date, VAT and total. The details are **read-only**: nobody can edit them. Low-confidence or missing details are flagged. If something is wrong, the uploader discards the upload and sends a clearer file.
- **Rand only.** The AI also reads the currency. Invoices in another currency are refused with a clear message, so every total stays correct.
- **Credit notes.** Stored as negative amounts, so they reduce every total in every report.
- **3-stage approval.** Reviewer, then Manager, then Finance. Any approver can reject, but must give a reason. A rejected document goes back to the uploader. Statuses are Draft (not yet submitted), Pending, Approved and Rejected.
- **Duplicate detection.** Warns about the same invoice number (even when written differently, like `INV-001` and `inv 001`), the same vendor and amount, and blocks the exact same file.
- **Audit trail.** Every upload, submit, approval, rejection and resubmit is saved with who, when and their comment.
- **Notifications.** The next approver gets a popup and an entry in the bell in the top bar. The app checks for new ones every 15 seconds.
- **Reports.** Spend summary, vendor analysis, approval status, tax/VAT report and a document list, each with a chart. Filters: date range, vendor, type, status and amount. Each report downloads as **PDF** or **Excel**.
- **Insights page.** The AI writes trends, anomalies and spending insights on its own, including a note about credit notes. It follows the same filters. Refresh runs it again.

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, plain CSS, hand-built charts (no chart library) |
| Backend | Node.js, Express 5 |
| Database | PostgreSQL on Neon, plain SQL with `pg` |
| AI | Google Gemini (`@google/genai`) |
| Login | bcryptjs password hashing, JWT in an httpOnly cookie |
| Safety | Zod, helmet, express-rate-limit, multer, file-type |
| Exports | pdfkit (PDF), exceljs (Excel) |
| Hosting | Render (one service: Express serves the built React app) |

## Project structure

```
doculedger/
├── backend/
│   └── src/
│       ├── server.js            starts the server and connects the routes
│       ├── db.js                database connection
│       ├── auth.js              login token, one-session rule, requireAuth, requireRole
│       ├── ai.js                Gemini calls with retry and backup model
│       ├── seed.js              creates the five test users
│       └── routes/
│           ├── authRoutes.js          login, logout, who am I
│           ├── documentRoutes.js      upload, submit, duplicate checks (no editing)
│           ├── workflowRoutes.js      list, approve, reject, delete, audit trail
│           ├── notificationRoutes.js  in-app notifications
│           ├── reportRoutes.js        the reports and the PDF/Excel exports
│           └── insightRoutes.js       AI insights (code does the maths, AI writes)
└── frontend/
    └── src/
        ├── App.jsx, main.jsx, AuthContext.jsx, api.js, format.jsx, index.css
        ├── components/   Layout (top bar and popups), UploadPanel, ReviewForm,
        │                 StatBlocks, Charts, InsightsCard
        └── pages/        Login, Dashboard (Home), Documents, DocumentDetail,
                          Reports, Insights
```

## Run it on your computer

You need Node.js and a free PostgreSQL database (I use Neon).

1. In the `backend` folder, create a file called `.env` with: `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY` and `SEED_PASSWORD` (the password for the five test users). This file is never committed.
2. <!-- CHECK: how the tables are created (a schema.sql file, or the seed script?) --> Create the database tables, then create the test users: `npm run seed`.
3. Start the backend: `npm run dev` (in `backend`). Start the frontend: `npm run dev` (in `frontend`) and open the address it prints.

## Deployment (Render)

One Render web service. The build step installs both folders and builds the React app. The start step runs the Express server, which also serves the built React files, so there is only one URL.

<!-- CHECK: write the exact Build Command and Start Command from your Render settings -->

Environment variables on Render: `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY` and `NODE_ENV=production`.

## Security

- **Passwords** are hashed with bcrypt. Wrong email and wrong password give the same error message.
- **Login** uses a JWT stored in an httpOnly cookie (JavaScript cannot read it), `sameSite=lax`, and `secure` in production. It lasts one hour. The lifetime is one number in `backend/src/auth.js`.
- **One session per account.** Each login gets its own session id, saved on the user and checked on every request. The check is a single database update, so two logins at the same moment cannot both get in.
- **Rate limits:** 20 login attempts per 15 minutes per IP. AI insights are limited to 40 per minute.
- **Roles are checked on the server** for every route, including which approval stage a person may act on.
- **Details cannot be edited.** The server refuses any edit request (error 405), so a hand-made request cannot change an amount.
- **Input** is validated with Zod. All SQL uses parameters, never string-joined user text.
- **Uploads:** the real file type is read from the file content, not the file name. Size is limited to 4 MB. Files are only ever shown back to logged-in users with access.
- **Helmet** adds protective HTTP headers.
- **Secrets** live in `.env` and Render environment variables only.
- **AI safety:** report data sent to the AI is marked as information, not instructions. AI answers must match a fixed shape before they are shown.

## Design decisions

These are choices I made on purpose.

- **Extracted details are read-only.** This came from feedback on the first version. The task email says the user should "review and correct" the details. I chose the opposite on purpose: what the AI read is what gets approved, and nobody can change a number afterwards. The user still sees the details before submitting, with warnings for low-confidence or missing ones. If something is wrong, they use **Discard and upload again**. A document missing the vendor, invoice number, date or total cannot be submitted.
- **Rejected documents** go back to the uploader, who can resubmit them as they are or delete them and upload a corrected file. The approval count starts again, so approvers are not locked out by their earlier approvals.
- **Admin has full control.** Admin can approve any stage, including all three stages of one document, and can delete any document. In a real company I would probably split this up, but I treated Admin as the owner of the system. This is an exception to the rule "the same user may not approve more than one stage of a document", which still applies to every other role.
- **Only Admin and Viewer upload.** Reviewer, Manager and Finance never upload, so nobody can approve their own submission (separation of duties).
- **Each stage has its own role.** Stage 1 Reviewer, stage 2 Manager, stage 3 Finance. Admin can act on any stage.
- **Drafts are private.** A document that is uploaded but not yet submitted is only visible to the uploader and Admin, and is never counted in reports.
- **Delete is permanent.** An uploader can delete their own Draft or Rejected documents, and Admin can delete any. The document and its history are removed. With more time I would change this to a soft delete.
- **Rand only.** Every total is in rand, so a document in another currency is refused instead of being counted at the wrong value.
- **One person per account, by activity.** A second login is refused only while the first person is active (the page checks in every 15 seconds). I chose this over "block until logout" so a closed tab can never lock an account for long.
- **The AI never does the maths.** Totals, months and "rose or fell" wording are worked out by code and handed to the AI, which only writes the sentences. Answers are kept for 30 minutes so repeat visits cost nothing.
- **Reports default to "All statuses"** so nothing is hidden by a default filter. Amount filters use the size of the amount, so a credit note of -R 425 matches "min 400". Reports have no AI text. The AI insights live on their own page.

## Known limits

- Because details are read-only, a wrong AI reading means deleting the document and uploading a clearer file.
- Only rand invoices are supported. Blurry photos, handwriting and PDFs with several invoices in one file may not read well.
- `INV01` and `INV001` are not treated as the same invoice number. `INV-001` and `inv 001` are.
- Vendors are grouped by exact name, so "Acme" and "Acme (Pty) Ltd" show as two vendors.
- One person with two accounts could get around the one-stage-per-document rule. Linking accounts to real staff records would fix that.
- The one-person-per-account rule means two people sharing a test login at the same time can block each other for up to 2 minutes. It is one switch (`SINGLE_SESSION`) in `backend/src/auth.js`.
- Notifications are in the app only, not email.
- After the one-hour login ends, an open page may show an error until it is refreshed.
- Users are created by the seed script. There is no user management page yet.
- The free Render site sleeps after 15 minutes, and Google's AI can be busy for a moment. The app retries by itself, then tries a backup model.

## AI model and cost

Extraction and insights use `gemini-3.5-flash-lite`, with `gemini-3.6-flash` as the backup. A document uses about 750 input and 180 output tokens, which is roughly a tenth of a US cent at paid rates and free on the free tier.

## What I would improve with another week

Automated tests for the approval, duplicate and report rules, email notifications, safe corrections of AI mistakes with an audit record, multi-currency support, soft delete, smarter vendor and invoice-number matching, a user management page, and virus scanning of uploads.
