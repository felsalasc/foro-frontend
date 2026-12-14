import { Injectable, effect, inject, signal } from '@angular/core';
import { AccountApi, AccountApiError, AccountUser } from './account-api';
import { AccountStore } from './account-store';
import { AdminApi } from './admin-api';
import { Registration, Role } from './models';
@Injectable({ providedIn: 'root' })
export class UserAdminStore {
  private api = inject(AdminApi);
  private accountApi = inject(AccountApi);
  private account = inject(AccountStore);
  private userState = signal<AccountUser[]>([]);
  readonly users = this.userState.asReadonly();
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly warning = signal<string | null>(null);
  private request = 0;
  private ownerId?: number;
  constructor() {
    effect(() => {
      this.account.currentUser();
      this.syncOwner();
    });
  }
  private syncOwner(): void {
    const user = this.account.currentUser();
    const id = user?.role === 'ADMINISTRADOR' ? user.id : undefined;
    if (id === this.ownerId) return;
    this.ownerId = id;
    this.request++;
    this.userState.set([]);
    this.loading.set(false);
    this.error.set(null);
    this.warning.set(null);
  }
  async load(): Promise<void> {
    this.syncOwner();
    const request = ++this.request;
    this.loading.set(true);
    this.error.set(null);
    this.userState.set([]);
    try {
      const users = await this.account.withAdmin((token) => this.api.users(token));
      if (request === this.request) this.userState.set(users);
    } catch (error) {
      if (request === this.request)
        this.error.set(error instanceof Error ? error.message : 'No se pudo cargar el directorio.');
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  async create(input: Registration): Promise<AccountUser> {
    const result = await this.account.withAdmin(async () => {
      const user = await this.accountApi.register(input);
      if (user.role !== 'USUARIO')
        throw new AccountApiError(502, 'El registro no devolvió un usuario sin privilegios.');
      return user;
    });
    this.put(result);
    return result;
  }
  async update(id: number, name: string, email: string): Promise<AccountUser> {
    const result = await this.account.withAdmin(async (token) => {
      const user = await this.accountApi.updateProfile(id, name, email, token);
      if (user.id !== id)
        throw new AccountApiError(502, 'La cuenta recibida no corresponde a la solicitada.');
      return user;
    });
    this.put(result);
    await this.syncSelf(id);
    return result;
  }
  async changeRole(id: number, role: Role): Promise<AccountUser> {
    const result = await this.account.withAdmin((token) => this.api.changeRole(id, role, token));
    this.put(result);
    await this.syncSelf(id);
    return result;
  }
  async deactivate(id: number): Promise<void> {
    await this.account.withAdmin((token) => this.api.deactivate(id, token));
    this.request++;
    this.loading.set(false);
    this.userState.update((users) => users.filter((user) => user.id !== id));
    if (this.account.currentUser()?.id === id)
      this.account.invalidateSession('Tu cuenta quedó desactivada.');
  }
  private put(user: AccountUser): void {
    this.request++;
    this.loading.set(false);
    this.warning.set(null);
    this.userState.update((users) =>
      users.some((item) => item.id === user.id)
        ? users.map((item) => (item.id === user.id ? user : item))
        : [...users, user],
    );
  }
  private async syncSelf(id: number): Promise<void> {
    if (this.account.currentUser()?.id !== id) return;
    const identity = this.account.currentUser();
    try {
      await this.account.refreshIdentity();
    } catch {
      if (this.account.currentUser() !== identity) return;
      this.warning.set('Los cambios se guardaron. Ingresa nuevamente para verificar tu cuenta.');
      this.account.invalidateSession(
        'Los cambios se guardaron. Ingresa nuevamente para verificar tu cuenta.',
      );
    }
  }
}
