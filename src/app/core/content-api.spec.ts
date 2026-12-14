import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentApi } from './content-api';

export const categoryDto = {
  id: 71,
  nombre: 'Categoria Oracle',
  descripcion: 'Conversaciones reales',
};
export const topicDto = {
  id: 81,
  titulo: 'Tema Oracle',
  contenido: 'Un contenido que proviene del servidor.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-12T12:00:00Z',
};
export const commentDto = {
  id: 101,
  temaId: 81,
  contenido: 'Comentario remoto',
  autorId: 91,
  fechaCreacion: '2026-12-12T12:10:00Z',
};

describe('Contrato HTTP de Contenido', () => {
  let api: ContentApi;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ContentApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });
  it('lee categorias con Bearer y adapta sin asociar IDs de la semilla', async () => {
    const pending = api.categories('token');
    const request = http.expectOne('/api/categorias');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token');
    request.flush([categoryDto]);
    expect(await pending).toEqual([
      { id: 71, name: categoryDto.nombre, description: categoryDto.descripcion, icon: '✧' },
    ]);
  });
  it('envia filtros al servidor con parametros escapados y sin token en URL', async () => {
    const pending = api.topics(' ideas & preguntas ', 71, 'token');
    const request = http.expectOne((r) => r.url === '/api/temas');
    expect(request.request.params.get('texto')).toBe('ideas & preguntas');
    expect(request.request.params.get('categoriaId')).toBe('71');
    expect(request.request.urlWithParams).not.toContain('token');
    request.flush([topicDto]);
    expect(await pending).toEqual([
      {
        id: 81,
        title: topicDto.titulo,
        content: topicDto.contenido,
        categoryId: 71,
        authorId: 91,
        createdAt: topicDto.fechaCreacion,
      },
    ]);
  });
  it('omite filtro de categoria cero y texto vacio', async () => {
    const pending = api.topics('', 0, 'token');
    const request = http.expectOne('/api/temas');
    expect(request.request.params.keys()).toEqual([]);
    request.flush([]);
    expect(await pending).toEqual([]);
  });
  it('consulta tema y comentarios del detalle', async () => {
    const topic = api.topic(81, 'token');
    http.expectOne('/api/temas/81').flush(topicDto);
    expect((await topic).id).toBe(81);
    const comments = api.comments(81, 'token');
    http.expectOne('/api/temas/81/comentarios').flush([commentDto]);
    expect((await comments)[0].topicId).toBe(81);
  });
  it('publica solo titulo, contenido y categoria; el servidor asigna autor e ID', async () => {
    const input = {
      title: ' Tema nuevo ',
      content: ' Contenido real ',
      categoryId: 71,
      authorId: 1,
      role: 'ADMINISTRADOR',
    };
    const pending = api.saveTopic(input, undefined, 'token');
    const request = http.expectOne('/api/temas');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      titulo: 'Tema nuevo',
      contenido: ' Contenido real ',
      categoriaId: 71,
    });
    request.flush(topicDto, { status: 201, statusText: 'Created' });
    expect((await pending).authorId).toBe(91);
  });
  it('edita un tema por PUT sin reenviar autor ni fecha', async () => {
    const pending = api.saveTopic(
      { title: 'Otro titulo', content: 'Nuevo contenido', categoryId: 71 },
      81,
      'token',
    );
    const request = http.expectOne('/api/temas/81');
    expect(request.request.method).toBe('PUT');
    request.flush(topicDto);
    expect((await pending).id).toBe(81);
  });
  it('crea y edita comentarios con contenido como unico campo', async () => {
    const create = api.saveComment(81, 'Comentario remoto', undefined, 'token');
    const post = http.expectOne('/api/temas/81/comentarios');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ contenido: 'Comentario remoto' });
    post.flush(commentDto);
    await create;
    const edit = api.saveComment(81, 'Editado', 101, 'token');
    const put = http.expectOne('/api/comentarios/101');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ contenido: 'Editado' });
    put.flush({ ...commentDto, contenido: 'Editado' });
    expect((await edit).content).toBe('Editado');
  });
  it('elimina tema y comentario solo despues de HTTP 204', async () => {
    const topic = api.deleteTopic(81, 'token');
    const request = http.expectOne('/api/temas/81');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await topic;
    const comment = api.deleteComment(101, 'token');
    http.expectOne('/api/comentarios/101').flush(null, { status: 204, statusText: 'No Content' });
    await comment;
  });
  it.each([400, 401, 403, 404, 409, 503])(
    'conserva el estado y detalle de error HTTP %s',
    async (status) => {
      const pending = expect(api.topic(81, 'token')).rejects.toMatchObject({
        status,
        message: 'Operacion rechazada',
        fields: { titulo: 'Revisar titulo' },
      });
      http
        .expectOne('/api/temas/81')
        .flush(
          { detail: 'Operacion rechazada', errors: { titulo: 'Revisar titulo' } },
          { status, statusText: 'Error' },
        );
      await pending;
    },
  );
  it.each([
    null,
    {},
    [null],
    [{ ...topicDto, autorId: 0 }],
    [{ ...topicDto, categoriaId: '71' }],
    [{ ...topicDto, fechaCreacion: 'invalida' }],
    [{ ...topicDto, titulo: '' }],
  ])('rechaza listas o temas malformados: %j', async (body) => {
    const pending = expect(api.topics('', 0, 'token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas').flush(body);
    await pending;
  });
  it('rechaza categorias malformadas', async () => {
    const pending = expect(api.categories('token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/categorias').flush([{ ...categoryDto, nombre: 5 }]);
    await pending;
  });
  it('rechaza un tema con ID distinto al solicitado', async () => {
    const pending = expect(api.topic(81, 'token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas/81').flush({ ...topicDto, id: 82 });
    await pending;
  });
  it('rechaza comentarios de otro tema o con DTO incompleto', async () => {
    const pending = expect(api.comments(81, 'token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas/81/comentarios').flush([{ ...commentDto, temaId: 82 }]);
    await pending;
    const other = expect(api.comments(81, 'token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas/81/comentarios').flush([{ ...commentDto, contenido: null }]);
    await other;
  });
  it('rechaza guardados que devuelven otro ID o padre', async () => {
    const topic = expect(
      api.saveTopic(
        { title: 'Tema nuevo', content: 'Nuevo contenido', categoryId: 71 },
        81,
        'token',
      ),
    ).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/temas/81').flush({ ...topicDto, id: 82 });
    await topic;
    const comment = expect(api.saveComment(81, 'Texto', 101, 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/comentarios/101').flush({ ...commentDto, id: 102 });
    await comment;
  });
  it('informa red caida y timeout sin devolver listas ficticias', async () => {
    const failed = expect(api.categories('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/categorias').error(new ProgressEvent('error'));
    await failed;
    vi.useFakeTimers();
    const slow = expect(api.categories('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/categorias');
    await vi.advanceTimersByTimeAsync(12000);
    await slow;
  });
});
