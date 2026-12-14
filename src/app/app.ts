import { Component, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ForumStore } from './core/forum-store';
import { AccountStore } from './core/account-store';
import { ConfirmDialog } from './shared/confirm-dialog';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ConfirmDialog],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  store = inject(ForumStore);
  account = inject(AccountStore);
  router = inject(Router);
  menu = signal(false);
  constructor() {
    effect(() => {
      const error = this.account.sessionError();
      if (error) this.store.fail(new Error(error));
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.menu.set(false);
        setTimeout(
          () => document.getElementById('main-content')?.focus({ preventScroll: true }),
          0,
        );
      }
    });
  }
  async logout() {
    if (await this.store.perform(() => this.account.logout(), 'Cerraste tu sesión. Hasta pronto.'))
      await this.router.navigateByUrl('/');
  }
}
