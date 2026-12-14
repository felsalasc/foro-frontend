import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { AccountApi, AccountApiError } from '../core/account-api';
import { AccountStore } from '../core/account-store';
import { ForumStore } from '../core/forum-store';
import { strongPassword } from '../core/validators';
import { Confirmation } from '../shared/confirm-dialog';
import { Profile } from './profile';
import { Auth } from './auth';

type PersonalApi = AccountApi & {
  changePassword(current: string, next: string, token: string): Promise<void>;
  deactivateSelf(id: number, token: string): Promise<void>;
};
type PersonalAccount = AccountStore & {
  changePassword(current: string, next: string): Promise<void>;
  deactivateSelf(): Promise<void>;
};
type PersonalProfile = Profile & {
  passwordForm: FormGroup;
  changePassword(): Promise<void>;
  deactivate(): Promise<void>;
};
const user = { id: 91, nombre: 'Persona API', correo: 'persona@example.test', rol: 'USUARIO' };
describe('Cuenta personal por API', () => {
  let account: PersonalAccount;
  let api: PersonalApi;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    account = TestBed.inject(AccountStore) as PersonalAccount;
    api = TestBed.inject(AccountApi) as PersonalApi;
    http = TestBed.inject(HttpTestingController);
    await Promise.all([account.init(), TestBed.inject(ForumStore).init()]);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });
  async function login(token = 'token', id = 91) {
    const result = account.login(user.correo, 'Anterior123!');
    http
      .expectOne('/api/auth/login')
      .flush({ accessToken: token, tokenType: 'Bearer', expiresIn: 900, usuario: { ...user, id } });
    await result;
  }
  async function profile() {
    const pending = harness.navigateByUrl('/perfil', Profile);
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(user));
    return (await pending) as PersonalProfile;
  }
  const status204 = { status: 204, statusText: 'No Content' };

  it('limite UTF8 coincide con BCrypt y conserva reglas anteriores', () => {
    expect(strongPassword(new FormControl('Aa1!' + 'é'.repeat(34)))).toBeNull();
    expect(strongPassword(new FormControl('Aa1!' + 'é'.repeat(35)))).toBeTruthy();
    expect(strongPassword(new FormControl('Abcdef1!\u2003'))).toBeTruthy();
  });
  it('cliente cambia clave con body exacto y respuesta204', async () => {
    expect(typeof api.changePassword).toBe('function');
    const pending = api.changePassword('Anterior123!', 'Nueva456!', 'token');
    const request = http.expectOne('/api/auth/password');
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token');
    expect(request.request.body).toEqual({
      passwordActual: 'Anterior123!',
      passwordNuevo: 'Nueva456!',
    });
    request.flush(null, status204);
    await pending;
  });
  it.each([200, 202])('cliente rechaza cambio sin204: %s', async (status) => {
    expect(typeof api.changePassword).toBe('function');
    const pending = api.changePassword('Anterior123!', 'Nueva456!', 'token').catch((e) => e);
    http.expectOne('/api/auth/password').flush(null, { status, statusText: 'Unexpected' });
    expect(await pending).toBeInstanceOf(AccountApiError);
    expect((await pending).status).toBe(502);
  });
  it('cliente baja solo el ID indicado y exige204', async () => {
    expect(typeof api.deactivateSelf).toBe('function');
    const pending = api.deactivateSelf(91, 'token');
    const request = http.expectOne('/api/usuarios/91');
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();
    request.flush(null, status204);
    await pending;
    const invalid = api.deactivateSelf(91, 'token').catch((e) => e);
    http.expectOne('/api/usuarios/91').flush(null, { status: 202, statusText: 'Accepted' });
    expect((await invalid).status).toBe(502);
  });
  it('cambio confirmado elimina sesion sin guardar claves', async () => {
    await login();
    expect(typeof account.changePassword).toBe('function');
    const pending = account.changePassword('Anterior123!', 'Nueva456!');
    http.expectOne('/api/auth/password').flush(null, status204);
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(account.hasSession()).toBe(false);
    expect(sessionStorage.getItem('nexo.api-session.v1')).toBeNull();
  });
  it('error de clave actual conserva sesion y errores por campo', async () => {
    await login();
    expect(typeof account.changePassword).toBe('function');
    const pending = account.changePassword('Incorrecta123!', 'Nueva456!').catch((e) => e);
    http
      .expectOne('/api/auth/password')
      .flush(
        { errors: { passwordActual: 'Clave actual incorrecta' } },
        { status: 400, statusText: 'Bad Request' },
      );
    expect((await pending).fields.passwordActual).toBe('Clave actual incorrecta');
    expect(account.currentUser()?.id).toBe(91);
    expect(account.hasSession()).toBe(true);
    expect(sessionStorage.getItem('nexo.api-session.v1')).not.toContain('Nueva456!');
  });
  it.each(['password', 'deactivate'])(
    'respuesta personal tardia no cierra login nuevo: %s',
    async (kind) => {
      await login();
      expect(typeof account.changePassword).toBe('function');
      expect(typeof account.deactivateSelf).toBe('function');
      const pending = (
        kind === 'password'
          ? account.changePassword('Anterior123!', 'Nueva456!')
          : account.deactivateSelf()
      ).catch((e) => e);
      const request = http.expectOne(
        kind === 'password' ? '/api/auth/password' : '/api/usuarios/91',
      );
      await login('new-token', 92);
      request.flush(null, status204);
      expect((await pending).status).toBe(401);
      expect(account.currentUser()?.id).toBe(92);
      expect(sessionStorage.getItem('nexo.api-session.v1')).toContain('new-token');
    },
  );
  it.each(['password', 'deactivate'])(
    'operacion confirmada limpia la misma sesion aunque su rol cambie: %s',
    async (kind) => {
      await login();
      const pending =
        kind === 'password'
          ? account.changePassword('Anterior123!', 'Nueva456!')
          : account.deactivateSelf();
      const request = http.expectOne(
        kind === 'password' ? '/api/auth/password' : '/api/usuarios/91',
      );
      const identity = account.refreshIdentity();
      http.expectOne('/api/auth/me').flush({ ...user, rol: 'ADMINISTRADOR' });
      await identity;
      request.flush(null, status204);
      await expect(pending).resolves.toBeUndefined();
      expect(account.currentUser()).toBeNull();
      expect(sessionStorage.getItem('nexo.api-session.v1')).toBeNull();
    },
  );
  it.each(['password', 'deactivate'])(
    '401 personal limpia la misma sesion aunque su rol cambie: %s',
    async (kind) => {
      await login();
      const pending = (
        kind === 'password'
          ? account.changePassword('Anterior123!', 'Nueva456!')
          : account.deactivateSelf()
      ).catch((e) => e);
      const request = http.expectOne(
        kind === 'password' ? '/api/auth/password' : '/api/usuarios/91',
      );
      const identity = account.refreshIdentity();
      http.expectOne('/api/auth/me').flush({ ...user, rol: 'ADMINISTRADOR' });
      await identity;
      request.flush({ detail: 'Sesion revocada' }, { status: 401, statusText: 'Unauthorized' });
      expect((await pending).status).toBe(401);
      expect(account.currentUser()).toBeNull();
    },
  );
  it('baja confirmada limpia memoria aunque almacenamiento rechace borrado', async () => {
    await login();
    expect(typeof account.deactivateSelf).toBe('function');
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('Bloqueado');
    });
    const pending = account.deactivateSelf();
    http.expectOne('/api/usuarios/91').flush(null, status204);
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(account.hasSession()).toBe(false);
  });
  it('perfil presenta operaciones separadas y valida antes de enviar', async () => {
    await login();
    const page = await profile();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Cambiar contraseña');
    expect(harness.routeNativeElement?.textContent).toContain('Desactivar mi cuenta');
    page.passwordForm.patchValue({
      currentPassword: 'Anterior123!',
      password: 'debil',
      confirm: 'otra',
    });
    await page.changePassword();
    http.expectNone('/api/auth/password');
    expect(page.form.controls.name.value).toBe(user.nombre);
  });
  it('perfil cambia clave, limpia campos y conduce a login', async () => {
    await login();
    const page = await profile();
    expect(page.passwordForm).toBeDefined();
    page.passwordForm.patchValue({
      currentPassword: 'Anterior123!',
      password: 'Nueva456!',
      confirm: 'Nueva456!',
    });
    const pending = page.changePassword();
    http.expectOne('/api/auth/password').flush(null, status204);
    await pending;
    expect(page.passwordForm.get('currentPassword')?.value).toBe('');
    expect(page.passwordForm.get('password')?.value).toBe('');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(account.currentUser()).toBeNull();
  });
  it('perfil muestra error de clave actual y conserva sesion', async () => {
    await login();
    const page = await profile();
    expect(page.passwordForm).toBeDefined();
    page.passwordForm.patchValue({
      currentPassword: 'Incorrecta123!',
      password: 'Nueva456!',
      confirm: 'Nueva456!',
    });
    const pending = page.changePassword();
    http
      .expectOne('/api/auth/password')
      .flush(
        { errors: { passwordActual: 'Clave actual incorrecta' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    expect(page.passwordForm.get('currentPassword')?.errors?.['server']).toBe(
      'Clave actual incorrecta',
    );
    expect(account.currentUser()?.id).toBe(91);
    expect(TestBed.inject(Router).url).toBe('/perfil');
  });
  it('baja pide confirmacion con correo y cancelar no escribe', async () => {
    await login();
    const page = await profile();
    expect(typeof page.deactivate).toBe('function');
    const pending = page.deactivate();
    const confirm = TestBed.inject(Confirmation);
    expect(confirm.request()?.message).toContain(user.correo);
    expect(confirm.request()?.message).toContain('aportes');
    confirm.answer(false);
    await pending;
    http.expectNone('/api/usuarios/91');
    expect(account.hasSession()).toBe(true);
  });
  it('baja204 cierra sesion y ultimo administrador409 conserva cuenta', async () => {
    await login();
    const page = await profile();
    expect(typeof page.deactivate).toBe('function');
    let pending = page.deactivate();
    TestBed.inject(Confirmation).answer(true);
    await vi.waitFor(() =>
      http
        .expectOne('/api/usuarios/91')
        .flush(
          { detail: 'Debe permanecer al menos un administrador activo' },
          { status: 409, statusText: 'Conflict' },
        ),
    );
    await pending;
    expect(account.hasSession()).toBe(true);
    pending = page.deactivate();
    TestBed.inject(Confirmation).answer(true);
    await vi.waitFor(() => http.expectOne('/api/usuarios/91').flush(null, status204));
    await pending;
    expect(account.currentUser()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
  it.each(['route', 'session'])('confirmacion abandonada no desactiva: %s', async (kind) => {
    await login();
    const page = await profile();
    expect(typeof page.deactivate).toBe('function');
    const pending = page.deactivate();
    if (kind === 'route') await harness.navigateByUrl('/login', Auth);
    else await login('other-token', 92);
    TestBed.inject(Confirmation).answer(true);
    await pending;
    http.expectNone('/api/usuarios/91');
    http.expectNone('/api/usuarios/92');
    expect(account.hasSession()).toBe(true);
  });
});
