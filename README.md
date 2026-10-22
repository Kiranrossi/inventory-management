# Modulr Stock

Stock, work orders and reordering for Modulr Homes. Upload an Infurnia work
order, check what it needs, confirm, and the stock is deducted, with a full
history of who changed what.

Built with Next.js, Supabase (database, logins, file storage) and shadcn/ui.
Runs entirely on free tiers.

## How it is put together

- **Stock is a ledger.** Every change (opening stock, receipt, work order,
  reversal, recount) is a row in `stock_movements`, which can never be edited
  or deleted. The figure on screen is the running total of that ledger.
- **Only database functions change stock.** `confirm_work_order`,
  `reverse_work_order`, `receive_stock` and `set_stock_level` each run as one
  transaction and lock the products they touch, so two people confirming at the
  same moment can't oversell or corrupt a figure.
- **The database enforces access**, not just the screens. Signed-out visitors
  see nothing. New sign-ups see nothing until the owner approves them. Staff
  can't change stock figures, edit products or reverse work orders.
- **Roles:** the first person to sign up becomes the **owner**. Everyone after
  that joins as **staff** once the owner approves them under Settings → Team.
- **Shortages:** if a work order needs more than is in stock, staff are
  stopped. The owner may confirm anyway; the product then shows as "below zero,
  needs a recount".

## Setting it up (one time, about 10 minutes)

1. **Create a free Supabase project** at <https://supabase.com/dashboard>.
   Pick the region closest to the workshop (e.g. Mumbai).
2. **Create the database.** In the project, open **SQL Editor** and run each
   file in `supabase/migrations/` **in order** (copy, paste, Run):
   1. `20261022000100_schema.sql`
   2. `20261022000200_stock_functions.sql`
   3. `20261022000300_access_rules.sql`
   4. …and every later file in that folder, oldest first.
3. **Login settings.** Go to **Authentication → Sign In / Providers → Email**
   and switch **off** "Confirm email". The free plan can only send a few emails
   an hour, and the owner's approval already protects the app.
4. **Connect the app.** Copy `.env.example` to `.env.local` and fill in the
   project URL and **publishable** key (Project Settings → API keys).
   The secret key is only needed for the optional email below; never put it
   in a `NEXT_PUBLIC_` variable.
5. **Run it:**

   ```bash
   npm install
   npm run dev
   ```

   Open <http://localhost:3000>, choose **Create an account**, and sign up
   yourself first: that account becomes the owner.

## Daily low-stock email (optional)

Owners get an email when a product newly runs low, and a weekly reminder
while anything stays low (`app/api/cron/low-stock`, scheduled in
`vercel.json`). It needs, on the server only:

- `SUPABASE_SECRET_KEY`: Supabase → Project Settings → API Keys → Secret keys
- `RESEND_API_KEY`: a free [Resend](https://resend.com) account. Until you
  verify a domain in Resend, mail only reaches the address you signed up with.
- `CRON_SECRET`: any long random text (Vercel sends it with the daily call)

Settings → Notifications shows what's missing and has a "send now" button.

## Going online (free)

1. Push this repository to a **private** GitHub repository.
2. In [Vercel](https://vercel.com/new), import it (Hobby plan). Before the
   first deploy, add the environment variables from `.env.local`
   (Settings → Environment Variables; pasting the whole file works).
   Set `NEXT_PUBLIC_APP_URL` to the Vercel address.
3. Supabase → Authentication → URL Configuration: set **Site URL** to the
   Vercel address.
4. Google Cloud → Credentials → the OAuth client: add the Vercel address to
   **Authorized JavaScript origins** (and to the API key's allowed websites,
   if restricted).
5. GitHub → the repository → Settings → Secrets and variables → Actions:
   add `SUPABASE_DB_URL` (Supabase → Connect → Session pooler, with the
   database password) for the nightly backup in `.github/workflows/backup.yml`.

`vercel.json` runs the app in Mumbai (next to the database) and schedules
the daily low-stock check, which also keeps the free Supabase project awake.

## Checks

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # database tests: runs the real migrations on a local Postgres
```

The database tests create and drop a throwaway database called
`modulr_stock_test` on your local Postgres (socket in `/tmp`; set `PGHOST`,
`PGPORT`, `PGUSER` to use another). They cover access rules, every stock
function, shortages, reversals, the append-only ledger and two people
confirming at the same moment.

## Free-tier notes

- Supabase pauses a free project after 7 days without any activity. The
  daily low-stock check and the nightly backup both keep it awake.
- Vercel's free Hobby plan will host the app.
