import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { AccountStore } from '../core/account-store';
import { ContentStore } from '../core/content-store';
import { ForumStore } from '../core/forum-store';
import { UserAdminStore } from '../core/user-admin-store';
import { Confirmation, ConfirmDialog } from '../shared/confirm-dialog';
import { Auth } from './auth';
import { Profile } from './profile';
import { Users } from './users';
import { TopicEditor } from './topic-editor';
import { TopicPage } from './topic';

const user = { id: 91, nombre: 'Persona API', correo: 'persona@example.test', rol: 'USUARIO' };
const category = { id: 71, nombre: 'Programación', descripcion: '' };
const topic = {
  id: 81,
  titulo: 'Tema de prueba',
  contenido: 'Contenido de prueba.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-13T12:00:00Z',
};
const comment = {
  id: 101,
  temaId: 81,
  contenido: 'Comentario de prueba',
  autorId: 91,
  fechaCreacion: topic.fechaCreacion,
};
describe('Validación general de formularios y contexto', () => {
  let http: HttpTestingController;
  let account: AccountStore;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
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
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });
  async function login(role = 'USUARIO') {
    const pending = account.login(user.correo, 'ClaveS8!123');
    http.expectOne('/api/auth/login').flush({
      accessToken: 'token',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: { ...user, rol: role },
    });
    await pending;
  }
  async function identity(role = 'USUARIO') {
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush({ ...user, rol: role }));
  }
  async function editor() {
    const pending = harness.navigateByUrl('/publicar', TopicEditor);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
    return pending;
  }
  async function detail() {
    const pending = harness.navigateByUrl('/temas/81', TopicPage);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    http.expectOne('/api/temas/81').flush(topic);
    http
      .expectOne('/api/temas/81/comentarios')
      .flush([comment, { ...comment, id: 102, contenido: 'Segundo comentario' }]);
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
    return pending;
  }
  it('registro acepta nombre de un carácter conforme al contrato y rechaza blancos', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.patchValue({
      name: 'X',
      email: user.correo,
      password: 'ClaveS8!123',
      confirm: 'ClaveS8!123',
    });
    expect(page.form.valid).toBe(true);
    page.form.controls.name.setValue('   ');
    expect(page.form.controls.name.invalid).toBe(true);
    page.form.controls.name.setValue('A'.repeat(101));
    expect(page.form.controls.name.invalid).toBe(true);
  });
  it('perfil y administración permiten el mismo mínimo de nombre', async () => {
    await login();
    let pending = harness.navigateByUrl('/perfil', Profile);
    await identity();
    const profile = await pending;
    profile.form.controls.name.setValue('X');
    expect(profile.form.valid).toBe(true);
    await login('ADMINISTRADOR');
    const opening = harness.navigateByUrl('/usuarios', Users);
    await identity('ADMINISTRADOR');
    await vi.waitFor(() =>
      http.expectOne('/api/usuarios').flush([{ ...user, rol: 'ADMINISTRADOR' }]),
    );
    await vi.waitFor(() => expect(TestBed.inject(UserAdminStore).loading()).toBe(false));
    const users = await opening;
    users.edit();
    harness.detectChanges();
    users.form.setValue({ name: 'X', email: 'otra@example.test', password: 'ClaveS8!123' });
    expect(users.form.valid).toBe(true);
  });
  it('editor admite título1–200 y texto1–10000, rechazando blancos/excesos', async () => {
    await login();
    const page = await editor();
    page.form.setValue({ title: 'X', content: 'Y', categoryId: 71 });
    expect(page.form.valid).toBe(true);
    page.form.controls.title.setValue('A'.repeat(200));
    expect(page.form.controls.title.valid).toBe(true);
    page.form.controls.title.setValue('A'.repeat(201));
    expect(page.form.controls.title.invalid).toBe(true);
    page.form.patchValue({ title: 'A', content: 'x'.repeat(10001) });
    expect(page.form.invalid).toBe(true);
    page.form.controls.content.setValue('   ');
    expect(page.form.invalid).toBe(true);
  });
  it('el formulario del tema queda protegido mientras se guarda', async () => {
    await login();
    const page = await editor();
    page.form.setValue({ title: topic.titulo, content: topic.contenido, categoryId: 71 });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const pending = page.submit();
    const request = http.expectOne('/api/temas');
    harness.detectChanges();
    const disabled = harness.routeNativeElement?.querySelector('fieldset')?.disabled;
    request.flush(topic, { status: 201, statusText: 'Created' });
    await pending;
    expect(disabled).toBe(true);
  });
  it('guardar un tema abandonado no redirige a su detalle', async () => {
    await login();
    const page = await editor();
    page.form.setValue({ title: topic.titulo, content: topic.contenido, categoryId: 71 });
    const pending = page.submit();
    const request = http.expectOne('/api/temas');
    await harness.navigateByUrl('/login', Auth);
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    request.flush(topic, { status: 201, statusText: 'Created' });
    await pending;
    expect(navigation).not.toHaveBeenCalled();
  });
  it.each([200, 400])(
    'respuesta antigua no afecta editor reabierto del mismo tema: %s',
    async (status) => {
      await login();
      async function editTopic(id: number) {
        const pending = harness.navigateByUrl('/temas/' + id + '/editar', TopicEditor);
        await identity();
        await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
        http.expectOne('/api/temas/' + id).flush({ ...topic, id });
        http.expectOne('/api/temas/' + id + '/comentarios').flush([]);
        await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
        return pending;
      }
      const page = await editTopic(81);
      page.form.controls.title.setValue('Titulo enviado antes de salir');
      const pending = page.submit();
      const request = http.expectOne('/api/temas/81');
      expect(await editTopic(82)).toBe(page);
      expect(await editTopic(81)).toBe(page);
      const navigation = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      request.flush(
        status === 200
          ? topic
          : {
              detail: 'Datos invalidos anteriores',
              errors: { titulo: 'Titulo anterior rechazado' },
            },
        { status, statusText: 'Test' },
      );
      await pending;
      expect(navigation).not.toHaveBeenCalled();
      expect(page.form.controls.title.errors?.['server']).toBeUndefined();
    },
  );
  it('login abandonado no redirige desde otro formulario', async () => {
    const page = await harness.navigateByUrl('/login', Auth);
    page.form.patchValue({ email: user.correo, password: 'ClaveS8!123' });
    const pending = page.submit();
    const request = http.expectOne('/api/auth/login');
    await harness.navigateByUrl('/recuperar', Auth);
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    request.flush({ accessToken: 'token', tokenType: 'Bearer', expiresIn: 900, usuario: user });
    await pending;
    expect(navigation).not.toHaveBeenCalled();
  });
  it.each(['route', 'session'])(
    'confirmación antigua de comentario no borra después de cambiar %s',
    async (kind) => {
      await login();
      const page = await detail();
      const pending = page.deleteComment(101);
      if (kind === 'route') await harness.navigateByUrl('/login', Auth);
      else await login();
      TestBed.inject(Confirmation).answer(true);
      await Promise.resolve();
      await Promise.resolve();
      const unexpected = http.match((r) => r.method === 'DELETE');
      unexpected.forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
      await pending;
      expect(unexpected).toHaveLength(0);
    },
  );
  it('publicar un comentario conserva el borrador escrito durante la solicitud', async () => {
    await login();
    const page = await detail();
    page.form.controls.content.setValue('Primer aporte');
    const pending = page.comment();
    const request = http.expectOne('/api/temas/81/comentarios');
    page.form.controls.content.setValue('Otro aporte pendiente');
    request.flush(
      { ...comment, id: 103, contenido: 'Primer aporte' },
      { status: 201, statusText: 'Created' },
    );
    await pending;
    expect(page.form.controls.content.value).toBe('Otro aporte pendiente');
  });
  it('guardar una edición no cierra el comentario seleccionado después', async () => {
    await login();
    const page = await detail();
    page.startEdit(101, comment.contenido);
    page.editForm.controls.content.setValue('Primero actualizado');
    const pending = page.saveEdit();
    const request = http.expectOne('/api/comentarios/101');
    page.startEdit(102, 'Segundo comentario');
    request.flush({ ...comment, contenido: 'Primero actualizado' });
    await pending;
    expect(page.editing()).toBe(102);
    expect(page.editForm.controls.content.value).toBe('Segundo comentario');
  });
  it('edición de comentario muestra el error del campo enviado', async () => {
    await login();
    const page = await detail();
    page.startEdit(101, comment.contenido);
    const pending = page.saveEdit();
    http
      .expectOne('/api/comentarios/101')
      .flush(
        { detail: 'Revise los campos', errors: { contenido: 'Contenido rechazado' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await pending;
    expect(page.editForm.controls.content.errors?.['server']).toBe('Contenido rechazado');
  });
  it('una segunda confirmación no reemplaza la pendiente', async () => {
    const confirmation = TestBed.inject(Confirmation);
    const first = confirmation.ask('Primera', 'Primero');
    const original = confirmation.request()!;
    const second = confirmation.ask('Segunda', 'Segundo');
    const visibleTitle = confirmation.request()?.title;
    confirmation.answer(true);
    original.resolve(true);
    expect(await first).toBe(true);
    expect(await second).toBe(false);
    expect(visibleTitle).toBe('Primera');
  });
  it('destruir el diálogo antes del microtask no intenta abrirlo', async () => {
    const fixture = TestBed.createComponent(ConfirmDialog);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    const show = vi.fn();
    Object.defineProperty(dialog, 'showModal', { value: show, configurable: true });
    const confirmation = TestBed.inject(Confirmation);
    const pending = confirmation.ask('Prueba', 'Contenido');
    const original = confirmation.request()!;
    fixture.detectChanges();
    fixture.destroy();
    await Promise.resolve();
    original.resolve(false);
    await pending;
    expect(show).not.toHaveBeenCalled();
  });
});
