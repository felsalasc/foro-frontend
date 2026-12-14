import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { ForumStore } from '../core/forum-store';
import { AccountStore } from '../core/account-store';
import { Auth } from './auth';
import { Home } from './home';
import { Profile } from './profile';
import { App } from '../app';

const dto = { id: 1, nombre: 'Persona API', correo: 'api@example.test', rol: 'USUARIO' };
const loginResponse = {
  accessToken: 'opaque.api.token',
  tokenType: 'Bearer',
  expiresIn: 900,
  usuario: dto,
};

describe('Recorrido Angular con cuenta API', () => {
  let store: ForumStore;
  let account: AccountStore;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    store = TestBed.inject(ForumStore);
    account = TestBed.inject(AccountStore);
    http = TestBed.inject(HttpTestingController);
    await Promise.all([store.init(), account.init()]);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });
  async function login(admin = false) {
    const pending = account.login(dto.correo, 'Clave2026!');
    http
      .expectOne('/api/auth/login')
      .flush({ ...loginResponse, usuario: { ...dto, rol: admin ? 'ADMINISTRADOR' : 'USUARIO' } });
    await pending;
  }
  async function profile() {
    const pending = harness.navigateByUrl('/perfil', Profile);
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(dto));
    return pending;
  }

  it('visitante recibe login y destino original al abrir perfil', async () => {
    await harness.navigateByUrl('/perfil', Auth);
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fperfil');
    expect(harness.routeNativeElement?.textContent).toContain('Qué bueno encontrarte');
    http.expectNone(() => true);
  });

  it('registro valida los campos antes de llamar al servidor', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.patchValue({ name: 'A', email: 'ADMIN', password: 'debil', confirm: 'otra' });
    await page.submit();
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelectorAll('.field-error').length).toBeGreaterThan(2);
    http.expectNone(() => true);
  });

  it('registro envia solo el contrato y abre login sin autenticar automaticamente', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.setValue({
      name: 'Ana Perez',
      email: 'ANA@example.test',
      password: 'Clave2026!',
      confirm: 'Clave2026!',
    });
    const pending = page.submit();
    const request = http.expectOne('/api/auth/registro');
    expect(request.request.body).toEqual({
      nombre: 'Ana Perez',
      correo: 'ana@example.test',
      password: 'Clave2026!',
    });
    request.flush({ ...dto, nombre: 'Ana Perez' }, { status: 201, statusText: 'Created' });
    await pending;
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(account.currentUser()).toBeNull();
  });

  it('muestra el error de campo que devuelve el servidor', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.setValue({
      name: 'Ana Perez',
      email: dto.correo,
      password: 'Clave2026!',
      confirm: 'Clave2026!',
    });
    const pending = page.submit();
    http
      .expectOne('/api/auth/registro')
      .flush(
        { detail: 'Revisa los campos', errors: { correo: 'Correo no permitido por el servidor' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(
      'Correo no permitido por el servidor',
    );
    expect(TestBed.inject(Router).url).toBe('/registro');
  });

  it('login abre perfil y verifica identidad con Bearer antes de mostrarlo', async () => {
    const page = await harness.navigateByUrl('/login?returnUrl=%2Fperfil', Auth);
    page.form.patchValue({ email: dto.correo, password: 'Clave2026!' });
    const pending = page.submit();
    http.expectOne('/api/auth/login').flush(loginResponse);
    await vi.waitFor(() => {
      const request = http.expectOne('/api/auth/me');
      expect(request.request.headers.get('Authorization')).toBe('Bearer opaque.api.token');
      request.flush(dto);
    });
    await pending;
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/perfil');
    expect(
      harness.routeNativeElement?.querySelector<HTMLInputElement>('#profile-name')?.value,
    ).toBe(dto.nombre);
    expect(harness.routeNativeElement?.textContent).toContain('Cambiar contraseña');
  });

  it('un destino externo no se utiliza despues del login', async () => {
    const page = await harness.navigateByUrl('/login?returnUrl=https%3A%2F%2Fexample.test', Auth);
    page.form.patchValue({ email: dto.correo, password: 'Clave2026!' });
    const pending = page.submit();
    http.expectOne('/api/auth/login').flush(loginResponse);
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(dto));
    await pending;
    expect(TestBed.inject(Router).url).toBe('/perfil');
  });

  it('login rechazado conserva el formulario y muestra error sin activar cuentas locales', async () => {
    const page = await harness.navigateByUrl('/login', Auth);
    page.form.patchValue({ email: 'admin@nexo.test', password: 'Arcilla2026!' });
    const pending = page.submit();
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(account.currentUser()).toBeNull();
    expect(store.notice()?.error).toBe(true);
    expect(harness.routeNativeElement?.textContent).not.toContain('Cuentas para explorar');
  });

  it('perfil guarda mediante HTTP y actualiza nombre y correo tras confirmacion', async () => {
    await login();
    const page = await profile();
    page.form.setValue({ name: 'Nombre guardado', email: 'nuevo@example.test' });
    const pending = page.save();
    expect(account.currentUser()?.name).toBe(dto.nombre);
    const request = http.expectOne('/api/usuarios/1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      nombre: 'Nombre guardado',
      correo: 'nuevo@example.test',
    });
    request.flush({ ...dto, nombre: 'Nombre guardado', correo: 'nuevo@example.test' });
    await pending;
    expect(account.currentUser()?.name).toBe('Nombre guardado');
    expect(store.notice()).toMatchObject({ error: false });
  });

  it('perfil invalido no llama HTTP y un conflicto no cambia la identidad', async () => {
    await login();
    const page = await profile();
    page.form.setValue({ name: '', email: 'mal' });
    await page.save();
    http.expectNone(() => true);
    page.form.setValue({ name: 'Nombre rechazado', email: 'ocupado@example.test' });
    const pending = page.save();
    http
      .expectOne('/api/usuarios/1')
      .flush({ detail: 'El correo ya esta registrado' }, { status: 409, statusText: 'Conflict' });
    await pending;
    expect(account.currentUser()?.name).toBe(dto.nombre);
    expect(store.notice()?.text).toContain('correo');
  });

  it('la comprobacion de perfil rechazada elimina sesion y vuelve a login', async () => {
    await login();
    const pending = harness.navigateByUrl('/perfil', Auth);
    await vi.waitFor(() =>
      http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' }),
    );
    await pending;
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fperfil');
    expect(account.currentUser()).toBeNull();
  });

  it('cabecera usa identidad API, permite navegar en movil y cierra la sesion', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await login();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Persona · Mi perfil');
    expect(fixture.nativeElement.textContent).not.toContain('Moderación');
    fixture.componentInstance.menu.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#mobile-nav')).toBeTruthy();
    await fixture.componentInstance.logout();
    fixture.detectChanges();
    expect(account.currentUser()).toBeNull();
    expect(sessionStorage.getItem('nexo.api-session.v1')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Iniciar sesión');
  });

  it.each(['/moderacion', '/usuarios'])(
    'ruta administrativa rechaza un rol normal confirmado por servidor: %s',
    async (url) => {
      await login(false);
      const pending = harness.navigateByUrl(url, Home);
      await vi.waitFor(() => http.expectOne('/api/auth/me').flush(dto));
      await vi.waitFor(() => http.expectOne('/api/categorias').flush([]));
      http.expectOne('/api/temas').flush([]);
      await pending;
      expect(TestBed.inject(Router).url).toBe('/');
      expect(store.notice()?.text).toContain('administrador');
      expect(store.engine.currentUser).toBeNull();
      http.expectNone(() => true);
    },
  );

  it('portada ofrece crear cuenta sin anunciar escrituras anonimas', async () => {
    await harness.navigateByUrl('/', Home);
    expect(harness.routeNativeElement?.textContent).toContain('Crear mi cuenta');
    expect(harness.routeNativeElement?.querySelector('a[href="/publicar"]')).toBeNull();
  });

  it('cambios del almacenamiento demo no alteran una cuenta API', async () => {
    await login();
    await profile();
    localStorage.setItem('nexo.session.v1', '1');
    window.dispatchEvent(new StorageEvent('storage', { key: 'nexo.forum.v1' }));
    await harness.fixture.whenStable();
    expect(account.currentUser()?.role).toBe('USUARIO');
    expect(TestBed.inject(Router).url).toBe('/perfil');
    expect(store.engine.currentUser).toBeNull();
  });

  it('recuperacion valida el correo y confirma la solicitud real sin autenticar', async () => {
    const page = await harness.navigateByUrl('/recuperar', Auth);
    page.form.controls.email.setValue('no-es-correo');
    await page.submit();
    expect(page.sent()).toBe(false);
    page.form.controls.email.setValue(dto.correo);
    const pending = page.submit();
    http.expectOne('/api/auth/recuperacion').flush(null, { status: 202, statusText: 'Accepted' });
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Solicitud recibida');
    expect(account.currentUser()).toBeNull();
    http.expectNone(() => true);
  });
});
