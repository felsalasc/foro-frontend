import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountApi } from './account-api';

const dto = { id: 91, nombre: 'Ana Perez', correo: 'ana@example.test', rol: 'USUARIO' };
const loginDto = {
  accessToken: 'opaque.jwt.token',
  tokenType: 'Bearer',
  expiresIn: 900,
  usuario: dto,
};

describe('Contrato HTTP de Usuarios', () => {
  let api: AccountApi;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AccountApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('registra campos del contrato, normaliza y omite rol y confirmacion de la vista', async () => {
    const input = {
      name: ' Ana Perez ',
      email: ' ANA@EXAMPLE.TEST ',
      password: 'Clave2026!',
      confirm: 'Clave2026!',
      role: 'ADMINISTRADOR',
    };
    const result = api.register(input);
    const request = http.expectOne('/api/auth/registro');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      nombre: 'Ana Perez',
      correo: 'ana@example.test',
      password: 'Clave2026!',
    });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(dto, { status: 201, statusText: 'Created' });
    expect(await result).toEqual({
      id: 91,
      name: 'Ana Perez',
      email: 'ana@example.test',
      role: 'USUARIO',
    });
  });

  it('inicia sesion sin enviar un token previo y adapta el contrato JWT', async () => {
    const result = api.login(' ANA@EXAMPLE.TEST ', 'Clave2026!');
    const request = http.expectOne('/api/auth/login');
    expect(request.request.body).toEqual({ correo: 'ana@example.test', password: 'Clave2026!' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(loginDto);
    expect(await result).toEqual({
      token: 'opaque.jwt.token',
      expiresIn: 900,
      user: { id: 91, name: 'Ana Perez', email: 'ana@example.test', role: 'USUARIO' },
    });
  });

  it('consulta identidad con Bearer en cabecera, nunca en la URL', async () => {
    const result = api.me('opaque.jwt.token');
    const request = http.expectOne('/api/auth/me');
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer opaque.jwt.token');
    request.flush({ ...dto, rol: 'ADMINISTRADOR' });
    expect((await result).role).toBe('ADMINISTRADOR');
  });

  it('actualiza solo nombre y correo del titular con el contrato remoto', async () => {
    const result = api.updateProfile(
      91,
      ' Nombre Nuevo ',
      ' NUEVO@EXAMPLE.TEST ',
      'opaque.jwt.token',
    );
    const request = http.expectOne('/api/usuarios/91');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ nombre: 'Nombre Nuevo', correo: 'nuevo@example.test' });
    expect(request.request.headers.get('Authorization')).toBe('Bearer opaque.jwt.token');
    request.flush({ ...dto, nombre: 'Nombre Nuevo', correo: 'nuevo@example.test' });
    expect((await result).name).toBe('Nombre Nuevo');
  });

  it('conserva errores de campos 400 para mostrarlos en el formulario', async () => {
    const result = expect(
      api.updateProfile(91, 'Ana', 'ana@example.test', 'token'),
    ).rejects.toMatchObject({ status: 400, fields: { correo: 'Correo invalido' } });
    http
      .expectOne('/api/usuarios/91')
      .flush(
        { detail: 'Revise los campos enviados', errors: { correo: 'Correo invalido', ignorar: 7 } },
        { status: 400, statusText: 'Bad Request' },
      );
    await result;
  });

  it('informa correo duplicado sin anunciar que se creo la cuenta', async () => {
    const result = expect(
      api.register({ name: 'Ana', email: 'ana@example.test', password: 'Clave2026!' }),
    ).rejects.toMatchObject({ status: 409, message: 'El correo ya esta registrado' });
    http
      .expectOne('/api/auth/registro')
      .flush({ detail: 'El correo ya esta registrado' }, { status: 409, statusText: 'Conflict' });
    await result;
  });

  it('distingue credenciales rechazadas de un fallo de red', async () => {
    const result = expect(api.login('ana@example.test', 'incorrecta')).rejects.toMatchObject({
      status: 401,
    });
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    await result;
  });

  it('un fallo de conexion no produce una identidad ficticia', async () => {
    const result = expect(api.me('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await result;
  });

  it.each([
    null,
    { ...dto, id: 0 },
    { ...dto, nombre: '' },
    { ...dto, correo: 3 },
    { ...dto, rol: 'ADMIN' },
    { ...dto, rol: ['USUARIO'] },
  ])('rechaza una identidad invalida recibida del servidor: %j', async (response) => {
    const result = expect(api.me('token')).rejects.toMatchObject({ status: 502 });
    http.expectOne('/api/auth/me').flush(response);
    await result;
  });

  it.each([
    { ...loginDto, tokenType: 'Basic' },
    { ...loginDto, accessToken: 'token con espacios' },
    { ...loginDto, expiresIn: 0 },
    { ...loginDto, expiresIn: 90000 },
  ])('rechaza una sesion JWT malformada: %j', async (response) => {
    const result = expect(api.login('ana@example.test', 'Clave2026!')).rejects.toMatchObject({
      status: 502,
    });
    http.expectOne('/api/auth/login').flush(response);
    await result;
  });

  it('no construye una cabecera Bearer con token vacio o con saltos de linea', async () => {
    await expect(api.me('')).rejects.toMatchObject({ status: 401 });
    await expect(api.me('abc\nxyz')).rejects.toMatchObject({ status: 401 });
    http.expectNone(() => true);
  });

  it('rechaza un id de perfil invalido antes de enviar la solicitud', async () => {
    await expect(api.updateProfile(0, 'Ana', 'ana@example.test', 'token')).rejects.toMatchObject({
      status: 400,
    });
    http.expectNone(() => true);
  });

  it('limita la espera del servidor y devuelve un error recuperable', async () => {
    vi.useFakeTimers();
    const result = expect(api.me('token')).rejects.toMatchObject({ status: 0 });
    http.expectOne('/api/auth/me');
    await vi.advanceTimersByTimeAsync(12000);
    await result;
  });
});
