import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { AccountStore } from '../core/account-store';
import { ForumStore } from '../core/forum-store';
import { UserAdminStore } from '../core/user-admin-store';
import { ModerationStore } from '../core/moderation-store';
import { Confirmation } from '../shared/confirm-dialog';
import { Users } from './users';
import { Moderation } from './moderation';
import { Auth } from './auth';
import { Home } from './home';
import { App } from '../app';
const admin = { id: 1, nombre: 'Admin API', correo: 'admin@example.test', rol: 'ADMINISTRADOR' };
const user = { id: 91, nombre: 'Persona activa', correo: 'persona@example.test', rol: 'USUARIO' };
const topic = {
  id: 81,
  titulo: 'Tema visible',
  contenido: 'Texto para revisar en el foro.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-13T12:00:00Z',
};
const decision = {
  id: 41,
  tipo: 'TEMA',
  recursoId: 81,
  baneado: true,
  motivo: 'Respeto de normas',
  administradorId: 1,
  fechaDecision: topic.fechaCreacion,
};
describe('Administracion Angular por API', () => {
  let account: AccountStore;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    account = TestBed.inject(AccountStore);
    http = TestBed.inject(HttpTestingController);
    await Promise.all([account.init(), TestBed.inject(ForumStore).init()]);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });
  async function login(isAdmin = true) {
    const pending = account.login(admin.correo, 'Clave2026!');
    http.expectOne('/api/auth/login').flush({
      accessToken: 'token',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: isAdmin ? admin : user,
    });
    await pending;
  }
  async function identity(value = admin) {
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(value));
  }
  async function users() {
    const pending = harness.navigateByUrl('/usuarios', Users);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/usuarios').flush([admin, user]));
    await vi.waitFor(() => expect(TestBed.inject(UserAdminStore).loading()).toBe(false));
    return pending;
  }
  async function moderation() {
    const pending = harness.navigateByUrl('/moderacion', Moderation);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/moderacion/decisiones').flush([decision]));
    http.expectOne('/api/temas').flush([topic]);
    await vi.waitFor(() => expect(TestBed.inject(ModerationStore).loading()).toBe(false));
    return pending;
  }
  it.each(['/usuarios', '/moderacion'])('anonimo recibe login para %s', async (url) => {
    await harness.navigateByUrl(url, Auth);
    expect(TestBed.inject(Router).url).toContain('/login?returnUrl=');
    http.expectNone(() => true);
  });
  it('usuario normal no abre directorio privado ni moderacion', async () => {
    await login(false);
    const pending = harness.navigateByUrl('/usuarios', Home);
    await identity(user);
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([]));
    http.expectOne('/api/temas').flush([]);
    await pending;
    expect(TestBed.inject(Router).url).toBe('/');
    http.expectNone('/api/usuarios');
  });
  it('cabecera administrativa usa rol API y muestra ambas rutas', async () => {
    const fixture = TestBed.createComponent(App);
    await login();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Moderación');
    expect(fixture.nativeElement.textContent).toContain('Usuarios');
    account.logout();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Moderación');
  });
  it('lista cuentas activas sin afirmar estados no entregados por API', async () => {
    await login();
    await users();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Cuentas activas');
    expect(harness.routeNativeElement?.textContent).toContain(user.nombre);
    expect(harness.routeNativeElement?.textContent).not.toContain('Inactivo');
  });
  it('crea una cuenta como Usuario y valida antes de enviar', async () => {
    await login();
    const page = await users();
    page.edit();
    page.form.patchValue({ name: 'A', email: 'mal', password: 'debil' });
    await page.save();
    http.expectNone(() => true);
    page.form.patchValue({
      name: 'Cuenta nueva',
      email: 'nueva@example.test',
      password: 'Clave2026!',
    });
    const pending = page.save();
    const req = http.expectOne('/api/auth/registro');
    expect(req.request.body).toEqual({
      nombre: 'Cuenta nueva',
      correo: 'nueva@example.test',
      password: 'Clave2026!',
    });
    req.flush({ ...user, id: 92, nombre: 'Cuenta nueva' });
    await pending;
    expect(page.showForm()).toBe(false);
    expect(account.currentUser()?.id).toBe(1);
  });
  it('guarda datos sin cambiar rol y muestra conflicto conservando formulario', async () => {
    await login();
    const page = await users();
    page.edit(91);
    page.form.patchValue({ name: 'Dato actualizado', email: user.correo });
    const pending = page.save();
    const req = http.expectOne('/api/usuarios/91');
    expect(req.request.body).toEqual({ nombre: 'Dato actualizado', correo: user.correo });
    req.flush({ ...user, nombre: 'Dato actualizado' });
    await pending;
    http.expectNone('/api/usuarios/91/rol');
    page.edit(91);
    page.form.patchValue({ email: 'ocupado@example.test' });
    const failed = page.save();
    http
      .expectOne('/api/usuarios/91')
      .flush({ detail: 'Correo ya registrado' }, { status: 409, statusText: 'Conflict' });
    await failed;
    expect(page.showForm()).toBe(true);
    expect(TestBed.inject(ForumStore).notice()?.error).toBe(true);
  });
  it('cancelar baja no solicita API y confirmar usa ID capturado', async () => {
    await login();
    const page = await users();
    const confirm = TestBed.inject(Confirmation);
    const cancel = page.deactivate(91);
    confirm.answer(false);
    await cancel;
    http.expectNone(() => true);
    const pending = page.deactivate(91);
    confirm.answer(true);
    await vi.waitFor(() =>
      http.expectOne('/api/usuarios/91').flush(null, { status: 204, statusText: 'No Content' }),
    );
    await pending;
    expect(
      TestBed.inject(UserAdminStore)
        .users()
        .some((u) => u.id === 91),
    ).toBe(false);
  });
  it('al abandonar Usuarios una confirmacion anterior no desactiva cuentas', async () => {
    await login();
    const page = await users();
    const confirm = TestBed.inject(Confirmation);
    const deleting = page.deactivate(91);
    const leaving = harness.navigateByUrl('/moderacion', Moderation);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/moderacion/decisiones').flush([]));
    http.expectOne('/api/temas').flush([]);
    await leaving;
    confirm.answer(true);
    await deleting;
    http.expectNone((req) => req.method === 'DELETE');
  });
  it('moderacion muestra decisiones reales con ID, motivo y estado propio', async () => {
    await login();
    await moderation();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(decision.motivo);
    expect(harness.routeNativeElement?.textContent).toContain('#81');
    expect(harness.routeNativeElement?.textContent).toContain('Últimas decisiones');
  });
  it('seleccion de decision restaura por API y refresca sin inventar texto oculto', async () => {
    await login();
    const page = await moderation();
    harness.detectChanges();
    const button = harness.routeNativeElement!.querySelector<HTMLButtonElement>(
      '[data-action="select-decision"]',
    )!;
    button.click();
    harness.detectChanges();
    page.form.controls.reason.setValue('Revisado y restaurado');
    const pending = page.submit();
    const req = http.expectOne('/api/moderacion/temas/81');
    expect(req.request.body).toEqual({ baneado: false, motivo: 'Revisado y restaurado' });
    req.flush({ ...decision, baneado: false });
    await vi.waitFor(() =>
      http.expectOne('/api/moderacion/decisiones').flush([{ ...decision, baneado: false }]),
    );
    http.expectOne('/api/temas').flush([topic]);
    await pending;
    expect(TestBed.inject(ForumStore).notice()?.error).toBe(false);
  });
  it('motivo vacio no envia decision y 400 muestra mensaje de campo', async () => {
    await login();
    const page = await moderation();
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector<HTMLButtonElement>('[data-action="select-decision"]')!
      .click();
    page.form.controls.reason.setValue(' ');
    await page.submit();
    http.expectNone(() => true);
    page.form.controls.reason.setValue('Motivo valido');
    const pending = page.submit();
    http
      .expectOne('/api/moderacion/temas/81')
      .flush(
        { detail: 'Revisa el motivo', errors: { motivo: 'Motivo rechazado' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Motivo rechazado');
  });
  it('un refresco fallido posterior no anuncia que fallo una decision confirmada', async () => {
    await login();
    const page = await moderation();
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector<HTMLButtonElement>('[data-action="select-decision"]')!
      .click();
    page.form.controls.reason.setValue('Restaurar');
    const pending = page.submit();
    http.expectOne('/api/moderacion/temas/81').flush({ ...decision, baneado: false });
    await vi.waitFor(() =>
      http
        .expectOne('/api/moderacion/decisiones')
        .flush({ detail: 'Fallo al recargar' }, { status: 503, statusText: 'Unavailable' }),
    );
    http.expectOne('/api/temas').flush([topic]);
    await pending;
    expect(TestBed.inject(ForumStore).notice()?.error).toBe(false);
    expect(TestBed.inject(ModerationStore).error()).toBe('Fallo al recargar');
  });
  it('rol se confirma en formulario independiente y un conflicto conserva el dato previo', async () => {
    await login();
    const page = await users();
    page.edit(1);
    page.roleForm.controls.role.setValue('USUARIO');
    const confirm = TestBed.inject(Confirmation);
    const cancelled = page.saveRole();
    confirm.answer(false);
    await cancelled;
    http.expectNone(() => true);
    const pending = page.saveRole();
    confirm.answer(true);
    await vi.waitFor(() =>
      http
        .expectOne('/api/usuarios/1/rol')
        .flush(
          { detail: 'El ultimo administrador no puede perder su rol' },
          { status: 409, statusText: 'Conflict' },
        ),
    );
    await pending;
    expect(account.currentUser()?.role).toBe('ADMINISTRADOR');
    expect(TestBed.inject(ForumStore).notice()?.text).toContain('ultimo administrador');
    http.expectNone('/api/usuarios/1');
  });
  it('cambiar seleccion mientras se confirma un rol cancela la accion anterior', async () => {
    await login();
    const page = await users();
    page.edit(91);
    page.roleForm.controls.role.setValue('ADMINISTRADOR');
    const pending = page.saveRole();
    page.edit(1);
    TestBed.inject(Confirmation).answer(true);
    await pending;
    http.expectNone((req) => req.method === 'PUT');
  });
  it('guardar no descarta datos nuevos escritos mientras esperaba respuesta', async () => {
    await login();
    const page = await users();
    page.edit(91);
    page.form.patchValue({ name: 'Version enviada' });
    const saving = page.save();
    const request = http.expectOne('/api/usuarios/91');
    page.form.patchValue({ name: 'Borrador nuevo' });
    request.flush({ ...user, nombre: 'Version enviada' });
    await saving;
    expect(page.showForm()).toBe(true);
    expect(page.form.controls.name.value).toBe('Borrador nuevo');
    expect(TestBed.inject(ForumStore).notice()?.text).toContain('sin guardar');
  });
  it('guardado de una pagina abandonada no recarga moderacion sobre otra ruta', async () => {
    await login();
    const page = await moderation();
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector<HTMLButtonElement>('[data-action="select-decision"]')!
      .click();
    page.form.controls.reason.setValue('Restaurar');
    const saving = page.submit();
    const savedRequest = http.expectOne('/api/moderacion/temas/81');
    await users();
    savedRequest.flush({ ...decision, baneado: false });
    await saving;
    expect(TestBed.inject(Router).url).toBe('/usuarios');
    http.expectNone('/api/moderacion/decisiones');
    http.expectNone('/api/temas');
  });
});
