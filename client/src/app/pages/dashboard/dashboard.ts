
import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  Dashboard as DashboardService,
  DashboardData
} from '../../services/dashboard';
import { Auth } from '../../services/auth';
import { ToastService } from '../../services/toast';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-dashboard',
  imports: [DecimalPipe, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit, OnDestroy {
  private readonly dashboardService = inject(DashboardService);
  private dashboardRequest?: Subscription;

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  private readonly user = this.getUserFromToken();

  protected readonly userEmail = signal(this.user.email);
  protected readonly userFullName = signal(this.user.fullName);

  protected logout(): void {
    this.auth.logout();

    this.toastService.info(
      'You have successfully signed out of your account.',
      'Logged out'
    );

    void this.router.navigateByUrl('/login');
  }

  protected openAddTransaction(): void {
    void this.router.navigate(['/transactions'], {
      queryParams: { add: 'true' }
    });
  }

  private getUserFromToken(): { email: string; fullName: string } {
    const token = this.auth.getToken();

    if (!token) {
      return { email: '', fullName: '' };
    }

    try {
      const payload = token.split('.')[1];
      const decoded = JSON.parse(atob(payload));

      return {
        email:
          decoded.email ??
          decoded['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] ??
          '',
        fullName: decoded.fullName ?? ''
      };
    } catch {
      return { email: '', fullName: '' };
    }
  }

  protected readonly dashboard = signal<DashboardData | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  protected readonly selectedPeriod = signal<3 | 6 | 12>(12);

  protected changePeriod(event: Event): void {
    const value = Number(
      (event.target as HTMLSelectElement).value
    );

    if (value !== 3 && value !== 6 && value !== 12) {
      return;
    }

    this.selectedPeriod.set(value);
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
      { label: string; emoji: string; color: string }
    > = {
      SportsBetting: {
        label: 'Sports Betting',
        emoji: '⚽',
        color: '#4ade80'
      },
      Slots: {
        label: 'Slots',
        emoji: '🎰',
        color: '#a3e635'
      },
      Casino: {
        label: 'Casino',
        emoji: '🎲',
        color: '#a78bfa'
      },
      Poker: {
        label: 'Poker',
        emoji: '🃏',
        color: '#60a5fa'
      },
      Other: {
        label: 'Other',
        emoji: '🎯',
        color: '#fbbf24'
      }
    };

    let offset = 0;

    return records.map(item => {
      const info = categoryInfo[item.category] ?? {
        label: item.category,
        emoji: '🎯',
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

    return selectedMonths.map((item, index) => ({
      ...item,
      label: `${this.monthLabels[item.month - 1]} '${String(item.year).slice(-2)}`,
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
    const now = new Date();

    const startDate = new Date(
      now.getFullYear(),
      now.getMonth() - this.selectedPeriod() + 1,
      1
    );

    const formatDate = (date: Date): string => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');

      return `${year}-${month}-${day}`;
    };

    const startDateString = formatDate(startDate);
    const endDateString = formatDate(now);

    this.dashboardRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.dashboard.set(null);

    this.dashboardRequest = this.dashboardService.getDashboard(
      1,
      startDateString,
      endDateString
    ).subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Failed to load dashboard:', err);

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
