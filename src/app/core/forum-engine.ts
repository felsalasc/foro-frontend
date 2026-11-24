import { matches, derive, passwordProblems } from './credentials';
import {
  Category,
  Comment,
  ForumState,
  Registration,
  ResourceType,
  StoragePort,
  Topic,
  TopicInput,
  User,
  UserInput,
} from './models';
import { createSeed } from './seed';
import { validState } from './storage';

const DATA_KEY = 'nexo.forum.v1';
const SESSION_KEY = 'nexo.session.v1';
const clean = (value: string, name: string, min: number, max: number) => {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max)
    throw new Error(`${name}: entre ${min} y ${max} caracteres.`);
  return value.trim();
};
const nextId = (items: { id: number }[]) => Math.max(0, ...items.map((x) => x.id)) + 1;
export class ForumEngine {
  private userId: number | null = null;
  private lastSnapshot = '';
  private constructor(
    public state: ForumState,
    private local: StoragePort,
    private session: StoragePort,
  ) {
    this.lastSnapshot = local.getItem(DATA_KEY) ?? '';
    const id = Number(session.getItem(SESSION_KEY));
    if (state.users.some((u) => u.id === id && u.active)) this.userId = id;
  }
  static async create(local: StoragePort, session: StoragePort): Promise<ForumEngine> {
    let state: ForumState | undefined;
    try {
      const saved: unknown = JSON.parse(local.getItem(DATA_KEY) ?? 'null');
      if (validState(saved)) state = saved;
    } catch {
      /* semilla al cargar datos inválidos */
    }
    if (!state) {
      state = await createSeed();
      try {
        local.setItem(DATA_KEY, JSON.stringify(state));
      } catch {
        throw new Error(
          'No se pudo guardar el foro. Permite el almacenamiento local del navegador.',
        );
      }
    }
    return new ForumEngine(state, local, session);
  }
  get currentUser(): User | null {
    this.refresh();
    return this.state.users.find((u) => u.id === this.userId && u.active) ?? null;
  }
  refresh(): void {
    const raw = this.local.getItem(DATA_KEY);
    if (raw === this.lastSnapshot) return;
    let saved: unknown;
    try {
      saved = JSON.parse(raw ?? 'null');
    } catch {
      throw new Error('Los datos del foro cambiaron y no son válidos. Recarga la página.');
    }
    if (!validState(saved))
      throw new Error('Los datos del foro cambiaron y no son válidos. Recarga la página.');
    this.state = saved;
    this.lastSnapshot = raw!;
    if (this.userId !== null && !this.state.users.some((u) => u.id === this.userId && u.active))
      this.logout();
  }
  private actor(admin = false): User {
    const user = this.currentUser;
    if (!user) throw new Error('Inicia sesión para continuar.');
    if (admin && user.role !== 'ADMINISTRADOR')
      throw new Error('No tienes permisos para esta acción.');
    return user;
  }
  private persist(change: (draft: ForumState) => void) {
    this.refresh();
    const draft = structuredClone(this.state);
    change(draft);
    const serialized = JSON.stringify(draft);
    try {
      this.local.setItem(DATA_KEY, serialized);
    } catch {
      throw new Error('No se pudo guardar el cambio. Revisa el espacio disponible del navegador.');
    }
    this.state = draft;
    this.lastSnapshot = serialized;
  }
  private email(value: string, exceptId?: number): string {
    const email = clean(value, 'El correo', 3, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new Error('El correo debe tener un formato válido.');
    if (this.state.users.some((u) => u.email === email && u.id !== exceptId))
      throw new Error('Este correo ya está registrado.');
    return email;
  }
  private validatePassword(password: string) {
    if (typeof password !== 'string' || passwordProblems(password).length)
      throw new Error(
        'La contraseña debe tener 8–64 caracteres, mayúscula, minúscula, número y símbolo, sin espacios.',
      );
  }
  async login(email: string, password: string) {
    this.refresh();
    const user = this.state.users.find((u) => u.email === email.trim().toLowerCase() && u.active);
    if (!user || !(await matches(password, user.credential)))
      throw new Error('Credenciales inválidas.');
    this.refresh();
    if (
      !this.state.users.some(
        (u) => u.id === user.id && u.active && u.credential.hash === user.credential.hash,
      )
    )
      throw new Error('Credenciales inválidas.');
    try {
      this.session.setItem(SESSION_KEY, String(user.id));
    } catch {
      throw new Error('No se pudo iniciar sesión en este navegador.');
    }
    this.userId = user.id;
  }
  logout() {
    this.session.removeItem(SESSION_KEY);
    this.userId = null;
  }
  async register(input: Registration) {
    this.refresh();
    const name = clean(input.name, 'El nombre', 2, 100);
    const email = this.email(input.email);
    this.validatePassword(input.password);
    const credential = await derive(input.password);
    // Revalidar después del trabajo asíncrono para evitar altas duplicadas simultáneas.
    this.refresh();
    this.email(email);
    this.persist((s) =>
      s.users.push({ id: nextId(s.users), name, email, credential, role: 'USUARIO', active: true }),
    );
  }
  updateProfile(nameInput: string, emailInput: string) {
    const user = this.actor();
    const name = clean(nameInput, 'El nombre', 2, 100);
    const email = this.email(emailInput, user.id);
    this.persist((s) =>
      Object.assign(
        s.users.find((u) => u.id === user.id)!,
        { name, email },
      ),
    );
  }
  async changePassword(current: string, password: string) {
    const user = this.actor();
    if (!(await matches(current, user.credential)))
      throw new Error('La contraseña actual no es correcta.');
    this.validatePassword(password);
    const credential = await derive(password);
    this.actor();
    this.persist((s) => {
      s.users.find((u) => u.id === user.id)!.credential = credential;
    });
  }
  private protectLastAdmin(user: User, removesAdmin: boolean) {
    if (
      user.active &&
      user.role === 'ADMINISTRADOR' &&
      removesAdmin &&
      this.state.users.filter((u) => u.active && u.role === 'ADMINISTRADOR').length <= 1
    )
      throw new Error('No puedes quitar al último administrador activo.');
  }
  async saveUser(input: UserInput, id?: number) {
    this.actor(true);
    const name = clean(input.name, 'El nombre', 2, 100);
    const email = this.email(input.email, id);
    if (!['USUARIO', 'ADMINISTRADOR'].includes(input.role)) throw new Error('Rol inválido.');
    const user = id ? this.state.users.find((u) => u.id === id) : undefined;
    if (id && !user) throw new Error('Usuario no disponible.');
    if (user) {
      this.protectLastAdmin(user, input.role !== 'ADMINISTRADOR');
      this.persist((s) =>
        Object.assign(
          s.users.find((u) => u.id === id)!,
          { name, email, role: input.role },
        ),
      );
    } else {
      this.validatePassword(input.password ?? '');
      const credential = await derive(input.password!);
      this.actor(true);
      this.email(email);
      this.persist((s) =>
        s.users.push({
          id: nextId(s.users),
          name,
          email,
          role: input.role,
          credential,
          active: true,
        }),
      );
    }
  }
  deactivateUser(id: number) {
    const actor = this.actor();
    if (actor.id !== id) this.actor(true);
    const user = this.state.users.find((u) => u.id === id);
    if (!user) throw new Error('Usuario no disponible.');
    this.protectLastAdmin(user, true);
    this.persist((s) => {
      s.users.find((u) => u.id === id)!.active = false;
    });
    if (this.userId === id) this.logout();
  }
  isBanned(type: ResourceType, id: number): boolean {
    this.refresh();
    return this.state.decisions.some((d) => d.type === type && d.resourceId === id && d.banned);
  }
  topicVisible(id: number): boolean {
    this.refresh();
    return this.state.topics.some((t) => t.id === id) && !this.isBanned('TEMA', id);
  }
  visibleTopics(): Topic[] {
    this.refresh();
    return this.state.topics
      .filter((t) => !this.isBanned('TEMA', t.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  search(query = '', categoryId?: number): Topic[] {
    const q = query.trim().toLocaleLowerCase('es');
    return this.visibleTopics().filter(
      (t) =>
        (!categoryId || t.categoryId === categoryId) &&
        `${t.title} ${t.content}`.toLocaleLowerCase('es').includes(q),
    );
  }
  commentsFor(topicId: number): Comment[] {
    return this.topicVisible(topicId)
      ? this.state.comments.filter(
          (c) => c.topicId === topicId && !this.isBanned('COMENTARIO', c.id),
        )
      : [];
  }
  category(id: number): Category | undefined {
    return this.state.categories.find((c) => c.id === id);
  }
  authorName(id: number) {
    return this.state.users.find((u) => u.id === id)?.name ?? 'Miembro de Nexo';
  }
  private visibleTopic(id: number): Topic {
    this.refresh();
    const topic = this.state.topics.find((t) => t.id === id);
    if (!topic || !this.topicVisible(id)) throw new Error('Tema no disponible.');
    return topic;
  }
  private ownership(authorId: number) {
    if (this.actor().id !== authorId)
      throw new Error('Solo el autor puede modificar este contenido.');
  }
  saveTopic(input: TopicInput, id?: number): Topic {
    const actor = this.actor();
    const title = clean(input.title, 'El título', 5, 150);
    const content = clean(input.content, 'El contenido', 10, 10000);
    if (!this.category(input.categoryId)) throw new Error('Selecciona una categoría válida.');
    if (id) this.ownership(this.visibleTopic(id).authorId);
    const topicId = id ?? nextId(this.state.topics);
    this.persist((s) => {
      if (id)
        Object.assign(
          s.topics.find((t) => t.id === id)!,
          { title, content, categoryId: input.categoryId, updatedAt: new Date().toISOString() },
        );
      else
        s.topics.push({
          id: topicId,
          title,
          content,
          categoryId: input.categoryId,
          authorId: actor.id,
          createdAt: new Date().toISOString(),
        });
    });
    return this.state.topics.find((t) => t.id === topicId)!;
  }
  deleteTopic(id: number) {
    const topic = this.visibleTopic(id);
    this.ownership(topic.authorId);
    const commentIds = this.state.comments.filter((c) => c.topicId === id).map((c) => c.id);
    if (commentIds.some((c) => this.isBanned('COMENTARIO', c)))
      throw new Error(
        'Este tema contiene comentarios baneados. Deben revisarse antes de eliminarlo.',
      );
    this.persist((s) => {
      s.topics = s.topics.filter((t) => t.id !== id);
      s.comments = s.comments.filter((c) => c.topicId !== id);
      s.decisions = s.decisions.filter(
        (d) =>
          !(d.type === 'TEMA' && d.resourceId === id) &&
          !(d.type === 'COMENTARIO' && commentIds.includes(d.resourceId)),
      );
    });
  }
  saveComment(topicId: number, value: string, id?: number): Comment {
    const actor = this.actor();
    this.visibleTopic(topicId);
    const content = clean(value, 'El comentario', 1, 2000);
    if (id) {
      const comment = this.state.comments.find(
        (c) => c.id === id && c.topicId === topicId && !this.isBanned('COMENTARIO', id),
      );
      if (!comment) throw new Error('Comentario no disponible.');
      this.ownership(comment.authorId);
    }
    const commentId = id ?? nextId(this.state.comments);
    this.persist((s) => {
      if (id)
        Object.assign(
          s.comments.find((c) => c.id === id)!,
          { content, updatedAt: new Date().toISOString() },
        );
      else
        s.comments.push({
          id: commentId,
          topicId,
          authorId: actor.id,
          content,
          createdAt: new Date().toISOString(),
        });
    });
    return this.state.comments.find((c) => c.id === commentId)!;
  }
  deleteComment(id: number) {
    this.refresh();
    const c = this.state.comments.find((c) => c.id === id && !this.isBanned('COMENTARIO', id));
    if (!c) throw new Error('Comentario no disponible.');
    this.visibleTopic(c.topicId);
    this.ownership(c.authorId);
    this.persist((s) => {
      s.comments = s.comments.filter((c) => c.id !== id);
      s.decisions = s.decisions.filter((d) => !(d.type === 'COMENTARIO' && d.resourceId === id));
    });
  }
  moderate(type: ResourceType, resourceId: number, banned: boolean, reasonInput: string) {
    const actor = this.actor(true);
    const reason = clean(reasonInput, 'El motivo', 1, 500);
    if (!['TEMA', 'COMENTARIO'].includes(type) || typeof banned !== 'boolean')
      throw new Error('Decisión inválida.');
    if (
      !(type === 'TEMA' ? this.state.topics : this.state.comments).some((r) => r.id === resourceId)
    )
      throw new Error('Recurso no disponible.');
    const existing = this.state.decisions.find(
      (d) => d.type === type && d.resourceId === resourceId,
    );
    if (existing?.banned === banned && existing.reason === reason) return;
    this.persist((s) => {
      const decision = {
        id: existing?.id ?? nextId(s.decisions),
        type,
        resourceId,
        banned,
        reason,
        adminId: actor.id,
        date: new Date().toISOString(),
      };
      const index = s.decisions.findIndex((d) => d.id === decision.id);
      if (index < 0) s.decisions.push(decision);
      else s.decisions[index] = decision;
    });
  }
}
