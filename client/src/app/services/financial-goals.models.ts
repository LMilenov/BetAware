export const GOAL_CATEGORIES = ['Vehicle', 'Home', 'EmergencyFund', 'Travel', 'Education', 'Technology', 'Other'] as const;
export type GoalCategory = typeof GOAL_CATEGORIES[number];
export type GoalStatus = 'Active' | 'Overdue' | 'Completed';

export interface UpdateFinancialGoalDto {
  name: string;
  description: string | null;
  category: GoalCategory;
  targetAmount: string;
  targetDate: string | null;
}

export interface CreateFinancialGoalDto extends UpdateFinancialGoalDto {
  requestId: string;
}

export interface FinancialGoalDto extends UpdateFinancialGoalDto {
  id: string;
  currency: 'EUR';
  savedAmount: string;
  remainingAmount: string;
  progressPercent: string;
  requiredMonthlySavings: string | null;
  daysRemaining: number | null;
  status: GoalStatus;
  asOfDate: string;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  version: string;
}

export interface FinancialGoalListDto {
  items: FinancialGoalDto[];
}

export interface UpdateGoalContributionDto {
  amount: string;
  contributionDate: string;
  note: string | null;
}

export interface CreateGoalContributionDto extends UpdateGoalContributionDto {
  requestId: string;
}

export interface GoalContributionDto extends UpdateGoalContributionDto {
  id: string;
  goalId: string;
  currency: 'EUR';
  createdAtUtc: string;
  updatedAtUtc: string | null;
}

export interface GoalContributionPageDto {
  items: GoalContributionDto[];
  nextCursor: string | null;
  goalVersion: string;
}

export interface GoalContributionMutationDto {
  goal: FinancialGoalDto;
  contribution: GoalContributionDto;
}

export type FinancialGoalProblemCode = 'resource_not_found' | 'invalid_request' | 'invalid_contribution_date'
  | 'invalid_time_zone' | 'invalid_cursor' | 'invalid_page_size' | 'goal_limit' | 'contribution_limit'
  | 'request_id_conflict' | 'history_changed' | 'invalid_precondition' | 'precondition_required'
  | 'version_conflict' | 'version_limit' | 'write_busy' | 'request_too_large' | 'invalid_session';

export interface GoalDashboardSummaryDto {
  activeCount: number;
  overdueCount: number;
  completedCount: number;
  asOfDate: string;
  featuredGoal?: FinancialGoalDto | null;
}
