import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ForumEngine } from './forum-engine';

@Injectable({ providedIn: 'root' })
export class ForumStore {
  private router = inject(Router);
  engine!: ForumEngine;
  readonly revision = signal(0);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly notice = signal<{ text: string; error: boolean } | null>(null);
  readonly currentUser = computed(() => {
    this.revision();
    return this.engine?.currentUser ?? null;
  });
  constructor() {
    const listener = (event: StorageEvent) => {
      if (!this.engine || (event.key !== 'nexo.forum.v1' && event.key !== null)) return;
      try {
        this.engine.refresh();
        this.revision.update((n) => n + 1);
        const user = this.engine.currentUser;
        const protectedRoute =
          /^\/(perfil|publicar|moderacion|usuarios)(\/|\?|$)/.test(this.router.url) ||
          /^\/temas\/[^/]+\/editar(\/|\?|$)/.test(this.router.url);
        if (
          (!user && protectedRoute) ||
          (user?.role !== 'ADMINISTRADOR' &&
            /^\/(moderacion|usuarios)(\/|\?|$)/.test(this.router.url))
        ) {
          void this.router.navigateByUrl('/');
        }
      } catch (error) {
        this.ready.set(false);
        this.fail(error);
      }
    };
    window.addEventListener('storage', listener);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', listener));
  }
  async init() {
    try {
      this.engine = await ForumEngine.create(localStorage, sessionStorage);
      this.ready.set(true);
      this.revision.update((n) => n + 1);
    } catch (error) {
      this.fail(error);
    }
  }
  fail(error: unknown) {
    this.notice.set({
      text: error instanceof Error ? error.message : 'No se pudo completar la operación.',
      error: true,
    });
  }
  async perform(action: () => unknown | Promise<unknown>, success = ''): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.notice.set(null);
    try {
      await action();
      this.revision.update((n) => n + 1);
      if (success) this.notice.set({ text: success, error: false });
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    } finally {
      this.revision.update((n) => n + 1);
      this.busy.set(false);
    }
  }
  logout() {
    void this.perform(() => this.engine.logout(), 'Cerraste tu sesión. Hasta pronto.');
  }
}
