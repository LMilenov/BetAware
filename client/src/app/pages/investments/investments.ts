import { DEMO_WORKSPACE, WORKSPACE_INVESTMENTS, workspaceLink } from '../../workspace/workspace-data';
import { DecimalPipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EUR_CODE, EurAmountPipe } from '../../utils/eur-amount.pipe';
import { InvestmentHorizons } from '../../services/investments';

const scenarioIcons = new Map([
  ['S&P 500', 'M3 19h18M5 16v-4m5 4V9m5 7v-5m5 5V5'],
  ['Gold', 'M4 13h7l2 5H2Zm9 0h7l2 5h-9ZM8 6h8l2 5H6Z'],
  ['NASDAQ-100', 'M4 6h16v10H4Zm5 10v3m6-3v3M7 19h10M7 13l3-3 3 2 4-4'],
  ['Real Estate ETF (REIT)', 'M3 21h18M5 21V8l7-4v17m0-12h6v12M8 10v1m0 3v1m7-3v1m0 3v1']
]);

import { UiIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-investments',
  imports: [UiIcon, DecimalPipe, EurAmountPipe, RouterLink],
  templateUrl: './investments.html',
  styleUrl: './investments.css'
})
export class Investments implements OnInit {
  protected readonly demoWorkspace = inject(DEMO_WORKSPACE, { optional: true });
  protected readonly dashboardLink = workspaceLink(this.demoWorkspace);
  protected readonly currencyCode = EUR_CODE;
  private readonly service = inject(WORKSPACE_INVESTMENTS);
  private readonly destroyRef = inject(DestroyRef);
  private readonly selectedYears = signal<ReadonlyMap<number, number>>(new Map());

  protected readonly data = signal<InvestmentHorizons | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly cards = computed(() => {
    const selections = this.selectedYears();
    return (this.data()?.scenarios ?? []).map(item => {
      const years = selections.get(item.id) ?? 1;
      return {
        item,
        years,
        projection: item.projections.find(projection => projection.years === years),
        icon: scenarioIcons.get(item.name) ?? 'M4 19h16M6 15l4-4 3 2 5-6m-4 0h4v4'
      };
    });
  });

  ngOnInit(): void {
    this.service.getHorizons().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(
          err.status === 401
            ? 'Please log in to view your investment potential.'
            : 'Unable to load investment data. Please try again.'
        );
        this.loading.set(false);
      }
    });
  }

  protected selectYears(id: number, value: string): void {
    const years = Number(value);
    if (this.data()?.horizons.includes(years)) {
      this.selectedYears.update(previous => new Map(previous).set(id, years));
    }
  }
}
