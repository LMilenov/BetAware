import { HttpClient } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Observable, defer, filter } from 'rxjs';
import { environment } from '../../environments/environment';
import { Auth } from '../services/auth';
import type { InsightsData } from './insights-engine';

export const WORKSPACE_INSIGHTS = new InjectionToken<{ get(zone: string): Observable<InsightsData> }>('Workspace insights', {
  factory: () => {
    const http = inject(HttpClient);
    const auth = inject(Auth);
    return { get: timeZone => defer(() => {
      const owner = auth.currentSession();
      return http.get<InsightsData>(environment.apiUrl + '/smart-insights', { params: { timeZone } })
        .pipe(filter(() => owner === auth.currentSession()));
    }) };
  },
});
