import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { Account } from './account';
import { Auth } from './auth';

describe('session-bound profile sharing', () => {
  const url = `${environment.apiUrl}/account/profile`;
  const example = { displayName: 'Sample User', email: 'sample@example.test', emailVerified: false };
  let account: Account;
  let http: HttpTestingController;
  let session: ReturnType<typeof signal<object | null>>;

  beforeEach(() => {
    session = signal<object | null>({});
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: Auth, useValue: { currentSession: session, getRequestSession: session } }],
    });
    account = TestBed.inject(Account);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shares one concurrent request and ignores a read older than a display-name save', () => {
    const sidebar: string[] = [];
    const dashboard: string[] = [];
    account.profile().subscribe(profile => sidebar.push(profile.displayName));
    account.profile().subscribe(profile => dashboard.push(profile.displayName));
    const read = http.expectOne({ method: 'GET', url });
    account.updateDisplayName('Updated').subscribe();
    http.expectOne({ method: 'PUT', url }).flush({ ...example, displayName: 'Updated' });
    read.flush(example);
    expect(sidebar).toEqual(['Updated']);
    expect(dashboard).toEqual(['Updated']);
    expect(account.currentProfile()?.displayName).toBe('Updated');
  });

  it('does not deliver an earlier session response or keep a name after logout', () => {
    const oldValues: string[] = [];
    account.profile().subscribe(profile => oldValues.push(profile.displayName));
    const previous = http.expectOne(url);
    session.set({});
    account.profile().subscribe();
    http.expectOne(url).flush({ ...example, displayName: 'Second Account' });
    previous.flush(example);
    expect(oldValues).toEqual([]);
    expect(account.currentProfile()?.displayName).toBe('Second Account');
    session.set(null);
    expect(account.currentProfile()).toBeNull();
  });
});
