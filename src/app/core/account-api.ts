import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { Registration, Role } from './models';

export interface AccountUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}
export interface AccountLogin {
  token: string;
  expiresIn: number;
  user: AccountUser;
}
export class AccountApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const invalidResponse = () =>
  new AccountApiError(502, 'El servidor devolvió una respuesta inválida. Inténtalo nuevamente.');
export function readUser(value: unknown): AccountUser {
  if (
    !record(value) ||
    !Number.isSafeInteger(value['id']) ||
    Number(value['id']) <= 0 ||
    typeof value['nombre'] !== 'string' ||
    !value['nombre'].trim() ||
    typeof value['correo'] !== 'string' ||
    !value['correo'].trim() ||
    typeof value['rol'] !== 'string' ||
    !['USUARIO', 'ADMINISTRADOR'].includes(value['rol'])
  )
    throw invalidResponse();
  return {
    id: value['id'] as number,
    name: value['nombre'].trim(),
    email: value['correo'],
    role: value['rol'] as Role,
  };
}

@Injectable({ providedIn: 'root' })
export class AccountApi {
  private http = inject(HttpClient);

  register(input: Registration): Promise<AccountUser> {
    return this.request(
      this.http.post<unknown>('/api/auth/registro', {
        nombre: input.name.trim(),
        correo: input.email.trim().toLowerCase(),
        password: input.password,
      }),
      readUser,
    );
  }

  login(email: string, password: string): Promise<AccountLogin> {
    return this.request(
      this.http.post<unknown>('/api/auth/login', { correo: email.trim().toLowerCase(), password }),
      (value) => {
        if (
          !record(value) ||
          typeof value['accessToken'] !== 'string' ||
          !value['accessToken'] ||
          /\s/.test(value['accessToken']) ||
          value['tokenType'] !== 'Bearer' ||
          typeof value['expiresIn'] !== 'number' ||
          !Number.isFinite(value['expiresIn']) ||
          value['expiresIn'] <= 0 ||
          value['expiresIn'] > 86400
        )
          throw invalidResponse();
        return {
          token: value['accessToken'],
          expiresIn: value['expiresIn'],
          user: readUser(value['usuario']),
        };
      },
    );
  }

  async me(token: string): Promise<AccountUser> {
    return this.request(
      this.http.get<unknown>('/api/auth/me', { headers: this.bearer(token) }),
      readUser,
    );
  }

  async updateProfile(
    id: number,
    name: string,
    email: string,
    token: string,
  ): Promise<AccountUser> {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw new AccountApiError(400, 'El perfil solicitado no es válido.');
    return this.request(
      this.http.put<unknown>(
        `/api/usuarios/${id}`,
        {
          nombre: name.trim(),
          correo: email.trim().toLowerCase(),
        },
        { headers: this.bearer(token) },
      ),
      readUser,
    );
  }

  async changePassword(current: string, next: string, token: string): Promise<void> {
    await this.request(
      this.http.put<unknown>(
        '/api/auth/password',
        { passwordActual: current, passwordNuevo: next },
        { headers: this.bearer(token), observe: 'response' },
      ),
      this.noContent,
    );
  }

  async deactivateSelf(id: number, token: string): Promise<void> {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw new AccountApiError(400, 'La cuenta no es válida.');
    await this.request(
      this.http.delete<unknown>(`/api/usuarios/${id}`, {
        headers: this.bearer(token),
        observe: 'response',
      }),
      this.noContent,
    );
  }

  private noContent(value: unknown): void {
    if (!(value instanceof HttpResponse) || value.status !== 204) throw invalidResponse();
  }

  private bearer(token: string): HttpHeaders {
    if (typeof token !== 'string' || !token || /\s/.test(token))
      throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  private async request<T>(
    request: Observable<unknown>,
    decode: (value: unknown) => T,
  ): Promise<T> {
    try {
      return decode(await firstValueFrom(request.pipe(timeout(12000))));
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      if (error instanceof HttpErrorResponse) {
        const body: unknown = error.error;
        const fields: Record<string, string> = {};
        if (record(body) && record(body['errors'])) {
          for (const [key, value] of Object.entries(body['errors'])) {
            if (typeof value === 'string') fields[key] = value;
          }
        }
        const detail = record(body) && typeof body['detail'] === 'string' ? body['detail'] : null;
        throw new AccountApiError(
          error.status,
          detail ??
            (error.status === 401
              ? 'Correo o contraseña incorrectos.'
              : error.status === 403
                ? 'No tienes permisos para esta operación.'
                : error.status === 0
                  ? 'No pudimos conectar con el servidor. Inténtalo nuevamente.'
                  : 'No se pudo completar la operación. Inténtalo nuevamente.'),
          fields,
        );
      }
      throw new AccountApiError(
        0,
        'El servidor tardó demasiado en responder. Inténtalo nuevamente.',
      );
    }
  }
}
