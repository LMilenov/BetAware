import type { DemoGoalData } from './demo-goal-model';
import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { DemoSnapshot, MAX_DEMO_BYTES, byteLength, validSnapshot, validLegacySnapshot } from './demo-model';

export const DEMO_STORAGE_KEY = 'betaware:demo:v1';
export const DEMO_INVALID_KEY = 'betaware:demo:v1:invalid';
export type DemoPersistence = 'persistent' | 'memory-only' | 'cleanup-unconfirmed';

type RestoreResult =
  | { kind: 'restored'; snapshot: DemoSnapshot }
  | { kind: 'missing' | 'upgrade-blocked' }
  | { kind: 'invalid' | 'unavailable'; persistence: DemoPersistence };

@Injectable({ providedIn: 'root' })
export class DemoStorage {
  private readonly document = inject(DOCUMENT);

  restore(seed?: (anchor: string) => DemoGoalData): RestoreResult {
    let raw: string | null;
    try {
      const storage = this.storage();
      raw = storage.getItem(DEMO_STORAGE_KEY);
      if (raw !== null && storage.getItem(DEMO_INVALID_KEY) !== null) {
        return { kind: 'invalid', persistence: this.clear() };
      }
    } catch {
      const cleanup = this.clear();
      return { kind: 'unavailable', persistence: cleanup === 'persistent' ? 'memory-only' : cleanup };
    }

    if (raw === null) return { kind: 'missing' };
    if (raw.length <= MAX_DEMO_BYTES && byteLength(raw) <= MAX_DEMO_BYTES) {
      try {
        const snapshot: unknown = JSON.parse(raw);
        if (validSnapshot(snapshot)) return { kind: 'restored', snapshot };
        if (validLegacySnapshot(snapshot)) {
          if (!seed) return { kind: 'upgrade-blocked' };
          try {
            const upgraded = { ...snapshot, ...seed(snapshot.anchor), schemaVersion: 2, version: snapshot.version + 1 };
            const serialized = JSON.stringify(upgraded);
            if (byteLength(serialized) <= MAX_DEMO_BYTES && validSnapshot(upgraded)) {
              this.storage().setItem(DEMO_STORAGE_KEY, serialized);
              return { kind: 'restored', snapshot: upgraded };
            }
          } catch {
            // A failed upgrade must preserve the previous checkpoint and allow retry.
          }
          return { kind: 'upgrade-blocked' };
        }
      } catch {
        // Invalid JSON follows the same cleanup path as an invalid schema.
      }
    }
    return { kind: 'invalid', persistence: this.clear() };
  }

  save(serialized: string): DemoPersistence {
    try {
      const storage = this.storage();
      storage.setItem(DEMO_STORAGE_KEY, serialized);
      if (storage.getItem(DEMO_INVALID_KEY) !== null) storage.removeItem(DEMO_INVALID_KEY);
      return 'persistent';
    } catch {
      const cleanup = this.clear();
      return cleanup === 'persistent' ? 'memory-only' : cleanup;
    }
  }

  clear(): DemoPersistence {
    try {
      this.storage().removeItem(DEMO_STORAGE_KEY);
      return 'persistent';
    } catch {
      try {
        this.storage().setItem(DEMO_INVALID_KEY, '1');
        return 'memory-only';
      } catch {
        return 'cleanup-unconfirmed';
      }
    }
  }

  private storage(): Storage {
    const storage = this.document.defaultView?.sessionStorage;
    if (!storage) throw new Error('Demo storage is unavailable.');
    return storage;
  }
}
