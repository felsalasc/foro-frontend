import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { Category, Topic, Comment, TopicInput } from './models';
import { AccountApiError } from './account-api';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const date = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value));
const invalid = () =>
  new AccountApiError(502, 'El servidor devolvió contenido inválido. Inténtalo nuevamente.');
function readTopic(value: unknown): Topic {
  if (
    !isRecord(value) ||
    !positive(value['id']) ||
    !positive(value['categoriaId']) ||
    !positive(value['autorId']) ||
    !text(value['titulo']) ||
    !text(value['contenido']) ||
    !date(value['fechaCreacion'])
  )
    throw invalid();
  return {
    id: value['id'],
    categoryId: value['categoriaId'],
    authorId: value['autorId'],
    title: value['titulo'],
    content: value['contenido'],
    createdAt: value['fechaCreacion'],
  };
}
function readComment(value: unknown): Comment {
  if (
    !isRecord(value) ||
    !positive(value['id']) ||
    !positive(value['temaId']) ||
    !positive(value['autorId']) ||
    !text(value['contenido']) ||
    !date(value['fechaCreacion'])
  )
    throw invalid();
  return {
    id: value['id'],
    topicId: value['temaId'],
    authorId: value['autorId'],
    content: value['contenido'],
    createdAt: value['fechaCreacion'],
  };
}
function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw invalid();
  return value.map(read);
}
function id(value: number): number {
  if (!positive(value)) throw new AccountApiError(400, 'El identificador debe ser positivo.');
  return value;
}

@Injectable({ providedIn: 'root' })
export class ContentApi {
  private http = inject(HttpClient);
  categories(token: string): Promise<Category[]> {
    return this.request(this.http.get<unknown>('/api/categorias', this.options(token)), (value) =>
      list(value, (item) => {
        if (
          !isRecord(item) ||
          !positive(item['id']) ||
          !text(item['nombre']) ||
          (item['descripcion'] !== null && typeof item['descripcion'] !== 'string')
        )
          throw invalid();
        return {
          id: item['id'],
          name: item['nombre'],
          description: item['descripcion'] ?? '',
          icon: '✧',
        };
      }),
    );
  }
  topics(query: string, categoryId: number, token: string): Promise<Topic[]> {
    let params = new HttpParams();
    if (query.trim()) params = params.set('texto', query.trim());
    if (categoryId !== 0) params = params.set('categoriaId', id(categoryId));
    return this.request(
      this.http.get<unknown>('/api/temas', { ...this.options(token), params }),
      (value) => list(value, readTopic),
    );
  }
  topic(topicId: number, token: string): Promise<Topic> {
    return this.request(
      this.http.get<unknown>(`/api/temas/${id(topicId)}`, this.options(token)),
      (value) => {
        const result = readTopic(value);
        if (result.id !== topicId) throw invalid();
        return result;
      },
    );
  }
  comments(topicId: number, token: string): Promise<Comment[]> {
    return this.request(
      this.http.get<unknown>(`/api/temas/${id(topicId)}/comentarios`, this.options(token)),
      (value) =>
        list(value, (item) => {
          const result = readComment(item);
          if (result.topicId !== topicId) throw invalid();
          return result;
        }),
    );
  }
  saveTopic(input: TopicInput, topicId: number | undefined, token: string): Promise<Topic> {
    const body = {
      titulo: input.title.trim(),
      contenido: input.content,
      categoriaId: id(input.categoryId),
    };
    const request =
      topicId === undefined
        ? this.http.post<unknown>('/api/temas', body, this.options(token))
        : this.http.put<unknown>(`/api/temas/${id(topicId)}`, body, this.options(token));
    return this.request(request, (value) => {
      const result = readTopic(value);
      if (topicId !== undefined && result.id !== topicId) throw invalid();
      return result;
    });
  }
  async deleteTopic(topicId: number, token: string): Promise<void> {
    await this.request(
      this.http.delete<unknown>(`/api/temas/${id(topicId)}`, this.options(token)),
      () => undefined,
    );
  }
  saveComment(
    topicId: number,
    content: string,
    commentId: number | undefined,
    token: string,
  ): Promise<Comment> {
    id(topicId);
    const body = { contenido: content };
    const request =
      commentId === undefined
        ? this.http.post<unknown>(`/api/temas/${topicId}/comentarios`, body, this.options(token))
        : this.http.put<unknown>(`/api/comentarios/${id(commentId)}`, body, this.options(token));
    return this.request(request, (value) => {
      const result = readComment(value);
      if (result.topicId !== topicId || (commentId !== undefined && result.id !== commentId))
        throw invalid();
      return result;
    });
  }
  async deleteComment(commentId: number, token: string): Promise<void> {
    await this.request(
      this.http.delete<unknown>(`/api/comentarios/${id(commentId)}`, this.options(token)),
      () => undefined,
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
        if (isRecord(body) && isRecord(body['errors']))
          for (const [key, value] of Object.entries(body['errors']))
            if (typeof value === 'string') fields[key] = value;
        const detail = isRecord(body) && text(body['detail']) ? body['detail'] : null;
        throw new AccountApiError(
          error.status,
          detail ??
            (error.status === 401
              ? 'Tu sesión ya no es válida. Ingresa nuevamente.'
              : error.status === 403
                ? 'Solo el autor puede modificar este contenido.'
                : error.status === 404
                  ? 'Esta conversación o comentario no está disponible.'
                  : error.status === 503
                    ? 'El foro no está disponible temporalmente. Inténtalo nuevamente.'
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
