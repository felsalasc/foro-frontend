import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from './account-store';
import { UserAdminStore } from './user-admin-store';
const admin = {
  id: 1,
  nombre: 'Administrador API',
  correo: 'admin@example.test',
  rol: 'ADMINISTRADOR',
};
const user = { id: 91, nombre: 'Cuenta activa', correo: 'cuenta@example.test', rol: 'USUARIO' };
describe('Administracion remota de usuarios', () => {
  let store: UserAdminStore;
  let account: AccountStore;
  let http: HttpTestingController;
  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    store = TestBed.inject(UserAdminStore);
    account = TestBed.inject(AccountStore);
    http = TestBed.inject(HttpTestingController);
    await account.init();
    const pending = account.login(admin.correo, 'Clave2026!');
    http
      .expectOne('/api/auth/login')
      .flush({ accessToken: 'token', tokenType: 'Bearer', expiresIn: 900, usuario: admin });
    await pending;
    TestBed.tick();
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });
  async function loaded() {
    const pending = store.load();
    http.expectOne('/api/usuarios').flush([admin, user]);
    await pending;
  }
  it('lista cuentas activas y termina estado de carga', async () => {
    const pending = store.load();
    expect(store.loading()).toBe(true);
    http.expectOne('/api/usuarios').flush([admin, user]);
    await pending;
    expect(store.users()).toHaveLength(2);
    expect(store.error()).toBeNull();
    expect(store.loading()).toBe(false);
  });
  it('carga anterior no reemplaza una lista mas reciente', async () => {
    const old = store.load();
    const oldReq = http.expectOne('/api/usuarios');
    const recent = store.load();
    http.expectOne('/api/usuarios').flush([admin]);
    await recent;
    oldReq.flush([admin, user]);
    await old;
    expect(store.users()).toHaveLength(1);
  });
  it('fallo de carga no conserva un directorio privado antiguo', async () => {
    await loaded();
    const pending = store.load();
    http
      .expectOne('/api/usuarios')
      .flush({ detail: 'Servidor no disponible' }, { status: 503, statusText: 'Unavailable' });
    await pending;
    expect(store.users()).toEqual([]);
    expect(store.error()).toBe('Servidor no disponible');
  });
  it('crea como USUARIO sin cambiar cuenta actual ni inventar privilegios', async () => {
    await loaded();
    const pending = store.create({
      name: 'Nueva',
      email: 'nueva@example.test',
      password: 'Clave2026!',
    });
    http.expectOne('/api/auth/registro').flush({ ...user, id: 92, nombre: 'Nueva' });
    await pending;
    expect(store.users()).toHaveLength(3);
    expect(account.currentUser()?.id).toBe(1);
  });
  it('actualiza datos sin enviar rol ni clave y espera respuesta', async () => {
    await loaded();
    const pending = store.update(91, 'Nombre nuevo', 'nuevo@example.test');
    expect(store.users()[1].name).toBe(user.nombre);
    const req = http.expectOne('/api/usuarios/91');
    expect(req.request.body).toEqual({ nombre: 'Nombre nuevo', correo: 'nuevo@example.test' });
    req.flush({ ...user, nombre: 'Nombre nuevo' });
    await pending;
    expect(store.users()[1].name).toBe('Nombre nuevo');
  });
  it('un conflicto no actualiza datos ni ejecuta cambio de rol', async () => {
    await loaded();
    const pending = expect(
      store.update(91, 'Rechazado', 'ocupado@example.test'),
    ).rejects.toMatchObject({ status: 409 });
    http.expectOne('/api/usuarios/91').flush({}, { status: 409, statusText: 'Conflict' });
    await pending;
    expect(store.users()[1].name).toBe(user.nombre);
    http.expectNone('/api/usuarios/91/rol');
  });
  it('cambia rol como operacion independiente y conserva estado ante ultimo admin 409', async () => {
    await loaded();
    const pending = store.changeRole(91, 'ADMINISTRADOR');
    http.expectOne('/api/usuarios/91/rol').flush({ ...user, rol: 'ADMINISTRADOR' });
    await pending;
    expect(store.users()[1].role).toBe('ADMINISTRADOR');
    const conflict = expect(store.changeRole(1, 'USUARIO')).rejects.toMatchObject({ status: 409 });
    http
      .expectOne('/api/usuarios/1/rol')
      .flush({ detail: 'Ultimo administrador' }, { status: 409, statusText: 'Conflict' });
    await conflict;
    expect(account.currentUser()?.role).toBe('ADMINISTRADOR');
  });
  it('desactiva solo despues de 204 y retira cuenta de listado activo', async () => {
    await loaded();
    const pending = store.deactivate(91);
    expect(store.users()).toHaveLength(2);
    http.expectOne('/api/usuarios/91').flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    expect(store.users()).toHaveLength(1);
  });
  it('revalida rol propio cambiado y limpia directorio al perder administracion', async () => {
    await loaded();
    const pending = store.changeRole(1, 'USUARIO');
    http.expectOne('/api/usuarios/1/rol').flush({ ...admin, rol: 'USUARIO' });
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush({ ...admin, rol: 'USUARIO' }));
    await pending;
    TestBed.tick();
    expect(account.currentUser()?.role).toBe('USUARIO');
    expect(store.users()).toEqual([]);
  });
  it('si guardo datos propios pero fallo relectura anuncia guardado y exige ingreso', async () => {
    await loaded();
    const pending = store.update(1, 'Cambio guardado', admin.correo);
    http.expectOne('/api/usuarios/1').flush({ ...admin, nombre: 'Cambio guardado' });
    await vi.waitFor(() => http.expectOne('/api/auth/me').error(new ProgressEvent('error')));
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(account.sessionError()).toContain('se guardaron');
  });
  it('logout limpia datos y una respuesta tardia no los restaura', async () => {
    await loaded();
    const pending = store.load();
    const req = http.expectOne('/api/usuarios');
    account.logout();
    TestBed.tick();
    req.flush([admin, user]);
    await pending;
    expect(store.users()).toEqual([]);
  });
  it('una respuesta de edicion con otro ID se rechaza', async () => {
    await loaded();
    const pending = expect(store.update(91, 'Cambio', 'correo@example.test')).rejects.toMatchObject(
      { status: 502 },
    );
    http.expectOne('/api/usuarios/91').flush({ ...user, id: 92 });
    await pending;
    expect(store.users()[1].name).toBe(user.nombre);
  });
  it('una relectura propia antigua no cierra una cuenta iniciada despues', async () => {
    await loaded();
    const pending = store.update(1, 'Cambio guardado', admin.correo);
    http.expectOne('/api/usuarios/1').flush({ ...admin, nombre: 'Cambio guardado' });
    let oldRequest!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      oldRequest = http.expectOne('/api/auth/me');
    });
    account.logout();
    const login = account.login('otra@example.test', 'Clave2026!');
    http.expectOne('/api/auth/login').flush({
      accessToken: 'second.token',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: { ...admin, id: 2 },
    });
    await login;
    oldRequest.error(new ProgressEvent('error'));
    await pending;
    expect(account.currentUser()?.id).toBe(2);
  });
  it('una mutacion tardia no repone el directorio tras perder permisos', async () => {
    await loaded();
    const pending = expect(store.update(91, 'Cambio anterior', user.correo)).rejects.toThrow();
    const request = http.expectOne('/api/usuarios/91');
    const refresh = account.refreshIdentity();
    http.expectOne('/api/auth/me').flush({ ...admin, rol: 'USUARIO' });
    await refresh;
    TestBed.tick();
    request.flush({ ...user, nombre: 'Cambio anterior' });
    await pending;
    expect(store.users()).toEqual([]);
  });
});
