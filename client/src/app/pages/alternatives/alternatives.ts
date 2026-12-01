import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlternativesCatalogResponse, AlternativesService } from '../../services/alternatives';
import { EurAmountPipe } from '../../utils/eur-amount.pipe';

@Component({
  selector: 'app-alternatives',
  imports: [EurAmountPipe, RouterLink],
  templateUrl: './alternatives.html',
  styleUrl: './alternatives.css'
})
export class Alternatives implements OnInit {
  private readonly alternatives = inject(AlternativesService);

  protected readonly catalog = signal<AlternativesCatalogResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  ngOnInit(): void {
    this.alternatives.getCatalog().subscribe({
      next: (catalog) => {
        this.catalog.set(catalog);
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
}
