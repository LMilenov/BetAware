import type { AlternativesCatalogResponse } from '../services/alternatives';
import type { DashboardData, InvestmentPotential } from '../services/dashboard';
import type { InvestmentHorizons } from '../services/investments';
import { isSupportedCalendarDate } from '../utils/calendar-date';
import { DEMO_ALTERNATIVES_V1, DEMO_INVESTMENTS_V1 } from './demo-catalog';
import type { DemoTransaction } from './demo-model';
import { compound, formatCents, roundRatio } from './demo-money';

export const DAY_MS = 86_400_000;
const CURRENCY = 'EUR';
const HORIZONS = [1, 5, 10, 25, 50];

export function monthIndex(day: string): number {
  return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
}

export function firstDay(index: number): string {
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}-01`;
}

export function dayOffset(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);
}

export function groups<K>(records: readonly DemoTransaction[], key: (record: DemoTransaction) => K) {
  const result = new Map<K, DemoTransaction[]>();
  for (const record of records) {
    const group = key(record);
    const existing = result.get(group);
    if (existing) existing.push(record);
    else result.set(group, [record]);
  }
  return result;
}

export function totals(records: readonly DemoTransaction[]) {
  let wins = 0;
  let losses = 0;
  let winCount = 0;
  let biggestWin = 0;
  let biggestLoss = 0;
  for (const { type, amountCents } of records) {
    if (type === 'Win') {
      wins += amountCents;
      biggestWin = Math.max(biggestWin, amountCents);
      winCount++;
    } else {
      losses += amountCents;
      biggestLoss = Math.max(biggestLoss, amountCents);
    }
  }
  return {
    wins, losses, net: wins - losses, count: records.length, winCount,
    lossCount: records.length - winCount, biggestWin, biggestLoss,
  };
}

function projections(budget: number, years: number): InvestmentPotential[] {
  const money = (cents: number | bigint) => formatCents(BigInt(cents), true);
  return DEMO_INVESTMENTS_V1.map(scenario => {
    const { id, name, minimumCents, incrementCents, rateHundredths } = scenario;
    const shortfall = Math.max(minimumCents - budget, 0);
    const possibleUnits = !shortfall && incrementCents ? Math.floor(budget / incrementCents) : 0;
    const principal = shortfall ? 0 : incrementCents ? possibleUnits * incrementCents : budget;
    const remaining = budget - principal;
    const future = compound(principal, rateHundredths, years);
    return {
      investmentScenarioId: id, investmentName: name, isAvailable: true,
      totalLosses: budget / 100, investableAmount: budget / 100, minimumAmount: minimumCents / 100,
      investmentIncrement: incrementCents === null ? null : incrementCents / 100,
      amountRequiredToReachMinimum: shortfall / 100, possibleUnits, investedAmount: principal / 100,
      uninvestedAmount: remaining / 100, estimatedProfit: future.profit, estimatedValue: future.value,
      years, annualReturnRate: rateHundredths / 100, currency: CURRENCY, budgetCurrency: CURRENCY,
      presentation: {
        budget: money(budget), minimumAmount: money(minimumCents),
        investmentIncrement: incrementCents === null ? null : money(incrementCents),
        amountRequiredToReachMinimum: money(shortfall), investedAmount: money(principal),
        uninvestedAmount: money(remaining), estimatedValue: money(future.displayedValue),
        estimatedProfit: money(future.displayedProfit),
      },
    };
  });
}

export function demoInvestments(records: readonly DemoTransaction[]): InvestmentHorizons {
  const budget = totals(records).losses;
  const byHorizon = HORIZONS.map(years => projections(budget, years));
  return {
    currency: CURRENCY, budget: formatCents(BigInt(budget), true),
    undatedTransactions: 0, horizons: [...HORIZONS],
    scenarios: DEMO_INVESTMENTS_V1.map(({ id, name, description, risk }, index) => ({
      id, name, description, risk, projections: byHorizon.map(entries => entries[index]),
    })),
  };
}

export function demoAlternatives(records: readonly DemoTransaction[]): AlternativesCatalogResponse {
  const budget = totals(records).losses;
  const money = (cents: number) => formatCents(BigInt(cents), true);
  return {
    totalLost: budget / 100, totalLostDisplay: money(budget), currency: CURRENCY,
    items: DEMO_ALTERNATIVES_V1.filter(item => item.isActive).map(({ isActive, priceCents, ...item }) => {
      const remaining = budget % priceCents;
      const cost = budget - remaining;
      return {
        ...item, price: priceCents / 100, quantity: cost / priceCents, totalCost: cost / 100,
        remainingAmount: remaining / 100,
        percentageOfLoss: budget ? Number(roundRatio(BigInt(cost) * 10_000n, BigInt(budget), 'even')) / 100 : 0,
        presentation: { price: money(priceCents), totalCost: money(cost), remainingAmount: money(remaining),
          priceBelowOneCent: priceCents < 1 },
      };
    }),
  };
}

function dashboardAmounts(records: readonly DemoTransaction[]) {
  const { wins, losses, net } = totals(records);
  return { currency: CURRENCY, totalWon: wins / 100, totalLost: losses / 100, netResult: net / 100 };
}

export function demoDashboard(
  all: readonly DemoTransaction[], years = 1, start?: string, end?: string,
): DashboardData {
  if (!Number.isInteger(years) || years < 1 || years > 50) throw new RangeError('Select 1 to 50 years.');
  if ((start && !isSupportedCalendarDate(start)) || (end && !isSupportedCalendarDate(end)) ||
      (start && end && (start > end || monthIndex(end) - monthIndex(start) >= 24))) {
    throw new RangeError('Select a valid range of at most 24 calendar months.');
  }
  const records = all.filter(record => (!start || record.day >= start) && (!end || record.day <= end));
  const monthly = groups(records, record => monthIndex(record.day));
  const categories = groups(records, record => record.category);
  const months = start && end
    ? Array.from({ length: monthIndex(end) - monthIndex(start) + 1 }, (_, index) => monthIndex(start) + index)
    : [...monthly.keys()].sort((a, b) => a - b);
  const { count, winCount, lossCount, wins, losses, biggestWin, biggestLoss } = totals(records);
  return {
    ...dashboardAmounts(records), totalTransactions: count, undatedTransactions: 0, winCount, lossCount,
    winRate: count ? Number(roundRatio(BigInt(winCount) * 10_000n, BigInt(count), 'even')) / 100 : 0,
    averageWin: winCount ? wins / (winCount * 100) : 0, averageLoss: lossCount ? losses / (lossCount * 100) : 0,
    biggestWin: biggestWin / 100, biggestLoss: biggestLoss / 100,
    monthlyStatistics: months.map(key => ({
      year: Math.floor(key / 12), month: key % 12 + 1, ...dashboardAmounts(monthly.get(key) ?? []),
    })),
    categoryStatistics: [...categories].map(([category, entries]) => ({
      category, totalTransactions: entries.length, ...dashboardAmounts(entries),
    })).sort((a, b) => b.totalLost - a.totalLost),
    investmentPotential: projections(losses, years),
  };
}
