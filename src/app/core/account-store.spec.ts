import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_STORAGE, AccountStore } from './account-store';
import { StoragePort } from './models';
import { AccountApiError } from './account-api';

const key = 'nexo.api-session.v1';
const dto = { id: 1, nombre: 'Persona API', correo: 'api@example.test', rol: 'USUARIO' };
const response = {
  accessToken: 'opaque.session.jwt',
  tokenType: 'Bearer',
  expiresIn: 900,
  usuario: dto,
};

describe('Cuenta API y ciclo de sesion', () => {
  let account: AccountStore;
  let http: HttpTestingController;
  let storage: StoragePort;
  beforeEach(() => {
    const data = new Map<string, string>();
    storage = {
      getItem: (name) => data.get(name) ?? null,
      setItem: (name, value) => {
        data.set(name, value);
      },
      removeItem: (name) => {
        data.delete(name);
      },
    };
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ACCOUNT_STORAGE, useValue: storage },
      ],
    });
    account = TestBed.inject(AccountStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  async function login(admin = false) {
    await account.init();
    const pending = account.login('api@example.test', 'Clave2026!');
    http
      .expectOne('/api/auth/login')
      .flush({ ...response, usuario: { ...dto, rol: admin ? 'ADMINISTRADOR' : 'USUARIO' } });
    await pending;
  }

  it('guarda solo token y vencimiento; el rol de un id coincidente procede del servidor', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    localStorage.setItem(
      'nexo.forum.v1',
      JSON.stringify({ users: [{ id: 1, role: 'ADMINISTRADOR' }] }),
    );
    await login();
    expect(account.currentUser()).toEqual({
      id: 1,
      name: 'Persona API',
      email: 'api@example.test',
      role: 'USUARIO',
    });
    expect(JSON.parse(storage.getItem(key)!)).toEqual({
      token: 'opaque.session.jwt',
      expiresAt: Date.parse('2026-12-12T12:15:00Z'),
    });
    expect(account.hasSession()).toBe(true);
  });

  it('restaura por /me y no confia en usuario ni rol agregados al almacenamiento', async () => {
    storage.setItem(
      key,
      JSON.stringify({
        token: 'restored.token',
        expiresAt: Date.now() + 60000,
        user: { id: 1, role: 'ADMINISTRADOR' },
      }),
    );
    const pending = account.init();
    expect(account.currentUser()).toBeNull();
    const request = http.expectOne('/api/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer restored.token');
    request.flush(dto);
    await pending;
    expect(account.currentUser()?.role).toBe('USUARIO');
    expect(account.ready()).toBe(true);
  });

  it.each([
    'no es JSON',
    JSON.stringify({ token: '', expiresAt: 9999999999999 }),
    JSON.stringify({ token: 'abc', expiresAt: 0 }),
  ])('descarta una sesion invalida o vencida sin usar identidad local: %s', async (value) => {
    storage.setItem(key, value);
    await account.init();
    expect(account.currentUser()).toBeNull();
    expect(account.ready()).toBe(true);
    expect(storage.getItem(key)).toBeNull();
    http.expectNone(() => true);
  });

  it('un 401 durante restauracion elimina el token y termina la inicializacion', async () => {
    storage.setItem(key, JSON.stringify({ token: 'revoked.token', expiresAt: Date.now() + 60000 }));
    const pending = account.init();
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(account.ready()).toBe(true);
    expect(storage.getItem(key)).toBeNull();
    expect(account.sessionError()).toBeTruthy();
  });

  it('si falla /me no entra con la cuenta ficticia del navegador', async () => {
    storage.setItem(key, JSON.stringify({ token: 'old.token', expiresAt: Date.now() + 60000 }));
    localStorage.setItem('nexo.session.v1', '1');
    const pending = account.init();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
    expect(account.ready()).toBe(true);
  });

  it('credenciales rechazadas no activan una sesion de demostracion', async () => {
    await account.init();
    const pending = expect(account.login('admin@nexo.test', 'Arcilla2026!')).rejects.toMatchObject({
      status: 401,
    });
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it('actualiza el perfil solo despues de la respuesta exitosa', async () => {
    await login();
    const pending = account.updateProfile('Nombre actualizado', 'nuevo@example.test');
    expect(account.currentUser()?.name).toBe('Persona API');
    http
      .expectOne('/api/usuarios/1')
      .flush({ ...dto, nombre: 'Nombre actualizado', correo: 'nuevo@example.test' });
    await pending;
    expect(account.currentUser()?.name).toBe('Nombre actualizado');
    expect(account.currentUser()?.role).toBe('USUARIO');
  });

  it('un conflicto al guardar conserva la identidad previa', async () => {
    await login();
    const pending = expect(
      account.updateProfile('Cambio no guardado', 'ocupado@example.test'),
    ).rejects.toMatchObject({ status: 409 });
    http
      .expectOne('/api/usuarios/1')
      .flush({ detail: 'El correo ya esta registrado' }, { status: 409, statusText: 'Conflict' });
    await pending;
    expect(account.currentUser()?.name).toBe('Persona API');
    expect(account.hasSession()).toBe(true);
  });

  it('un 401 autenticado cierra la identidad y borra el token', async () => {
    await login();
    const pending = expect(account.updateProfile('Ana', 'api@example.test')).rejects.toMatchObject({
      status: 401,
    });
    http.expectOne('/api/usuarios/1').flush({}, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it('un 403 conserva sesion pero no aplica los cambios rechazados', async () => {
    await login();
    const pending = expect(
      account.updateProfile('No permitido', 'api@example.test'),
    ).rejects.toMatchObject({ status: 403 });
    http.expectOne('/api/usuarios/1').flush({}, { status: 403, statusText: 'Forbidden' });
    await pending;
    expect(account.currentUser()?.name).toBe('Persona API');
    expect(account.hasSession()).toBe(true);
  });

  it('una respuesta de guardado de otro id no reemplaza al titular', async () => {
    await login();
    const pending = expect(account.updateProfile('Ana', 'api@example.test')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/usuarios/1').flush({ ...dto, id: 2, rol: 'ADMINISTRADOR' });
    await pending;
    expect(account.currentUser()?.id).toBe(1);
    expect(account.currentUser()?.role).toBe('USUARIO');
  });

  it('una respuesta pendiente no restaura la cuenta despues de salir', async () => {
    await login();
    const pending = expect(account.updateProfile('Tarde', 'tarde@example.test')).rejects.toThrow();
    account.logout();
    http.expectOne('/api/usuarios/1').flush({ ...dto, nombre: 'Tarde' });
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it('salir mientras login esta pendiente impide guardar una sesion tardia', async () => {
    await account.init();
    const pending = expect(account.login('api@example.test', 'Clave2026!')).rejects.toThrow();
    account.logout();
    http.expectOne('/api/auth/login').flush(response);
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it('un login anterior no sobrescribe una cuenta iniciada despues', async () => {
    await account.init();
    const first = expect(account.login('api@example.test', 'Clave2026!')).rejects.toThrow();
    const firstRequest = http.expectOne('/api/auth/login');
    const second = account.login('otra@example.test', 'Otra2026!');
    http.expectOne('/api/auth/login').flush({
      ...response,
      accessToken: 'second.token',
      usuario: { ...dto, id: 2, nombre: 'Otra persona', correo: 'otra@example.test' },
    });
    await second;
    firstRequest.flush(response);
    await first;
    expect(account.currentUser()?.id).toBe(2);
    expect(JSON.parse(storage.getItem(key)!).token).toBe('second.token');
  });

  it('rechaza un login que no pudo guardarse sin anunciar exito', async () => {
    await account.init();
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('storage bloqueado');
    });
    const pending = expect(account.login('api@example.test', 'Clave2026!')).rejects.toThrow();
    http.expectOne('/api/auth/login').flush(response);
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(account.hasSession()).toBe(false);
  });

  it('no anuncia cierre exitoso si no pudo borrar la sesion', async () => {
    await login();
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('storage bloqueado');
    });
    expect(() => account.logout()).toThrow();
    expect(account.currentUser()?.id).toBe(1);
    expect(storage.getItem(key)).not.toBeNull();
  });

  it('el vencimiento elimina la sesion sin esperar otra accion del usuario', async () => {
    vi.useFakeTimers();
    await login();
    await vi.advanceTimersByTimeAsync(900000);
    expect(account.currentUser()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
    expect(account.sessionError()).toBeTruthy();
  });

  it('logout cancela el vencimiento anterior y no vuelve a mostrar error', async () => {
    vi.useFakeTimers();
    await login();
    account.logout();
    await vi.advanceTimersByTimeAsync(900000);
    expect(account.currentUser()).toBeNull();
    expect(account.sessionError()).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it('registrar otra cuenta no cambia la sesion activa', async () => {
    await login();
    const pending = account.register({
      name: 'Nueva',
      email: 'nueva@example.test',
      password: 'Clave2026!',
    });
    http
      .expectOne('/api/auth/registro')
      .flush({ ...dto, id: 3, nombre: 'Nueva', correo: 'nueva@example.test' });
    await pending;
    expect(account.currentUser()?.id).toBe(1);
    expect(JSON.parse(storage.getItem(key)!).token).toBe('opaque.session.jwt');
  });

  it('sin sesion no envia una edicion de perfil', async () => {
    await account.init();
    await expect(account.updateProfile('Ana', 'ana@example.test')).rejects.toMatchObject({
      status: 401,
    });
    http.expectNone(() => true);
  });

  it('withSession no ejecuta operaciones sin identidad', async () => {
    await account.init();
    let called = false;
    await expect(
      account.withSession(async () => {
        called = true;
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(called).toBe(false);
  });
  it('withSession entrega Bearer e identidad remota y devuelve resultado confirmado', async () => {
    await login();
    expect(await account.withSession(async (token, user) => ({ token, id: user.id }))).toEqual({
      token: 'opaque.session.jwt',
      id: 1,
    });
  });
  it('withSession invalida identidad por 401 pero conserva ante 403', async () => {
    await login();
    await expect(
      account.withSession(async () => {
        throw new AccountApiError(403, 'Rechazado');
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(account.currentUser()?.id).toBe(1);
    await expect(
      account.withSession(async () => {
        throw new AccountApiError(401, 'Rechazado');
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(account.currentUser()).toBeNull();
  });
  it('withSession rechaza respuestas posteriores al logout', async () => {
    await login();
    let finish!: (value: string) => void;
    const result = expect(
      account.withSession(
        () =>
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
      ),
    ).rejects.toMatchObject({ status: 401 });
    account.logout();
    finish('respuesta tardia');
    await result;
  });

  it('withAdmin no ejecuta acciones de un usuario normal', async () => {
    await login();
    let called = false;
    await expect(
      account.withAdmin(async () => {
        called = true;
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(called).toBe(false);
  });
  it('withAdmin entrega identidad administrativa validada por API', async () => {
    await login(true);
    expect(await account.withAdmin(async (token, user) => ({ token, role: user.role }))).toEqual({
      token: 'opaque.session.jwt',
      role: 'ADMINISTRADOR',
    });
  });
  it('un 403 administrativo reconsulta identidad y detecta revocacion', async () => {
    await login(true);
    const pending = expect(
      account.withAdmin(async () => {
        throw new AccountApiError(403, 'Permiso revocado');
      }),
    ).rejects.toMatchObject({ status: 403 });
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(dto));
    await pending;
    expect(account.currentUser()?.role).toBe('USUARIO');
  });
  it('si falla revalidacion de permisos se oculta identidad administrativa', async () => {
    await login(true);
    const pending = expect(
      account.withAdmin(async () => {
        throw new AccountApiError(403, 'No permitido');
      }),
    ).rejects.toMatchObject({ status: 403 });
    await vi.waitFor(() => http.expectOne('/api/auth/me').error(new ProgressEvent('error')));
    await pending;
    expect(account.currentUser()).toBeNull();
  });
  it('un 403 tardio de otra sesion no revalida ni cierra la cuenta nueva', async () => {
    await login(true);
    let reject!: (error: Error) => void;
    const pending = expect(
      account.withAdmin(
        () =>
          new Promise<void>((_resolve, rejectPromise) => {
            reject = rejectPromise;
          }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    account.logout();
    await login(true);
    reject(new AccountApiError(403, 'Respuesta vieja'));
    await pending;
    expect(account.currentUser()?.role).toBe('ADMINISTRADOR');
    http.expectNone('/api/auth/me');
  });
  it('invalidar una sesion revocada no conserva identidad aunque storage falle', async () => {
    await login(true);
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('Bloqueado');
    });
    account.invalidateSession('Cuenta desactivada');
    expect(account.currentUser()).toBeNull();
    expect(account.sessionError()).toBe('Cuenta desactivada');
  });
  it.each([
    ['ADMINISTRADOR', 'USUARIO'],
    ['USUARIO', 'ADMINISTRADOR'],
  ])('relectura vieja %s no reemplaza la identidad mas reciente %s', async (oldRole, newRole) => {
    await login(true);
    const old = expect(account.refreshIdentity()).rejects.toThrow();
    const oldRequest = http.expectOne('/api/auth/me');
    const recent = account.refreshIdentity();
    http.expectOne('/api/auth/me').flush({ ...dto, rol: newRole });
    await recent;
    oldRequest.flush({ ...dto, rol: oldRole });
    await old;
    expect(account.currentUser()?.role).toBe(newRole);
  });
  it('un exito administrativo tardio no entrega datos tras revocacion', async () => {
    await login(true);
    let finish!: (value: string[]) => void;
    const pending = expect(
      account.withAdmin(
        () =>
          new Promise<string[]>((resolve) => {
            finish = resolve;
          }),
      ),
    ).rejects.toThrow();
    const refresh = account.refreshIdentity();
    http.expectOne('/api/auth/me').flush(dto);
    await refresh;
    finish(['dato privado']);
    await pending;
    expect(account.currentUser()?.role).toBe('USUARIO');
  });
});
