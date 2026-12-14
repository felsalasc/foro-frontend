import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { AccountApiError } from './account-api';
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
@Injectable({ providedIn: 'root' })
export class RecoveryApi {
  private http = inject(HttpClient);
  request(email: string): Promise<void> {
    return this.send(
      this.http.post<unknown>(
        '/api/auth/recuperacion',
        { correo: email.trim().toLowerCase() },
        { observe: 'response' },
      ),
      202,
    );
  }
  reset(token: string, password: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      return Promise.reject(
        new AccountApiError(400, 'El enlace no es válido. Solicita uno nuevo.'),
      );
    return this.send(
      this.http.post<unknown>(
        '/api/auth/restablecer',
        { token, passwordNuevo: password },
        { observe: 'response' },
      ),
      204,
    );
  }
  private async send(request: Observable<HttpResponse<unknown>>, expected: number): Promise<void> {
    try {
      const response = await firstValueFrom(request.pipe(timeout(12000)));
      if (response.status !== expected || response.body !== null)
        throw new AccountApiError(
          502,
          'El servidor devolvió una respuesta inválida. Inténtalo nuevamente.',
        );
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      if (error instanceof HttpErrorResponse) {
        const body: unknown = error.error;
        const fields: Record<string, string> = {};
        if (record(body) && record(body['errors']))
          for (const [key, value] of Object.entries(body['errors']))
            if (typeof value === 'string') fields[key] = value;
        const detail = record(body) && typeof body['detail'] === 'string' ? body['detail'] : null;
        throw new AccountApiError(
          error.status,
          detail ??
            (error.status === 429
              ? 'Espera un minuto antes de reintentar.'
              : 'No se pudo completar la recuperación. Inténtalo nuevamente.'),
          fields,
        );
      }
      throw new AccountApiError(0, 'No pudimos conectar con el servidor. Inténtalo nuevamente.');
    }
  }
}
