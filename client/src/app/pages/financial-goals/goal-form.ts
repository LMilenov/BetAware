import { Component, ElementRef, Injector, afterNextRender, inject, input, OnInit, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { FinancialGoalDto, GOAL_CATEGORIES, GoalCategory, UpdateFinancialGoalDto } from '../../services/financial-goals.models';
import {
  amountLimit, canonicalAmount, categoryLabel, dateLimit, goalCategory, goalText,
  GOAL_MAX_CENTS, GOAL_MAX_DATE, GOAL_MIN_DATE, textLimit,
} from './goal-input';

@Component({
  selector: 'app-goal-form',
  imports: [ReactiveFormsModule],
  styleUrl: './goal-form.css',
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <fieldset [disabled]="disabled()">
        <label for="goal-name">Name</label>
        <input id="goal-name" formControlName="name" required autofocus aria-describedby="goal-name-error"
          [attr.aria-invalid]="invalid('name') || !!errors()['name']">
        <span id="goal-name-error" class="field-error">{{ errors()['name'] || (invalid('name') ? 'Enter a name of 1–80 characters.' : '') }}</span>

        <label for="goal-category">Category</label>
        <select id="goal-category" formControlName="category" aria-describedby="goal-category-error"
          [attr.aria-invalid]="invalid('category') || !!errors()['category']">
          @for (option of categories; track option) { <option [value]="option">{{ label(option) }}</option> }
        </select>
        <span id="goal-category-error" class="field-error">{{ errors()['category'] || (invalid('category') ? 'Select a category.' : '') }}</span>

        <label for="goal-amount">Target amount (EUR)</label>
        <input id="goal-amount" formControlName="targetAmount" inputmode="decimal" required aria-describedby="goal-amount-error"
          [attr.aria-invalid]="invalid('targetAmount') || !!errors()['targetAmount']">
        <span id="goal-amount-error" class="field-error">{{ errors()['targetAmount'] || (invalid('targetAmount') ? 'Enter 0.01–1,000,000.00 with up to two decimals.' : '') }}</span>

        <label for="goal-date">Target date (optional)</label>
        <input type="date" id="goal-date" formControlName="targetDate" [min]="minDate" [max]="maxDate"
          aria-describedby="goal-date-error" [attr.aria-invalid]="invalid('targetDate') || !!errors()['targetDate']">
        <span id="goal-date-error" class="field-error">{{ errors()['targetDate'] || (invalid('targetDate') ? 'Enter a valid date from 2000 to 2100.' : '') }}</span>

        <label for="goal-description">Description (optional)</label>
        <textarea id="goal-description" formControlName="description" rows="3" aria-describedby="goal-description-error"
          [attr.aria-invalid]="invalid('description') || !!errors()['description']"></textarea>
        <span id="goal-description-error" class="field-error">{{ errors()['description'] || (invalid('description') ? 'Enter up to 500 characters.' : '') }}</span>
        <button type="submit" class="save" [disabled]="disabled()">{{ initial() ? 'Save changes' : 'Create goal' }}</button>
      </fieldset>
    </form>
  `,
})
export class GoalForm implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly initial = input<FinancialGoalDto | null>(null);
  readonly errors = input<Readonly<Record<string, string>>>({});
  readonly disabled = input(false);
  readonly submitted = output<UpdateFinancialGoalDto>();
  protected readonly categories = GOAL_CATEGORIES;
  protected readonly label = categoryLabel;
  protected readonly minDate = GOAL_MIN_DATE;
  protected readonly maxDate = GOAL_MAX_DATE;
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: textLimit(80, true) }),
    category: new FormControl<GoalCategory>('Other', { nonNullable: true, validators: goalCategory }),
    targetAmount: new FormControl('', { nonNullable: true, validators: amountLimit(GOAL_MAX_CENTS) }),
    targetDate: new FormControl('', { nonNullable: true, validators: dateLimit() }),
    description: new FormControl('', { nonNullable: true, validators: textLimit(500) }),
  });

  ngOnInit(): void {
    const initial = this.initial();
    if (initial) this.form.setValue({
      name: initial.name, category: initial.category, targetAmount: initial.targetAmount,
      targetDate: initial.targetDate ?? '', description: initial.description ?? '',
    });
  }

  protected invalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  protected save(): void {
    if (this.disabled()) return;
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
      name: goalText(value.name), description: goalText(value.description) || null, category: value.category,
      targetAmount: canonicalAmount(value.targetAmount, GOAL_MAX_CENTS)!, targetDate: value.targetDate || null,
    });
  }
}
