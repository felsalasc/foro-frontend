import { Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ForumStore } from './core/forum-store';
import { ConfirmDialog } from './shared/confirm-dialog';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ConfirmDialog],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  store = inject(ForumStore);
  router = inject(Router);
  menu = signal(false);
  constructor() {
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
    if (
      await this.store.perform(
        () => this.store.engine.logout(),
        'Cerraste tu sesión. Hasta pronto.',
      )
    )
      await this.router.navigateByUrl('/');
  }
}
