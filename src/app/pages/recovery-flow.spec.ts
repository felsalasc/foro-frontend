import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FormGroup } from '@angular/forms';
import { Location } from '@angular/common';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { AccountStore } from '../core/account-store';
import { ForumStore } from '../core/forum-store';
import { Auth } from './auth';
interface ResetLike {
  form: FormGroup;
  submit(): Promise<void>;
  done(): boolean;
  error(): string | null;
}
const token = 'A'.repeat(43);
describe('Recuperación real por HTTP', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    http = TestBed.inject(HttpTestingController);
    await Promise.all([TestBed.inject(AccountStore).init(), TestBed.inject(ForumStore).init()]);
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
  async function reset(fragment = 'token=' + token) {
    return (await harness.navigateByUrl(
      '/restablecer' + (fragment ? '#' + fragment : ''),
    )) as unknown as ResetLike;
  }
  it('solicita correo normalizado sin JWT y confirma solo tras202', async () => {
    const page = await harness.navigateByUrl('/recuperar', Auth);
    page.form.controls.email.setValue(' PERSONA@EXAMPLE.TEST ');
    const pending = page.submit();
    expect(page.sent()).toBe(false);
    const request = http.expectOne('/api/auth/recuperacion');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ correo: 'persona@example.test' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(null, { status: 202, statusText: 'Accepted' });
    await pending;
    harness.detectChanges();
    expect(page.sent()).toBe(true);
    expect(harness.routeNativeElement?.textContent).toContain('Solicitud recibida');
    expect(harness.routeNativeElement?.textContent).not.toContain('prototipo');
    expect(harness.routeNativeElement?.textContent).not.toContain('En una versión conectada');
  });
  it.each([200, 204, 429, 503])(
    'no anuncia solicitud recibida ante respuesta %s',
    async (status) => {
      const page = await harness.navigateByUrl('/recuperar', Auth);
      page.form.controls.email.setValue('persona@example.test');
      const pending = page.submit();
      http
        .expectOne('/api/auth/recuperacion')
        .flush(status >= 400 ? { detail: 'Inténtalo más tarde' } : null, {
          status,
          statusText: 'Test',
        });
      await pending;
      expect(page.sent()).toBe(false);
      expect(TestBed.inject(ForumStore).notice()?.error).toBe(true);
    },
  );
  it('correo inválido no solicita y formulario abandonado no cambia vista nueva', async () => {
    const page = await harness.navigateByUrl('/recuperar', Auth);
    page.form.controls.email.setValue('mal');
    await page.submit();
    http.expectNone('/api/auth/recuperacion');
    page.form.controls.email.setValue('persona@example.test');
    const pending = page.submit();
    const request = http.expectOne('/api/auth/recuperacion');
    await harness.navigateByUrl('/login', Auth);
    request.flush(null, { status: 202, statusText: 'Accepted' });
    await pending;
    expect(page.sent()).toBe(false);
  });
  it('captura token del fragmento sin consumir ni guardarlo y elimina URL visible', async () => {
    await reset();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Elige tu nueva contraseña');
    expect(TestBed.inject(Location).path(true)).not.toContain(token);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
    http.expectNone(() => true);
  });
  it.each(['', 'token=corto', 'token=' + token + '&token=' + token, 'otro=' + token])(
    'sin token único válido no permite restablecer: %s',
    async (fragment) => {
      const page = await reset(fragment);
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('Solicita un nuevo enlace');
      expect(typeof page.submit).toBe('function');
      await page.submit();
      http.expectNone('/api/auth/restablecer');
    },
  );
  it('valida nueva clave y confirmación antes del envío', async () => {
    const page = await reset();
    expect(page.form).toBeDefined();
    page.form.patchValue({ password: 'debil', confirm: 'otra' });
    await page.submit();
    http.expectNone('/api/auth/restablecer');
    expect(page.form.invalid).toBe(true);
  });
  it('restablece con204, limpia formulario y no inicia sesión', async () => {
    const page = await reset();
    expect(page.form).toBeDefined();
    page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
    const pending = page.submit();
    const request = http.expectOne('/api/auth/restablecer');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ token, passwordNuevo: 'NuevaS8!123' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    expect(page.done()).toBe(true);
    expect(page.form.get('password')?.value).toBe('');
    expect(TestBed.inject(AccountStore).currentUser()).toBeNull();
    http.expectNone('/api/auth/login');
  });
  it.each([200, 202])('restablecimiento exige204: %s', async (status) => {
    const page = await reset();
    expect(page.form).toBeDefined();
    page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
    const pending = page.submit();
    http.expectOne('/api/auth/restablecer').flush(null, { status, statusText: 'Test' });
    await pending;
    expect(page.done()).toBe(false);
    expect(page.error()).toBeTruthy();
  });
  it('token vencido muestra rechazo y error por campo se conserva', async () => {
    const page = await reset();
    expect(page.form).toBeDefined();
    page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
    let pending = page.submit();
    http
      .expectOne('/api/auth/restablecer')
      .flush(
        { errors: { passwordNuevo: 'Elige otra clave' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    expect(page.form.get('password')?.errors?.['server']).toBe('Elige otra clave');
    page.form.patchValue({ password: 'OtraS8!123', confirm: 'OtraS8!123' });
    pending = page.submit();
    http
      .expectOne('/api/auth/restablecer')
      .flush(
        { detail: 'El enlace no es válido o venció. Solicita uno nuevo.' },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    expect(page.error()).toContain('enlace');
    expect(page.done()).toBe(false);
  });
  it.each(['token=' + token, ''])(
    'un segundo enlace reemplaza el anterior en la misma ruta: %s',
    async (first) => {
      const page = await reset(first);
      const next = 'B'.repeat(43);
      const reused = await reset('token=' + next);
      expect(reused).toBe(page);
      expect(TestBed.inject(Location).path(true)).not.toContain(next);
      page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
      const pending = page.submit();
      const request = http.expectOne('/api/auth/restablecer');
      expect(request.request.body.token).toBe(next);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await pending;
    },
  );
  it('respuesta de otro enlace no cambia el estado del enlace nuevo pendiente', async () => {
    const page = await reset();
    page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
    const first = page.submit();
    const oldRequest = http.expectOne('/api/auth/restablecer');
    const next = 'B'.repeat(43);
    await reset('token=' + next);
    page.form.patchValue({ password: 'OtraS8!123', confirm: 'OtraS8!123' });
    const second = page.submit();
    const newRequest = http.expectOne('/api/auth/restablecer');
    expect(newRequest.request.body.token).toBe(next);
    oldRequest.flush(null, { status: 204, statusText: 'No Content' });
    await first;
    expect(page.done()).toBe(false);
    expect(page.form.get('password')?.value).toBe('OtraS8!123');
    newRequest.flush(null, { status: 204, statusText: 'No Content' });
    await second;
    expect(page.done()).toBe(true);
  });
  it('una respuesta tardía no anuncia éxito en una pantalla abandonada', async () => {
    const page = await reset();
    expect(page.form).toBeDefined();
    page.form.patchValue({ password: 'NuevaS8!123', confirm: 'NuevaS8!123' });
    const pending = page.submit();
    const request = http.expectOne('/api/auth/restablecer');
    await harness.navigateByUrl('/login', Auth);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    expect(page.done()).toBe(false);
    expect(TestBed.inject(Location).path()).toBe('/login');
  });
});
