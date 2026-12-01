import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface AlternativeResponse {
  name: string;
  category: string;
  price: number;
  currency: string;
  quantity: number;
  totalCost: number;
  percentageOfLoss: number;
  remainingAmount: number;
}

@Injectable({ providedIn: 'root' })
export class AlternativesService {
  private readonly http = inject(HttpClient);

  getAlternatives(): Observable<AlternativeResponse[]> {
    return this.http.get<AlternativeResponse[]>(`${environment.apiUrl}/alternatives`);
  }
}
