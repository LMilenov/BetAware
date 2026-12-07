import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  displayName: string;
  email: string;
  password: string;
}

interface AuthResponse {
  token: string;
}

interface Session {
  readonly token: string;
  readonly expiresAt: number;
}

export const SKIP_BEARER_TOKEN = new HttpContextToken(() => false);
export const SKIP_SESSION_INVALIDATION = new HttpContextToken(() => false);

const storageKey = 'betaware_token';
const maxTimerDelay = 2_147_483_647;

function decodeJwtObject(segment: string): Record<string, unknown> | null {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')),
    character => character.charCodeAt(0));
  const decoded: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return typeof decoded === 'object' && decoded !== null && !Array.isArray(decoded)
    ? decoded as Record<string, unknown>
    : null;
}

function readSession(token: unknown): Session | null {
  if (typeof token !== 'string') {
    return null;
  }

  const segments = token.split('.');
  if (segments.length !== 3 ||
      segments.some(segment => !/^[A-Za-z0-9_-]+$/.test(segment) || segment.length % 4 === 1)) {
    return null;
  }

  try {
    const header = decodeJwtObject(segments[0]);
    const payload = decodeJwtObject(segments[1]);
    const expiration = payload?.['exp'];
    if (!header || typeof header['alg'] !== 'string' || !header['alg'] ||
        typeof expiration !== 'number' || !Number.isFinite(expiration)) {
      return null;
    }

    const expiresAt = expiration * 1000;
    return Number.isFinite(expiresAt) && expiresAt > Date.now() ? { token, expiresAt } : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly apiUrl = `${environment.apiUrl}/Account`;
  private readonly session = signal<Session | null>(null);
  private expirationTimer?: ReturnType<typeof setTimeout>;

  readonly currentSession = this.session.asReadonly();
  readonly isLoggedIn = computed(() => this.session() !== null);

  constructor() {
    this.restoreSession();
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.document.defaultView?.addEventListener('storage', this.onStorageChange);
    this.destroyRef.onDestroy(() => {
      this.cancelExpirationTimer();
      this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.document.defaultView?.removeEventListener('storage', this.onStorageChange);
    });
  }

  login(credentials: LoginRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, credentials, {
      context: new HttpContext().set(SKIP_SESSION_INVALIDATION, true),
    }).pipe(
      tap(response => {
        const session = readSession(response?.token);
        if (!session) {
          this.logout();
          throw new Error('The server returned an unusable session token.');
        }

        try {
          this.document.defaultView?.localStorage.setItem(storageKey, session.token);
        } catch {
          // A valid session can remain active in memory when storage is unavailable.
        }
        this.setSession(session);
      })
    );
  }

  register(data: RegisterRequest): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/register`, data, {
      context: new HttpContext().set(SKIP_SESSION_INVALIDATION, true),
    });
  }

  logout(): void {
    this.clearSession();
    this.clearStoredToken();
  }

  getToken(): string | null {
    return this.getRequestSession()?.token ?? null;
  }

  getRequestSession(): Session | null {
    const session = this.session();
    if (session && Date.now() >= session.expiresAt) {
      this.invalidateSession(session);
    }

    return this.session();
  }

  invalidateSession(session: Session): void {
    if (this.session() !== session) {
      return;
    }

    try {
      const replacement = readSession(this.document.defaultView?.localStorage.getItem(storageKey));
      if (replacement && replacement.token !== session.token) {
        this.setSession(replacement);
        return;
      }
    } catch {
      // Storage can be unavailable. Continue invalidating the in-memory session.
    }

    this.clearSession();
    this.clearStoredToken(session.token);
  }

  private readonly onVisibilityChange = (): void => {
    if (this.document.visibilityState === 'visible') {
      this.getToken();
    }
  };

  private readonly onStorageChange = (event: StorageEvent): void => {
    if (event.storageArea === this.document.defaultView?.localStorage &&
        (event.key === storageKey || event.key === null)) {
      this.restoreSession();
    }
  };

  private restoreSession(): void {
    try {
      const token = this.document.defaultView?.localStorage.getItem(storageKey);
      const session = readSession(token);
      if (!session) {
        this.clearSession();
        if (typeof token === 'string') {
          this.clearStoredToken(token);
        }
      } else if (session.token !== this.session()?.token) {
        this.setSession(session);
      }
    } catch {
      // Storage can be unavailable in the browser. Keep the current in-memory state.
    }
  }

  private clearSession(): void {
    this.cancelExpirationTimer();
    this.session.set(null);
  }

  private clearStoredToken(expectedToken?: string): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (storage && (expectedToken === undefined || storage.getItem(storageKey) === expectedToken)) {
        storage.removeItem(storageKey);
      }
    } catch {
      // Local authentication state is still cleared when browser storage is unavailable.
    }
  }

  private setSession(session: Session): void {
    this.cancelExpirationTimer();
    this.session.set(session);
    this.scheduleExpiration(session);
  }

  private scheduleExpiration(session: Session): void {
    const delay = Math.min(maxTimerDelay, Math.max(0, Math.ceil(session.expiresAt - Date.now())));
    this.expirationTimer = setTimeout(() => {
      if (this.session() === session && this.getToken()) {
        this.scheduleExpiration(session);
      }
    }, delay);
  }

  private cancelExpirationTimer(): void {
    clearTimeout(this.expirationTimer);
    this.expirationTimer = undefined;
  }
}
