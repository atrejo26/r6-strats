# Team strat book server

One strat book a whole team sees and edits in R6 Strats. It's a small Cloudflare Worker with a database, and it runs free on Cloudflare's free plan. There are two ways to run one:

- **Your own server, for your team.** It holds your team's book and nobody else's. Even if someone finds its address, they can't start a book on it. ([Steps](#run-your-own-free-server))
- **A server you host for other teams too, only the ones you approve.** You approve each team with an access code that only you can make. ([Steps](#host-books-for-teams-you-approve))

The same steps are on the app's team page, under "Team servers", with a Copy button for every command.

## What the server can see

Everything is encrypted in the browser before it is sent (`src/model/team-crypto.ts`). The server, and whoever runs it, holds only:

| What | What the server can do with it |
|---|---|
| a SHA-256 hash of the team's name | find the book; it can't learn the name |
| proofs derived from the PIN and the recovery code (PBKDF2, 200,000 rounds, then HKDF) | check a sign-in; it can't turn them back into the PIN or decrypt anything |
| the team key, sealed with the PIN and again with the recovery code | hand it back to someone who signed in |
| each strat, compressed and encrypted with the team key (AES-256-GCM, bound to the strat's id) | store it and send it to teammates; it can't read or swap it |
| a revision number per strat | refuse a save based on an old copy, so nobody overwrites a teammate |
| random ids of used access codes and owner commands | make each one work once |

Session tokens are stored as hashes. Rate limits keep only a hash of an address, for 15 minutes. Logs and traces are turned off in `wrangler.jsonc`, and the worker logs nothing.

## Run your own free server

About 15 minutes, once.

**You need:**
- a free Cloudflare account ([sign up](https://dash.cloudflare.com/sign-up); no card needed);
- a Windows, Mac or Linux computer with Node.js 22 or newer ([nodejs.org](https://nodejs.org/), the LTS download). Check it with `node --version`.

1. **Get the server's code.** [Download the R6 Strats code (ZIP)](https://github.com/atrejo26/r6-strats/archive/refs/heads/main.zip) and unzip it. Inside is a folder called `team-server`. With git instead: `git clone https://github.com/atrejo26/r6-strats.git`
2. **Open a terminal in the `team-server` folder.**
   - Windows: open the folder in File Explorer, click the address bar, type `cmd` and press Enter.
   - Mac: in Finder, Control-click the folder and choose Services → New Terminal at Folder. If that isn't there, open Terminal, type `cd ` (with a space), drag the folder into the window, and press Return.
   - Linux: right-click inside the folder and choose Open in Terminal.
3. **Install the tools it uses.** This takes a minute. Warnings are fine; an error that stops it usually means Node.js is missing or too old.
   ```sh
   npm install
   ```
4. **Sign in to Cloudflare.** A browser tab opens: sign in and press Allow. If no tab opens, copy the link the terminal shows into your browser.
   ```sh
   npx wrangler login
   ```
5. **Make the database.** It prints a few lines, one of them like `"database_id": "1a2b3c4d-…"`. Copy that id. If it asks whether Wrangler should add it to your configuration for you, answer **No**: you'll paste it yourself next.
   ```sh
   npx wrangler d1 create r6-strats-team
   ```
6. **Put the id in the server's settings.** Open `wrangler.jsonc` in any text editor (Notepad, TextEdit, VS Code). Find `"database_id": "00000000-0000-0000-0000-000000000000"`, replace the zeros with your id (keep the quotes), and save.
7. **Put it online.** This makes the database's tables (`migrations/`), then uploads the server. The first time, Cloudflare may ask you to choose a workers.dev subdomain: pick any name, and it becomes part of your address. At the end it prints your server's address, like `https://r6-strats-team.yourname.workers.dev`.
   ```sh
   npm run deploy
   ```
8. **Check it.** Open your address with `/health` on the end. You should see `"service":"r6-strats-team"` and `"access":"one-team"`.
9. **Start your team's book.**
   1. In R6 Strats, open **Share strats with your team**.
   2. Paste the address and your team's name under **Start a book for your team**, then press **Start the book**.
   3. **Save the recovery code.** It is shown once. It changes the PIN and can delete the book, and nobody can recover a book whose PIN and recovery code are both lost.
   4. Send teammates the **invite link**, privately. Anyone with it can read and edit the team's strats. Teammates open it and press **Join team**. **Share with team** on any strat then moves it into the book.

**Who can use it:** your server holds one book, the first one started on it. Anyone else who tries is told to run their own. If you delete your book, the next book started takes its place.

**Updating:** when there's a new version of the server, download the code again, copy your `database_id` into the new `wrangler.jsonc`, and run `npm run deploy` again. Your book stays.

**Removing it:** in the `team-server` folder, run `npx wrangler delete`, then `npx wrangler d1 delete r6-strats-team`.

## Host books for teams you approve

A server can hold books for several teams, but only the teams you approve.

You make an **owner key** on your own computer. The server gets only its public half, which can check what you signed but can't sign anything. So nobody can approve a team without your key file, not even someone who copies the server's database or its settings. Keep your Cloudflare account secure too: someone signed in to it could replace the server.

Start with your own server (above). Then, in its `team-server` folder:

1. **Make your owner key (once).**
   ```sh
   npm run owner -- setup
   ```
   It saves the key as `owner-key.pem` in `.r6-strats-owner` in your home directory, readable only by you, and prints its public half. Back the key file up, for example in a password manager. The `R6_STRATS_OWNER_DIR` environment variable puts the folder somewhere else.
2. **Give your server the public half.** Paste the public half when it asks.
   ```sh
   npx wrangler secret put OWNER_KEY
   ```
   From now on, starting a book on your server needs an access code from you, and `/health` shows `"access":"approved"`. Books already on it keep working.
3. **Approve a team.**
   ```sh
   npm run owner -- grant "Team name" --server https://your-server.workers.dev --app https://the-r6-strats-page/
   ```
   It prints an **access code**, and a **link** that opens R6 Strats with your server, the team's name and the code filled in. The code:
   - works **once**;
   - works **only for that team name** (capitals and extra spaces don't matter);
   - lasts **7 days** (`--days 30` for up to 30).

   Send the code or the link privately to the team's captain. Your server and app addresses are remembered, so next time it's just `npm run owner -- grant "Team name"`.
4. **See the books.** Names show for the teams you approved from this computer.
   ```sh
   npm run owner -- list
   ```
5. **Remove a book.** This deletes it, and every strat in it, for that whole team. To stop a team using your server, remove its book.
   ```sh
   npm run owner -- remove "Team name" --yes
   ```

You approve teams; each captain decides who joins their team, with their own invite link.

If you lose your key, run `npm run owner -- setup --force` and set `OWNER_KEY` again. Unused access codes stop working; every book stays.

Owner commands (`list`, `remove`) are signed with your key, expire after 10 minutes, and work once, so one seen in transit can't be replayed.

## Is it always available?

Yes, in practice.

- **No sleeping or cold starts.** A Worker isn't a computer that has to stay on. It runs on Cloudflare's network around the world and answers whenever a request comes in. The free plan doesn't put it to sleep when it's quiet, and nothing of yours has to keep running.
- **No upkeep.** Once deployed, it keeps running as it is. Redeploy only to update it.
- **Free-plan limits.** 100,000 requests a day for your whole Cloudflare account. An open tab makes about 120 an hour, so 20 people use roughly 5–25% of it. If it were ever reached, syncing would pause until midnight UTC. Nothing is charged.
- **No guarantee.** The free plan has no uptime promise. Cloudflare outages are rare and short, but they happen. It also depends on your Cloudflare account staying active and on Cloudflare keeping a free plan.
- **Nobody loses work when it's unreachable.** Every strat is saved on each teammate's device. Edits keep working, and changes sync on their own when it's back.

## How syncing works

Each strat is its own row with the revision it last changed at. The app pulls changes every 30 seconds while it's open, and pushes a change about a second after it's made.

A save is sent with the revision it was based on. If a teammate saved the same strat first, the server refuses it (409). The app then keeps your edits as a copy in **My strats** and tells you, instead of overwriting theirs. Teammates editing different strats never get in each other's way.

## Limits

- 2,000 strats per book, 500 KB per encrypted strat.
- Pictures imported from slide decks stay on the device that imported them; they are not uploaded.
- The page's Content Security Policy allows connections to `*.workers.dev` only. To use a custom domain, add it to `connect-src` in `vite.config.ts` and build the app yourself.

## If something goes wrong

- **"Couldn't reach the team book."** Check the address starts with `https://` and ends in `workers.dev`, then open it with `/health` on the end. If that page doesn't load, run `npm run deploy` again.
- **"This server is private…"** It belongs to someone who approves teams. Ask its owner for an access code, or run your own.
- **"This server holds one team's book…"** It's another team's own server. Run your own.
- **"That access code…"** Codes work once, for the exact team name, until they expire. Ask the server's owner for a new one.
- **`npm run deploy` complains about the database.** Redo step 6; `npx wrangler d1 list` shows your database's id.
- **`npm run owner` says "has no OWNER_KEY yet".** Do step 2 of "Host books for teams you approve".
- **Not synced for the rest of the day.** The free daily limit may have been reached. It resets at midnight UTC.

## Tests

From the app's folder, `npm test` runs:
- `tests/unit/team-server.test.ts`: this worker against SQLite;
- `tests/unit/team-access.test.ts`: one-team and approved servers, and the owner tool;
- `tests/unit/team.test.ts`: two devices syncing through it.

`tests/e2e/team.spec.ts` does the same in browsers, including an owner's start link.
