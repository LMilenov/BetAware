import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import {
  CreateFinancialGoalDto, CreateGoalContributionDto, FinancialGoalDto, FinancialGoalListDto, GoalContributionDto,
  GoalContributionMutationDto, GoalContributionPageDto, GoalDashboardSummaryDto, UpdateFinancialGoalDto, UpdateGoalContributionDto,
} from './financial-goals.models';

@Injectable({ providedIn: 'root' })
export class FinancialGoalsService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/financial-goals';

  summary(timeZone: string) {
    return this.http.get<GoalDashboardSummaryDto>(this.url + '/dashboard-summary', { params: { timeZone } });
  }

  list(timeZone: string) {
    return this.http.get<FinancialGoalListDto>(this.url, { params: { timeZone } });
  }

  get(id: string, timeZone: string) {
    return this.http.get<FinancialGoalDto>(this.goal(id), { params: { timeZone } });
  }

  create(dto: CreateFinancialGoalDto, timeZone: string) {
    return this.http.post<FinancialGoalDto>(this.url, { ...this.definition(dto), requestId: dto.requestId },
      { params: { timeZone } });
  }

  update(id: string, dto: UpdateFinancialGoalDto, version: string, timeZone: string) {
    return this.http.put<FinancialGoalDto>(this.goal(id), this.definition(dto), this.conditional(version, timeZone));
  }

  delete(id: string, version: string) {
    return this.http.delete<void>(this.goal(id), this.conditional(version));
  }

  history(id: string, cursor?: string) {
    let params = new HttpParams().set('pageSize', 20);
    if (cursor !== undefined) params = params.set('cursor', cursor);
    return this.http.get<GoalContributionPageDto>(this.entries(id), { params });
  }

  getContribution(id: string, entry: string) {
    return this.http.get<GoalContributionDto>(this.entry(id, entry));
  }

  createContribution(id: string, dto: CreateGoalContributionDto, version: string, timeZone: string) {
    return this.http.post<GoalContributionMutationDto>(this.entries(id),
      { ...this.contribution(dto), requestId: dto.requestId }, this.conditional(version, timeZone));
  }

  updateContribution(id: string, entry: string, dto: UpdateGoalContributionDto, version: string, timeZone: string) {
    return this.http.put<GoalContributionMutationDto>(this.entry(id, entry), this.contribution(dto),
      this.conditional(version, timeZone));
  }

  deleteContribution(id: string, entry: string, version: string, timeZone: string) {
    return this.http.delete<FinancialGoalDto>(this.entry(id, entry), this.conditional(version, timeZone));
  }

  private goal(id: string): string { return this.url + '/' + encodeURIComponent(id); }
  private entries(id: string): string { return this.goal(id) + '/contributions'; }
  private entry(id: string, entry: string): string { return this.entries(id) + '/' + encodeURIComponent(entry); }

  private conditional(version: string, timeZone?: string) {
    return {
      headers: new HttpHeaders({ 'If-Match': '"' + version + '"' }),
      params: timeZone === undefined ? undefined : { timeZone },
    };
  }

  private definition({ name, description, category, targetAmount, targetDate }: UpdateFinancialGoalDto) {
    return { name, description, category, targetAmount, targetDate };
  }

  private contribution({ amount, contributionDate, note }: UpdateGoalContributionDto) {
    return { amount, contributionDate, note };
  }
}
