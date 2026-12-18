import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubNativeDialogs } from '../../../testing/native-dialog';
import { environment } from '../../../environments/environment';
import { Auth } from '../../services/auth';
import { FinancialGoalDto, GoalContributionDto } from '../../services/financial-goals.models';
import { FinancialGoalsPage } from './financial-goals';

const base = environment.apiUrl + '/financial-goals';
const car: FinancialGoalDto = {
  id: 'a', name: 'Car', category: 'Vehicle', description: null, targetAmount: '100.00', targetDate: null,
  currency: 'EUR', savedAmount: '0.00', remainingAmount: '100.00', progressPercent: '0.00',
  requiredMonthlySavings: null, daysRemaining: null, status: 'Active', asOfDate: '2028-02-29',
  createdAtUtc: '2028-02-28T01:00:00+00:00', updatedAtUtc: null, version: '9007199254740993',
};
const entry: GoalContributionDto = {
  id: 'entry1', goalId: car.id, amount: '40.00', currency: 'EUR', contributionDate: '2028-02-28',
  note: 'First deposit', createdAtUtc: car.createdAtUtc, updatedAtUtc: null,
};

describe('FinancialGoalsPage', () => {
  let fixture: ComponentFixture<FinancialGoalsPage>;
  let http: HttpTestingController;
  let root: HTMLElement;
  let resetDialog: () => void;
  let session: import("@angular/core").WritableSignal<object | null>;
  const detect = () => fixture.detectChanges();

  function request(suffix: string, method = 'GET'): TestRequest {
    return http.expectOne(r => r.url === base + suffix && r.method === method);
  }

  function button(label: string): HTMLButtonElement {
    const found = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find(el => (el.textContent ?? '').trim().replace(/\s+/g, ' ') === label);
    if (!found) throw new Error('Missing button: ' + label);
    return found;
  }

  function click(label: string): void {
    button(label).click();
    detect();
  }

  function text(id: string, value: string): void {
    const input = root.querySelector<HTMLInputElement>('#' + id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    detect();
  }

  function list(items: FinancialGoalDto[] = [car]): void {
    request('').flush({ items });
    detect();
  }

  function select(goal = car, entries: GoalContributionDto[] = [], cursor: string | null = null): void {
    const selector = [...root.querySelectorAll<HTMLButtonElement>('.goal-selector')].find(el => el.textContent?.includes(goal.name))!;
    selector.click();
    request('/' + goal.id).flush(goal);
    request('/' + goal.id + '/contributions').flush({ items: entries, nextCursor: cursor, goalVersion: goal.version });
    detect();
  }

  beforeEach(() => {
    resetDialog = stubNativeDialogs();
    session = signal<object | null>({});
    TestBed.configureTestingModule({
      imports: [FinancialGoalsPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Auth, useValue: { currentSession: session } }],
    });
    fixture = TestBed.createComponent(FinancialGoalsPage);
    root = fixture.nativeElement;
    http = TestBed.inject(HttpTestingController);
    detect();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify({ ignoreCancelled: true });
    resetDialog();
  });

  it('shows each goal’s category, status and progress before selection', () => {
    list([car, { ...car, id: 'b', category: 'Education', status: 'Overdue', progressPercent: '39.25' }]);
    const choices = root.querySelectorAll('.goal-selector');
    expect(choices[0].querySelector('[data-category="Vehicle"] svg')).toBeTruthy();
    expect(choices[1].querySelector('.goal-status')?.textContent).toBe('Overdue');
    expect(choices[1].querySelector('progress')?.value).toBe(39.25);
    expect(choices[1].textContent).toContain('39.25%');
    select();
    expect(choices[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('shows initial loading, a recoverable list failure, and an empty state', () => {
    expect(root.textContent).toContain('Loading goals');
    request('').flush({ private: 'do not render' }, { status: 503, statusText: 'Unavailable' });
    detect();
    expect(root.textContent).toContain('could not be loaded');
    expect(root.textContent).not.toContain('do not render');
    click('Retry goals');
    list([]);
    expect(root.textContent).toContain('No financial goals yet');
  });

  it.each([
    { open: 'New goal', submit: 'Create goal', field: 'goal-name', error: 'Enter a name of 1–80 characters.' },
    { open: 'Add savings', submit: 'Record savings', field: 'contribution-amount',
      error: 'Enter 0.01–100,000.00 with up to two decimals.' },
  ])('moves focus from $submit to its first invalid, described field without sending a write', ({ open, submit, field, error }) => {
    list();
    if (open === 'Add savings') select();
    click(open);
    button(submit).focus();
    click(submit);
    const invalid = root.querySelector<HTMLElement>('#' + field)!;
    expect(root.ownerDocument.activeElement).toBe(invalid);
    expect(invalid.getAttribute('aria-invalid')).toBe('true');
    const description = invalid.getAttribute('aria-describedby');
    expect(root.querySelector('#' + description)?.textContent).toBe(error);
    http.expectNone(request => request.method !== 'GET');
  });

  it('creates a normalized goal and renders only the confirmed response', () => {
    list([]);
    click('New goal');
    text('goal-name', '  Trip  ');
    text('goal-amount', '100.001');
    click('Create goal');
    http.expectNone(r => r.method === 'POST');
    expect(root.textContent).toContain('up to two decimals');
    text('goal-amount', '100');
    click('Create goal');
    const sent = request('', 'POST');
    expect(sent.request.body).toMatchObject({ name: 'Trip', targetAmount: '100.00', targetDate: null, description: null });
    expect(sent.request.body.requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(button('Create goal').disabled).toBe(true);
    expect(root.textContent).not.toContain('Goal recorded.');
    const saved = { ...car, name: 'Trip' };
    sent.flush(saved, { status: 201, statusText: 'Created' });
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: car.version });
    list([saved]);
    expect(root.textContent).toContain('Goal recorded.');
    expect(root.textContent).toContain('0.00 EUR');
  });

  it('moves focus to the goals heading after deletion while the list is refreshing', () => {
    list();
    select();
    button('Delete goal').focus();
    click('Delete goal');
    click('Permanently delete goal');
    request('/a', 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    detect();
    expect(button('New goal').disabled).toBe(true);
    expect(root.ownerDocument.activeElement?.id).toBe('goal-list-title');
    list([]);
  });

  it('announces completion when a confirmed contribution changes the goal status', () => {
    list();
    select();
    click('Add savings');
    text('contribution-amount', '100');
    click('Record savings');
    expect(root.querySelector('.announcement')?.textContent).not.toContain('Goal completed.');
    const completed: FinancialGoalDto = { ...car, status: 'Completed', progressPercent: '100.00',
      savedAmount: '100.00', remainingAmount: '0.00' };
    request('/a/contributions', 'POST').flush({ goal: completed, contribution: entry });
    request('/a/contributions').flush({ items: [entry], nextCursor: null, goalVersion: completed.version });
    list([completed]);
    expect(root.querySelector('[role="status"].announcement')?.textContent)
      .toBe('Savings recorded. Goal completed.');
  });

  it.each([
    { action: 'New goal', submit: 'Create goal', field: 'goal-amount', path: '', method: 'POST' },
    { action: 'Add savings', submit: 'Record savings', field: 'contribution-amount', path: '/a/contributions', method: 'POST' },
    { action: 'Edit contribution', submit: 'Save changes', field: 'contribution-amount', path: '/a/contributions/entry1', method: 'PUT' },
    { action: 'Delete contribution', submit: 'Remove contribution', field: null, path: '/a/contributions/entry1', method: 'DELETE' },
  ])('preserves the $action dialog on HTTP 429 without automatically sending a write', ({ action, submit, field, path, method }) => {
    list();
    if (action !== 'New goal') select(car, [entry]);
    click(action);
    if (action === 'New goal') text('goal-name', 'Rate-limited trip');
    if (field) text(field, '12.34');
    click(submit);
    request(path, method).flush(null, { status: 429, statusText: 'Too Many Requests' });
    detect();
    expect(root.querySelector('dialog [role="alert"]')?.textContent).toContain('Please try again shortly');
    expect(button(submit).disabled).toBe(false);
    if (field) expect(root.querySelector<HTMLInputElement>('#' + field)?.value).toBe('12.34');
    expect(root.querySelector('.announcement')?.textContent?.trim()).toBe('');
    if (action === 'Delete contribution') expect(root.textContent).toContain('First deposit');
    http.expectNone(() => true);
  });

  it('retains the original pending key if manual reconciliation is rate-limited', () => {
    list([]);
    click('New goal');
    text('goal-name', 'Trip');
    text('goal-amount', '100');
    click('Create goal');
    const original = request('', 'POST');
    const originalBody = original.request.body;
    original.error(new ProgressEvent('network-error'));
    detect();
    click('Cancel');
    click('Retry same creation');
    const blocked = request('', 'POST');
    expect(blocked.request.body).toEqual(originalBody);
    blocked.flush(null, { status: 429, statusText: 'Too Many Requests' });
    detect();
    expect(root.querySelector('[aria-label="Previous financial change"] [role="alert"]')?.textContent)
      .toContain('Please try again shortly');
    expect(button('New goal').disabled).toBe(true);
    http.expectNone(() => true);
    click('Retry same creation');
    const replay = request('', 'POST');
    expect(replay.request.body).toEqual(originalBody);
    replay.flush(car);
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: car.version });
    list();
    expect(root.textContent).toContain('Goal recorded.');
  });

  it('allows an explicit retry after a list read receives HTTP 429', () => {
    request('').flush(null, { status: 429, statusText: 'Too Many Requests' });
    detect();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Please try again shortly');
    http.expectNone(() => true);
    click('Retry goals');
    list();
    expect(root.textContent).toContain('Car');
  });

  it('suspends uncertain creation, keeps its exact key and treats 200 replay as confirmation', () => {
    list([]);
    click('New goal');
    text('goal-name', 'Car');
    text('goal-amount', '100');
    click('Create goal');
    const first = request('', 'POST');
    const body = first.request.body;
    first.error(new ProgressEvent('network-error'));
    detect();
    expect(root.textContent).toContain('previous creation may have succeeded');
    expect((root.querySelector('#goal-name')?.closest('fieldset') as HTMLFieldSetElement | null)?.disabled).toBe(true);
    click('Cancel');
    expect(button('New goal').disabled).toBe(true);
    click('Retry same creation');
    const retry = request('', 'POST');
    expect(retry.request.body).toEqual(body);
    retry.flush(car);
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: car.version });
    list();
    expect(root.textContent).toContain('Goal recorded.');
  });

  it('recovers a stale contribution update without discarding the user input or automatically retrying', () => {
    list();
    select(car, [entry]);
    click('Edit contribution');
    text('contribution-amount', '35');
    click('Save changes');
    const edit = request('/a/contributions/entry1', 'PUT');
    expect(edit.request.headers.get('If-Match')).toBe('"' + car.version + '"');
    edit.flush({ code: 'version_conflict' }, { status: 412, statusText: 'Precondition Failed' });
    const latest = { ...car, version: '9007199254740994', savedAmount: '55.00' };
    request('/a').flush(latest);
    request('/a/contributions/entry1').flush({ ...entry, amount: '55.00' });
    request('/a/contributions').flush({ items: [entry], nextCursor: null, goalVersion: latest.version });
    list([latest]);
    expect((root.querySelector('#contribution-amount') as HTMLInputElement).value).toBe('35');
    expect(root.textContent).toContain('Current version 9007199254740994');
    expect(button('Save changes').disabled).toBe(true);
    http.expectNone(r => r.method === 'PUT');
    click('I reviewed the current values');
    click('Save changes');
    const retry = request('/a/contributions/entry1', 'PUT');
    expect(retry.request.headers.get('If-Match')).toBe('"9007199254740994"');
    expect(retry.request.body.amount).toBe('35.00');
    retry.flush({ goal: latest, contribution: { ...entry, amount: '35.00' } });
    request('/a/contributions').flush({ items: [entry], nextCursor: null, goalVersion: latest.version });
    list([latest]);
    expect(root.textContent).toContain('Contribution updated.');
  });

  it('loads later history pages, deduplicates entries and resets a history_changed cursor', () => {
    list();
    select(car, [entry], 'opaque');
    click('Load more contributions');
    const more = request('/a/contributions');
    expect(more.request.params.get('cursor')).toBe('opaque');
    more.flush({ items: [entry, { ...entry, id: 'entry2', note: 'Other entry' }], nextCursor: 'changed', goalVersion: car.version });
    detect();
    expect(root.querySelectorAll('app-goal-contribution-history li')).toHaveLength(2);
    click('Load more contributions');
    request('/a/contributions').flush({ code: 'history_changed' }, { status: 409, statusText: 'Conflict' });
    const version = '9007199254740994';
    request('/a').flush({ ...car, version });
    const reset = request('/a/contributions');
    expect(reset.request.params.has('cursor')).toBe(false);
    reset.flush({ items: [entry], nextCursor: null, goalVersion: version });
    detect();
    expect(root.textContent).toContain('first page is up to date');
    expect(root.querySelectorAll('app-goal-contribution-history li')).toHaveLength(1);
  });

  it('preserves displayed history on a later-page failure and retries that cursor', () => {
    list();
    select(car, [entry], 'next-token');
    click('Load more contributions');
    request('/a/contributions').flush({}, { status: 503, statusText: 'Unavailable' });
    detect();
    expect(root.textContent).toContain('First deposit');
    click('Retry history');
    const retry = request('/a/contributions');
    expect(retry.request.params.get('cursor')).toBe('next-token');
    retry.flush({ items: [], nextCursor: null, goalVersion: car.version });
    detect();
    expect(root.querySelectorAll('app-goal-contribution-history li')).toHaveLength(1);
  });

  it('requires explicit deletion, supports Escape, and returns focus to the opener on cancellation', () => {
    list();
    select(car, [entry]);
    const opener = button('Delete contribution');
    opener.focus();
    opener.click();
    detect();
    expect(root.textContent).toContain('A deletion marker is kept');
    root.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    detect();
    expect(root.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    http.expectNone(r => r.method === 'DELETE');
    click('Delete contribution');
    click('Remove contribution');
    expect(root.textContent).toContain('First deposit');
    request('/a/contributions/entry1', 'DELETE').flush(car);
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: car.version });
    list();
    expect(root.textContent).toContain('No recorded contributions yet');
    click('Delete goal');
    expect(root.textContent).toContain('entire contribution history');
    click('Permanently delete goal');
    request('/a', 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    list([]);
    expect(root.textContent).toContain('Goal permanently deleted');
  });

  it('does not classify a contribution limit as history_changed and preserves the form', () => {
    list();
    select();
    click('Add savings');
    text('contribution-amount', '40');
    click('Record savings');
    request('/a/contributions', 'POST').flush({ code: 'contribution_limit' }, { status: 409, statusText: 'Conflict' });
    detect();
    expect(root.textContent).toContain('500 lifetime contributions');
    expect((root.querySelector('#contribution-amount') as HTMLInputElement).value).toBe('40');
    http.expectNone(r => r.method === 'GET');
  });

  it('cancels the older detail and clears previous data after session replacement', () => {
    const second = { ...car, id: 'b', name: 'Home' };
    list([car, second]);
    root.querySelectorAll<HTMLButtonElement>('.goal-selector')[0].click();
    const older = request('/a');
    root.querySelectorAll<HTMLButtonElement>('.goal-selector')[1].click();
    const current = request('/b');
    expect(older.cancelled).toBe(true);
    session.set({});
    detect();
    expect(current.cancelled).toBe(true);
    list([]);
    expect(root.textContent).not.toContain('Home');
  });

  it('reconciles an uncertain delete without automatically sending a second write', () => {
    list();
    select(car, [entry]);
    click('Delete contribution');
    click('Remove contribution');
    request('/a/contributions/entry1', 'DELETE').error(new ProgressEvent('network-error'));
    const updated = { ...car, version: '9007199254740994' };
    request('/a').flush(updated);
    request('/a/contributions/entry1').flush({}, { status: 404, statusText: 'Not Found' });
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: updated.version });
    list([updated]);
    expect(root.textContent).toContain('This contribution is no longer available.');
    expect(button('Remove contribution').disabled).toBe(true);
    http.expectNone(r => r.method === 'DELETE');
  });

  it('does not allow a new creation after a request ID conflict until current records have been reviewed', () => {
    list();
    select();
    click('Add savings');
    text('contribution-amount', '40');
    click('Record savings');
    request('/a/contributions', 'POST').flush({ code: 'request_id_conflict' }, { status: 409, statusText: 'Conflict' });
    detect();
    expect(root.textContent).toContain('original request ID is already in use');
    click('Review current records');
    request('/a').flush(car);
    request('/a/contributions').flush({ items: [entry], nextCursor: null, goalVersion: car.version });
    list();
    expect(button('Add savings').disabled).toBe(true);
    click('I reviewed the records');
    expect(button('Add savings').disabled).toBe(false);
  });

  it('preserves the same creation after workspace destruction and remount in the same session', () => {
    list([]);
    click('New goal');
    text('goal-name', 'Interrupted creation');
    text('goal-amount', '20.00');
    click('Create goal');
    const write = request('', 'POST');
    fixture.destroy();
    expect(write.cancelled).toBe(true);
    fixture = TestBed.createComponent(FinancialGoalsPage);
    root = fixture.nativeElement;
    detect();
    list([]);
    click('Retry same creation');
    const replay = request('', 'POST');
    expect(replay.request.body).toEqual(write.request.body);
    replay.flush(car);
    request('/a/contributions').flush({ items: [], nextCursor: null, goalVersion: car.version });
    list();
    expect(root.textContent).toContain('Goal recorded.');
  });

  it('does not retain an uncertain mutation for a new session', () => {
    list([]);
    click('New goal');
    text('goal-name', 'Old draft');
    text('goal-amount', '1');
    click('Create goal');
    const write = request('', 'POST');
    session.set(null);
    detect();
    expect(write.cancelled).toBe(true);
    session.set({});
    detect();
    list([]);
    expect(root.textContent).not.toContain('Old draft');
    expect(root.textContent).not.toContain('Retry same creation');
  });
});
