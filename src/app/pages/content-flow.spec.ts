import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app.routes';
import { AccountStore } from '../core/account-store';
import { ForumStore } from '../core/forum-store';
import { ContentStore } from '../core/content-store';
import { Confirmation } from '../shared/confirm-dialog';
import { Home } from './home';
import { Auth } from './auth';
import { TopicEditor } from './topic-editor';
import { TopicPage } from './topic';
const user = { id: 91, nombre: 'Cuenta Oracle', correo: 'api@example.test', rol: 'USUARIO' };
const category = { id: 71, nombre: 'Desde Oracle', descripcion: 'Categoria remota' };
const topic = {
  id: 81,
  titulo: 'Tema remoto desde Oracle',
  contenido: 'El contenido se carga por API.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-12T12:00:00Z',
};
const comment = {
  id: 101,
  temaId: 81,
  contenido: 'Comentario remoto',
  autorId: 91,
  fechaCreacion: topic.fechaCreacion,
};
describe('Recorridos de Contenido por API', () => {
  let account: AccountStore;
  let http: HttpTestingController;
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
      TestBed.resetTestingModule();
    }
  });
  async function login() {
    const pending = account.login(user.correo, 'Clave2026!');
    http
      .expectOne('/api/auth/login')
      .flush({ accessToken: 'token', tokenType: 'Bearer', expiresIn: 900, usuario: user });
    await pending;
  }
  async function identity() {
    await vi.waitFor(() => http.expectOne('/api/auth/me').flush(user));
  }
  async function flushDetail(value = topic, comments = [comment]) {
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    http.expectOne('/api/temas/' + value.id).flush(value);
    http.expectOne('/api/temas/' + value.id + '/comentarios').flush(comments);
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
  }
  async function detail(value = topic, comments = [comment]) {
    const pending = harness.navigateByUrl('/temas/' + value.id, TopicPage);
    await identity();
    await flushDetail(value, comments);
    return pending;
  }
  it('portada anonima invita a entrar sin presentar conversaciones ficticias', async () => {
    await harness.navigateByUrl('/', Home);
    expect(harness.routeNativeElement?.textContent).toContain('Inicia sesión');
    expect(harness.routeNativeElement?.textContent).not.toContain('¿Qué herramienta');
    http.expectNone(() => true);
  });
  it.each(['/publicar', '/temas/81', '/temas/81/editar'])(
    'protege la ruta de contenido %s antes de llamar API',
    async (url) => {
      await harness.navigateByUrl(url, Auth);
      expect(TestBed.inject(Router).url).toContain('/login?returnUrl=');
      http.expectNone(() => true);
    },
  );
  it('inicio carga categorias y busqueda remotas y envia filtros', async () => {
    await login();
    const pending = harness.navigateByUrl('/', Home);
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    http.expectOne('/api/temas').flush([topic]);
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingFeed()).toBe(false));
    await pending;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Desde Oracle');
    expect(harness.routeNativeElement?.textContent).toContain(topic.titulo);
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('#search')!;
    input.value = 'pregunta';
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    const request = http.expectOne((r) => r.url === '/api/temas');
    expect(request.request.params.get('texto')).toBe('pregunta');
    request.flush([]);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No encontramos conversaciones');
  });
  it('publica un tema y navega al detalle devuelto por el servidor', async () => {
    await login();
    const opening = harness.navigateByUrl('/publicar', TopicEditor);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    const page = await opening;
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
    page.form.setValue({ title: topic.titulo, content: topic.contenido, categoryId: 71 });
    const saved = page.submit();
    const request = http.expectOne('/api/temas');
    expect(request.request.method).toBe('POST');
    request.flush(topic, { status: 201, statusText: 'Created' });
    await identity();
    await flushDetail();
    await saved;
    expect(TestBed.inject(Router).url).toBe('/temas/81');
  });
  it('edita solo su tema con PUT y recarga el detalle', async () => {
    await login();
    const opening = harness.navigateByUrl('/temas/81/editar', TopicEditor);
    await identity();
    await flushDetail();
    const page = await opening;
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
    expect(page.form.controls.title.value).toBe(topic.titulo);
    page.form.controls.title.setValue('Titulo editado');
    const saved = page.submit();
    const request = http.expectOne('/api/temas/81');
    expect(request.request.method).toBe('PUT');
    request.flush({ ...topic, titulo: 'Titulo editado' });
    await identity();
    await flushDetail({ ...topic, titulo: 'Titulo editado' });
    await saved;
    expect(TestBed.inject(Router).url).toBe('/temas/81');
  });
  it('no ofrece editar otro autor aunque el motor de demo tenga el mismo ID', async () => {
    await login();
    const page = await detail({ ...topic, autorId: 1 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Miembro #1');
    expect(harness.routeNativeElement?.textContent).not.toContain('Editar tema');
    expect(TestBed.inject(ForumStore).engine.currentUser).toBeNull();
    const before = TestBed.inject(ContentStore).comments().length;
    page.form.controls.content.setValue('');
    await page.comment();
    expect(TestBed.inject(ContentStore).comments()).toHaveLength(before);
    http.expectNone(() => true);
  });
  it('comenta y edita solo despues de respuesta HTTP; valida campos vacios', async () => {
    await login();
    const page = await detail();
    page.form.controls.content.setValue('');
    await page.comment();
    http.expectNone(() => true);
    page.form.controls.content.setValue('Comentario nuevo');
    const saved = page.comment();
    http
      .expectOne('/api/temas/81/comentarios')
      .flush({ ...comment, id: 102, contenido: 'Comentario nuevo' });
    await saved;
    harness.detectChanges();
    expect(page.form.controls.content.value).toBe('');
    expect(harness.routeNativeElement?.textContent).toContain('Comentario nuevo');
    page.startEdit(102, 'Comentario nuevo');
    page.editForm.controls.content.setValue('Comentario editado');
    const edited = page.saveEdit();
    http
      .expectOne('/api/comentarios/102')
      .flush({ ...comment, id: 102, contenido: 'Comentario editado' });
    await edited;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Comentario editado');
    expect(page.editing()).toBeNull();
  });
  it('un comentario 403 conserva el texto y presenta el error', async () => {
    await login();
    const page = await detail();
    page.form.controls.content.setValue('Texto no guardado');
    const saved = page.comment();
    http
      .expectOne('/api/temas/81/comentarios')
      .flush({ detail: 'Operacion rechazada' }, { status: 403, statusText: 'Forbidden' });
    await saved;
    expect(page.form.controls.content.value).toBe('Texto no guardado');
    expect(TestBed.inject(ForumStore).notice()?.error).toBe(true);
  });
  it('confirmar elimina comentario por API y cancelar no realiza solicitudes', async () => {
    await login();
    const page = await detail();
    const confirm = TestBed.inject(Confirmation);
    const cancelled = page.deleteComment(101);
    confirm.answer(false);
    await cancelled;
    http.expectNone(() => true);
    const deleted = page.deleteComment(101);
    confirm.answer(true);
    await vi.waitFor(() =>
      http.expectOne('/api/comentarios/101').flush(null, { status: 204, statusText: 'No Content' }),
    );
    await deleted;
    expect(TestBed.inject(ContentStore).comments()).toEqual([]);
  });
  it('cambio de parametro en la misma ruta carga el nuevo tema', async () => {
    await login();
    await detail();
    const next = harness.navigateByUrl('/temas/82', TopicPage);
    await identity();
    await flushDetail({ ...topic, id: 82, titulo: 'Otro tema' }, []);
    await next;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Otro tema');
    expect(harness.routeNativeElement?.textContent).not.toContain('Comentario remoto');
  });
  it('503 presenta error y reintento sin conversaciones de la semilla', async () => {
    await login();
    const opening = harness.navigateByUrl('/temas/81', TopicPage);
    await identity();
    await vi.waitFor(() => http.expectOne('/api/categorias').flush([category]));
    http
      .expectOne('/api/temas/81')
      .flush(
        { detail: 'Servicio temporalmente no disponible' },
        { status: 503, statusText: 'Unavailable' },
      );
    http.expectOne('/api/temas/81/comentarios').flush([]);
    await vi.waitFor(() => expect(TestBed.inject(ContentStore).loadingDetail()).toBe(false));
    await opening;
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(
      'Servicio temporalmente no disponible',
    );
    expect(harness.routeNativeElement?.textContent).toContain('Reintentar');
    expect(harness.routeNativeElement?.textContent).not.toContain('¿Qué herramienta');
  });
  it('cambiar de tema cancela un borrado que aun esperaba confirmacion', async () => {
    await login();
    const page = await detail();
    const confirm = TestBed.inject(Confirmation);
    const deleting = page.deleteTopic();
    const next = harness.navigateByUrl('/temas/82', TopicPage);
    await identity();
    await flushDetail({ ...topic, id: 82 }, []);
    await next;
    confirm.answer(true);
    await Promise.resolve();
    http.expectNone((r) => r.method === 'DELETE');
    await deleting;
    expect(TestBed.inject(ContentStore).currentTopic()?.id).toBe(82);
  });
  it('una URL de edicion invalida no se convierte en formulario de creacion', async () => {
    await login();
    const opening = harness.navigateByUrl('/temas/0/editar', TopicEditor);
    await identity();
    const page = await opening;
    expect(page.allowed).toBe(false);
    http.expectNone(() => true);
    page.form.setValue({
      title: 'No debe publicarse',
      content: 'Contenido de prueba para URL invalida',
      categoryId: 71,
    });
    await page.submit();
    http.expectNone(() => true);
  });
});
