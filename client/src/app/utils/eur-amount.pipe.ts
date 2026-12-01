import { formatNumber } from '@angular/common';
import { inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';

export const EUR_CODE = 'EUR';

@Pipe({ name: 'eurAmount' })
export class EurAmountPipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);

  transform(value: number | string): string {
    // Investment strings are already formatted and rounded by the API.
    const amount = typeof value === 'string' ? value : formatNumber(value, this.locale, '1.2-2');
    return `${amount} ${EUR_CODE}`;
  }
}
