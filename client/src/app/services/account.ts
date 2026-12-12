import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, defer, filter, finalize, map, shareReplay, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Auth, SKIP_BEARER_TOKEN } from './auth';

export interface AccountProfile {
  displayName: string;
  email: string;
  emailVerified: boolean;
}

export interface AccountLink {
  userId: string;
  token: string;
}

type ProfileSession = NonNullable<ReturnType<Auth['getRequestSession']>>;

@Injectable({ providedIn: 'root' })
export class Account {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly url = `${environment.apiUrl}/account`;

  private readonly profileSnapshot = signal<{
    session: ProfileSession;
    profile: AccountProfile;
  } | null>(null);

  private pendingProfile?: { session: ProfileSession; response: Observable<AccountProfile> };

  readonly currentProfile = computed(() => {
    const snapshot = this.profileSnapshot();
    return snapshot && snapshot.session === this.auth.currentSession() ? snapshot.profile : null;
  });

  constructor() {
    effect(() => {
      const session = this.auth.currentSession();
      if (untracked(this.profileSnapshot)?.session !== session) this.profileSnapshot.set(null);
    });
  }

  profile(): Observable<AccountProfile> {
    return defer(() => {
      const session = this.auth.getRequestSession();
      if (!session) return this.http.get<AccountProfile>(`${this.url}/profile`);
      if (this.pendingProfile?.session === session) return this.pendingProfile.response;

      const snapshot = this.profileSnapshot();
      const response = this.http.get<AccountProfile>(`${this.url}/profile`).pipe(
        filter(() => this.auth.getRequestSession() === session),
        map(profile => {
          // A read started before a successful update must not restore the old name.
          const current = this.profileSnapshot();
          if (current !== snapshot && current?.session === session) return current.profile;
          this.profileSnapshot.set({ session, profile });
          return profile;
        }),
        finalize(() => {
          if (this.pendingProfile?.response === response) this.pendingProfile = undefined;
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.pendingProfile = { session, response };
      return response;
    });
  }

  updateDisplayName(displayName: string) {
    return defer(() => {
      const session = this.auth.getRequestSession();
      return this.http.put<AccountProfile>(`${this.url}/profile`, { displayName }).pipe(
        filter(() => this.auth.getRequestSession() === session),
        tap(profile => {
          if (session && this.auth.getRequestSession() === session) {
            this.profileSnapshot.set({ session, profile });
          }
        }),
      );
    });
  }

  forgotPassword(email: string) {
    return this.publicRequest('forgot-password', { email });
  }

  resendVerification(email: string) {
    return this.publicRequest('resend-verification', { email });
  }

  resetPassword(link: AccountLink, newPassword: string) {
    return this.publicRequest('reset-password', { ...link, newPassword });
  }

  confirmEmail(link: AccountLink, currentPassword: string) {
    return this.publicRequest('confirm-email', { ...link, currentPassword });
  }

  changePassword(currentPassword: string, newPassword: string) {
    const session = this.auth.getRequestSession();
    return this.http.post<void>(`${this.url}/change-password`, { currentPassword, newPassword }).pipe(
      tap(() => {
        if (session) this.auth.invalidateSession(session);
      }),
    );
  }

  private publicRequest(path: string, body: object) {
    return this.http.post<void>(`${this.url}/${path}`, body, {
      context: new HttpContext().set(SKIP_BEARER_TOKEN, true),
    });
  }
}
