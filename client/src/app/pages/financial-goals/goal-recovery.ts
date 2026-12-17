import { computed, effect, Injectable, signal } from '@angular/core';
import { injectWorkspaceOwner } from '../../workspace/workspace-data';
import { CreateFinancialGoalDto, CreateGoalContributionDto } from '../../services/financial-goals.models';

export type GoalCreation =
  | { kind: 'goal'; dto: CreateFinancialGoalDto; timeZone: string }
  | { kind: 'contribution'; goalId: string; dto: CreateGoalContributionDto; version: string; timeZone: string };

export type UncertainWrite =
  | { kind: 'updateGoal' | 'deleteGoal'; goalId: string }
  | { kind: 'updateEntry' | 'deleteEntry'; goalId: string; entryId: string };

export type PendingGoalOperation = GoalCreation | UncertainWrite;

@Injectable({ providedIn: 'root' })
export class GoalRecovery {
  private readonly owner = injectWorkspaceOwner();
  private readonly state = signal<{ owner: object | string; operation: PendingGoalOperation } | null>(null);
  readonly operation = computed(() => {
    const saved = this.state();
    return saved && saved.owner === this.owner() ? saved.operation : null;
  });

  constructor() {
    effect(() => {
      const current = this.owner();
      this.state.update(saved => saved?.owner === current ? saved : null);
    });
  }

  remember(operation: PendingGoalOperation): void {
    const owner = this.owner();
    if (owner) this.state.set({ owner, operation });
  }

  clear(operation: PendingGoalOperation): void {
    if (this.operation() === operation) this.state.set(null);
  }
}
