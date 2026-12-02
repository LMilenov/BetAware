import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface AlternativeResponse {
  id: number;
  description: string | null;
  imageUrl: string | null;
  name: string;
  category: string;
  price: number;
  currency: string;
  quantity: number;
  totalCost: number;
  percentageOfLoss: number;
  remainingAmount: number;
  presentation?: {
    price: string;
    totalCost: string;
    remainingAmount: string;
    priceBelowOneCent: boolean;
  };
}

export interface AlternativesCatalogResponse {
  totalLost: number;
  totalLostDisplay?: string;
  currency: string;
  items: readonly AlternativeResponse[];
}

@Injectable({ providedIn: 'root' })
export class AlternativesService {
  private readonly http = inject(HttpClient);

  getCatalog(): Observable<AlternativesCatalogResponse> {
    return this.http.get<AlternativesCatalogResponse>(`${environment.apiUrl}/alternatives/catalog`);
  }
}
