# Team strat book server

One strat book a whole team sees and edits in R6 Strats. Your team deploys it to its own free Cloudflare account: the people who make R6 Strats never run it, never see it, and the app works without it.

It is end-to-end encrypted. Everything is encrypted in the browser before it is sent (`src/model/team-crypto.ts`), so the server, and whoever runs it, holds only:

| What | What the server can do with it |
|---|---|
| a SHA-256 hash of the team's name | find the book; it can't learn the name |
| proofs derived from the PIN and the recovery code (PBKDF2, 200,000 rounds, then HKDF) | check a sign-in; it can't turn them back into the PIN or decrypt anything |
| the team key, sealed with the PIN and again with the recovery code | hand it back to someone who signed in |
| each strat, compressed and encrypted with the team key (AES-256-GCM, bound to the strat's id) | store it and send it to teammates; it can't read or swap it |
| a revision number per strat | refuse a save based on an old copy, so nobody overwrites a teammate |

Session tokens are stored as hashes. Rate limits keep only a hash of an address, for 15 minutes. Logs and traces are turned off in `wrangler.jsonc`, and the worker logs nothing.

## Deploy it (about ten minutes)

You need Node 22 and a free Cloudflare account.

```sh
cd team-server
npm install
npx wrangler login
npx wrangler d1 create r6-strats-team
```

The last command prints a `database_id`. Paste it into `wrangler.jsonc` in place of the zeros, then:

```sh
npm run deploy
```

That creates the tables (`migrations/`) and deploys the worker. It prints the address, like `https://r6-strats-team.yourname.workers.dev`.

## Start the book

1. In R6 Strats, open **Share strats with your team** (on the strats page), then **Start a book for your team**.
2. Paste the address and your team's name, and start it.
3. **Save the recovery code.** It is shown once. It changes the PIN and can delete the book; nobody can recover a book whose PIN and recovery code are both lost.
4. Copy the **invite link** and send it to teammates privately. Anyone with it can read and edit the team's strats.

Teammates open the link and press **Join team**. Then **Share with team** on any strat moves it into the book.

- **Someone left the team?** Change the PIN with the recovery code: old invite links stop working, everyone is signed out, and you send the new link to the people who stay.
- **On a shared computer**, use **Leave on this device** when you're done. The browser remembers the team (like a saved password) until then.

## How syncing works

Each strat is its own row with the revision it last changed at. The app pulls changes every 30 seconds while it's open, and pushes a change about a second after it's made. A save is sent with the revision it was based on; if a teammate saved the same strat first, the server refuses it (409) and the app keeps your edits as a copy in **My strats** and tells you, instead of overwriting theirs. Teammates editing different strats never get in each other's way.

## Limits

- Cloudflare's free plan: 100,000 requests a day (an open tab makes about 120 an hour) and 5 GB in D1.
- 2,000 strats per book, 500 KB per encrypted strat.
- Pictures imported from slide decks stay on the device that imported them; they are not uploaded.
- The page's Content Security Policy allows connections to `*.workers.dev` only. To use a custom domain, add it to `connect-src` in `vite.config.ts` and build the app yourself.

## Tests

From the app's folder: `npm test` runs `tests/unit/team-server.test.ts` (this worker against SQLite) and `tests/unit/team.test.ts` (two devices syncing through it). `tests/e2e/team.spec.ts` does the same in two browsers.
