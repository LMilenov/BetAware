import { DOCUMENT } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { Auth } from '../services/auth';

const api = new URL(environment.apiUrl);
const apiPath = api.pathname.replace(/\/$/, '');

export const authInterceptor: HttpInterceptorFn = (req, next) => {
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

  const token = inject(Auth).getToken();
  return token
    ? next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))
    : next(req);
};
