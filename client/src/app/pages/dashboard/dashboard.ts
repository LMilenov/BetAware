import { DEMO_WORKSPACE, WORKSPACE_DASHBOARD, workspaceLink } from '../../workspace/workspace-data';

import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  DashboardData
} from '../../services/dashboard';
import { Auth } from '../../services/auth';
import { Account } from '../../services/account';
import { ToastService } from '../../services/toast';
import { formatCalendarDate, isSupportedCalendarDate, localCalendarDate } from '../../utils/calendar-date';
import { EUR_CODE, EurAmountPipe } from '../../utils/eur-amount.pipe';
import { Subscription } from 'rxjs';

import { UiIcon, transactionCategoryIcon } from '../../components/ui-icon/ui-icon';

@Component({
  selector: 'app-dashboard',
  imports: [UiIcon, DecimalPipe, EurAmountPipe, RouterLink],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.css', '../date-range-controls.css']
})
export class Dashboard implements OnInit, OnDestroy {
  protected readonly demoWorkspace = inject(DEMO_WORKSPACE, { optional: true });
  protected readonly alternativesLink = workspaceLink(this.demoWorkspace, '/alternatives');
  protected readonly investmentsLink = workspaceLink(this.demoWorkspace, '/investments');
  protected readonly currencyCode = EUR_CODE;
  private readonly dashboardService = inject(WORKSPACE_DASHBOARD);
  private dashboardRequest?: Subscription;

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  private readonly account = this.demoWorkspace ? null : inject(Account);

  protected readonly userLabel = computed(() => {
    const profile = this.account?.currentProfile();
    return profile?.displayName || profile?.email || '';
  });

  constructor() {
    effect(onCleanup => {
      const account = this.account;
      if (!account || !this.auth.currentSession() || untracked(account.currentProfile)) return;

      // Profile availability is independent of the financial dashboard data.
      const request = untracked(() => account.profile().subscribe({ error: () => {} }));
      onCleanup(() => request.unsubscribe());
    });
  }

  protected logout(): void {
    if (this.demoWorkspace) return;
    this.auth.logout();

    this.toastService.info(
      'You have successfully signed out of your account.',
      'Logged out'
    );

    void this.router.navigateByUrl('/login');
  }

  protected openAddTransaction(): void {
    void this.router.navigate([workspaceLink(this.demoWorkspace, '/transactions')], {
      queryParams: { add: 'true' }
    });
  }

  protected readonly dashboard = signal<DashboardData | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  protected readonly selectedPeriod = signal<3 | 6 | 12 | 24 | 'custom'>(12);

  protected readonly customRangeError = signal('');
  protected readonly appliedCustomRange = signal<string | null>(null);

  protected changePeriod(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'custom') {
      this.selectedPeriod.set(value);
      this.dashboardRequest?.unsubscribe();
      this.loading.set(false);
      this.error.set('');
      this.dashboard.set(null);
      this.appliedCustomRange.set(null);
      return;
    }

    const months = Number(value);
    if (months === 3 || months === 6 || months === 12 || months === 24) {
      this.customRangeError.set('');
      this.selectedPeriod.set(months);
      this.loadDashboardForSelectedPeriod();
    }
  }

  protected applyCustomRange(start: string, end: string): void {
    if (!isSupportedCalendarDate(start) || !isSupportedCalendarDate(end)) {
      this.customRangeError.set('Enter a valid start date and end date.');
      return;
    }
    if (start > end) {
      this.customRangeError.set('End date must be on or after start date.');
      return;
    }
    const months = (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12
      + Number(end.slice(5, 7)) - Number(start.slice(5, 7)) + 1;
    if (months > 24) {
      this.customRangeError.set('Select a range of at most 24 calendar months.');
      return;
    }

    this.customRangeError.set('');
    const range = `${formatCalendarDate(start)} – ${formatCalendarDate(end)}`;
    if (this.appliedCustomRange() === range && !this.error()) {
      return;
    }
    this.appliedCustomRange.set(range);
    this.loadDashboard(start, end);
  }

  protected resetCustomRange(): void {
    this.customRangeError.set('');
    this.selectedPeriod.set(12);
    this.loadDashboardForSelectedPeriod();
  }

  protected readonly categoryBreakdown = computed(() => {
    const records = (this.dashboard()?.categoryStatistics ?? []).filter(
      item => item.totalLost > 0
    );

    const totalLosses = records.reduce(
      (sum, item) => sum + item.totalLost,
      0
    );

    const categoryInfo: Record<
      string,
      { label: string; color: string }
    > = {
      SportsBetting: {
        label: 'Sports Betting',
        color: '#4ade80'
      },
      Slots: {
        label: 'Slots',
        color: '#a3e635'
      },
      Casino: {
        label: 'Casino',
        color: '#a78bfa'
      },
      Poker: {
        label: 'Poker',
        color: '#60a5fa'
      },
      Other: {
        label: 'Other',
        color: '#fbbf24'
      }
    };

    let offset = 0;

    return records.map(item => {
      const info = categoryInfo[item.category] ?? {
        label: item.category,
        color: '#94a3b8'
      };

      const percent = totalLosses > 0
        ? (item.totalLost / totalLosses) * 100
        : 0;

      const startPercent = offset;
      offset += percent;

      return {
        ...item,
        ...info,
        icon: transactionCategoryIcon(item.category),
        percent,
        startPercent,
        endPercent: offset
      };
    });
  });

  protected readonly categoryLossTotal = computed(() =>
    this.categoryBreakdown().reduce(
      (sum, category) => sum + category.totalLost,
      0
    )
  );

  protected readonly categoryChartBackground = computed(() => {
    const categories = this.categoryBreakdown();

    if (categories.length === 0) {
      return 'conic-gradient(#29332e 0% 100%)';
    }

    const segments = categories.map(category =>
      `${category.color} ${category.startPercent}% ${category.endPercent}%`
    );

    return `conic-gradient(from -90deg, ${segments.join(', ')})`;
  });

  protected readonly monthLabels = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];


  protected readonly chartMonths = computed(() => {
    const selectedMonths = this.dashboard()?.monthlyStatistics ?? [];

    const maxAbsValue = Math.max(
      1,
      ...selectedMonths.map(item => Math.abs(item.netResult))
    );

    const left = 78;
    const right = 750;
    const centerY = 120;
    const maxOffset = 85;
    const step = selectedMonths.length > 1
      ? (right - left) / (selectedMonths.length - 1)
      : 0;

    const labelStride = Math.max(1, Math.ceil(selectedMonths.length / 12));
    const lastIndex = selectedMonths.length - 1;

    return selectedMonths.map((item, index) => ({
      ...item,
      label: `${this.monthLabels[item.month - 1]} '${String(item.year).slice(-2)}`,
      showLabel: index === lastIndex || (index % labelStride === 0 && lastIndex - index >= labelStride),
      x: left + index * step,
      y: centerY - (item.netResult / maxAbsValue) * maxOffset
    }));
  });

  protected readonly chartAxisTicks = computed(() => {
    const maxAbsValue = Math.max(
      1,
      ...this.chartMonths().map(
        item => Math.abs(item.netResult)
      )
    );

    return [1, 0.5, 0, -0.5, -1].map(factor => ({
      value: maxAbsValue * factor,
      y: 120 - factor * 85
    }));
  });

  protected readonly chartLinePoints = computed(() =>
    this.chartMonths()
      .map(month => `${month.x},${month.y}`)
      .join(' ')
  );


  protected readonly chartSegments = computed(() => {
    const months = this.chartMonths();
    const centerY = 120;

    const segments: {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      type: 'positive' | 'negative';
    }[] = [];

    for (let i = 0; i < months.length - 1; i++) {
      const from = months[i];
      const to = months[i + 1];

      const crossesZero =
        (from.netResult > 0 && to.netResult < 0) ||
        (from.netResult < 0 && to.netResult > 0);

      if (crossesZero) {
        const ratio =
          from.netResult / (from.netResult - to.netResult);

        const crossingX =
          from.x + (to.x - from.x) * ratio;

        segments.push({
          x1: from.x,
          y1: from.y,
          x2: crossingX,
          y2: centerY,
          type: from.netResult > 0 ? 'positive' : 'negative'
        });

        segments.push({
          x1: crossingX,
          y1: centerY,
          x2: to.x,
          y2: to.y,
          type: to.netResult > 0 ? 'positive' : 'negative'
        });
      } else {
        segments.push({
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          type: (from.netResult + to.netResult) / 2 >= 0
            ? 'positive'
            : 'negative'
        });
      }
    }

    return segments;
  });



  ngOnInit(): void {
    this.loadDashboardForSelectedPeriod();
  }

  ngOnDestroy(): void {
    this.dashboardRequest?.unsubscribe();
  }

  private loadDashboardForSelectedPeriod(): void {
    const months = this.selectedPeriod();
    if (months === 'custom') {
      return;
    }
    const now = new Date();

    const startDate = new Date(
      now.getFullYear(),
      now.getMonth() - months + 1,
      1
    );

    this.loadDashboard(localCalendarDate(startDate), localCalendarDate(now));
  }

  private loadDashboard(startDate: string, endDate: string): void {
    this.dashboardRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.dashboard.set(null);

    this.dashboardRequest = this.dashboardService.getDashboard(
      1,
      startDate,
      endDate
    ).subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        if (this.selectedPeriod() === 'custom' && err.status === 400 &&
            err.error?.errors && typeof err.error.errors === 'object') {
          const message = Object.values(err.error.errors).flat()
            .find(value => typeof value === 'string');
          if (typeof message === 'string') {
            this.customRangeError.set(message);
            this.appliedCustomRange.set(null);
            this.loading.set(false);
            return;
          }
        }

        this.error.set(
          err.status === 401
            ? 'Please log in to view your financial overview.'
            : 'Unable to load dashboard data. Please try again.'
        );

        this.loading.set(false);
      }
    });
  }
}
