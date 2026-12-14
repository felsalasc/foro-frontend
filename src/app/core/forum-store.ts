import { Injectable, computed, signal } from '@angular/core';
import { ForumEngine } from './forum-engine';
import { StoragePort } from './models';

function memoryStorage(): StoragePort {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

@Injectable({ providedIn: 'root' })
export class ForumStore {
  engine!: ForumEngine;
  readonly revision = signal(0);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly notice = signal<{ text: string; error: boolean } | null>(null);
  readonly writesAvailable = signal(false).asReadonly();
  // Identidad exclusivamente de la demostracion. Nunca recibe una cuenta de la API.
  readonly currentUser = computed(() => {
    this.revision();
    return this.engine?.currentUser ?? null;
  });
  async init() {
    try {
      this.engine = await ForumEngine.create(memoryStorage(), memoryStorage());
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
}
