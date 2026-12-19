// The light/dark switch, on every screen. It shows the theme it switches to, and keeps up when
// the theme changes elsewhere.
import type { Appearance, Theme } from '../model/appearance';
import { Component } from './component';
import { clear, h, s } from './dom';

function icon(theme: Theme): SVGSVGElement {
  const props = { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' };
  return theme === 'light'
    ? s('svg', props, s('circle', { cx: 12, cy: 12, r: 4.5 }),
      s('path', { d: 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8' }))
    : s('svg', props, s('path', { d: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', 'stroke-linejoin': 'round' }));
}

export class ThemeToggle extends Component<HTMLButtonElement> {
  constructor(private readonly appearance: Appearance) {
    super(h('button', { class: 'theme-toggle small', id: 'theme-toggle', onclick: () => appearance.toggle() }));
    this.own(appearance.on(() => this.render()));
    this.render();
  }

  render(): void {
    const next: Theme = this.appearance.theme === 'dark' ? 'light' : 'dark';
    this.el.title = `Switch to ${next} mode`;
    this.el.setAttribute('aria-label', `Switch to ${next} mode`);
    clear(this.el, icon(next), next === 'light' ? 'Light' : 'Dark');
  }
}
