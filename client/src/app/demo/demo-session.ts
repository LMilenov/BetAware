import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Auth } from '../services/auth';
import { localCalendarDate } from '../utils/calendar-date';
import {
  DEMO_DATASET_VERSION, DEMO_SCHEMA_VERSION, DemoCheckpoint, DemoSnapshot, DemoTransaction,
  FIRST_LOCAL_ID, MAX_DEMO_BYTES, byteLength, freezeSnapshot, validSnapshot,
} from './demo-model';
import { generateDemoTransactions } from './demo-seed';
import { DemoPersistence, DemoStorage } from './demo-storage';

type DemoSessionPersistence = DemoPersistence | 'write-blocked';

type DemoTransition = 'none' | 'started' | 'restored' | 'reset' | 'exited' | 'login' |
  'registration' | 'real-session' | 'invalid-storage' | 'storage-unavailable';

export class DemoError extends Error {
  constructor(readonly code: 'stale' | 'capacity' | 'validation' | 'storage', message: string, readonly field?: string) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class DemoSession {
  private readonly auth = inject(Auth);
  private readonly storage = inject(DemoStorage);
  private readonly state = signal({
    snapshot: null as DemoSnapshot | null,
    persistence: 'persistent' as DemoSessionPersistence,
    transition: 'none' as DemoTransition,
  });

  readonly mode = computed(() => this.auth.currentSession() ? 'authenticated'
    : this.state().snapshot ? 'demo' : 'anonymous');
  readonly snapshot = computed(() => this.mode() === 'demo' ? this.state().snapshot : null);
  readonly persistence = computed(() => this.state().persistence);
  readonly transition = computed(() => this.state().transition);
  // A real token may arrive just before the effect tears down the old workspace.
  readonly workspaceActive = computed(() => this.state().snapshot !== null);

  constructor() {
    if (this.auth.getRequestSession()) {
      // A real session wins even when both were restored from a prior browser run.
      if (this.storage.restore().kind === 'restored') this.end('real-session');
    } else {
      this.restore();
    }

    effect(() => {
      if (this.auth.currentSession()) {
        untracked(() => {
          if (this.workspaceActive()) this.end('real-session');
        });
      }
    });
  }

  start(): DemoSnapshot | null {
    if (this.realSessionTakesPriority()) return null;
    const active = this.snapshot();
    if (active) return active;

    const anchor = localCalendarDate();
    const id = crypto.getRandomValues(new Uint8Array(16));
    return this.save({
      schemaVersion: DEMO_SCHEMA_VERSION, datasetVersion: DEMO_DATASET_VERSION,
      sessionId: Array.from(id, byte => byte.toString(16).padStart(2, '0')).join(''),
      anchor, version: 1, nextId: FIRST_LOCAL_ID, transactions: generateDemoTransactions(anchor),
    }, 'started', true);
  }

  resume(): DemoSnapshot | null {
    return this.realSessionTakesPriority() ? null : this.snapshot();
  }

  requireCurrent(expected: DemoCheckpoint): DemoSnapshot {
    const current = this.resume();
    if (!current || current.sessionId !== expected.sessionId || current.version !== expected.version) {
      throw new DemoError('stale', 'The demo session changed. Reload the current demo data.');
    }
    return current;
  }

  reset(expected: DemoCheckpoint): DemoSnapshot {
    const current = this.requireCurrent(expected);
    return this.save({
      ...current, version: current.version + 1, transactions: generateDemoTransactions(current.anchor),
    }, 'reset');
  }

  exit(expected: DemoCheckpoint): void {
    this.requireCurrent(expected);
    this.end('exited');
  }

  leaveForLogin(expected: DemoCheckpoint): void {
    this.requireCurrent(expected);
    this.end('login');
  }

  leaveForRegistration(expected: DemoCheckpoint): void {
    this.requireCurrent(expected);
    this.end('registration');
  }

  commit(expected: DemoCheckpoint, transactions: readonly DemoTransaction[], nextId: number): DemoSnapshot {
    const current = this.requireCurrent(expected);
    return this.save({ ...current, version: current.version + 1, transactions, nextId }, this.transition());
  }

  private realSessionTakesPriority(): boolean {
    if (!this.auth.getRequestSession()) return false;
    if (this.workspaceActive()) this.end('real-session');
    return true;
  }

  private restore(): void {
    const restored = this.storage.restore();
    if (restored.kind === 'restored') {
      this.state.set({ snapshot: freezeSnapshot(restored.snapshot), persistence: 'persistent', transition: 'restored' });
    } else if (restored.kind !== 'missing') {
      this.state.set({
        snapshot: null, persistence: restored.persistence,
        transition: restored.kind === 'invalid' ? 'invalid-storage' : 'storage-unavailable',
      });
    }
  }

  private end(transition: DemoTransition): void {
    this.state.set({ snapshot: null, persistence: this.storage.clear(), transition });
  }

  private save(candidate: DemoSnapshot, transition: DemoTransition, newSession = false): DemoSnapshot {
    if (!validSnapshot(candidate)) {
      throw new DemoError('validation', 'The demo snapshot is invalid.');
    }
    const serialized = JSON.stringify(candidate);
    if (byteLength(serialized) > MAX_DEMO_BYTES) {
      throw new DemoError('capacity', 'The demo storage limit was reached.');
    }

    const previousPersistence = this.persistence();
    const attemptSave = newSession || previousPersistence === 'persistent' || previousPersistence === 'write-blocked';
    const persistence = attemptSave ? this.storage.save(serialized) : previousPersistence;
    if (!newSession && attemptSave && persistence === 'cleanup-unconfirmed') {
      // Keep the last accepted snapshot if it could still be restored after refresh.
      this.state.update(state => ({ ...state, persistence: 'write-blocked' }));
      throw new DemoError('storage', 'The previous demo snapshot could not be replaced or invalidated.');
    }
    const snapshot = freezeSnapshot(candidate);
    this.state.set({ snapshot, transition, persistence });
    return snapshot;
  }
}
