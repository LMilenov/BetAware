import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import type { WhatIfHistoricalBaselineDto } from '../simulation/what-if.models';

@Injectable({ providedIn: 'root' })
export class WhatIfBaselineService {
  private readonly http = inject(HttpClient);

  get(timeZone?: string) {
    const params = timeZone === undefined ? undefined : { timeZone };
    return this.http.get<WhatIfHistoricalBaselineDto>(
      environment.apiUrl + '/what-if/historical-baseline', { params });
  }
}
