import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { defer, tap } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
export class Account {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly url = `${environment.apiUrl}/account`;

  private readonly profileSnapshot = signal<{
    session: NonNullable<ReturnType<Auth['getRequestSession']>>;
    profile: AccountProfile;
  } | null>(null);

  readonly currentProfile = computed(() => {
    const snapshot = this.profileSnapshot();
    return snapshot && snapshot.session === this.auth.currentSession() ? snapshot.profile : null;
  });

  profile() {
    return defer(() => {
      const session = this.auth.getRequestSession();
      const snapshot = this.profileSnapshot();
      return this.http.get<AccountProfile>(`${this.url}/profile`).pipe(
        tap(profile => {
          // A read started before a successful update must not restore the old name.
          if (session && this.auth.getRequestSession() === session && this.profileSnapshot() === snapshot) {
            this.profileSnapshot.set({ session, profile });
          }
        }),
      );
    });
  }

  updateDisplayName(displayName: string) {
    return defer(() => {
      const session = this.auth.getRequestSession();
      return this.http.put<AccountProfile>(`${this.url}/profile`, { displayName }).pipe(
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
