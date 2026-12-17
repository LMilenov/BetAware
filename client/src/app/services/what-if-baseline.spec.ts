import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../environments/environment';
import type { WhatIfHistoricalBaselineDto } from '../simulation/what-if.models';
import { WhatIfBaselineService } from './what-if-baseline';

describe('WhatIfBaselineService', () => {
  const url = environment.apiUrl + '/what-if/historical-baseline';
  const zero: WhatIfHistoricalBaselineDto = {
    currency: 'EUR', asOfDate: '2028-03-01', startDate: '2027-03-01', endDate: '2028-02-29', monthCount: 12,
    validTransactionCount: 2, invalidInRangeCount: 1, undatedCount: 3,
    grossLosses: '100.00', wins: '200.00', monthlyBaseline: '0.00', status: 'Available',
  };
  let service: WhatIfBaselineService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(WhatIfBaselineService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests only the historical baseline with the supplied IANA zone', () => {
    service.get('America/New_York').subscribe(value => expect(value).toEqual(zero));
    const request = http.expectOne({ method: 'GET', url: url + '?timeZone=America/New_York' });
    expect(request.request.params.keys()).toEqual(['timeZone']);
    expect(request.request.body).toBeNull();
    request.flush(zero);
  });

  it.each(['NoHistory', 'Unavailable', 'AboveLimit'] as const)('preserves null distinct from zero for %s', status => {
    const unavailable = { ...zero, monthlyBaseline: null, status };
    service.get().subscribe(value => expect(value).toEqual(unavailable));
    http.expectOne({ method: 'GET', url }).flush(unavailable);
  });

  it('propagates HTTP errors without a retry or synthetic financial result', () => {
    service.get().subscribe({ error: problem => expect(problem.status).toBe(503) });
    http.expectOne({ method: 'GET', url }).flush(null, { status: 503, statusText: 'Unavailable' });
  });
});
