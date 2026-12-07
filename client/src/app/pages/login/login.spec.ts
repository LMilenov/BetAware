import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';

import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links the public brand to Login and exposes password recovery', () => {
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('a[aria-label="BetAware home"]')?.getAttribute('href')).toBe('/login');
    expect(root.querySelector('a[href="/forgot-password"]')?.textContent).toContain('Forgot your password?');
    expect(root.textContent).not.toContain('Back to dashboard');
  });

  it('shows a wait message on HTTP 429 and allows another manual submission', async () => {
    const http = TestBed.inject(HttpTestingController);
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    const fields = {
      email: 'test@example.test',
      password: 'Test-password-1!',
    };

    for (const [name, value] of Object.entries(fields)) {
      const input = form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();

    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);

    const request = http.expectOne(`${environment.apiUrl}/Account/login`);
    expect(request.request.method).toBe('POST');
    request.flush({ status: 429, title: 'Too many requests.' }, {
      status: 429,
      statusText: 'Too Many Requests',
    });
    fixture.detectChanges();

    expect(form.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('Too many sign-in requests. Please wait before trying again.');
    expect(submit.disabled).toBe(false);
    http.verify();

    submit.click();
    fixture.detectChanges();
    const resubmission = http.expectOne(`${environment.apiUrl}/Account/login`);
    expect(resubmission.request.method).toBe('POST');
    expect(resubmission.request.body).toEqual(request.request.body);
    expect(submit.disabled).toBe(true);
    resubmission.flush({ status: 429 }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(submit.disabled).toBe(false);
    http.verify();
  });
});
