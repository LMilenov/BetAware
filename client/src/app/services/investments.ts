import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { InvestmentPotential } from './dashboard';

export interface InvestmentHorizonScenario {
  id: number;
  name: string;
  description: string;
  risk: string | null;
  projections: InvestmentPotential[];
}

export interface InvestmentHorizons {
  currency: string;
  budget: string;
  undatedTransactions: number;
  horizons: number[];
  scenarios: InvestmentHorizonScenario[];
}

@Injectable({ providedIn: 'root' })
export class InvestmentsService {
  private readonly http = inject(HttpClient);

  getHorizons() {
    return this.http.get<InvestmentHorizons>(`${environment.apiUrl}/investments/horizons`);
  }
}
