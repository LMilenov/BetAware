
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface DashboardData {
  currency: string;
  totalTransactions: number;
  undatedTransactions: number;
  totalWon: number;
  totalLost: number;
  netResult: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  averageWin: number;
  averageLoss: number;
  biggestWin: number;
  biggestLoss: number;
  monthlyStatistics: MonthlyStatistics[];
  categoryStatistics: CategoryStatistics[];
  investmentPotential: InvestmentPotential[];
}

export interface InvestmentPotential {
  investmentScenarioId: number;
  investmentName: string;
  isAvailable: boolean;
  presentation: InvestmentProjectionPresentation | null;
  totalLosses: number;
  investableAmount: number;
  minimumAmount: number;
  investmentIncrement: number | null;
  amountRequiredToReachMinimum: number;
  possibleUnits: number;
  investedAmount: number;
  uninvestedAmount: number;
  estimatedProfit: number;
  estimatedValue: number;
  years: number;
  annualReturnRate: number;
  currency: string;
  budgetCurrency: string;
}

export interface InvestmentProjectionPresentation {
  budget: string;
  minimumAmount: string;
  investmentIncrement: string | null;
  amountRequiredToReachMinimum: string;
  investedAmount: string;
  uninvestedAmount: string;
  estimatedValue: string;
  estimatedProfit: string;
}

export interface MonthlyStatistics {
  currency: string;
  year: number;
  month: number;
  totalWon: number;
  totalLost: number;
  netResult: number;
}

export interface CategoryStatistics {
  currency: string;
  category: string;
  totalTransactions: number;
  totalWon: number;
  totalLost: number;
  netResult: number;
}

@Injectable({
  providedIn: 'root'
})
export class Dashboard {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/Dashboard`;

  getDashboard(
    years = 1,
    startDate?: string,
    endDate?: string
  ): Observable<DashboardData> {
    let params = new HttpParams().set('years', years);

    if (startDate) {
      params = params.set('startDate', startDate);
    }

    if (endDate) {
      params = params.set('endDate', endDate);
    }

    return this.http.get<DashboardData>(this.apiUrl, { params });
  }

  getMonthlyStatistics(year: number): Observable<MonthlyStatistics[]> {
    const params = new HttpParams().set('year', year);

    return this.http.get<MonthlyStatistics[]>(
      `${this.apiUrl}/monthly`,
      { params }
    );
  }

  getCategoryStatistics(
    startDate?: string,
    endDate?: string
  ): Observable<CategoryStatistics[]> {
    let params = new HttpParams();

    if (startDate) {
      params = params.set('startDate', startDate);
    }

    if (endDate) {
      params = params.set('endDate', endDate);
    }

    return this.http.get<CategoryStatistics[]>(
      `${this.apiUrl}/categories`,
      { params }
    );
  }
}
