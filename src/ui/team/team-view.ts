// The team strat book screen: join with an invite link, start a book on a team server (the
// team's own, or one whose owner approved it with an access code), invite teammates, change the
// PIN, leave, or delete the book; and the guide to running a server (server-guide.ts).
// All of the work is TeamBook's; this only asks for what it needs and shows what happened.
import type { Invite, StartLink } from '../../model/team-client';
import { encodeInvite, decodeInvite } from '../../model/team-client';
import { TeamError } from '../../model/team-crypto';
import { clear, copyText, download, h } from '../dom';
import { logo } from '../theme';
import { ThemeToggle } from '../theme-toggle';
import { View, type Services } from '../view';
import { serverGuide } from './server-guide';

/** What a link filled in: an invite to join, or a server owner's approval to start a book. */
export interface TeamLinks { invite?: Invite | null; start?: StartLink | null }

const AGO = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const ago = (t: number) => {
  const s = Math.round((t - Date.now()) / 1000);
  return Math.abs(s) < 60 ? AGO.format(s, 'second') : Math.abs(s) < 3600 ? AGO.format(Math.round(s / 60), 'minute') : AGO.format(Math.round(s / 3600), 'hour');
};

export class TeamView extends View {
  readonly el: HTMLElement;
  readonly title = 'Team strat book · R6 Strats';
  private readonly body = h('div', { class: 'team-body' });
  /** Shown once after creating a book or changing the PIN: the recovery code. */
  private fresh: string | null = null;

  private readonly invite: Invite | null;
  private readonly start: StartLink | null;
  /** Made once, so a section someone opened stays open when the page redraws after a sync. */
  private readonly guide: HTMLElement;

  constructor(services: Services, links: TeamLinks = {}) {
    super(services);
    this.invite = links.invite ?? null;
    this.start = links.start ?? null;
    this.guide = serverGuide(services.pageUrl(), services.notify);
    const theme = new ThemeToggle(services.appearance);
    this.own(() => theme.dispose());
    this.el = h('div', { class: 'team-page' },
      h('header', { class: 'lib-head band' },
        h('button', { class: 'small', id: 'team-back', onclick: () => services.nav.library() }, '← Strats'),
        h('div', { class: 'brand' }, logo(48), h('h1', {}, 'Team ', h('span', { class: 'mark' }, 'strat book')), theme.el),
        h('p', { class: 'lede' }, 'One book of strats your whole team sees and edits. It lives on a small server, end-to-end encrypted: the server stores only scrambled data it cannot read.')),
      h('div', { class: 'band' }, this.body));
    this.own(services.team.on(e => { if (e.kind === 'status' || e.kind === 'changed') this.render(); }));
  }

  mounted(): void {
    this.render();
  }

  private render(): void {
    const { team } = this.services;
    const guide = this.guide;
    if (team.connected) clear(this.body, this.fresh ? this.saveThese(this.fresh) : null, this.connected(), guide);
    else if (this.start) clear(this.body, this.createForm(), this.joinForm(), guide);
    else clear(this.body, this.joinForm(), this.createForm(), guide);
  }

  /** Runs a team action, showing its error where the person can act on it. */
  private async attempt(button: HTMLButtonElement, out: HTMLElement, fn: () => Promise<void>): Promise<void> {
    button.disabled = true;
    out.textContent = 'Working…';
    try {
      await fn();
      out.textContent = '';
    } catch (e) {
      out.textContent = e instanceof TeamError ? e.message : 'Something went wrong. Try again.';
    } finally {
      button.disabled = false;
    }
  }

  private inviteLink(): string {
    const inv = this.services.team.invite;
    return inv ? `${this.services.pageUrl()}#join=${encodeInvite(inv)}` : '';
  }

  private joinForm(): HTMLElement {
    const link = h('input', { id: 'join-link', placeholder: 'Paste the invite link your captain sent', 'aria-label': 'Invite link', value: this.invite ? `#join=${encodeInvite(this.invite)}` : '' });
    const out = h('p', { class: 'form-error', role: 'alert' });
    const go: HTMLButtonElement = h('button', { class: 'primary', id: 'join', onclick: () => this.attempt(go, out, async () => {
      const inv = decodeInvite(link.value);
      if (!inv) throw new TeamError("That isn't an invite link. Ask your captain to copy it again.");
      await this.services.team.join(inv);
      this.services.notify(`Joined ${inv.name}.`);
    }) }, 'Join team');
    return h('section', { class: 'team-card' },
      h('h2', {}, this.invite ? `Join ${this.invite.name}` : 'Join your team'),
      this.invite ? h('p', {}, `An invite to the team book at ${new URL(this.invite.server).hostname}.`) : null,
      h('div', { class: 'import-row' }, link, go), out);
  }

  private createForm(): HTMLElement {
    const start = this.start;
    const server = h('input', { id: 'team-server', class: 'wide', placeholder: 'Server address: https://r6-strats-team.yourname.workers.dev', 'aria-label': 'Team server address', value: start?.server ?? '' });
    const name = h('input', { id: 'team-name', placeholder: 'Team name', maxlength: 60, 'aria-label': 'Team name', value: start?.name ?? '' });
    const access = h('input', { id: 'team-access', placeholder: 'Access code (only if a server’s owner gave you one)', 'aria-label': 'Access code', autocomplete: 'off', spellcheck: 'false', value: start?.access ?? '' });
    const out = h('p', { class: 'form-error', role: 'alert' });
    const go: HTMLButtonElement = h('button', { class: start ? 'primary' : '', id: 'create-team', onclick: () => this.attempt(go, out, async () => {
      const { recovery } = await this.services.team.create(server.value, name.value, access.value);
      this.fresh = recovery;
      this.render();
    }) }, 'Start the book');
    const openGuide = () => {
      const own = this.body.querySelector<HTMLDetailsElement>('#guide-own');
      if (own) { own.open = true; own.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
    return h('section', { class: `team-card${start ? ' fresh' : ''}`, id: 'start-book' },
      h('h2', {}, start ? `Start the book for ${start.name}` : 'Start a book for your team'),
      start
        ? h('p', {}, `The owner of ${new URL(start.server).hostname} approved this team. Press Start the book; the code works once.`)
        : h('p', {}, 'A book lives on a team server: your own (free, about 15 minutes to set up: ',
          h('button', { class: 'link', id: 'open-guide', onclick: openGuide }, 'see how'),
          '), or one whose owner approved your team and gave you an access code.'),
      h('div', { class: 'team-form' }, server, name, access, go), out,
      h('p', { class: 'hint' }, 'Then save the recovery code it shows, and send teammates the invite link.'));
  }

  private saveThese(recovery: string): HTMLElement {
    const saveCode = () => download('r6-strats-recovery-code.txt', new Blob([
      `R6 Strats team book: ${this.services.team.name}\nServer: ${this.services.team.server}\nRecovery code: ${recovery}\n\n`,
      'The recovery code changes the PIN (which stops old invite links working) and can delete the book. Keep it private.\n',
    ], { type: 'text/plain' }));
    return h('section', { class: 'team-card fresh', id: 'recovery' },
      h('h2', {}, 'Save the recovery code now'),
      h('p', {}, 'It is shown only this once. You need it to change the PIN (to cut off old invite links) or delete the book.'),
      h('code', { class: 'secret', id: 'recovery-code' }, recovery),
      h('div', { class: 'row-left' },
        h('button', { class: 'small', onclick: async () => this.services.notify((await copyText(recovery)) ? 'Recovery code copied.' : "Couldn't copy here.") }, 'Copy'),
        h('button', { class: 'small', onclick: saveCode }, 'Download as a file'),
        h('button', { class: 'small primary', id: 'saved-it', onclick: () => { this.fresh = null; this.render(); } }, 'I’ve saved it')));
  }

  private connected(): HTMLElement {
    const { team, notify } = this.services;
    const state = team.status === 'syncing' ? 'Syncing…' : team.status === 'error' ? team.error : team.synced ? `Synced ${ago(team.synced)}` : 'Not synced yet';
    const n = team.list().length;
    const sync: HTMLButtonElement = h('button', { class: 'small', id: 'sync-now', onclick: () => { void team.sync(); } }, 'Sync now');
    const copy = async () => notify((await copyText(this.inviteLink())) ? 'Invite link copied.' : "Couldn't copy here. Select the link and copy it.");
    return h('div', { class: 'team-grid' },
      h('section', { class: 'team-card' },
        h('h2', {}, team.name),
        h('p', { class: `team-status ${team.status}`, id: 'team-status', role: 'status' }, state),
        h('p', {}, `${n} strat${n === 1 ? '' : 's'} in the book, on ${new URL(team.server).hostname}.${team.pending ? ` ${team.pending} change(s) waiting to sync.` : ''}`),
        h('div', { class: 'row-left' }, sync, h('button', { class: 'small', onclick: () => this.services.nav.library() }, 'Open the strats'))),
      h('section', { class: 'team-card' },
        h('h2', {}, 'Invite teammates'),
        h('p', {}, 'Anyone with this link can read and edit the team’s strats. Send it privately; change the PIN below to stop it working.'),
        h('div', { class: 'import-row' }, h('input', { id: 'invite-link', readOnly: true, value: this.inviteLink(), 'aria-label': 'Invite link' }), h('button', { class: 'primary', id: 'copy-invite', onclick: copy }, 'Copy invite link'))),
      this.recoveryAction('Change the PIN', 'Old invite links stop working, and everyone signs in again with the new link.', 'rekey', async code => {
        this.fresh = await team.rekey(code);
        notify('PIN changed. Send teammates the new invite link.');
        this.render();
      }),
      h('section', { class: 'team-card' },
        h('h2', {}, 'Leave on this device'),
        h('p', {}, 'This browser forgets the team and its strats. The book stays for everyone else; the invite link brings it back.'),
        h('button', { class: 'small danger', id: 'leave-team', onclick: () => { team.leave(); notify('Left the team on this device.'); } }, 'Leave')),
      this.recoveryAction('Delete the book', 'Deletes every team strat from the server, for everyone. This cannot be undone.', 'delete', async code => {
        await team.deleteTeam(code);
        notify('The team book was deleted.');
      }));
  }

  private recoveryAction(title: string, what: string, id: string, act: (code: string) => Promise<void>): HTMLElement {
    const code = h('input', { id: `${id}-code`, placeholder: 'Recovery code', 'aria-label': 'Recovery code', autocomplete: 'off' });
    const out = h('p', { class: 'form-error', role: 'alert' });
    const go: HTMLButtonElement = h('button', { class: `small${id === 'delete' ? ' danger' : ''}`, id: `${id}-go`, onclick: () => this.attempt(go, out, () => act(code.value)) }, title);
    return h('section', { class: 'team-card' }, h('h2', {}, title), h('p', {}, what), h('div', { class: 'import-row' }, code, go), out);
  }
}
