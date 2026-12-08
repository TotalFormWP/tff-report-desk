# TFF Report Desk — setup guide

This puts the new Report Desk online. You'll click through three free websites and paste a few values.
Plan on about an hour, once. You don't need to install anything.

**Want to look first?** Once it's online, add `?demo` to the address (for example
`https://tff-report-desk.YOURNAME.workers.dev/?demo`) to try every screen with sample clients. Nothing is saved or emailed in demo mode.

---

## How it works

1. Everyone signs in with the one shared TFF staff login (email and password).
2. They pick or add a client and choose **Who's testing?** The site picks the battery from the client's age, sex and sport, removes anything that could irritate a flagged injury, and shows **What's typical** for that client's age and sex on every test before anything is entered.
3. While testing: if the client can't do the standard version, tick **Couldn't do the standard version (FAIL)** and record the regression. The report says "Not yet", and the day they pass it says "Passed the standard version for the first time". If the test is too easy, tick **Too easy: add the progression** and record that too (the standard result still counts).
4. **Save & write report**: the free AI writes every paragraph. The trainer reads it next to a live preview of the PDF and edits anything. Any number in the text that isn't in the client's results is highlighted.
5. **Email to [tester]**: the PDF (real, selectable text, in the Post Evaluation Report design) arrives in about a minute, to the tester and the shared TFF inbox. Re-tests include the Progress Since Baseline page.

Nothing runs in the background except one tiny daily request that keeps the free database awake. No Claude usage is involved at any point.

| Service | Its job | Free allowance (checked December 1, 2026) |
|---|---|---|
| Cloudflare | Hosts the site, writes the text (Workers AI), makes the PDF (Browser Run) | 100,000 requests a day · 10,000 AI "neurons" a day (about 25–50 reports) · 10 minutes of PDF browser time a day (about 60+ reports) |
| Supabase | The staff login and saved client history | Free plan: 500 MB database, pauses after 7 days of no use (the daily ping prevents this) |
| Resend | Sends the email | 3,000 emails a month, 100 a day |

If a daily allowance runs out, nothing is lost:
- **AI writing:** the site uses its built-in text instead, and says so. The AI allowance resets at 7 p.m. Eastern (8 p.m. in summer).
- **PDF or email:** the report stays saved, the list shows **Send failed** with a **Send again** button, and **Download PDF** still works.

---

## Step 1 — Resend (email), about 5 minutes

1. Sign up at **resend.com** using the **shared TFF email** (the same email you'll use for the team login in Step 2). That matters: with no domain set up, Resend only sends to the email the account was opened with, so every report lands in that shared inbox.
2. Go to **API Keys → Create API key** (sending access). **Copy it somewhere safe.** You'll paste it into Cloudflare in Step 3.

That's all. No domain needed.

**Optional, later: email each trainer directly.** In Resend, **Domains → Add domain** → `totalformfitness.com`, add the DNS records it shows wherever the domain is managed, and press **Verify**. Then in `wrangler.jsonc` change `EMAIL_FROM` to `TFF Reports <reports@totalformfitness.com>`. Reports then go to the trainer who tested, with a copy to the shared inbox.

## Step 2 — Supabase (logins and database), about 15 minutes

1. Sign up at **supabase.com** and create a **New project** on the Free plan. Pick a strong database password and the **US East** region.
2. Open **SQL Editor → New query**. Open the file `supabase/schema.sql` from this repository on GitHub, press the **Copy** button, paste it into Supabase and press **Run**. It should say "Success".
3. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up" and turn **off** "Confirm email". Nobody can create their own login, which keeps client data private.
4. **Authentication → Users → Add user → Create new user**: enter the shared TFF email (for example `reports@totalformfitness.com`) and a strong password, and tick **Auto confirm user**. This is the one login everyone uses. Copies of every report also go to this email.
5. **Project Settings → API**: copy the **Project URL** and the **anon public** key. (These are safe to put in the website; the privacy rules live in the database.)

## Step 3 — Cloudflare (the website), about 15 minutes

1. In GitHub, open this repository and the file **`wrangler.jsonc`**. Press the pencil (Edit) button and replace:
   - `https://FILL-IN.supabase.co` with your **Project URL**
   - the second `FILL-IN` with your **anon public** key

   Press **Commit changes**.
2. Sign up free at **dash.cloudflare.com**.
3. Go to **Workers & Pages → Create → Import a repository**. Connect GitHub, choose **totalformwp/tff-report-desk**, and accept the settings it suggests (deploy command `npx wrangler deploy`). Press **Deploy**.
4. When it finishes, open the Worker → **Settings → Variables and Secrets → Add**: type **Secret**, name `RESEND_API_KEY`, value = your Resend API key from Step 1. Save. (It redeploys by itself.)
5. Your site address is shown at the top of the Worker page, like `https://tff-report-desk.YOURNAME.workers.dev`. Copy it.
6. Back in **Supabase → Authentication → URL Configuration**, paste that address into **Site URL**. Save.

From now on, every change pushed to GitHub updates the site automatically.

## Step 4 — Add your trainers, about 5 minutes

Open your site address and sign in with the shared login. The first screen is **Staff**: add each trainer's name, credential (for example "NASM-CPT") and email. The name and credential sign off their reports, and their PDF goes to that email. To retire someone, untick **Active**; their past reports keep their name.

## Step 5 — Check it works, about 5 minutes

1. Open your site address and sign in.
2. **Clients → Add client** (use yourself). Start an evaluation, enter a couple of results, skip the rest, then **Save & write report**.
3. Read the text, press **Email to [your name]**, and check your inbox.
4. Then delete the test evaluation from the client's page.

## Step 6 — Retire the old site (optional)

The old GitHub Pages site (`totalformwp.github.io/tff-report-desk`) keeps working until you turn it off. Once everyone uses the new one: GitHub → the repository → **Settings → Pages → Unpublish**. You can also delete the old `index.html` at the top of the repository; the new site lives in the `public` folder.

---

## Everyday questions

**Someone can't sign in.** Check the shared email and password. To change the password (for example when someone leaves): Supabase → Authentication → Users → the shared user → **Reset password** or **Update user**, then tell the team the new one. Everyone signed in stays signed in until they sign out.

**"Record parent or guardian consent".** Clients under 18 need the consent date on their profile before their first evaluation. Open the client, fill in the guardian name and the date the TFF consent form was signed, and save.

**The team changed its mind on youth push-ups.** In `public/js/catalog.js`, change `youthPushupsRated: true` to `false` and commit. Youth push-ups then become tracked, like adults.

**A free limit changed.** Cloudflare, Supabase and Resend can change their free plans. If something stops working, check their pricing pages against the table above.

**Updating a test or a norm.** Change the team briefing first, then the matching line in `public/js/catalog.js` (tests and batteries) or `public/js/norms.js` (published numbers). The automated checks in `tests/` compare every norm with the briefing's tables.

---

## For a developer (optional)

- `public/` is the website (no build step). `src/worker.js` is the server. `supabase/schema.sql` is the database with its privacy rules.
- Run the checks: `node --test --experimental-test-module-mocks tests/*.test.mjs` (norms, ratings, batteries, AI and email failure paths). Database privacy checks: run `tests/db/supabase-stub.sql`, `supabase/schema.sql` and `tests/db/rls-test.sql` against a scratch Postgres 16. Screen click-through: serve `public/` and run `python3 tests/ui-demo.py http://localhost:8765 /tmp/shots`.
