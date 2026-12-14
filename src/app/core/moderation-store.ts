import { Injectable, effect, inject, signal } from '@angular/core';
import { Topic, Comment, Decision, ResourceType } from './models';
import { AdminApi } from './admin-api';
import { ContentApi } from './content-api';
import { AccountStore } from './account-store';
import { AccountApiError } from './account-api';
@Injectable({ providedIn: 'root' })
export class ModerationStore {
  private api = inject(AdminApi);
  private content = inject(ContentApi);
  private account = inject(AccountStore);
  private decisionState = signal<Decision[]>([]);
  private topicState = signal<Topic[]>([]);
  private commentState = signal<Comment[]>([]);
  readonly decisions = this.decisionState.asReadonly();
  readonly topics = this.topicState.asReadonly();
  readonly comments = this.commentState.asReadonly();
  readonly selectedTopicId = signal<number | null>(null);
  readonly loading = signal(false);
  readonly loadingComments = signal(false);
  readonly error = signal<string | null>(null);
  readonly commentError = signal<string | null>(null);
  private request = 0;
  private commentRequest = 0;
  private ownerId?: number;
  private filter: { type: ResourceType | ''; banned: boolean | undefined } = {
    type: '',
    banned: undefined,
  };
  constructor() {
    effect(() => {
      this.account.currentUser();
      this.syncOwner();
    });
  }
  private syncOwner(): void {
    const user = this.account.currentUser();
    const id = user?.role === 'ADMINISTRADOR' ? user.id : undefined;
    if (id === this.ownerId) return;
    this.ownerId = id;
    this.request++;
    this.commentRequest++;
    this.decisionState.set([]);
    this.topicState.set([]);
    this.commentState.set([]);
    this.selectedTopicId.set(null);
    this.loading.set(false);
    this.loadingComments.set(false);
    this.error.set(null);
    this.commentError.set(null);
  }
  async load(type: ResourceType | '' = '', banned?: boolean): Promise<void> {
    this.syncOwner();
    const request = ++this.request;
    this.commentRequest++;
    this.filter = { type, banned };
    this.loading.set(true);
    this.error.set(null);
    this.commentError.set(null);
    this.decisionState.set([]);
    this.topicState.set([]);
    this.commentState.set([]);
    this.selectedTopicId.set(null);
    this.loadingComments.set(false);
    try {
      const [decisions, topics] = await Promise.all([
        this.account.withAdmin((token) => this.api.decisions(type, banned, token)),
        this.account.withAdmin((token) => this.content.topics('', 0, token)),
      ]);
      if (request !== this.request) return;
      this.decisionState.set(decisions);
      this.topicState.set(topics);
    } catch (error) {
      if (request === this.request) this.error.set(this.message(error));
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  async loadComments(topicId: number): Promise<void> {
    this.syncOwner();
    const request = ++this.commentRequest;
    this.selectedTopicId.set(topicId);
    this.loadingComments.set(true);
    this.commentError.set(null);
    this.commentState.set([]);
    try {
      const comments = await this.account.withAdmin((token) =>
        this.content.comments(topicId, token),
      );
      if (request === this.commentRequest) this.commentState.set(comments);
    } catch (error) {
      if (request === this.commentRequest) this.commentError.set(this.message(error));
    } finally {
      if (request === this.commentRequest) this.loadingComments.set(false);
    }
  }
  async decide(type: ResourceType, id: number, banned: boolean, reason: string): Promise<Decision> {
    const result = await this.account.withAdmin(async (token, user) => {
      const decision = await this.api.decide(type, id, banned, reason, token);
      if (decision.adminId !== user.id)
        throw new AccountApiError(502, 'El administrador recibido no corresponde a esta sesión.');
      return decision;
    });
    this.request++;
    this.loading.set(false);
    this.decisionState.update((decisions) => {
      const others = decisions.filter(
        (decision) => decision.type !== type || decision.resourceId !== id,
      );
      return (!this.filter.type || this.filter.type === type) &&
        (this.filter.banned === undefined || this.filter.banned === banned)
        ? [...others, result]
        : others;
    });
    if (banned && type === 'TEMA') {
      this.topicState.update((topics) => topics.filter((topic) => topic.id !== id));
      if (this.selectedTopicId() === id) {
        this.commentRequest++;
        this.selectedTopicId.set(null);
        this.commentState.set([]);
        this.loadingComments.set(false);
      }
    }
    if (banned && type === 'COMENTARIO') {
      this.commentRequest++;
      this.loadingComments.set(false);
      this.commentState.update((comments) => comments.filter((comment) => comment.id !== id));
    }
    return result;
  }
  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'No se pudo cargar la moderación.';
  }
}
