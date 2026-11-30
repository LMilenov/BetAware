import { Component, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { Auth } from '../services/auth';

@Component({
  selector: 'app-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app-layout.html',
  styleUrl: './app-layout.css'
})
export class AppLayout {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      if (!this.auth.isLoggedIn()) {
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
  }
}
