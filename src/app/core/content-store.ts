import { Injectable, effect, inject, signal } from '@angular/core';
import { Category, Topic, Comment, TopicInput } from './models';
import { ContentApi } from './content-api';
import { AccountStore } from './account-store';
import { AccountApiError } from './account-api';

@Injectable({ providedIn: 'root' })
export class ContentStore {
  private api = inject(ContentApi);
  private account = inject(AccountStore);
  private categoryState = signal<Category[]>([]);
  private topicState = signal<Topic[]>([]);
  private detailState = signal<Topic | null>(null);
  private commentState = signal<Comment[]>([]);
  readonly categories = this.categoryState.asReadonly();
  readonly topics = this.topicState.asReadonly();
  readonly currentTopic = this.detailState.asReadonly();
  readonly comments = this.commentState.asReadonly();
  readonly loadingFeed = signal(false);
  readonly loadingDetail = signal(false);
  readonly feedError = signal<string | null>(null);
  readonly detailError = signal<string | null>(null);
  private feedRequest = 0;
  private detailRequest = 0;
  private ownerId?: number;

  constructor() {
    effect(() => {
      this.account.currentUser();
      this.syncOwner();
    });
  }

  private syncOwner(): void {
    const id = this.account.currentUser()?.id;
    if (this.ownerId === id) return;
    this.ownerId = id;
    this.feedRequest++;
    this.detailRequest++;
    this.categoryState.set([]);
    this.topicState.set([]);
    this.detailState.set(null);
    this.commentState.set([]);
    this.feedError.set(null);
    this.detailError.set(null);
    this.loadingFeed.set(false);
    this.loadingDetail.set(false);
  }

  async loadFeed(text = '', categoryId = 0): Promise<void> {
    this.syncOwner();
    const request = ++this.feedRequest;
    this.loadingFeed.set(true);
    this.feedError.set(null);
    this.topicState.set([]);
    try {
      const [categories, topics] = await Promise.all([
        this.account.withSession((token) => this.api.categories(token)),
        this.account.withSession((token) => this.api.topics(text, categoryId, token)),
      ]);
      if (request !== this.feedRequest) return;
      this.categoryState.set(categories);
      this.topicState.set(topics);
    } catch (error) {
      if (request === this.feedRequest) this.feedError.set(this.message(error));
    } finally {
      if (request === this.feedRequest) this.loadingFeed.set(false);
    }
  }

  async loadTopic(id: number): Promise<void> {
    this.syncOwner();
    const request = ++this.detailRequest;
    this.loadingDetail.set(true);
    this.detailError.set(null);
    this.detailState.set(null);
    this.commentState.set([]);
    try {
      const [categories, topic, comments] = await Promise.all([
        this.account.withSession((token) => this.api.categories(token)),
        this.account.withSession((token) => this.api.topic(id, token)),
        this.account.withSession((token) => this.api.comments(id, token)),
      ]);
      if (request !== this.detailRequest) return;
      this.categoryState.set(categories);
      this.detailState.set(topic);
      this.commentState.set(comments);
    } catch (error) {
      if (request === this.detailRequest) this.detailError.set(this.message(error));
    } finally {
      if (request === this.detailRequest) this.loadingDetail.set(false);
    }
  }

  async loadCategories(): Promise<void> {
    this.syncOwner();
    const request = ++this.detailRequest;
    this.loadingDetail.set(true);
    this.detailError.set(null);
    this.categoryState.set([]);
    this.detailState.set(null);
    this.commentState.set([]);
    try {
      const categories = await this.account.withSession((token) => this.api.categories(token));
      if (request === this.detailRequest) this.categoryState.set(categories);
    } catch (error) {
      if (request === this.detailRequest) this.detailError.set(this.message(error));
    } finally {
      if (request === this.detailRequest) this.loadingDetail.set(false);
    }
  }

  async saveTopic(input: TopicInput, id?: number): Promise<Topic> {
    const result = await this.account.withSession(async (token, user) => {
      const saved = await this.api.saveTopic(input, id, token);
      if (saved.authorId !== user.id)
        throw new AccountApiError(502, 'El autor recibido no corresponde a tu cuenta.');
      return saved;
    });
    if (this.detailState()?.id === result.id) this.detailState.set(result);
    this.topicState.update((topics) =>
      topics.map((topic) => (topic.id === result.id ? result : topic)),
    );
    return result;
  }

  async deleteTopic(id: number): Promise<void> {
    await this.account.withSession((token) => this.api.deleteTopic(id, token));
    this.topicState.update((topics) => topics.filter((topic) => topic.id !== id));
    if (this.detailState()?.id === id) {
      this.detailState.set(null);
      this.commentState.set([]);
    }
  }

  async saveComment(topicId: number, content: string, id?: number): Promise<Comment> {
    const request = this.detailRequest;
    const result = await this.account.withSession(async (token, user) => {
      const saved = await this.api.saveComment(topicId, content, id, token);
      if (saved.authorId !== user.id)
        throw new AccountApiError(502, 'El autor recibido no corresponde a tu cuenta.');
      return saved;
    });
    if (request === this.detailRequest && this.detailState()?.id === topicId)
      this.commentState.update((comments) =>
        id === undefined
          ? [...comments, result]
          : comments.map((comment) => (comment.id === id ? result : comment)),
      );
    return result;
  }

  async deleteComment(id: number): Promise<void> {
    const request = this.detailRequest;
    await this.account.withSession((token) => this.api.deleteComment(id, token));
    if (request === this.detailRequest)
      this.commentState.update((comments) => comments.filter((comment) => comment.id !== id));
  }

  authorName(id: number): string {
    return this.account.currentUser()?.id === id ? 'Tú' : `Miembro #${id}`;
  }
  category(id: number): Category | undefined {
    return this.categoryState().find((category) => category.id === id);
  }
  private message(error: unknown): string {
    return error instanceof Error
      ? error.message
      : 'No se pudo cargar el foro. Inténtalo nuevamente.';
  }
}
