import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { DemoSession } from './demo-session';

const api = new URL(environment.apiUrl);
const apiPath = api.pathname.replace(/\/$/, '').toLowerCase();

function targetsApi(pathname: string): boolean {
  const match = (path: string) => path === apiPath || path.startsWith(apiPath + '/') ||
    path.startsWith(apiPath + '%');
  if (match(pathname.toLowerCase())) return true;
  try {
    const decoded = decodeURIComponent(pathname).replace(/\\/g, '/');
    const normalized = new URL(api.origin + '/' + decoded.replace(/^\/+/, '')).pathname;
    return match(normalized.toLowerCase());
  } catch {
    return false;
  }
}

export const demoNetworkGuard: HttpInterceptorFn = (request, next) => {
  let target: URL;
  try {
    target = new URL(request.url, inject(DOCUMENT).baseURI);
  } catch {
    return next(request);
  }

  if (target.origin === api.origin && targetsApi(target.pathname) && inject(DemoSession).workspaceActive()) {
    return throwError(() => new HttpErrorResponse({
      status: 403, statusText: 'Demo workspace cannot access the BetAware API.',
    }));
  }
  return next(request);
};
