// How to run a team server, step by step, on the team page: your own free server for your team,
// hosting books for teams you approve, and what to do when something goes wrong. The same steps
// are in team-server/README.md; keep the two in step.
import { copyText, h } from '../dom';

/** Where the server's code is published. */
export const REPO = 'https://github.com/atrejo26/r6-strats';
const ZIP = `${REPO}/archive/refs/heads/main.zip`;

type Notify = (message: string) => void;

const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

/** A command to type, with a button that copies it. */
function command(text: string, notify: Notify): HTMLElement {
  return h('div', { class: 'cmd' },
    h('code', {}, text),
    h('button', { class: 'small', 'aria-label': `Copy: ${text}`, onclick: async () => notify((await copyText(text)) ? 'Command copied.' : "Couldn't copy here. Select the command and copy it.") }, 'Copy'));
}

function step(title: string, ...body: (HTMLElement | string)[]): HTMLElement {
  return h('li', {}, h('strong', {}, title), ...body.map(b => (typeof b === 'string' ? h('p', {}, b) : b)));
}

function ownServer(notify: Notify): HTMLElement {
  return h('details', { class: 'guide', id: 'guide-own' },
    h('summary', {}, 'Run your own free server (about 15 minutes, once)'),
    h('p', {}, 'Your server holds your team’s book, and only yours: nobody else can start a book on it, even if they find its address. It runs on Cloudflare’s free plan, so it costs nothing. You’ll type a few commands; each one has a Copy button.'),
    h('p', { class: 'guide-need' }, h('strong', {}, 'You need: '),
      'a free Cloudflare account (', link('https://dash.cloudflare.com/sign-up', 'sign up'), '; no card needed), and a Windows, Mac or Linux computer with Node.js 22 or newer (', link('https://nodejs.org/', 'nodejs.org'), ', the LTS download). To check Node, run ', h('code', {}, 'node --version'), ' in a terminal.'),
    h('ol', { class: 'guide-steps' },
      step('Get the server’s code',
        h('p', {}, link(ZIP, 'Download the R6 Strats code (ZIP)'), ' and unzip it. Inside is a folder called ', h('code', {}, 'team-server'), '. If you use git instead:'),
        command(`git clone ${REPO}.git`, notify)),
      step('Open a terminal in the team-server folder',
        h('ul', {},
          h('li', {}, h('b', {}, 'Windows: '), 'open the team-server folder in File Explorer, click the address bar, type ', h('code', {}, 'cmd'), ' and press Enter.'),
          h('li', {}, h('b', {}, 'Mac: '), 'in Finder, Control-click the team-server folder and choose Services → New Terminal at Folder. If that isn’t there, open Terminal, type ', h('code', {}, 'cd '), ' (with a space), drag the folder into the window and press Return.'),
          h('li', {}, h('b', {}, 'Linux: '), 'right-click inside the folder and choose Open in Terminal.'))),
      step('Install the tools it uses',
        command('npm install', notify),
        'This takes a minute. Warnings are fine; an error that stops it usually means Node.js is missing or too old.'),
      step('Sign in to Cloudflare',
        command('npx wrangler login', notify),
        'A browser tab opens: sign in and press Allow. If no tab opens, copy the link the terminal shows into your browser.'),
      step('Make the database',
        command('npx wrangler d1 create r6-strats-team', notify),
        h('p', {}, 'It prints a few lines, one of them like ', h('code', {}, '"database_id": "1a2b3c4d-…"'), '. Copy that id (the part in quotes after database_id). If it asks whether Wrangler should add it to your configuration for you, answer ', h('b', {}, 'No'), ': you’ll paste it yourself next.')),
      step('Put the id in the server’s settings',
        h('p', {}, 'Open ', h('code', {}, 'wrangler.jsonc'), ' in the team-server folder with any text editor (Notepad, TextEdit, VS Code). Find ', h('code', {}, '"database_id": "00000000-0000-0000-0000-000000000000"'), ', replace the zeros with your id (keep the quotes), and save.')),
      step('Put it online',
        command('npm run deploy', notify),
        'It makes the database’s tables, then uploads the server. The first time, Cloudflare may ask you to choose a workers.dev subdomain: pick any name; it becomes part of your address. At the end it prints your server’s address, like https://r6-strats-team.yourname.workers.dev. Copy it.'),
      step('Check it',
        h('p', {}, 'Open your address with ', h('code', {}, '/health'), ' on the end in your browser. You should see ', h('code', {}, '"service":"r6-strats-team"'), ' and ', h('code', {}, '"access":"one-team"'), '.')),
      step('Start your team’s book',
        'Back on this page, paste the address and your team’s name under “Start a book for your team” and press Start the book. Save the recovery code it shows, then send teammates the invite link.')),
    h('p', {}, h('strong', {}, 'Free, with room to spare. '), 'The free plan allows 100,000 requests a day; a team of five to ten uses a few thousand. If the limit were ever reached, syncing would pause until midnight UTC. Nothing is charged, and every strat stays on your teammates’ devices.'),
    h('p', {}, h('strong', {}, 'Always on. '), 'It never sleeps and needs no upkeep: it runs on Cloudflare’s network and answers whenever someone syncs, with no computer of yours left on. The free plan has no uptime guarantee, but outages are rare, and while it’s unreachable every strat stays on your teammates’ devices and syncs when it’s back.'),
    h('p', {}, h('strong', {}, 'Updating. '), 'When there’s a new version of the server, download the code again, copy your database_id into the new wrangler.jsonc, and run ', h('code', {}, 'npm run deploy'), ' again. Your book stays.'),
    h('p', {}, h('strong', {}, 'Removing it. '), 'In the team-server folder, run ', h('code', {}, 'npx wrangler delete'), ' and then ', h('code', {}, 'npx wrangler d1 delete r6-strats-team'), '.'));
}

function hostOthers(pageUrl: string, notify: Notify): HTMLElement {
  return h('details', { class: 'guide', id: 'guide-host' },
    h('summary', {}, 'Host books for other teams (only the ones you approve)'),
    h('p', {}, 'A server can hold books for several teams, but only teams you approve. You make an owner key on your own computer; the server gets only its public half, which can check what you sign but can’t sign anything. So nobody can approve a team without your key file, not even someone who copies the server’s database. Keep your Cloudflare account secure too: someone signed in to it could change the server.'),
    h('p', {}, 'Start with your own server (above), then, in its team-server folder:'),
    h('ol', { class: 'guide-steps' },
      step('Make your owner key (once)',
        command('npm run owner -- setup', notify),
        'It saves the key in a folder in your home directory (.r6-strats-owner) and shows its public half. Back the key file up, for example in a password manager.'),
      step('Give your server the public half',
        command('npx wrangler secret put OWNER_KEY', notify),
        h('p', {}, 'Paste the public half when it asks. From now on, starting a book on your server needs an access code from you, and ', h('code', {}, '/health'), ' shows ', h('code', {}, '"access":"approved"'), '. Books already on it keep working.')),
      step('Approve a team',
        command(`npm run owner -- grant "Team name" --server https://your-server.workers.dev --app ${pageUrl}`, notify),
        'Put the team’s name and your server’s address in. It prints an access code, and a link that fills in this page for them. The code works once, only for that team name, for 7 days (add --days 30 for up to 30). Send it privately to the team’s captain. Your server and this page’s address are remembered, so next time just: npm run owner -- grant "Team name".'),
      step('See or remove books',
        command('npm run owner -- list', notify),
        command('npm run owner -- remove "Team name" --yes', notify),
        'Removing a book deletes it and its strats for that whole team. To stop a team using your server, remove its book.')),
    h('p', {}, 'You approve teams; each captain decides who joins their team, with their own invite link. If you lose your key, run ', h('code', {}, 'npm run owner -- setup --force'), ' and set OWNER_KEY again: unused access codes stop working, and every book stays.'));
}

function troubles(): HTMLElement {
  const q = (problem: string, answer: string) => h('li', {}, h('strong', {}, problem), ' ', answer);
  return h('details', { class: 'guide', id: 'guide-help' },
    h('summary', {}, 'If something goes wrong'),
    h('ul', { class: 'guide-faq' },
      q('“Couldn’t reach the team book.”', 'Check the address starts with https:// and ends in workers.dev, then open it with /health on the end. If that page doesn’t load, run npm run deploy again.'),
      q('“This server is private…”', 'It belongs to someone who approves teams. Ask its owner for an access code, or run your own free server.'),
      q('“This server holds one team’s book…”', 'It’s another team’s own server. Run your own; it’s free.'),
      q('“That access code…”', 'Codes work once, for the exact team name they were made for, until they expire. Ask the server’s owner for a new one.'),
      q('npm run deploy complains about the database.', 'Redo the database_id step. npx wrangler d1 list shows your database and its id.'),
      q('Not synced for the rest of the day.', 'The free daily limit may have been reached. It resets at midnight UTC; strats stay on every device meanwhile.')));
}

/** The whole guide: three sections that open on demand. */
export function serverGuide(pageUrl: string, notify: Notify): HTMLElement {
  return h('section', { class: 'team-card guides', id: 'server-guide' },
    h('h2', {}, 'Team servers'),
    h('p', {}, 'A team book lives on a small server. Run your own for free, host approved teams on yours, or use one whose owner gave your team an access code. ', link(`${REPO}/blob/main/team-server/README.md`, 'The same guide on GitHub'), '.'),
    ownServer(notify), hostOthers(pageUrl, notify), troubles());
}
