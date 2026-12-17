import { Component, ElementRef, Injector, afterNextRender, inject, input, OnInit, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { GoalContributionDto, UpdateGoalContributionDto } from '../../services/financial-goals.models';
import { amountLimit, canonicalAmount, CONTRIBUTION_MAX_CENTS, dateLimit, GOAL_MIN_DATE, goalText, textLimit } from './goal-input';

@Component({
  selector: 'app-goal-contribution-form',
  imports: [ReactiveFormsModule],
  styleUrl: './goal-form.css',
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <fieldset [disabled]="disabled()">
        <label for="contribution-amount">Amount (EUR)</label>
        <input id="contribution-amount" formControlName="amount" inputmode="decimal" autofocus required
          aria-describedby="contribution-amount-error" [attr.aria-invalid]="invalid('amount') || !!errors()['amount']">
        <span id="contribution-amount-error" class="field-error">{{ errors()['amount'] || (invalid('amount') ? 'Enter 0.01–100,000.00 with up to two decimals.' : '') }}</span>

        <label for="contribution-date">Contribution date</label>
        <input id="contribution-date" type="date" formControlName="contributionDate" [min]="minDate" [max]="today()" required
          aria-describedby="contribution-date-error" [attr.aria-invalid]="invalid('contributionDate') || !!errors()['contributionDate']">
        <span id="contribution-date-error" class="field-error">{{ errors()['contributionDate'] || (invalid('contributionDate') ? 'Enter a valid date on or before today.' : '') }}</span>

        <label for="contribution-note">Note (optional)</label>
        <textarea id="contribution-note" formControlName="note" rows="3" aria-describedby="contribution-note-error"
          [attr.aria-invalid]="invalid('note') || !!errors()['note']"></textarea>
        <span id="contribution-note-error" class="field-error">{{ errors()['note'] || (invalid('note') ? 'Enter up to 120 characters.' : '') }}</span>
        <button type="submit" class="save" [disabled]="disabled()">{{ initial() ? 'Save changes' : 'Record savings' }}</button>
      </fieldset>
    </form>
  `,
})
export class GoalContributionForm implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly initial = input<GoalContributionDto | null>(null);
  readonly today = input.required<string>();
  readonly errors = input<Readonly<Record<string, string>>>({});
  readonly disabled = input(false);
  readonly submitted = output<UpdateGoalContributionDto>();
  protected readonly minDate = GOAL_MIN_DATE;
  protected readonly form = new FormGroup({
    amount: new FormControl('', { nonNullable: true, validators: amountLimit(CONTRIBUTION_MAX_CENTS) }),
    contributionDate: new FormControl('', { nonNullable: true, validators: dateLimit(true, () => this.today()) }),
    note: new FormControl('', { nonNullable: true, validators: textLimit(120) }),
  });

  ngOnInit(): void {
    const entry = this.initial();
    this.form.setValue({
      amount: entry?.amount ?? '', contributionDate: entry?.contributionDate ?? this.today(), note: entry?.note ?? '',
    });
  }

  protected invalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  protected save(): void {
    if (this.disabled()) return;
    this.form.controls.contributionDate.updateValueAndValidity();
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      afterNextRender(() => {
        const first = this.element.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.focus();
        first?.nextElementSibling?.scrollIntoView?.({ block: 'nearest' });
      }, { injector: this.injector });
      return;
    }
    const value = this.form.getRawValue();
    this.submitted.emit({
      amount: canonicalAmount(value.amount, CONTRIBUTION_MAX_CENTS)!,
      contributionDate: value.contributionDate, note: goalText(value.note) || null,
    });
  }
}
