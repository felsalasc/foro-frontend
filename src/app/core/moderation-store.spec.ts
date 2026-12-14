import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccountStore } from './account-store';
import { ModerationStore } from './moderation-store';
const admin = { id: 1, nombre: 'Admin', correo: 'admin@example.test', rol: 'ADMINISTRADOR' };
const topic = {
  id: 81,
  titulo: 'Tema visible',
  contenido: 'Contenido real del servidor.',
  categoriaId: 71,
  autorId: 91,
  fechaCreacion: '2026-12-13T12:00:00Z',
};
const comment = {
  id: 101,
  temaId: 81,
  contenido: 'Comentario real',
  autorId: 91,
  fechaCreacion: topic.fechaCreacion,
};
const decision = {
  id: 41,
  tipo: 'TEMA',
  recursoId: 81,
  baneado: true,
  motivo: 'Normas de comunidad',
  administradorId: 1,
  fechaDecision: topic.fechaCreacion,
};
describe('Estado de Moderacion remota', () => {
  let store: ModerationStore;
  let account: AccountStore;
  let http: HttpTestingController;
  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    store = TestBed.inject(ModerationStore);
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
    http.expectOne('/api/moderacion/decisiones').flush([]);
    http.expectOne('/api/temas').flush([topic]);
    await pending;
  }
  async function comments() {
    const pending = store.loadComments(81);
    http.expectOne('/api/temas/81/comentarios').flush([comment]);
    await pending;
  }
  it('carga decisiones actuales y temas visibles con API separadas', async () => {
    const pending = store.load('TEMA', true);
    http
      .expectOne(
        (r) => r.url === '/api/moderacion/decisiones' && r.params.get('baneado') === 'true',
      )
      .flush([decision]);
    http.expectOne('/api/temas').flush([]);
    await pending;
    expect(store.decisions()[0].banned).toBe(true);
    expect(store.topics()).toEqual([]);
    expect(store.loading()).toBe(false);
  });
  it('una respuesta de filtro anterior no reemplaza la seleccion actual', async () => {
    const old = store.load('TEMA', true);
    const oldD = http.expectOne((r) => r.url === '/api/moderacion/decisiones');
    const oldT = http.expectOne('/api/temas');
    const recent = store.load('COMENTARIO', false);
    http.expectOne((r) => r.url === '/api/moderacion/decisiones').flush([]);
    http.expectOne('/api/temas').flush([topic]);
    await recent;
    oldD.flush([decision]);
    oldT.flush([]);
    await old;
    expect(store.decisions()).toEqual([]);
    expect(store.topics()[0].id).toBe(81);
  });
  it('un fallo limpia resultados anteriores y presenta error', async () => {
    await loaded();
    const pending = store.load();
    http
      .expectOne('/api/moderacion/decisiones')
      .flush({ detail: 'Moderacion no disponible' }, { status: 503, statusText: 'Unavailable' });
    http.expectOne('/api/temas').flush([topic]);
    await pending;
    expect(store.topics()).toEqual([]);
    expect(store.error()).toBeTruthy();
  });
  it('carga comentarios solo del tema seleccionado e ignora respuesta vieja', async () => {
    await loaded();
    const old = store.loadComments(81);
    const oldReq = http.expectOne('/api/temas/81/comentarios');
    const recent = store.loadComments(82);
    http.expectOne('/api/temas/82/comentarios').flush([]);
    await recent;
    oldReq.flush([comment]);
    await old;
    expect(store.selectedTopicId()).toBe(82);
    expect(store.comments()).toEqual([]);
  });
  it('comentarios 404 no conservan la seleccion anterior', async () => {
    await loaded();
    await comments();
    const pending = store.loadComments(81);
    http
      .expectOne('/api/temas/81/comentarios')
      .flush({ detail: 'No disponible' }, { status: 404, statusText: 'Not Found' });
    await pending;
    expect(store.comments()).toEqual([]);
    expect(store.commentError()).toBeTruthy();
  });
  it('banea solo tras confirmacion y retira tema y comentarios visibles', async () => {
    await loaded();
    await comments();
    const pending = store.decide('TEMA', 81, true, 'Normas');
    expect(store.topics()).toHaveLength(1);
    http.expectOne('/api/moderacion/temas/81').flush(decision);
    await pending;
    expect(store.topics()).toEqual([]);
    expect(store.comments()).toEqual([]);
    expect(store.decisions()[0].banned).toBe(true);
  });
  it('restaurar tema no borra la decision independiente de un comentario', async () => {
    const pending = store.load();
    http
      .expectOne('/api/moderacion/decisiones')
      .flush([decision, { ...decision, id: 42, tipo: 'COMENTARIO', recursoId: 101 }]);
    http.expectOne('/api/temas').flush([]);
    await pending;
    const restore = store.decide('TEMA', 81, false, 'Restaurado');
    http.expectOne('/api/moderacion/temas/81').flush({ ...decision, baneado: false });
    await restore;
    expect(store.decisions().find((d) => d.type === 'COMENTARIO')?.banned).toBe(true);
  });
  it('baneo de comentario lo retira sin borrar otros recursos', async () => {
    await loaded();
    await comments();
    const pending = store.decide('COMENTARIO', 101, true, 'Normas');
    http
      .expectOne('/api/moderacion/comentarios/101')
      .flush({ ...decision, tipo: 'COMENTARIO', recursoId: 101 });
    await pending;
    expect(store.comments()).toEqual([]);
    expect(store.topics()).toHaveLength(1);
  });
  it('un error de guardado no cambia la decision ni visibilidad', async () => {
    await loaded();
    const pending = expect(store.decide('TEMA', 81, true, 'Rechazado')).rejects.toMatchObject({
      status: 409,
    });
    http.expectOne('/api/moderacion/temas/81').flush({}, { status: 409, statusText: 'Conflict' });
    await pending;
    expect(store.decisions()).toEqual([]);
    expect(store.topics()).toHaveLength(1);
  });
  it('no acepta decision asignada a otro administrador', async () => {
    await loaded();
    const pending = expect(store.decide('TEMA', 81, true, 'Motivo')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/moderacion/temas/81').flush({ ...decision, administradorId: 2 });
    await pending;
    expect(store.decisions()).toEqual([]);
  });
  it('logout limpia datos y rechaza una decision tardia', async () => {
    await loaded();
    const pending = expect(store.decide('TEMA', 81, true, 'Motivo')).rejects.toMatchObject({
      status: 401,
    });
    account.logout();
    TestBed.tick();
    http.expectOne('/api/moderacion/temas/81').flush(decision);
    await pending;
    expect(store.topics()).toEqual([]);
    expect(store.decisions()).toEqual([]);
  });
});
