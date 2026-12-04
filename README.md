# Opervia

A mobile-friendly React + Vite app for customer invoices, payments, a receivables ledger, and everyday expenses. Supabase provides authentication, PostgreSQL, and the backend API. There is no separate Node server to deploy.

## Run locally

Requires Node.js 20.19+ (or a supported newer LTS).

```powershell
npm ci
npm run dev
```

Open http://localhost:5173 and choose **Explore the demo**. Demo transactions are fictional, inspired by the supplied paper invoice format. The example business details are editable. Demo changes only live in memory and disappear on reload/exit; they never reach Supabase.

## Connect your Supabase project

Project: `vlgapyuvtwygstwwogps`.

1. In your [Supabase project dashboard](https://supabase.com/dashboard/project/vlgapyuvtwygstwwogps), open **SQL Editor → New query**. Paste the complete contents of [the database migration](supabase/migrations/202609130001_opervia.sql) and run it **once**. It creates five tables, ownership policies, and three validated write functions. It makes no changes to existing tables with other names; if those five names already exist, stop and inspect before adapting the migration.
2. In **Settings → API Keys**, copy the **publishable key** (`sb_publishable_…`). The legacy `anon` key also works. Do not use `service_role`, a secret API key, your database password, or a personal access token in this app.
3. Copy `.env.example` to `.env.local` and fill in the publishable key:

   ```dotenv
   VITE_SUPABASE_URL=https://vlgapyuvtwygstwwogps.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
   ```

4. In **Authentication**, enable the email/password provider, keep email confirmation enabled, and set a minimum password length of **12**. Enable leaked-password protection if available on your plan. Keep anonymous sign-ins disabled.
5. In **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173` for local testing. Add both `http://localhost:5173` and `http://localhost:5173/?recovery=1` to the redirect allowlist. After deployment, set Site URL to the final HTTPS origin and allow that exact origin plus its `/?recovery=1` reset URL. The PKCE email flow must be completed in the same browser that requested it.
6. Set up **custom SMTP** in Authentication for reliable confirmation and password-reset email. Supabase's default mailer is for testing and restricts delivery to authorized project team addresses. Configure your mail provider and verified sender domain in the dashboard; no SMTP secrets go in the frontend.
7. Restart `npm run dev`. Create your Opervia account, confirm your email, and sign in. Your GitHub login to the **Supabase dashboard** is separate from your **Opervia account**.
8. Open **Settings** in Opervia and save your real business details before creating the first invoice. Add a customer, create a small test invoice, record a payment, and verify those records in the Supabase table editor.

For an owner-only production app, create and confirm the owner account, then disable new user sign-ups in Supabase. Each account otherwise gets a separate private workspace; separate staff accounts do not share books in this version.

Official setup references: [API keys](https://supabase.com/docs/guides/getting-started/api-keys), [password authentication](https://supabase.com/docs/guides/auth/passwords), [password security](https://supabase.com/docs/guides/auth/password-security), [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), and [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Everyday use

- **Navigation:** four places, the same on phone and desktop: **Home**, **Invoices**, **Customers** and **Money** (plus Settings). Expenses is a tab inside Money; Customer balances is a tab inside Customers. A new workspace shows a three-step checklist on Home (business details, first customer, first invoice) until it is done.
- **Money:** every received payment and recorded expense appears in date order, with invoice references/payment methods, expense details, income, expense, and running net cash. Search and date filters update both rows and totals; CSV exports include every matching row across all pages. Income means actual payments received, including deposits and opening-balance settlements; unpaid invoices are not included. Filtered running net cash starts at zero and is not a bank balance or profit. This uses the existing cash-ledger API and requires no new migration.
- **Faster expense entry:** record up to 50 expenses in one batch, duplicate an entry, or reuse a previous expense. New entries inherit the last date and category. **Save & add more** keeps the sheet open for the next receipt. The batch saves in one database statement, and retrying uses the same IDs to avoid duplicates. Unfinished entries are saved per signed-in account on this device and survive closing the app, reloading, and signing out. Android uses native Preferences; browsers use local storage. A saved batch clears its draft only after success. Storage failures show a warning. Demo drafts remain in memory. No new database migration is required.
- **Phone layouts:** readable 16px inputs, numeric keyboards, full-screen forms with reachable save actions, collapsible filters, and card layouts for invoices, expenses, and ledger entries. Unsaved customer and expense edits prompt before closing. Settings saves stay above the bottom navigation. The password field has a show/hide control.
- **Invoices:** add customers, quantities with up to three decimals, units, prices, optional sections (e.g. Kitchen / Bar), notes, tax rate, and an optional deposit. Amounts use MUR and decimal rounding to cents. Tax defaults to zero; enter only a rate applicable to your business.
- **Blank invoice:** print an empty sheet with your business details and fourteen rows for handwriting. It creates no invoice number and no ledger entry.
- **Print / Save PDF:** opens your browser's print dialog. Select A4 and Save as PDF; disable browser headers/footers for a clean invoice. Long invoices continue across pages.
- **Payments:** use **Receive payment** on Home, Money, or a customer's account. Unpaid invoices and balances from before Opervia appear in one list; opened from an account, it starts on that customer. Receive part or all of what is owed. Settled and void invoices cannot be selected. Payment history is loaded before showing a live invoice balance. Tap a transaction to open its invoice or expense; opening-balance payments show their own details.
- **Send on WhatsApp:** open an invoice and tap **Send on WhatsApp**. Opervia makes an A4 PDF of the same sheet that prints (about a second, on the device; nothing is uploaded) and opens the phone's share sheet with a short message: the amount, what is still due, and your bank details if saved. Choose WhatsApp, or email, or anything else listed. A desktop browser without a share sheet downloads the PDF and opens WhatsApp with the message ready, to attach it there.
- **Who's late:** a tab in Customers. Overdue invoices, grouped by customer and sorted oldest first, with what is past due in four age bands (1–30, 31–60, 61–90, over 90 days). **Remind on WhatsApp** writes a polite reminder listing each late invoice and its total; customers with a saved phone number get a call button. Local Mauritian numbers (7 or 8 digits) are sent to WhatsApp as +230. Balances from before Opervia have no due date and are never counted as late.
- **Credit notes:** an invoice with money against it cannot be edited, voided or deleted. To correct it, open it and tap **Credit note**: enter the amount (up to what is still owed), the date and a reason. It gets its own number (CN-1001, ...), reduces the balance everywhere, appears in the customer’s account, and prints or sends on WhatsApp like an invoice. The invoice itself never changes. Money already received that should not have been is a refund, which this version does not record. Needs migration `202612040001_credit_notes_and_periods.sql`; until it is run, the button does not appear.
- **This month on Home:** received, spent and net cash movement for the current month, each compared with last month, plus what was billed. **All time** switches back. Outstanding is always the balance today. Uses the same migration; without it, Home shows all-time figures.
- **Weak signal:** if a save fails because there is no connection, everything typed stays on screen and the save goes through by itself when the signal returns. A banner says when the device is offline. Every save carries its own id, so a retry never records anything twice. Invoices are not stored offline: an invoice number comes from the server, so a new invoice needs the connection to be issued.
- **PDFs:** invoices and credit notes are sent as real text PDFs (selectable and searchable, a few kilobytes), drawn from the same details as the printed sheet.
- **Customers:** tap a customer to open their account: what they owe, every entry, and Receive payment, New invoice, Print statement and Edit details. **Customer balances** (a tab in Customers) shows invoices, opening balances and payments for everyone, with customer filtering, running receivables balance, and CSV export. Expenses are shown separately and are not customer debt. The dashboard's net cash movement is received payments minus recorded expenses; it is not profit.
- **Customers / Settings:** store your trading name, optional proprietor name, individual or company BRN, address, telephone, email, and optional bank name, account holder and account number. Account numbers are stored as text to preserve leading zeros. Business and bank details appear on new invoices and blank sheets; issued invoices retain their original snapshots. Real business details are entered through Settings, never seeded in source code. These fields use the existing private business profile JSON; no additional database migration is needed.
- **Void:** an unpaid invoice can be voided, remains in history, and is excluded from balances. An invoice with payments cannot be voided.

## Security and financial integrity

- All five tables have row-level security based on `auth.uid()`. Anonymous users have no table access. Customers and business profiles allow only owner-scoped writes.
- Invoice and payment tables cannot be directly written by browser roles. The RPC functions derive the owner from the authenticated token, compute totals on the server, validate amounts/dates, and copy trusted customer/business details from the database.
- Invoice creation and the initial deposit run in one transaction. Payment and void operations lock their invoice row. UUID-based idempotency prevents duplicated writes when a request is retried. Invoice numbering uses a PostgreSQL sequence; numbers are global and gaps are possible.
- The frontend uses only a publishable key. Auth sessions are managed by Supabase in browser storage. React escapes displayed text; no arbitrary HTML rendering is used. Production header files include CSP, framing restrictions, HTTPS-only policy, and MIME sniffing protection.
- Unpaid invoices can be corrected, voided, or deleted subject to server checks; paid invoices remain protected. Expenses can be corrected or deleted with confirmation. This version does not implement credit notes, refunds, shared staff workspaces, bank reconciliation, inventory, VAT filing, or full double-entry accounting. Expense drafts are local recovery copies, not cloud backups.
- Configure managed database backups and periodically test restoration. CSV exports are useful records but are not a complete database backup. Sign out on shared devices.

## Deploy

Build command: `npm run build`. Output directory: `dist`. Set the two `VITE_…` environment variables in the hosting provider **before building**. Deploy the static output over HTTPS. Vercel configuration and Netlify-compatible `_headers` are included. If using another host, apply equivalent response headers and rewrite unknown paths to `index.html`.

Update Supabase's Site URL / redirect allowlist after deployment. Run a live signup, confirmation, login, password-reset, invoice and payment smoke test against the actual hosted project before using real records. Those hosted flows require your project connection and were not verified by the local tests.

## Verification

```powershell
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

`npm test` checks decimal arithmetic and runs the actual SQL migration in PGlite (embedded PostgreSQL), testing two-account isolation, anonymous denial, unauthorized writes, server totals, deposit rollback, payment limits, idempotency, snapshot preservation, and void rules. PGlite tests use a small `auth.uid()` fixture; they do not substitute for testing Supabase Auth or concurrent sessions against the hosted project.

Playwright checks desktop and mobile demo workflows: customer creation, fractional invoice with tax/deposit, settlement, customer balances, combined transactions, the printable customer statement, CSV download, blank sheet, printing CSS, search, expense recording, voiding, and demo exit. The blank sheet, a completed invoice and a statement are each rendered to a real A4 PDF and asserted to fit one page. Screenshots are written to `test-results/`.

Signed-in tests with mocked API responses also cover invoice payment history, settlement, transaction links, cancelled lookups, expense recovery across reload/sign-out, and failed-save recovery.

Mobile entry checks cover 320px, 390px, and 430px widths, dark mode, reduced motion, shortened viewports simulating keyboard space, expense batches and validation, unsaved-edit protection, and repeated opening-balance payments. Browser emulation does not substitute for checking a physical iOS or Android keyboard. Database tests also verify atomic batch rollback, ownership, and duplicate-free retries.

## Android app (Capacitor)

Opervia ships as an Android app that wraps the same build Vercel serves. The web
app is unchanged: every native path is gated behind `isNative()` in
[`src/lib/platform.ts`](src/lib/platform.ts), so the browser build behaves
exactly as it did before Capacitor was added.

### Build it

Requires a JDK 17+ on `PATH` (Android Studio bundles one) and the Android SDK.

```powershell
npm run android:sync   # build the web app and copy it into android/
npm run android:open   # open the project in Android Studio
npm run android:run    # build and run on a connected device or emulator
```

Run `android:sync` after every web change; the native project serves a copied
build, not your dev server.

### What is native, and why

- **Printing.** Android's WebView does not implement `window.print()`, and the
  printed A4 invoice is the deliverable. Opervia bridges directly to Android's
  `PrintManager` in
  [`PrintPlugin.java`](android/app/src/main/java/io/novity/opervia/PrintPlugin.java)
  (~40 lines, no third-party dependency, A4 media size). The system sheet it
  opens includes **Save as PDF**. The page's existing `@media print` rules and
  `@page { size: A4 }` produce the same output as the browser.
- **CSV export.** A WebView has no download manager, so `a[download]` fails
  silently. Native builds write the file to Documents and offer it through the
  system share sheet.
- **Sessions.** A WebView can evict `localStorage`, which would sign the owner
  out mid-day. Native builds persist the Supabase session through
  `@capacitor/preferences` instead. Web still uses `localStorage`, so existing
  sessions keep working.
- **Back button.** Android's hardware back closes a stacked dialog, then a
  dialog, then returns to Overview, and only then leaves the app — so it can
  never discard a half-typed invoice by accident.

### Required Supabase setting

Confirmation and password-reset emails must be able to return to the app. In
**Authentication → URL Configuration**, add these to the redirect allowlist
alongside your existing web URLs:

```
io.novity.opervia://auth
io.novity.opervia://auth/?recovery=1
```

The matching intent filter is already declared in `AndroidManifest.xml`, and the
PKCE code exchange is handled in [`src/lib/native.ts`](src/lib/native.ts).
Without the allowlist entries, sign-up confirmation will fail in the app while
continuing to work on the web.

### iOS

Not set up. `npx cap add ios` requires macOS with Xcode and CocoaPods, which
cannot run on Windows. The web and shared native code are already
platform-agnostic; iOS additionally needs a Swift equivalent of `PrintPlugin`
(`UIPrintInteractionController`) and a Universal Link or custom-scheme entry for
the same auth redirects. `printDocument()` returns `false` on any platform
without a print path, and the UI says so rather than appearing to do nothing.

### App identity

`appId` is `io.novity.opervia`. **This is permanent once published to Play** —
change it in `capacitor.config.json`, `AndroidManifest.xml`, the Java package
path, and `AUTH_SCHEME` before the first store upload if you want a different
one.
