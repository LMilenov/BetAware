import { DEMO_WORKSPACE, WORKSPACE_ALTERNATIVES, workspaceLink } from '../../workspace/workspace-data';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AlternativesCatalogResponse } from '../../services/alternatives';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { isAlternativeSavingsGoal, normalizeAlternativeLabel, resolveAlternativeIcon } from './alternative-icon';

import { UiIcon } from '../../components/ui-icon/ui-icon';

type CatalogOrder = 'default' | 'price-asc' | 'price-desc';

@Component({
  selector: 'app-alternatives',
  imports: [UiIcon, EurAmountPipe, RouterLink],
  templateUrl: './alternatives.html',
  styleUrl: './alternatives.css'
})
export class Alternatives implements OnInit {
  protected readonly demoWorkspace = inject(DEMO_WORKSPACE, { optional: true });
  protected readonly dashboardLink = workspaceLink(this.demoWorkspace);
  private readonly destroyRef = inject(DestroyRef);
  private readonly alternatives = inject(WORKSPACE_ALTERNATIVES);

  protected readonly iconFor = resolveAlternativeIcon;
  protected readonly isSavingsGoal = isAlternativeSavingsGoal;
  protected readonly catalog = signal<AlternativesCatalogResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly search = signal('');
  protected readonly category = signal('');
  protected readonly affordableOnly = signal(false);
  protected readonly order = signal<CatalogOrder>('default');
  protected readonly categories = computed(() => {
    const categories = new Map<string, string>();
    for (const item of this.catalog()?.items ?? []) {
      const key = normalizeAlternativeLabel(item.category);
      if (key && !categories.has(key)) {
        categories.set(key, item.category.trim());
      }
    }
    return [...categories].sort(([, a], [, b]) => a.localeCompare(b, 'en'));
  });
  protected readonly visibleItems = computed(() => {
    const search = normalizeAlternativeLabel(this.search());
    const category = this.category();
    const affordableOnly = this.affordableOnly();
    const order = this.order();
    const matches = (this.catalog()?.items ?? []).filter(item =>
      (!search || normalizeAlternativeLabel(item.name).includes(search))
      && (!category || normalizeAlternativeLabel(item.category) === category)
      && (!affordableOnly || item.quantity > 0)
    );

    if (order !== 'default') {
      const direction = order === 'price-asc' ? 1 : -1;
      matches.sort((a, b) => direction * (a.price - b.price));
    }
    return matches;
  });

  protected clearFilters(): void {
    this.search.set('');
    this.category.set('');
    this.affordableOnly.set(false);
    this.order.set('default');
  }

  protected setOrder(value: string): void {
    this.order.set(value === 'price-asc' || value === 'price-desc' ? value : 'default');
  }

  ngOnInit(): void {
    this.alternatives.getCatalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (catalog) => {
        this.catalog.set(catalog);
        this.loading.set(false);
      },
      error: (err) => {
        if (err.status === 422) {
          this.error.set('Your recorded losses exceed the supported calculation range.');
          this.loading.set(false);
          return;
        }
        this.error.set(
          err.status === 401
            ? 'Please log in to view your alternatives.'
            : 'Unable to load your financial data. Please try again.'
        );
        this.loading.set(false);
      }
    });
  }
}
