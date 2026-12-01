import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, map } from 'rxjs';
import { AlternativesService } from '../../services/alternatives';
import { Dashboard } from '../../services/dashboard';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';
import { AlternativesCatalog } from './alternatives-catalog.model';

@Component({
  selector: 'app-alternatives',
  imports: [EurAmountPipe, RouterLink],
  templateUrl: './alternatives.html',
  styleUrl: './alternatives.css'
})
export class Alternatives implements OnInit {
  private readonly alternatives = inject(AlternativesService);
  private readonly dashboard = inject(Dashboard);

  protected readonly catalog = signal<AlternativesCatalog | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  ngOnInit(): void {
    forkJoin({
      items: this.alternatives.getAlternatives(),
      totalLost: this.loadLossHeading()
    }).subscribe({
      next: ({ items, totalLost }) => {
        this.catalog.set({
          totalLost,
          items: items.map(({ name, price, quantity }) => ({ title: name, price, quantity }))
        });
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Failed to load alternatives:', err);
        this.error.set(
          err.status === 401
            ? 'Please log in to view your alternatives.'
            : 'Unable to load your financial data. Please try again.'
        );
        this.loading.set(false);
      }
    });
  }

  private loadLossHeading() {
    // Stage 4.3 will supply the heading and items together. These requests have independent data snapshots.
    return this.dashboard.getDashboard(1).pipe(map(({ totalLost }) => totalLost));
  }
}
