import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AlternativesCatalogResponse, AlternativesService } from '../../services/alternatives';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { resolveAlternativeIcon } from './alternative-icon';

import { UiIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-alternatives',
  imports: [UiIcon, EurAmountPipe, RouterLink],
  templateUrl: './alternatives.html',
  styleUrl: './alternatives.css'
})
export class Alternatives implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly alternatives = inject(AlternativesService);

  protected readonly iconFor = resolveAlternativeIcon;
  protected readonly catalog = signal<AlternativesCatalogResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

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
