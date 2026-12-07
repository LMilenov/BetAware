import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Auth, SKIP_BEARER_TOKEN, SKIP_SESSION_INVALIDATION } from '../services/auth';

const api = new URL(environment.apiUrl);
const apiPath = api.pathname.replace(/\/$/, '');

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_BEARER_TOKEN)) return next(req);

  const document = inject(DOCUMENT);
  let requestUrl: URL;
  try {
    requestUrl = new URL(req.url, document.baseURI);
  } catch {
    return next(req);
  }

  const path = requestUrl.pathname;
  if (requestUrl.origin !== api.origin || requestUrl.username || requestUrl.password ||
      (path !== apiPath && !path.startsWith(apiPath + '/')) ||
      /%(?:2f|5c|2e|25)/i.test(path)) {
    return next(req);
  }

  const auth = inject(Auth);
  const session = auth.getRequestSession();
  if (!session) {
    return next(req);
  }

  const response = next(req.clone({ setHeaders: { Authorization: `Bearer ${session.token}` } }));
  if (req.context.get(SKIP_SESSION_INVALIDATION)) {
    return response;
  }

  return response.pipe(tap({
    error: (error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        auth.invalidateSession(session);
      }
    },
  }));
};
