# DocuLedger

A secure web app for managing supplier invoices and credit notes. Staff upload a document, AI reads the main fields, a person checks them, and the document goes through a 3-stage approval before it is counted in reports.

**Live site:** https://doculedger-akd9.onrender.com

The site runs on a free Render plan, so if nobody has used it for 15 minutes the first page load takes about a minute to wake up.

## Test logins

All five accounts use the same password, which is in my submission email (it is not stored in this repo).

| Role | Email | What it can do |
| --- | --- | --- |
| Admin | admin@doculedger.test | Everything: upload, approve any stage, delete any document, see all reports |
| Viewer | viewer@doculedger.test | Upload documents, track them, edit and resubmit rejected ones, read reports. Cannot approve |
| Reviewer | reviewer@doculedger.test | Approves or rejects at **stage 1** |
| Manager | manager@doculedger.test | Approves or rejects at **stage 2** |
| Finance | finance@doculedger.test | Approves or rejects at **stage 3** (final) |

**Quick way to try it:**
1. Log in as **viewer**, upload an invoice PDF, check the fields the AI filled in, and submit.
2. Log in as **reviewer**, then **manager**, then **finance**, and approve it at each stage. Each approver gets a notification (the bell in the top bar).
3. Try rejecting at any stage. A reason is required and the document returns to the uploader.
4. Log in as **admin** or any role and open **Reports**. Filter, download PDF or Excel, and click **AI insights**.

## What it does

- **Login and roles.** Five roles, enforced on the server. Hiding a button is never the only protection.
- **Upload page.** Accepts invoices and credit notes only (PDF, PNG or JPG, max 4 MB). Other file types, other documents and oversized files are rejected.
- **AI extraction.** Gemini reads the file and fills in vendor, invoice number, date, VAT and total. Low-confidence fields are highlighted. The user can correct everything before submitting.
- **Credit notes.** Stored as negative amounts, so they reduce every total in every report.
- **3-stage approval.** Reviewer, then Manager, then Finance. Any approver can reject, but must give a reason. A rejected document goes back to the uploader, who can fix it and resubmit. Statuses are Pending, Approved and Rejected.
- **Duplicate detection.** Warns about the same invoice number (even when written differently, like `INV-001` and `inv 001`), the same vendor and amount, and blocks the exact same file.
- **Audit trail.** Every submit, approval, rejection and resubmit is saved with who, when and their comment.
- **Notifications.** The next approver is notified in the app.
- **Reports.** Spend summary, vendor analysis, approval status, tax/VAT report and a document list. Filters: date range, vendor, type, status and amount. Each report downloads as **PDF** or **Excel**.
- **AI insights.** One click on any report gives short trends, anomalies and spending tips.

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, plain CSS |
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
│       ├── auth.js              login token, requireAuth, requireRole
│       ├── ai.js                Gemini calls with retry and backup model
│       ├── seed.js              creates the five test users
│       └── routes/
│           ├── authRoutes.js          login, logout, who am I
│           ├── documentRoutes.js      upload, edit, submit, duplicate checks
│           ├── workflowRoutes.js      list, approve, reject, delete, audit trail
│           ├── notificationRoutes.js  in-app notifications
│           ├── reportRoutes.js        the reports and the PDF/Excel exports
│           └── insightRoutes.js       AI insights on reports
└── frontend/
    └── src/
        ├── App.jsx, main.jsx, AuthContext.jsx, api.js, format.jsx, index.css
        ├── components/   Layout, ReviewForm, UploadPanel
        └── pages/        Login, Dashboard, Documents, DocumentDetail,
                          EditDocument, Reports
```

## Deployment (Render)

One Render web service. The build step installs both folders and builds the React app. The start step runs the Express server, which also serves the built React files, so there is only one URL. 

Environment variables on Render: `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY` and `NODE_ENV=production`.

## Security

- **Passwords** are hashed with bcrypt. Wrong email and wrong password give the same error message.
- **Login** uses a JWT stored in an httpOnly cookie (JavaScript cannot read it), `sameSite=lax`, and `secure` in production. The login lifetime is one number in `backend/src/auth.js`.
- **Login rate limit:** 20 attempts per 15 minutes per IP. AI insights are limited to 10 per minute.
- **Roles are checked on the server** for every route, including which approval stage a person may act on.
- **Input** is validated with Zod. All SQL uses parameters, never string-joined user text.
- **Uploads:** the real file type is read from the file content, not the file name. Size is limited to 4 MB. Files are only ever shown back to logged-in users with access.
- **Helmet** adds protective HTTP headers.
- **Secrets** live in `.env` and Render environment variables only.
- **AI safety:** report data sent to the AI is marked as information, not instructions. AI answers must match a fixed shape before they are shown.

## Design decisions

These are choices I made on purpose.

- **Admin has full control.** Admin can approve any stage, including all three stages of one document, and can delete any document. In a real company I would probably split this up, but I treated Admin as the owner of the system. This is an exception to the rule "the same user may not approve more than one stage of a document", which still applies to every other role.
- **Only Admin and Viewer upload.** Reviewer, Manager and Finance never upload, so nobody can approve their own submission (separation of duties).
- **Each stage has its own role.** Stage 1 Reviewer, stage 2 Manager, stage 3 Finance. Admin can act on any stage.
- **Rejected documents can be edited and resubmitted** by the uploader. The approval count then starts again, so approvers are not locked out by their earlier approvals.
- **Drafts are private.** A document that is uploaded but not yet submitted is only visible to the uploader and Admin, and is never counted in reports.
- **Delete is permanent.** An uploader can delete their own Draft or Rejected documents, and Admin can delete any. The document and its history are removed. With more time I would change this to a soft delete.
- **Reports default to "All statuses"** so nothing is hidden by a default filter. Amount filters use the size of the amount, so a credit note of -R 425 matches "min 400".
- **The AI never does the maths.** Totals, months and "rose or fell" wording are worked out by code and handed to the AI, which only writes the sentences.

## Known limits

- `INV01` and `INV001` are not treated as the same invoice number. `INV-001` and `inv 001` are.
- Vendors are grouped by exact name, so "Acme" and "Acme (Pty) Ltd" show as two vendors.
- One person with two accounts could get around the one-stage-per-document rule. Linking accounts to real staff records would fix that.
- Notifications are in the app only, not email.
- Users are created by the seed script. There is no user management page yet.
- The free Render site sleeps after 15 minutes, and Google's AI can be busy for a moment. The app retries by itself, then tries a backup model.

## AI model and cost

Extraction and insights use `gemini-3.5-flash-lite`, with `gemini-3.6-flash` as the backup. A document uses about 750 input and 180 output tokens, which is roughly a tenth of a US cent at paid rates and free on the free tier.

## What I would improve with another week

Automated tests for the approval and duplicate rules, email notifications, soft delete, smarter vendor and invoice-number matching, a user management page, and virus scanning of uploads.