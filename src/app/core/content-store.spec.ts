import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentStore } from './content-store';
import { AccountStore } from './account-store';
const category = { id: 71, nombre: 'Oracle', descripcion: null };
const topic = {
  id: 81,
  titulo: 'Tema real',
  contenido: 'Contenido proveniente de Oracle.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-12T12:00:00Z',
};
const comment = {
  id: 101,
  temaId: 81,
  contenido: 'Comentario real',
  autorId: 91,
  fechaCreacion: topic.fechaCreacion,
};
describe('Estado remoto de Contenido', () => {
  let store: ContentStore;
  let account: AccountStore;
  let http: HttpTestingController;
  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    store = TestBed.inject(ContentStore);
    account = TestBed.inject(AccountStore);
    http = TestBed.inject(HttpTestingController);
    await account.init();
    const pending = account.login('api@example.test', 'Clave2026!');
    http.expectOne('/api/auth/login').flush({
      accessToken: 'token',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: { id: 91, nombre: 'Cuenta real', correo: 'api@example.test', rol: 'USUARIO' },
    });
    await pending;
    TestBed.tick();
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });
  async function detail() {
    const pending = store.loadTopic(81);
    http.expectOne('/api/categorias').flush([category]);
    http.expectOne('/api/temas/81').flush(topic);
    http.expectOne('/api/temas/81/comentarios').flush([comment]);
    await pending;
  }
  it('carga categorias y busqueda desde el servidor', async () => {
    const pending = store.loadFeed(' real ', 71);
    expect(store.loadingFeed()).toBe(true);
    http.expectOne('/api/categorias').flush([category]);
    http
      .expectOne((r) => r.url === '/api/temas' && r.params.get('texto') === 'real')
      .flush([topic]);
    await pending;
    expect(store.topics()[0].id).toBe(81);
    expect(store.category(71)?.name).toBe('Oracle');
    expect(store.loadingFeed()).toBe(false);
    expect(store.feedError()).toBeNull();
  });
  it('una respuesta de busqueda anterior no reemplaza el filtro reciente', async () => {
    const first = store.loadFeed('anterior', 0);
    const firstCats = http.expectOne('/api/categorias');
    const firstTopics = http.expectOne((r) => r.url === '/api/temas');
    const second = store.loadFeed('reciente', 0);
    http.expectOne('/api/categorias').flush([category]);
    http.expectOne((r) => r.url === '/api/temas').flush([{ ...topic, id: 82, titulo: 'Reciente' }]);
    await second;
    firstCats.flush([category]);
    firstTopics.flush([topic]);
    await first;
    expect(store.topics()[0].title).toBe('Reciente');
  });
  it('un fallo no deja resultados de una busqueda anterior ni carga eterna', async () => {
    await detail();
    const pending = store.loadFeed('', 0);
    http.expectOne('/api/categorias').flush([category]);
    http
      .expectOne('/api/temas')
      .flush(
        { detail: 'Moderacion temporalmente no disponible' },
        { status: 503, statusText: 'Unavailable' },
      );
    await pending;
    expect(store.topics()).toEqual([]);
    expect(store.feedError()).toContain('Moderacion');
    expect(store.loadingFeed()).toBe(false);
  });
  it('carga detalle y comentarios con autores remotos', async () => {
    await detail();
    expect(store.currentTopic()?.id).toBe(81);
    expect(store.comments()[0].id).toBe(101);
    expect(store.authorName(91)).toBe('Tú');
    expect(store.authorName(1)).toBe('Miembro #1');
  });
  it('un detalle 404 limpia el tema anterior y permite informar el error', async () => {
    await detail();
    const pending = store.loadTopic(82);
    expect(store.currentTopic()).toBeNull();
    http.expectOne('/api/categorias').flush([category]);
    http.expectOne('/api/temas/82').flush({}, { status: 404, statusText: 'Not Found' });
    http.expectOne('/api/temas/82/comentarios').flush([], { status: 200, statusText: 'OK' });
    await pending;
    expect(store.currentTopic()).toBeNull();
    expect(store.comments()).toEqual([]);
    expect(store.detailError()).toBeTruthy();
  });
  it('un detalle anterior no sobrescribe el tema de otra ruta', async () => {
    const old = store.loadTopic(81);
    const cats = http.expectOne('/api/categorias');
    const oldTopic = http.expectOne('/api/temas/81');
    const oldComments = http.expectOne('/api/temas/81/comentarios');
    const recent = store.loadTopic(82);
    http.expectOne('/api/categorias').flush([category]);
    http.expectOne('/api/temas/82').flush({ ...topic, id: 82 });
    http.expectOne('/api/temas/82/comentarios').flush([]);
    await recent;
    cats.flush([category]);
    oldTopic.flush(topic);
    oldComments.flush([comment]);
    await old;
    expect(store.currentTopic()?.id).toBe(82);
    expect(store.comments()).toEqual([]);
  });
  it('logout limpia las conversaciones y una respuesta pendiente no las restaura', async () => {
    await detail();
    const pending = store.loadFeed();
    const cats = http.expectOne('/api/categorias');
    const topics = http.expectOne('/api/temas');
    account.logout();
    TestBed.tick();
    expect(store.currentTopic()).toBeNull();
    expect(store.comments()).toEqual([]);
    cats.flush([category]);
    topics.flush([topic]);
    await pending;
    expect(store.topics()).toEqual([]);
  });
  it('401 de Contenido invalida la cuenta y sus datos', async () => {
    await detail();
    const pending = store.loadFeed();
    http.expectOne('/api/categorias').flush([category]);
    http.expectOne('/api/temas').flush({}, { status: 401, statusText: 'Unauthorized' });
    await pending;
    TestBed.tick();
    expect(account.currentUser()).toBeNull();
    expect(store.currentTopic()).toBeNull();
  });
  it('guarda tema solo tras confirmacion y rechaza otro autor', async () => {
    const input = { title: 'Tema real', content: topic.contenido, categoryId: 71 };
    const pending = store.saveTopic(input);
    http.expectOne('/api/temas').flush(topic);
    expect((await pending).id).toBe(81);
    const bad = expect(store.saveTopic(input, 81)).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas/81').flush({ ...topic, autorId: 1 });
    await bad;
  });
  it('comentario nuevo y editado actualizan solo el detalle actual', async () => {
    await detail();
    const saved = store.saveComment(81, 'Nuevo');
    expect(store.comments()).toHaveLength(1);
    http.expectOne('/api/temas/81/comentarios').flush({ ...comment, id: 102, contenido: 'Nuevo' });
    await saved;
    expect(store.comments()).toHaveLength(2);
    const edited = store.saveComment(81, 'Editado', 102);
    http.expectOne('/api/comentarios/102').flush({ ...comment, id: 102, contenido: 'Editado' });
    await edited;
    expect(store.comments()[1].content).toBe('Editado');
  });
  it('un comentario rechazado no aparece y no pierde el texto previo', async () => {
    await detail();
    const pending = expect(store.saveComment(81, 'Rechazado', 101)).rejects.toMatchObject({
      status: 403,
    });
    http.expectOne('/api/comentarios/101').flush({}, { status: 403, statusText: 'Forbidden' });
    await pending;
    expect(store.comments()[0].content).toBe(comment.contenido);
  });
  it('elimina solo despues de confirmacion HTTP y conserva ante conflicto', async () => {
    await detail();
    const remove = store.deleteComment(101);
    expect(store.comments()).toHaveLength(1);
    http.expectOne('/api/comentarios/101').flush(null, { status: 204, statusText: 'No Content' });
    await remove;
    expect(store.comments()).toEqual([]);
    const denied = expect(store.deleteTopic(81)).rejects.toMatchObject({ status: 409 });
    http.expectOne('/api/temas/81').flush({}, { status: 409, statusText: 'Conflict' });
    await denied;
    expect(store.currentTopic()?.id).toBe(81);
    const deleted = store.deleteTopic(81);
    http.expectOne('/api/temas/81').flush(null, { status: 204, statusText: 'No Content' });
    await deleted;
    expect(store.currentTopic()).toBeNull();
  });
  it('una mutacion posterior a logout no restaura datos', async () => {
    await detail();
    const pending = expect(store.saveComment(81, 'Tarde')).rejects.toMatchObject({ status: 401 });
    account.logout();
    TestBed.tick();
    http.expectOne('/api/temas/81/comentarios').flush({ ...comment, id: 102 });
    await pending;
    expect(store.comments()).toEqual([]);
  });
  it('carga categorias para publicar y no recurre a semilla si falla', async () => {
    const pending = store.loadCategories();
    http.expectOne('/api/categorias').flush([category]);
    await pending;
    expect(store.categories()[0].id).toBe(71);
    const failed = store.loadCategories();
    http.expectOne('/api/categorias').error(new ProgressEvent('error'));
    await failed;
    expect(store.detailError()).toBeTruthy();
    expect(store.categories()).toEqual([]);
  });
  it('un error previo no oculta el 401 de otra peticion paralela', async () => {
    const pending = store.loadTopic(81);
    http.expectOne('/api/categorias').flush({}, { status: 503, statusText: 'Unavailable' });
    await pending;
    expect(account.currentUser()).not.toBeNull();
    http.expectOne('/api/temas/81').flush({}, { status: 401, statusText: 'Unauthorized' });
    http.expectOne('/api/temas/81/comentarios').flush([]);
    await vi.waitFor(() => expect(account.currentUser()).toBeNull());
    TestBed.tick();
    expect(store.currentTopic()).toBeNull();
  });
});
