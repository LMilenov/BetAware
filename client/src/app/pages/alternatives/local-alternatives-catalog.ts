import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Dashboard } from '../../services/dashboard';
import { AlternativeCard, AlternativesCatalog } from './alternatives-catalog.model';

const localItems: readonly Omit<AlternativeCard, 'quantity'>[] = [
  {
    id: 1,
    icon: '🏋️',
    title: 'Gym membership',
    description: 'Invest in your fitness and wellbeing.',
    price: 35,
    unit: 'month'
  },
  {
    id: 2,
    icon: '📚',
    title: 'Books and learning',
    description: 'Build new skills and knowledge.',
    price: 20,
    unit: 'book'
  },
  {
    id: 3,
    icon: '🍽️',
    title: 'Dinner with friends',
    description: 'Create memories with people you care about.',
    price: 50,
    unit: 'dinner'
  },
  {
    id: 4,
    icon: '🎧',
    title: 'Quality headphones',
    description: 'Upgrade your everyday listening experience.',
    price: 120,
    unit: 'pair'
  },
  {
    id: 5,
    icon: '🧳',
    title: 'Weekend getaway',
    description: 'Spend time exploring somewhere new.',
    price: 250,
    unit: 'trip'
  },
  {
    id: 6,
    icon: '💻',
    title: 'Technology fund',
    description: 'Put money aside for your next computer.',
    price: 800,
    unit: 'fund'
  }
];

// Stage 4.2 will replace this adapter and its local examples with the Alternatives API.
@Injectable({ providedIn: 'root' })
export class LocalAlternativesCatalog {
  private readonly dashboard = inject(Dashboard);

  load(): Observable<AlternativesCatalog> {
    return this.dashboard.getDashboard(1).pipe(
      map(({ totalLost }) => ({
        totalLost,
        items: localItems.map(item => ({
          ...item,
          quantity: Math.floor(totalLost / item.price)
        }))
      }))
    );
  }
}
