import { Component, computed, input } from '@angular/core';

const target = 'M12 3a9 9 0 1 0 .01 0M12 7a5 5 0 1 0 .01 0M12 12h.01';

const paths = {
  analytics: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  calculator: 'M5 2h14v20H5z M8 5h8v4H8z M8 13h1m3 0h1m3 0h.01M8 17h1m3 0h1m3 0h.01',
  Vehicle: 'M3 11l2-6h14l2 6v8H3z M3 11h18M6 15h2m8 0h2M5 19v2m14-2v2',
  Home: 'M2 11l10-8 10 8M5 9v12h14V9M10 21v-7h4v7',
  Travel: 'M3 14l8-5V4a1.5 1.5 0 0 1 3 0v5l7 5v2l-7-2v5l2 2H9l2-2v-5l-8 2z',
  EmergencyFund: 'M4 6l8-3 8 3v6q0 6-8 10-8-4-8-10zM9 12h6m-3-3v6',
  Education: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  Technology: 'M4 5h16v12H4z M2 20h20',
  Other: target,
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  calendar: 'M4 5h16v16H4z M4 10h16 M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2',
  transactions: 'M8 3v18m-4-4 4 4 4-4M16 21V3m-4 4 4-4 4 4',
  alternatives: 'm12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8v-2a6 6 0 0 1 6-4h4a6 6 0 0 1 6 4v2',
  investments: 'M3 3v18h18M6 15l4-4 4 2 6-7m-5 0h5v5',
  down: 'M3 3v18h18M6 8l4 4 4-2 6 7m-5 0h5v-5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12 4 4L19 6',
  logout: 'M10 4H4v16h6m-2-8h13m-4-4 4 4-4 4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 1 0-2 6m2-12v6h-6',
  edit: 'm4 15 11-11 5 5L9 20H4v-5Zm9-9 5 5',
  delete: 'M4 7h16m-14 0 1 14h10l1-14M9 7V4h6v3m-5 4v6m4-6v6',
  casino: 'M4 4h16v16H4z M8 8h.01M16 8h.01M8 16h.01M16 16h.01M12 12h.01',
  sports: 'M12 3a9 9 0 1 0 .01 0M12 8l4 3-2 5h-4l-2-5 4-3Zm0 0V3m4 8 5-1m-7 6 3 4m-7-4-3 4m1-9-5-1',
  slots: 'M4 5h16v14H4z M4 15h16M9 5v10m6-10v10M7 10h.01M12 10h.01M17 10h.01',
  poker: 'M6 3h12v18H6z M12 8l3 4-3 4-3-4 3-4Z',
  other: target,
  balance: 'M12 3v17m-5 0h10M4 6h16M4 6l-2 6h4L4 6Zm16 0-2 6h4l-2-6Z',
  alert: 'M12 3 2 21h20L12 3Zm0 6v5m0 3h.01'
};

export type UiIconName = keyof typeof paths;

const categoryIcons = new Map<string, UiIconName>([
  ['SportsBetting', 'sports'],
  ['Casino', 'casino'],
  ['Slots', 'slots'],
  ['Poker', 'poker']
]);

export function transactionCategoryIcon(category: string): UiIconName {
  return categoryIcons.get(category) ?? 'other';
}

@Component({
  selector: 'app-ui-icon',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: `:host { display: inline-flex; flex: none; vertical-align: middle; }
    svg { width: var(--icon-size, 1.25rem); height: var(--icon-size, 1.25rem); }`
})
export class UiIcon {
  readonly name = input.required<UiIconName>();
  protected readonly path = computed(() => paths[this.name()] ?? paths.other);
}
