import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';

export interface AnalyticsPeriod {
  startDate: string;
  endDate: string;
}

export interface AnalyticsTotals {
  totalWins: string;
  totalLosses: string;
  netResult: string;
  transactionCount: number;
  winCount: number;
  lossCount: number;
}

export interface AnalyticsSummary extends AnalyticsTotals {
  largestIndividualLoss: string | null;
  averageMonthlyNetLoss: string | null;
  fullMonthsUsedForAverage: number;
}

export interface AnalyticsYear extends AnalyticsPeriod {
  year: number;
  isPartial: boolean;
  totals: AnalyticsTotals;
}

export interface AnalyticsMonth extends AnalyticsYear {
  month: number;
}

export interface AnalyticsComparison {
  mode: 'previousCalendarMonths' | 'previousEqualDays';
  period: AnalyticsPeriod;
  summary: AnalyticsSummary;
  winsDelta: string;
  lossesDelta: string;
  netResultDelta: string;
  winsChangePercent: string | null;
  lossesChangePercent: string | null;
}

export interface AnalyticsResponse {
  currency: 'EUR';
  period: AnalyticsPeriod;
  summary: AnalyticsSummary;
  monthly: AnalyticsMonth[];
  yearly: AnalyticsYear[];
  comparison: AnalyticsComparison;
  dataQuality: {
    undatedTransactionCountAllTime: number;
    excludedInvalidRecordCount: number;
    comparisonExcludedInvalidRecordCount: number;
  };
}

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly http = inject(HttpClient);

  get(period: AnalyticsPeriod, timeZone: string) {
    const params = new HttpParams({ fromObject: { ...period, timeZone } });
    return this.http.get<AnalyticsResponse>(`${environment.apiUrl}/analytics`, { params });
  }
}
