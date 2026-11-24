import { ForumState } from './models';

const record = (x: unknown): x is Record<string, any> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
const positive = (x: unknown) => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;
const text = (x: unknown, max: number) =>
  typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const date = (x: unknown) => typeof x === 'string' && Number.isFinite(Date.parse(x));
const idsUnique = (items: Record<string, any>[]) =>
  items.every((x) => positive(x['id'])) && new Set(items.map((x) => x['id'])).size === items.length;
export function validState(x: unknown): x is ForumState {
  if (!record(x) || x['version'] !== 1) return false;
  for (const key of ['users', 'categories', 'topics', 'comments', 'decisions']) {
    if (
      !Array.isArray(x[key]) ||
      x[key].length > 10000 ||
      !x[key].every(record) ||
      !idsUnique(x[key])
    )
      return false;
  }
  const s = x as unknown as ForumState;
  if (
    s.categories.length !== 5 ||
    !s.categories.every((c) => text(c.name, 100) && text(c.description, 300) && text(c.icon, 10))
  )
    return false;
  if (!s.users.some((u) => u.active && u.role === 'ADMINISTRADOR')) return false;
  if (
    !s.users.every(
      (u) =>
        text(u.name, 100) &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email) &&
        u.email === u.email.trim().toLowerCase() &&
        u.email.length <= 254 &&
        ['USUARIO', 'ADMINISTRADOR'].includes(u.role) &&
        typeof u.active === 'boolean' &&
        record(u.credential) &&
        /^[0-9a-f]{32}$/.test(u.credential.salt) &&
        /^[0-9a-f]{64}$/.test(u.credential.hash),
    )
  )
    return false;
  if (new Set(s.users.map((u) => u.email)).size !== s.users.length) return false;
  if (
    !s.topics.every(
      (t) =>
        text(t.title, 150) &&
        text(t.content, 10000) &&
        s.categories.some((c) => c.id === t.categoryId) &&
        s.users.some((u) => u.id === t.authorId) &&
        date(t.createdAt) &&
        (!t.updatedAt || date(t.updatedAt)),
    )
  )
    return false;
  if (
    !s.comments.every(
      (c) =>
        text(c.content, 2000) &&
        s.topics.some((t) => t.id === c.topicId) &&
        s.users.some((u) => u.id === c.authorId) &&
        date(c.createdAt) &&
        (!c.updatedAt || date(c.updatedAt)),
    )
  )
    return false;
  if (
    !s.decisions.every(
      (d) =>
        ['TEMA', 'COMENTARIO'].includes(d.type) &&
        (d.type === 'TEMA' ? s.topics : s.comments).some((r) => r.id === d.resourceId) &&
        typeof d.banned === 'boolean' &&
        text(d.reason, 500) &&
        s.users.some((u) => u.id === d.adminId) &&
        date(d.date),
    )
  )
    return false;
  return new Set(s.decisions.map((d) => `${d.type}:${d.resourceId}`)).size === s.decisions.length;
}
