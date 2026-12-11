import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Auth } from '../services/auth';
import { Dashboard, type DashboardData } from '../services/dashboard';
import { WORKSPACE_DASHBOARD } from './workspace-data';

describe('real workspace data', () => {
  it('delegates the existing HTTP parameters and discards a late response from another session identity', () => {
    const currentSession = signal({ token: 'same-token' });
    const first = new Subject<DashboardData>();
    const second = new Subject<DashboardData>();
    const getDashboard = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    TestBed.configureTestingModule({ providers: [
      { provide: Auth, useValue: { currentSession } },
      { provide: Dashboard, useValue: { getDashboard } },
    ] });
    const data = TestBed.inject(WORKSPACE_DASHBOARD);
    const late = vi.fn();
    const failure = vi.fn();
    data.getDashboard(1, '2026-10-01', '2026-10-31').subscribe({ next: late, error: failure });
    currentSession.set({ token: 'same-token' });
    const latest = vi.fn();
    data.getDashboard(1, '2026-11-01', '2026-11-30').subscribe(latest);
    const report = { currency: 'EUR', totalLost: 10 } as DashboardData;
    first.next(report);
    first.error(new Error('Previous session'));
    second.next(report);
    second.complete();
    expect(late).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledExactlyOnceWith(report);
    expect(getDashboard.mock.calls).toEqual([
      [1, '2026-10-01', '2026-10-31'], [1, '2026-11-01', '2026-11-30'],
    ]);
  });
});
