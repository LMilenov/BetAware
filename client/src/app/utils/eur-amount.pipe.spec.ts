import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EurAmountPipe } from './eur-amount.pipe';

describe('EurAmountPipe', () => {
  it.each([
    [1234.5, '1,234.50 EUR'],
    [0, '0.00 EUR'],
    [-39.87, '-39.87 EUR'],
    ['-9,007,199,254,740,993.01', '-9,007,199,254,740,993.01 EUR']
  ])('formats %s with EUR and two decimals', (amount, expected) => {
    TestBed.configureTestingModule({
      providers: [EurAmountPipe, { provide: LOCALE_ID, useValue: 'en-US' }]
    });
    expect(TestBed.inject(EurAmountPipe).transform(amount)).toBe(expected);
  });
});
