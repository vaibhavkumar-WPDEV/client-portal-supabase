# Client Portal: React + Supabase

A client portal where each client signs in and sees only their own projects, tasks, files and invoices. Staff see every client and can edit. Invoices are paid with Stripe Checkout, and project changes sync to Airtable.

**Live demo:** https://vaibhavkumar-wpdev.github.io/client-portal-supabase/

The demo runs free in your browser with sample data. Sign in as Alice or Ben (clients) or Sam (staff) and compare what each one can see. The "Data rules" page lets you try blocked actions, such as a client marking an invoice paid, and shows the database answer.

## What it shows

- **Row level security in Postgres.** Every table has policies, so the database itself decides what each user can read or change. A client cannot reach another client's data even by calling the API directly.
- **Private file storage.** Files go to a private bucket with one folder per organisation. Storage policies only allow access to your own folder.
- **Stripe Checkout through an Edge Function.** `create-checkout` reads the invoice with the user's own token, so RLS applies. Only `stripe-webhook`, which checks Stripe's signature, can mark an invoice paid.
- **Airtable sync.** `airtable-sync` is called by a Database Webhook and upserts the project into Airtable, so the same project never makes two rows.
- **Automated tests.** `npm test` runs the real migration in PGlite (Postgres compiled to WebAssembly), signs in as each user and checks 14 rules.

## Structure

```
supabase/
  migrations/20261208000000_init.sql     tables, helper functions, RLS policies
  migrations/20261208000100_storage.sql  private bucket and storage policies
  seed.sql                               sample organisations, projects, invoices
  functions/create-checkout/             Stripe Checkout session for one invoice
  functions/stripe-webhook/              marks invoices paid, signature checked
  functions/airtable-sync/               keeps an Airtable table in step
tests/rls.test.mjs                       14 RLS checks against real Postgres
src/                                     React front end (Vite)
docs/                                    built site for GitHub Pages
```

## Run it

```bash
npm install
npm test          # 14 of 14 checks passed
npm run dev       # demo mode with sample data
```

To use a real Supabase project instead of the demo data:

1. Create a project and run the two migrations, then `seed.sql` if you want sample data.
2. Create a `.env` file with your project's `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Deploy the functions with `supabase functions deploy` and set their secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID`, `APP_ORIGIN`.

With those set, the same front end signs users in with a magic link and talks to Supabase.

## Demo mode

Without Supabase keys the app uses `src/data.js`, which applies the same rules as the SQL policies in JavaScript, so the hosted demo behaves like the real back end. The payment step is a Stripe test-mode screen and no card is charged.

All people, companies and numbers in the sample data are made up.

## License

MIT. The DM Sans font is used under the SIL Open Font License (see `FONT-LICENSE-OFL.txt`).
