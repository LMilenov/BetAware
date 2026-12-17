export type HistoricalBaselineStatus = 'Available' | 'NoHistory' | 'Unavailable' | 'AboveLimit';

export interface WhatIfHistoricalBaselineDto {
  readonly currency: 'EUR';
  readonly asOfDate: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly monthCount: number;
  readonly validTransactionCount: number;
  readonly invalidInRangeCount: number;
  readonly undatedCount: number;
  readonly grossLosses: string | null;
  readonly wins: string | null;
  readonly monthlyBaseline: string | null;
  readonly status: HistoricalBaselineStatus;
}

export interface WhatIfGoalInput {
  readonly remainingAmount: string;
  readonly targetDate: string | null;
}

export interface WhatIfInput {
  readonly monthlyBaseline: string;
  readonly reductionPercent: string;
  readonly horizonMonths?: number;
  readonly asOfDate: string;
  readonly goal?: WhatIfGoalInput;
}

export interface WhatIfProjectionPoint {
  readonly month: number;
  readonly projectedSavings: string;
}

export interface WhatIfGoalProjection {
  readonly monthsToGoal: number | null;
  readonly completionDate: string | null;
  readonly reachableWithinHorizon: boolean;
  readonly shortfall: string;
  readonly exceedsTargetDate: boolean | null;
}

export interface WhatIfResult {
  readonly monthlySavings: string;
  readonly annualEquivalent: string;
  readonly projectedSavings: string;
  readonly points: readonly WhatIfProjectionPoint[];
  readonly goal: WhatIfGoalProjection | null;
}
