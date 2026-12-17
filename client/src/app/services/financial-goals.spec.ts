import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../environments/environment';
import { FinancialGoalsService } from './financial-goals';
import { FinancialGoalDto } from './financial-goals.models';

describe('FinancialGoalsService', () => {
  const base = environment.apiUrl + '/financial-goals';
  const id = '10000000-0000-4000-8000-000000000001';
  const entry = '20000000-0000-4000-8000-000000000002';
  const version = '9007199254740993';
  const zone = 'America/New_York';
  const definition = { name: 'Car', category: 'Vehicle' as const, description: null, targetDate: null, targetAmount: '1000000.00' };
  const entryDefinition = { amount: '100000.00', contributionDate: '2028-02-29', note: null };
  const goal: FinancialGoalDto = {
    ...definition, id, currency: 'EUR', savedAmount: '50000000.00', remainingAmount: '0.00', progressPercent: '100.00',
    requiredMonthlySavings: '0.00', daysRemaining: null, status: 'Completed', asOfDate: '2028-02-29',
    createdAtUtc: '2028-02-29T01:00:00+00:00', updatedAtUtc: null, version,
  };
  let api: FinancialGoalsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(FinancialGoalsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('passes IANA zones and authoritative money, dates and versions through goal reads', () => {
    api.list(zone).subscribe(({ items }) => expect(items).toEqual([goal]));
    const all = http.expectOne({ url: base + '?timeZone=' + zone, method: 'GET' });
    all.flush({ items: [goal] });
    api.get(id, zone).subscribe(item => expect(item).toEqual(goal));
    http.expectOne({ url: base + '/' + id + '?timeZone=' + zone, method: 'GET' }).flush(goal);
  });

  it('writes only approved goal fields and sends exact strong If-Match strings', () => {
    const requestId = '30000000-0000-4000-8000-000000000003';
    const create = { ...definition, requestId, userId: 'ignore' };
    api.create(create, zone).subscribe(item => expect(item.version).toBe(version));
    const post = http.expectOne({ url: base + '?timeZone=' + zone, method: 'POST' });
    expect(post.request.body).toEqual({ ...definition, requestId });
    expect(post.request.headers.has('If-Match')).toBe(false);
    post.flush(goal, { status: 201, statusText: 'Created' });
    api.update(id, { ...definition }, version, zone).subscribe();
    const update = http.expectOne({ url: base + '/' + id + '?timeZone=' + zone, method: 'PUT' });
    expect(update.request.headers.getAll('If-Match')).toEqual(['"' + version + '"']);
    expect(update.request.body).toEqual(definition);
    update.flush(goal);
    api.delete(id, version).subscribe();
    const remove = http.expectOne({ url: base + '/' + id, method: 'DELETE' });
    expect(remove.request.headers.get('If-Match')).toBe('"' + version + '"');
    expect(remove.request.body).toBeNull();
    remove.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('sends an opaque contribution cursor, unchanged payloads and version strings', () => {
    const root = base + '/' + id + '/contributions';
    const result = { ...entryDefinition, id: entry, goalId: id, currency: 'EUR', createdAtUtc: goal.createdAtUtc, updatedAtUtc: null };
    api.history(id, 'opaque_1-A').subscribe(page => expect(page.goalVersion).toBe(version));
    http.expectOne({ url: root + '?pageSize=20&cursor=opaque_1-A', method: 'GET' })
      .flush({ items: [result], nextCursor: null, goalVersion: version });
    api.getContribution(id, entry).subscribe(item => expect(item.amount).toBe('100000.00'));
    http.expectOne({ url: root + '/' + entry, method: 'GET' }).flush(result);
    const dto = { ...entryDefinition, requestId: '40000000-0000-4000-8000-000000000004' };
    for (const status of [201, 200]) {
      api.createContribution(id, dto, version, zone).subscribe(item => expect(item.goal).toEqual(goal));
      const create = http.expectOne({ url: root + '?timeZone=' + zone, method: 'POST' });
      expect(create.request.body).toEqual(dto);
      expect(create.request.headers.getAll('If-Match')).toEqual(['"' + version + '"']);
      create.flush({ goal, contribution: result }, { status, statusText: status === 201 ? 'Created' : 'OK' });
    }
    api.updateContribution(id, entry, entryDefinition, version, zone).subscribe();
    const edit = http.expectOne({ url: root + '/' + entry + '?timeZone=' + zone, method: 'PUT' });
    expect(edit.request.body).toEqual(entryDefinition);
    expect(edit.request.headers.get('If-Match')).toBe('"' + version + '"');
    edit.flush({ goal, contribution: result });
    api.deleteContribution(id, entry, version, zone).subscribe(item => expect(item.savedAmount).toBe('50000000.00'));
    const remove = http.expectOne({ url: root + '/' + entry + '?timeZone=' + zone, method: 'DELETE' });
    expect(remove.request.headers.get('If-Match')).toBe('"' + version + '"');
    remove.flush(goal);
  });
});
