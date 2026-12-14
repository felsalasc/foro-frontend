import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccountApi, AccountApiError, AccountUser } from './account-api';
import { Registration, StoragePort } from './models';

export const ACCOUNT_STORAGE = new InjectionToken<StoragePort>('account session storage', {
  providedIn: 'root',
  factory: () => ({
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
    removeItem: (key) => sessionStorage.removeItem(key),
  }),
});

@Injectable({ providedIn: 'root' })
export class AccountStore {
  private api = inject(AccountApi);
  private storage = inject(ACCOUNT_STORAGE);
  private router = inject(Router);
  private user = signal<AccountUser | null>(null);
  private initialized = signal(false);
  private error = signal<string | null>(null);
  readonly currentUser = this.user.asReadonly();
  readonly ready = this.initialized.asReadonly();
  readonly sessionError = this.error.asReadonly();
  private session: { token: string; expiresAt: number } | null = null;
  private epoch = 0;
  private identityRequest = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private initialization?: Promise<void>;
  private readonly key = 'nexo.api-session.v1';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelTimer());
  }

  init(): Promise<void> {
    return (this.initialization ??= this.restore());
  }

  private async restore(): Promise<void> {
    try {
      const cached = this.storage.getItem(this.key);
      if (!cached) return;
      const parsed: unknown = JSON.parse(cached);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !('token' in parsed) ||
        typeof parsed.token !== 'string' ||
        !parsed.token ||
        /\s/.test(parsed.token) ||
        !('expiresAt' in parsed) ||
        typeof parsed.expiresAt !== 'number' ||
        !Number.isFinite(parsed.expiresAt) ||
        parsed.expiresAt <= Date.now()
      ) {
        this.storage.removeItem(this.key);
        return;
      }
      this.session = { token: parsed.token, expiresAt: parsed.expiresAt };
      this.scheduleExpiry();
      await this.refreshIdentity();
    } catch (error) {
      this.expire(error instanceof Error ? error.message : 'No se pudo restaurar la sesión.');
    } finally {
      this.initialized.set(true);
    }
  }

  register(input: Registration): Promise<AccountUser> {
    return this.api.register(input);
  }

  async login(email: string, password: string): Promise<void> {
    this.logout();
    const epoch = this.epoch;
    const result = await this.api.login(email, password);
    this.assertCurrent(epoch);
    const session = { token: result.token, expiresAt: Date.now() + result.expiresIn * 1000 };
    try {
      this.storage.setItem(this.key, JSON.stringify(session));
    } catch {
      throw new Error(
        'No se pudo guardar la sesión. Revisa el permiso de almacenamiento del navegador.',
      );
    }
    this.session = session;
    this.user.set(result.user);
    this.scheduleExpiry();
  }

  async refreshIdentity(): Promise<AccountUser> {
    const session = this.requireSession();
    const epoch = this.epoch;
    const id = this.user()?.id;
    const request = ++this.identityRequest;
    try {
      const user = await this.api.me(session.token);
      this.assertCurrent(epoch);
      if (request !== this.identityRequest)
        throw new AccountApiError(409, 'Otra comprobación de identidad reemplazó esta respuesta.');
      if (id !== undefined && user.id !== id)
        throw new AccountApiError(502, 'La identidad recibida no corresponde a esta sesión.');
      this.publishIdentity(user);
      if (
        user.role !== 'ADMINISTRADOR' &&
        /^\/(?:usuarios|moderacion)(?:[/?]|$)/.test(this.router.url)
      )
        void this.router.navigateByUrl('/');
      return user;
    } catch (error) {
      this.handleUnauthorized(error, epoch);
      throw error;
    }
  }

  async updateProfile(name: string, email: string): Promise<void> {
    const session = this.requireSession();
    const id = this.user()?.id;
    if (id === undefined) throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    const epoch = this.epoch;
    try {
      const updated = await this.api.updateProfile(id, name, email, session.token);
      this.assertCurrent(epoch);
      if (updated.id !== id)
        throw new AccountApiError(502, 'El perfil recibido no corresponde a esta sesión.');
      this.publishIdentity(updated);
    } catch (error) {
      this.handleUnauthorized(error, epoch);
      throw error;
    }
  }

  changePassword(current: string, next: string): Promise<void> {
    return this.finishPersonalOperation((token) => this.api.changePassword(current, next, token));
  }

  deactivateSelf(): Promise<void> {
    return this.finishPersonalOperation((token, user) => this.api.deactivateSelf(user.id, token));
  }

  private async finishPersonalOperation(
    action: (token: string, user: AccountUser) => Promise<void>,
  ): Promise<void> {
    const session = this.requireSession();
    const user = this.user();
    if (!user) throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    try {
      await action(session.token, user);
    } catch (error) {
      if (this.session === session && error instanceof AccountApiError && error.status === 401)
        this.expire('Tu sesión ya no es válida. Ingresa nuevamente.');
      throw error;
    }
    if (this.session !== session || !this.hasSession())
      throw new AccountApiError(
        401,
        'La sesión cambió durante la operación. Inténtalo nuevamente.',
      );
    try {
      this.storage.removeItem(this.key);
    } catch {
      /* La cuenta revocada se limpia también si el almacenamiento falla. */
    }
    this.clear();
    this.error.set(null);
  }

  logout(): void {
    try {
      this.storage.removeItem(this.key);
    } catch {
      throw new Error('No se pudo borrar la sesión del navegador. Inténtalo nuevamente.');
    }
    this.clear();
    this.error.set(null);
  }

  hasSession(): boolean {
    return this.session !== null && this.session.expiresAt > Date.now();
  }

  async withSession<T>(action: (token: string, user: AccountUser) => Promise<T>): Promise<T> {
    const session = this.requireSession();
    const user = this.user();
    if (!user) throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    const epoch = this.epoch;
    try {
      const result = await action(session.token, user);
      this.assertCurrent(epoch);
      return result;
    } catch (error) {
      this.handleUnauthorized(error, epoch);
      throw error;
    }
  }

  async withAdmin<T>(action: (token: string, user: AccountUser) => Promise<T>): Promise<T> {
    const epoch = this.epoch;
    return this.withSession(async (token, user) => {
      if (user.role !== 'ADMINISTRADOR')
        throw new AccountApiError(403, 'Esta sección requiere permisos de administrador.');
      let result: T;
      try {
        result = await action(token, user);
      } catch (error) {
        if (epoch === this.epoch && error instanceof AccountApiError && error.status === 403) {
          try {
            await this.refreshIdentity();
          } catch {
            if (epoch === this.epoch)
              this.expire('No se pudieron validar tus permisos. Ingresa nuevamente.');
          }
        }
        throw error;
      }
      this.assertCurrent(epoch);
      if (this.user()?.role !== 'ADMINISTRADOR')
        throw new AccountApiError(
          403,
          'Tus permisos administrativos cambiaron durante la operación.',
        );
      return result;
    });
  }
  invalidateSession(message: string): void {
    this.expire(message);
  }

  private publishIdentity(user: AccountUser): void {
    const previous = this.user();
    if (previous && previous.role !== user.role) this.epoch++;
    this.user.set(user);
  }

  private requireSession(): { token: string; expiresAt: number } {
    if (!this.hasSession()) {
      this.expire('Tu sesión venció. Ingresa nuevamente.');
      throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    }
    return this.session!;
  }

  private assertCurrent(epoch: number): void {
    if (epoch !== this.epoch || (this.session && !this.hasSession())) {
      throw new AccountApiError(
        401,
        'La sesión cambió durante la operación. Inténtalo nuevamente.',
      );
    }
  }

  private handleUnauthorized(error: unknown, epoch: number): void {
    if (epoch === this.epoch && error instanceof AccountApiError && error.status === 401) {
      this.expire('Tu sesión ya no es válida. Ingresa nuevamente.');
    }
  }

  private expire(message: string): void {
    try {
      this.storage.removeItem(this.key);
    } catch {
      /* El token rechazado nunca restaura una identidad. */
    }
    this.clear();
    this.error.set(message);
    if (/^\/(?:perfil|publicar|temas|usuarios|moderacion)(?:[/?]|$)/.test(this.router.url)) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    }
  }

  private clear(): void {
    this.epoch++;
    this.cancelTimer();
    this.session = null;
    this.user.set(null);
  }

  private cancelTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
  private scheduleExpiry(): void {
    this.cancelTimer();
    this.timer = setTimeout(
      () => this.expire('Tu sesión venció. Ingresa nuevamente.'),
      this.session!.expiresAt - Date.now(),
    );
  }
}
