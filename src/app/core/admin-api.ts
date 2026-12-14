import { Injectable, inject } from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
  HttpParams,
  HttpResponse,
} from '@angular/common/http';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { AccountApiError, AccountUser, readUser } from './account-api';
import { Decision, ResourceType, Role } from './models';
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const invalid = () =>
  new AccountApiError(
    502,
    'El servidor devolvió datos administrativos inválidos. Inténtalo nuevamente.',
  );
function identifier(value: number): number {
  if (!positive(value)) throw new AccountApiError(400, 'El identificador debe ser positivo.');
  return value;
}
function resource(value: ResourceType): string {
  if (value !== 'TEMA' && value !== 'COMENTARIO')
    throw new AccountApiError(400, 'Tipo de recurso inválido.');
  return value === 'TEMA' ? 'temas' : 'comentarios';
}
function readDecision(value: unknown): Decision {
  if (
    !record(value) ||
    !positive(value['id']) ||
    !positive(value['recursoId']) ||
    !positive(value['administradorId']) ||
    (value['tipo'] !== 'TEMA' && value['tipo'] !== 'COMENTARIO') ||
    typeof value['baneado'] !== 'boolean' ||
    typeof value['motivo'] !== 'string' ||
    !value['motivo'].trim() ||
    typeof value['fechaDecision'] !== 'string' ||
    !Number.isFinite(Date.parse(value['fechaDecision']))
  )
    throw invalid();
  return {
    id: value['id'],
    type: value['tipo'],
    resourceId: value['recursoId'],
    banned: value['baneado'],
    reason: value['motivo'],
    adminId: value['administradorId'],
    date: value['fechaDecision'],
  };
}
function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw invalid();
  return value.map(read);
}

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private http = inject(HttpClient);
  async users(token: string): Promise<AccountUser[]> {
    return this.request(this.http.get<unknown>('/api/usuarios', this.options(token)), (value) =>
      list(value, readUser),
    );
  }
  async changeRole(id: number, role: Role, token: string): Promise<AccountUser> {
    if (role !== 'USUARIO' && role !== 'ADMINISTRADOR')
      throw new AccountApiError(400, 'Rol inválido.');
    return this.request(
      this.http.put<unknown>(
        `/api/usuarios/${identifier(id)}/rol`,
        { rol: role },
        this.options(token),
      ),
      (value) => {
        const user = readUser(value);
        if (user.id !== id || user.role !== role) throw invalid();
        return user;
      },
    );
  }
  async deactivate(id: number, token: string): Promise<void> {
    await this.request(
      this.http.delete<unknown>(`/api/usuarios/${identifier(id)}`, {
        ...this.options(token),
        observe: 'response',
      }),
      (value) => {
        if (!(value instanceof HttpResponse) || value.status !== 204) throw invalid();
        return undefined;
      },
    );
  }
  async decisions(
    type: ResourceType | '',
    banned: boolean | undefined,
    token: string,
  ): Promise<Decision[]> {
    let params = new HttpParams();
    if (type) {
      resource(type);
      params = params.set('tipo', type);
    }
    if (banned !== undefined) params = params.set('baneado', banned);
    return this.request(
      this.http.get<unknown>('/api/moderacion/decisiones', { ...this.options(token), params }),
      (value) => list(value, readDecision),
    );
  }
  async decide(
    type: ResourceType,
    id: number,
    banned: boolean,
    reason: string,
    token: string,
  ): Promise<Decision> {
    if (typeof banned !== 'boolean')
      throw new AccountApiError(400, 'Estado de moderación inválido.');
    return this.request(
      this.http.put<unknown>(
        `/api/moderacion/${resource(type)}/${identifier(id)}`,
        { baneado: banned, motivo: reason.trim() },
        this.options(token),
      ),
      (value) => {
        const decision = readDecision(value);
        if (decision.type !== type || decision.resourceId !== id || decision.banned !== banned)
          throw invalid();
        return decision;
      },
    );
  }
  private options(token: string): { headers: HttpHeaders } {
    if (!token || /\s/.test(token))
      throw new AccountApiError(401, 'Debes iniciar sesión nuevamente.');
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) };
  }
  private async request<T>(request: Observable<unknown>, read: (value: unknown) => T): Promise<T> {
    try {
      return read(await firstValueFrom(request.pipe(timeout(12000))));
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      if (error instanceof HttpErrorResponse) {
        const body: unknown = error.error;
        const fields: Record<string, string> = {};
        if (record(body) && record(body['errors']))
          for (const [field, message] of Object.entries(body['errors']))
            if (typeof message === 'string') fields[field] = message;
        const detail = record(body) && typeof body['detail'] === 'string' ? body['detail'] : null;
        throw new AccountApiError(
          error.status,
          detail ??
            (error.status === 401
              ? 'Tu sesión ya no es válida. Ingresa nuevamente.'
              : error.status === 403
                ? 'No tienes permisos para esta operación administrativa.'
                : error.status === 409
                  ? 'La operación entra en conflicto con los datos actuales.'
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
