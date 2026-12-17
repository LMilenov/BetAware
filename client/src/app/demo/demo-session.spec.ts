import { seedDemoGoals } from './demo-goal-seed';
import { DOCUMENT } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Auth } from '../services/auth';
import { DemoSnapshot, MAX_DEMO_BYTES, byteLength } from './demo-model';
import { DemoSession } from './demo-session';
import { DEMO_INVALID_KEY, DEMO_STORAGE_KEY, DemoStorage } from './demo-storage';

class TabStorage {
  snapshot = new Map<string, string>();
  failRead = false;
  failWrite = false;
  failRemoval = false;
  allowMarker = true;

  getItem(key: string) {
    if (this.failRead) throw new DOMException('Unavailable', 'SecurityError');
    return this.snapshot.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failWrite && (key !== DEMO_INVALID_KEY || !this.allowMarker)) {
      throw new DOMException('Full', 'QuotaExceededError');
    }
    this.snapshot.set(key, value);
  }

  removeItem(key: string) {
    if (this.failRemoval) throw new DOMException('Unavailable', 'SecurityError');
    this.snapshot.delete(key);
  }
}

describe('Demo session and storage', () => {
  let tab: TabStorage;
  let real: ReturnType<typeof signal<object | null>>;

  function boot(storage: TabStorage | null = tab) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: { defaultView: { sessionStorage: storage } } },
        { provide: Auth, useValue: { currentSession: real, getRequestSession: real } },
      ],
    });
    return preparedSession();
  }

  function store(snapshot: DemoSnapshot) {
    tab.setItem(DEMO_STORAGE_KEY, JSON.stringify(snapshot));
  }

  beforeEach(() => {
    tab = new TabStorage();
    real = signal<object | null>(null);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11, 12));
  });

  afterEach(() => vi.useRealTimers());

  it('starts and resumes one immutable snapshot and restores it after refresh', () => {
    const session = boot();
    expect(session.mode()).toBe('anonymous');
    expect(session.resume()).toBeNull();
    const snapshot = session.start()!;
    expect(session.start()).toBe(snapshot);
    expect(session.resume()).toBe(snapshot);
    expect(Object.isFrozen(snapshot.transactions[0])).toBe(true);
    expect(session.mode()).toBe('demo');
    const restored = boot();
    expect(restored.transition()).toBe('restored');
    expect(restored.snapshot()).toEqual(snapshot);
    expect(restored.persistence()).toBe('persistent');
  });

  it('keeps new tabs independent and lets a duplicate start with a detached copy', () => {
    const original = boot().start()!;
    expect(boot(new TabStorage()).resume()).toBeNull();
    const duplicate = new TabStorage();
    duplicate.snapshot = new Map(tab.snapshot);
    const copied = boot(duplicate);
    expect(copied.resume()).toEqual(original);
    copied.commit(original, [], original.nextId);
    expect(copied.snapshot()?.transactions).toHaveLength(0);
    expect(boot().resume()?.transactions).toHaveLength(53);
  });

  it('resets repeatedly to the original anchor and invalidates prior versions', () => {
    const session = boot();
    const original = session.start()!;
    session.commit(original, [], 1001);
    vi.setSystemTime(new Date(2027, 0, 3, 12));
    const reset = session.reset(session.resume()!);
    expect(reset.anchor).toBe('2026-12-11');
    expect(reset.transactions).toEqual(original.transactions);
    expect(reset.nextId).toBe(1001);
    expect(session.reset(reset).version).toBe(4);
    expect(() => session.commit(reset, [], reset.nextId)).toThrow('The demo session changed');
    expect(() => session.reset({ ...reset, sessionId: 'other' })).toThrow('The demo session changed');
  });

  it.each([
    ['exit', 'exited'], ['leaveForLogin', 'login'], ['leaveForRegistration', 'registration'],
  ] as const)('clears the snapshot and stale callbacks on %s', (method, reason) => {
    const session = boot();
    const old = session.start()!;
    session[method](old);
    expect(session.mode()).toBe('anonymous');
    expect(session.transition()).toBe(reason);
    expect(tab.getItem(DEMO_STORAGE_KEY)).toBeNull();
    const replacement = session.start()!;
    expect(replacement.sessionId).not.toBe(old.sessionId);
    expect(() => session.commit(old, [], old.nextId)).toThrow('The demo session changed');
    expect(() => session[method](old)).toThrow('The demo session changed');
    expect(session.snapshot()).toBe(replacement);
  });

  it('gives a real session priority on restoration and never persists its identity', () => {
    boot().start();
    real.set({ token: 'test-real-session', profile: { email: 'account@example.test' } });
    const session = boot();
    expect(session.mode()).toBe('authenticated');
    expect(session.start()).toBeNull();
    expect(session.transition()).toBe('real-session');
    expect(tab.getItem(DEMO_STORAGE_KEY)).toBeNull();
  });

  it('removes active demo data on real-session changes and rejects stale operations even before effect cleanup', () => {
    const session = boot();
    const snapshot = session.start()!;
    const signedIn = { token: 'test-real-session' };
    real.set(signedIn);
    expect(session.mode()).toBe('authenticated');
    expect(session.snapshot()).toBeNull();
    expect(() => session.commit(snapshot, [], snapshot.nextId)).toThrow('The demo session changed');
    TestBed.tick();
    expect(session.transition()).toBe('real-session');
    expect(tab.getItem(DEMO_STORAGE_KEY)).toBeNull();
    expect(real()).toBe(signedIn);
  });

  it.each([
    ['schema version', (snapshot: DemoSnapshot) => ({ ...snapshot, schemaVersion: 999 })],
    ['dataset version', (snapshot: DemoSnapshot) => ({ ...snapshot, datasetVersion: 999 })],
    ['session ID', (snapshot: DemoSnapshot) => ({ ...snapshot, sessionId: 'invalid id' })],
    ['anchor', (snapshot: DemoSnapshot) => ({ ...snapshot, anchor: '2026-02-29' })],
    ['future anchor', (snapshot: DemoSnapshot) => ({ ...snapshot, anchor: '2030-01-01' })],
    ['snapshot version', (snapshot: DemoSnapshot) => ({ ...snapshot, version: 0 })],
    ['next ID', (snapshot: DemoSnapshot) => ({ ...snapshot, nextId: 999 })],
    ['duplicate ID', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [snapshot.transactions[0], snapshot.transactions[0]] })],
    ['invalid amount', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], amountCents: 0.1 }] })],
    ['invalid date', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], day: '3026-12-01' }] })],
    ['invalid type', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], type: 'Unknown' }] })],
    ['invalid category', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], category: 'Unknown' }] })],
    ['invalid ID', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], id: 21 }] })],
    ['invalid clock metadata', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: [{ ...snapshot.transactions[0], updatedAt: '2024-01-01T00:00:00.000Z' }] })],
    ['real account field', (snapshot: DemoSnapshot) => ({ ...snapshot, email: 'account@example.test' })],
    ['over 500 records', (snapshot: DemoSnapshot) => ({ ...snapshot, transactions: Array.from({ length: 501 }, () => snapshot.transactions[0]) })],
  ])('rejects restored storage with %s', (_case, mutate) => {
    const snapshot = boot().start()!;
    tab.setItem(DEMO_STORAGE_KEY, JSON.stringify(mutate(snapshot)));
    const resumed = boot();
    expect(resumed.snapshot()).toBeNull();
    expect(resumed.transition()).toBe('invalid-storage');
    expect(tab.getItem(DEMO_STORAGE_KEY)).toBeNull();
  });

  it('distinguishes missing storage, corrupt JSON and unavailable storage', () => {
    expect(boot().transition()).toBe('none');
    tab.setItem(DEMO_STORAGE_KEY, '{');
    expect(boot().transition()).toBe('invalid-storage');
    const unavailable = boot(null);
    expect(unavailable.transition()).toBe('storage-unavailable');
    expect(unavailable.start()?.transactions).toHaveLength(53);
    expect(unavailable.persistence()).toBe('cleanup-unconfirmed');
  });

  it('rejects oversize UTF-8 input before attempting JSON parse', () => {
    const session = boot();
    const adapter = TestBed.inject(DemoStorage);
    expect(session.resume()).toBeNull();
    const raw = JSON.stringify('é'.repeat(MAX_DEMO_BYTES / 2));
    expect(raw.length).toBeLessThan(MAX_DEMO_BYTES);
    expect(byteLength(raw)).toBe(MAX_DEMO_BYTES + 2);
    tab.setItem(DEMO_STORAGE_KEY, raw);
    const parse = vi.spyOn(JSON, 'parse');
    try {
      expect(adapter.restore().kind).toBe('invalid');
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it('drops the older persisted copy after quota failure and continues in memory', () => {
    const session = boot();
    const original = session.start()!;
    tab.failWrite = true;
    const updated = session.commit(original, [], original.nextId);
    expect(updated.transactions).toHaveLength(0);
    expect(session.persistence()).toBe('memory-only');
    expect(tab.getItem(DEMO_STORAGE_KEY)).toBeNull();
    expect(boot().resume()).toBeNull();
  });

  it('marks a stale snapshot invalid when removal fails and refuses it on refresh', () => {
    const session = boot();
    const original = session.start()!;
    tab.failWrite = true;
    tab.failRemoval = true;
    session.commit(original, [], original.nextId);
    expect(session.persistence()).toBe('memory-only');
    expect(tab.getItem(DEMO_INVALID_KEY)).toBe('1');
    expect(boot().resume()).toBeNull();
  });

  it('rejects a write when the older persisted copy cannot be replaced or invalidated', () => {
    const session = boot();
    const original = session.start()!;
    tab.failWrite = true;
    tab.failRemoval = true;
    tab.allowMarker = false;
    expect(() => session.commit(original, [], original.nextId)).toThrow('could not be replaced');
    expect(session.persistence()).toBe('write-blocked');
    expect(session.resume()).toBe(original);
    expect(() => session.reset(original)).toThrow('could not be replaced');
    expect(JSON.parse(tab.getItem(DEMO_STORAGE_KEY)!)).toEqual(original);

    tab.failWrite = false;
    expect(session.commit(original, [], original.nextId).transactions).toHaveLength(0);
    expect(session.persistence()).toBe('persistent');
  });

  it('reports unconfirmed cleanup when removal and the marker both fail', () => {
    const session = boot();
    const original = session.start()!;
    tab.failWrite = true;
    tab.failRemoval = true;
    tab.allowMarker = false;
    session.exit(session.resume()!);
    expect(session.persistence()).toBe('cleanup-unconfirmed');
    expect(session.resume()).toBeNull();
    expect(() => session.requireCurrent(original)).toThrow('The demo session changed');
    expect(tab.getItem(DEMO_STORAGE_KEY)).not.toBeNull();
  });

  it('clears an older snapshot when reads fail and cleanup is possible', () => {
    store(boot().start()!);
    tab.failRead = true;
    const session = boot();
    expect(session.transition()).toBe('storage-unavailable');
    expect(session.persistence()).toBe('memory-only');
    expect(tab.snapshot.has(DEMO_STORAGE_KEY)).toBe(false);
  });
});

function preparedSession() {
  const session = TestBed.inject(DemoSession);
  session.prepareGoals(seedDemoGoals);
  return session;
}
