import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApi } from './admin-api';
const user = { id: 91, nombre: 'Cuenta activa', correo: 'cuenta@example.test', rol: 'USUARIO' };
const decision = {
  id: 41,
  tipo: 'TEMA',
  recursoId: 81,
  baneado: true,
  motivo: 'Respeto a las normas',
  administradorId: 1,
  fechaDecision: '2026-12-13T12:00:00Z',
};
describe('Contratos administrativos HTTP', () => {
  let api: AdminApi;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AdminApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.useRealTimers();
    }
  });
  it('lista cuentas activas con Bearer sin inventar campo activo', async () => {
    const pending = api.users('token');
    const req = http.expectOne('/api/usuarios');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token');
    req.flush([user]);
    expect(await pending).toEqual([
      { id: 91, name: user.nombre, email: user.correo, role: 'USUARIO' },
    ]);
  });
  it('cambia rol en endpoint separado y cuerpo sin otros campos', async () => {
    const pending = api.changeRole(91, 'ADMINISTRADOR', 'token');
    const req = http.expectOne('/api/usuarios/91/rol');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ rol: 'ADMINISTRADOR' });
    req.flush({ ...user, rol: 'ADMINISTRADOR' });
    expect((await pending).role).toBe('ADMINISTRADOR');
  });
  it('desactiva por DELETE y espera confirmacion 204', async () => {
    const pending = api.deactivate(91, 'token');
    const req = http.expectOne('/api/usuarios/91');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
  });
  it('no anuncia una baja completada ante HTTP 202 inesperado', async () => {
    const pending = expect(api.deactivate(91, 'token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/usuarios/91').flush(null, { status: 202, statusText: 'Accepted' });
    await pending;
  });
  it('consulta decisiones con filtros remotos incluido baneado=false', async () => {
    const pending = api.decisions('COMENTARIO', false, 'token');
    const req = http.expectOne((r) => r.url === '/api/moderacion/decisiones');
    expect(req.request.params.get('tipo')).toBe('COMENTARIO');
    expect(req.request.params.get('baneado')).toBe('false');
    req.flush([{ ...decision, tipo: 'COMENTARIO', baneado: false }]);
    expect(await pending).toEqual([
      {
        id: 41,
        type: 'COMENTARIO',
        resourceId: 81,
        banned: false,
        reason: decision.motivo,
        adminId: 1,
        date: decision.fechaDecision,
      },
    ]);
  });
  it('omite filtros vacios y obtiene lista vacia valida', async () => {
    const pending = api.decisions('', undefined, 'token');
    const req = http.expectOne('/api/moderacion/decisiones');
    expect(req.request.params.keys()).toEqual([]);
    req.flush([]);
    expect(await pending).toEqual([]);
  });
  it.each(['TEMA', 'COMENTARIO'] as const)(
    'registra una decision %s solo con motivo y baneado',
    async (type) => {
      const pending = api.decide(type, 81, true, ' Motivo valido ', 'token');
      const req = http.expectOne(
        '/api/moderacion/' + (type === 'TEMA' ? 'temas' : 'comentarios') + '/81',
      );
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ baneado: true, motivo: 'Motivo valido' });
      expect(req.request.headers.get('Authorization')).toBe('Bearer token');
      req.flush({ ...decision, tipo: type });
      expect((await pending).resourceId).toBe(81);
    },
  );
  it.each([400, 401, 403, 404, 409, 503])('propaga estado y detalle HTTP %s', async (status) => {
    const pending = expect(api.decide('TEMA', 81, true, 'Motivo', 'token')).rejects.toMatchObject({
      status,
      message: 'Rechazo confirmado',
      fields: { motivo: 'Revisa el motivo' },
    });
    http
      .expectOne('/api/moderacion/temas/81')
      .flush(
        { detail: 'Rechazo confirmado', errors: { motivo: 'Revisa el motivo', ignorar: 7 } },
        { status, statusText: 'Error' },
      );
    await pending;
  });
  it.each([null, {}, [{ ...user, rol: ['ADMINISTRADOR'] }], [{ ...user, id: 0 }]])(
    'rechaza una lista de usuarios invalida: %j',
    async (body) => {
      const pending = expect(api.users('token')).rejects.toMatchObject({ status: 502 });
      http.expectOne('/api/usuarios').flush(body);
      await pending;
    },
  );
  it.each([
    { ...decision, baneado: 'true' },
    { ...decision, tipo: 'OTRO' },
    { ...decision, motivo: '' },
    { ...decision, fechaDecision: 'invalida' },
    { ...decision, administradorId: 0 },
  ])('rechaza una decision malformada: %j', async (body) => {
    const pending = expect(api.decisions('', undefined, 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/moderacion/decisiones').flush([body]);
    await pending;
  });
  it('rechaza respuesta de rol con otro ID o rol distinto al confirmado', async () => {
    const pending = expect(api.changeRole(91, 'ADMINISTRADOR', 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/usuarios/91/rol').flush({ ...user, id: 92, rol: 'ADMINISTRADOR' });
    await pending;
    const other = expect(api.changeRole(91, 'ADMINISTRADOR', 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/usuarios/91/rol').flush(user);
    await other;
  });
  it('rechaza respuesta de decision de otro recurso o estado', async () => {
    const pending = expect(api.decide('TEMA', 81, true, 'Motivo', 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/moderacion/temas/81').flush({ ...decision, recursoId: 82 });
    await pending;
    const other = expect(api.decide('TEMA', 81, true, 'Motivo', 'token')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/moderacion/temas/81').flush({ ...decision, baneado: false });
    await other;
  });
  it('informa fallo de red y limita espera sin generar datos ficticios', async () => {
    const pending = expect(api.users('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/usuarios').error(new ProgressEvent('error'));
    await pending;
    vi.useFakeTimers();
    const timeout = expect(api.users('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/usuarios');
    await vi.advanceTimersByTimeAsync(12000);
    await timeout;
  });
});
