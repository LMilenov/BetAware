import { seedDemoGoals } from './demo-goal-seed';
import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Modal } from '../components/modal/modal';
import { DemoSession } from './demo-session';
import { demoStatus } from './demo-status';

@Component({
  selector: 'app-demo-account-notice',
  imports: [RouterLink, Modal],
  template: `
    @if (session.snapshot()) {
      @if (continueHere()) {
        <p role="status">Leave the demo before continuing with this account action.</p>
        <button type="button" class="leave-demo" (click)="confirming.set(true)">Leave Demo</button>
        @if (confirming()) {
          <dialog appModal class="app-modal account-transition" aria-labelledby="account-transition-title"
            aria-describedby="account-transition-description" (cancel)="$event.preventDefault(); confirming.set(false)">
            <h2 id="account-transition-title">Leave Demo?</h2>
            <p id="account-transition-description">Your temporary demo edits will be discarded and will not be transferred.</p>
            <div class="account-transition-actions">
              <button type="button" (click)="confirming.set(false)" autofocus>Cancel</button>
              <button type="button" (click)="leave()">Continue</button>
            </div>
          </dialog>
        }
      } @else {
        <p role="status">To continue with a real account, <a routerLink="/demo">return to the demo</a>
          and choose Sign In or Create Account. Your sample data will stay separate.</p>
      }
    } @else if (session.transition() === 'upgrade-blocked') {
      <p role="alert">Your previous demo data could not be upgraded. Retry or reset to discard old demo edits.</p>
      <button type="button" (click)="recover(false)">Retry upgrade</button>
      <button type="button" (click)="confirming.set(true)">Reset Demo</button>
      @if (confirming()) {
        <dialog appModal class="app-modal account-transition" aria-labelledby="demo-reset-title" (cancel)="$event.preventDefault(); confirming.set(false)">
          <h2 id="demo-reset-title">Discard previous demo edits?</h2>
          <button type="button" (click)="confirming.set(false)" autofocus>Cancel</button>
          <button type="button" (click)="recover(true)">Discard and reset</button>
        </dialog>
      }
    } @else if (session.persistence() === 'cleanup-unconfirmed') {
      <p role="status">{{ cleanup }}</p>
    }
  `,
  styles: [`
    p { color: #c0cdd4; font-size: .875rem; }
    a { color: #a7f3d0; }
    button {
      min-height: var(--mobile-touch-size);
      padding: .5rem .875rem;
      border: 1px solid #77909b;
      border-radius: .5rem;
      background: #101a20;
      color: #e6eff3;
      font: inherit;
      cursor: pointer;
    }
    button:focus-visible { outline: 2px solid #a7f3d0; outline-offset: 2px; }
    .account-transition { background: #101a20; color: #e6eff3; border: 1px solid #536871; border-radius: .75rem; }
    .account-transition-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
    .account-transition::backdrop { background: rgb(0 0 0 / 72%); }
  `],
})
export class DemoAccountNotice {
  protected readonly session = inject(DemoSession);
  private readonly router = inject(Router);
  readonly continueHere = input(false);
  protected readonly confirming = signal(false);
  protected readonly cleanup = demoStatus['cleanup-unconfirmed'];

  protected recover(reset: boolean): void {
    this.confirming.set(false);
    this.session.prepareGoals(seedDemoGoals, !reset);
    if (this.session.recoverUpgrade(reset) || this.session.resume()) void this.router.navigateByUrl('/demo');
  }

  protected leave(): void {
    this.confirming.set(false);
    const snapshot = this.session.resume();
    if (snapshot) this.session.leaveForLogin(snapshot);
  }
}
