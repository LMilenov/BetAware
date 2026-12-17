import type { DemoGoalData } from './demo-goal-model';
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
  'registration' | 'real-session' | 'invalid-storage' | 'storage-unavailable' | 'upgrade-blocked';

export class DemoError extends Error {
  constructor(readonly code: 'stale' | 'capacity' | 'validation' | 'storage', message: string, readonly field?: string) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class DemoSession {
  private readonly auth = inject(Auth);
  private readonly storage = inject(DemoStorage);
  private seedGoals?: (anchor: string) => DemoGoalData;
  private readonly state = signal({
    snapshot: null as DemoSnapshot | null,
    persistence: 'persistent' as DemoSessionPersistence,
    transition: 'none' as DemoTransition,
  });

  readonly mode = computed(() => this.auth.currentSession() ? 'authenticated'
    : this.state().snapshot ? 'demo' : 'anonymous');
  readonly snapshot = computed(() => this.mode() === 'demo' ? this.state().snapshot : null);
  private readonly resetVersion = signal(0);
  readonly identity = computed(() => {
    const active = this.snapshot();
    return active ? active.sessionId + ':' + this.resetVersion() : null;
  });
  readonly persistence = computed(() => this.state().persistence);
  readonly transition = computed(() => this.state().transition);
  // A real token may arrive just before the effect tears down the old workspace.
  readonly workspaceActive = computed(() => this.state().snapshot !== null);

  constructor() {
    if (this.auth.getRequestSession()) {
      // A real session wins even when both were restored from a prior browser run.
      const saved = this.storage.restore();
      if (saved.kind === 'restored' || saved.kind === 'upgrade-blocked') this.end('real-session');
    } else {
      this.restore();
    }

    effect(() => {
      if (this.auth.currentSession()) {
        untracked(() => {
          if (this.workspaceActive() || this.transition() === 'upgrade-blocked') this.end('real-session');
        });
      }
    });
  }

  prepareGoals(seed: (anchor: string) => DemoGoalData, attemptUpgrade = true): void {
    if (this.realSessionTakesPriority() || this.seedGoals) return;
    this.seedGoals = seed;
    if (attemptUpgrade && this.transition() === 'upgrade-blocked') this.restore();
  }

  private seed(anchor: string): DemoGoalData {
    if (!this.seedGoals) throw new Error('Demo goals were not prepared.');
    return this.seedGoals(anchor);
  }

  start(): DemoSnapshot | null {
    if (this.realSessionTakesPriority() || this.transition() === 'upgrade-blocked') return null;
    const active = this.snapshot();
    if (active) return active;

    const anchor = localCalendarDate();
    const id = crypto.getRandomValues(new Uint8Array(16));
    return this.save({
      schemaVersion: DEMO_SCHEMA_VERSION, datasetVersion: DEMO_DATASET_VERSION,
      sessionId: Array.from(id, byte => byte.toString(16).padStart(2, '0')).join(''),
      anchor, version: 1, nextId: FIRST_LOCAL_ID, transactions: generateDemoTransactions(anchor), ...this.seed(anchor),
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
    const reset = this.save({
      ...current, version: current.version + 1, transactions: generateDemoTransactions(current.anchor), ...this.seed(current.anchor),
    }, 'reset');
    this.resetVersion.update(version => version + 1);
    return reset;
  }

  recoverUpgrade(reset = false): DemoSnapshot | null {
    if (this.realSessionTakesPriority() || this.transition() !== 'upgrade-blocked') return null;
    if (reset) {
      this.end('reset');
      if (this.persistence() === 'cleanup-unconfirmed') {
        this.state.update(state => ({ ...state, transition: 'upgrade-blocked' }));
        return null;
      }
      return this.start();
    }
    this.restore();
    return this.snapshot();
  }

  commitGoals(expected: DemoCheckpoint, data: DemoGoalData): DemoSnapshot {
    const current = this.requireCurrent(expected);
    return this.save({ ...current, ...data, version: current.version + 1 }, this.transition());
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
    if (this.workspaceActive() || this.transition() === 'upgrade-blocked') this.end('real-session');
    return true;
  }

  private restore(): void {
    const restored = this.storage.restore(this.seedGoals);
    if (restored.kind === 'restored') {
      this.state.set({ snapshot: freezeSnapshot(restored.snapshot), persistence: 'persistent', transition: 'restored' });
    } else if (restored.kind === 'upgrade-blocked') {
      this.state.set({ snapshot: null, persistence: 'write-blocked', transition: 'upgrade-blocked' });
    } else if (restored.kind === 'invalid' || restored.kind === 'unavailable') {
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
