import { beforeEach, describe, expect, it } from 'vitest';
import { ForumEngine } from './forum-engine';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}
describe('Foro: permisos, moderación y persistencia', () => {
  let local: MemoryStorage;
  let session: MemoryStorage;
  let forum: ForumEngine;
  const admin = () => forum.login('admin@nexo.test', 'Arcilla2026!');
  const author = () => forum.login('usuario@nexo.test', 'Comunidad2026!');
  beforeEach(async () => {
    local = new MemoryStorage();
    session = new MemoryStorage();
    forum = await ForumEngine.create(local, session);
  });
  it('inicia con cinco categorías y datos visibles', () => {
    expect(forum.state.categories).toHaveLength(5);
    expect(forum.visibleTopics().length).toBeGreaterThan(0);
  });
  it('rechaza credenciales incorrectas sin revelar si existe la cuenta', async () => {
    await expect(forum.login('nadie@nexo.test', 'Incorrecta1!')).rejects.toThrow(
      'Credenciales inválidas',
    );
    await expect(forum.login('admin@nexo.test', 'Incorrecta1!')).rejects.toThrow(
      'Credenciales inválidas',
    );
  });
  it('registra como usuario, normaliza correo y rechaza duplicados', async () => {
    await forum.register({
      name: 'Nueva persona',
      email: ' NUEVA@NEXO.TEST ',
      password: 'NuevaClave1!',
    });
    expect(forum.state.users.at(-1)?.role).toBe('USUARIO');
    await expect(
      forum.register({ name: 'Otra persona', email: 'nueva@nexo.test', password: 'OtraClave1!' }),
    ).rejects.toThrow('correo');
  });
  it('valida contraseña aunque se omita el formulario', async () => {
    for (const password of [
      'corta',
      'solominusculas1!',
      'SOLOMAYUSCULAS1!',
      'SinNumero!!',
      'SinEspecial123',
      'Con espacio1!',
      'A'.repeat(65),
    ]) {
      await expect(
        forum.register({ name: 'Persona', email: 'nueva@nexo.test', password }),
      ).rejects.toThrow();
    }
  });
  it('conserva decisiones, autores y contenido al recargar', async () => {
    await author();
    const topic = forum.saveTopic({
      title: 'Un tema persistente',
      content: 'Contenido que debe conservarse.',
      categoryId: 1,
    });
    const comment = forum.saveComment(topic.id, 'Comentario persistente');
    await admin();
    forum.moderate('TEMA', topic.id, true, 'Revisión pendiente');
    const reloaded = await ForumEngine.create(local, session);
    expect(reloaded.state.decisions.find((d) => d.resourceId === topic.id)?.banned).toBe(true);
    expect(reloaded.state.topics.find((t) => t.id === topic.id)?.content).toBe(topic.content);
    expect(reloaded.state.comments.find((c) => c.id === comment.id)?.authorId).toBe(2);
  });
  it('no guarda contraseñas de demostración en texto plano', () => {
    const saved = [...local.data.values()].join('');
    expect(saved).not.toContain('Arcilla2026!');
    expect(saved).not.toContain('Comunidad2026!');
  });
  it('usuario no puede moderar ni administrar usuarios', async () => {
    await author();
    expect(() => forum.moderate('TEMA', 1, true, 'Motivo')).toThrow('permisos');
    await expect(
      forum.saveUser({
        name: 'Intruso',
        email: 'otro@nexo.test',
        role: 'ADMINISTRADOR',
        password: 'NuevaClave1!',
      }),
    ).rejects.toThrow('permisos');
  });
  it('visitante no puede publicar', () => {
    expect(() => forum.saveComment(1, 'Un comentario')).toThrow('sesión');
    expect(() =>
      forum.saveTopic({ title: 'Tema nuevo', content: 'Contenido de ejemplo', categoryId: 1 }),
    ).toThrow('sesión');
  });
  it('autor puede editar y terceros no pueden editar ni borrar', async () => {
    await author();
    const topic = forum.saveTopic({
      title: 'Tema de su autor',
      content: 'Contenido de su autor.',
      categoryId: 1,
    });
    forum.saveTopic({ title: 'Tema modificado', content: topic.content, categoryId: 1 }, topic.id);
    await admin();
    expect(() => forum.deleteTopic(topic.id)).toThrow('autor');
    expect(() =>
      forum.saveTopic({ title: 'Cambio ajeno', content: topic.content, categoryId: 1 }, topic.id),
    ).toThrow('autor');
  });
  it('oculta tema y comentarios por baneo y bloquea nuevas respuestas', async () => {
    await admin();
    forum.moderate('TEMA', 1, true, 'Incumple las normas');
    expect(forum.visibleTopics().some((t) => t.id === 1)).toBe(false);
    expect(forum.commentsFor(1)).toHaveLength(0);
    await author();
    expect(() => forum.saveComment(1, 'Nuevo comentario')).toThrow('disponible');
  });
  it('restaurar tema conserva baneo independiente del comentario', async () => {
    await admin();
    forum.moderate('COMENTARIO', 1, true, 'Comentario ofensivo');
    forum.moderate('TEMA', 1, true, 'Revisar tema');
    forum.moderate('TEMA', 1, false, 'Tema revisado');
    expect(forum.visibleTopics().some((t) => t.id === 1)).toBe(true);
    expect(forum.commentsFor(1).some((c) => c.id === 1)).toBe(false);
    forum.moderate('COMENTARIO', 1, false, 'Comentario revisado');
    expect(forum.commentsFor(1).some((c) => c.id === 1)).toBe(true);
  });
  it('impide borrar tema con comentarios baneados', async () => {
    await admin();
    forum.moderate('COMENTARIO', 1, true, 'En revisión');
    await author();
    expect(() => forum.deleteTopic(1)).toThrow('baneados');
  });
  it('no permite degradar ni desactivar al último administrador', async () => {
    await admin();
    expect(() => forum.deactivateUser(1)).toThrow('último administrador');
    await expect(
      forum.saveUser({ name: 'Admin', email: 'admin@nexo.test', role: 'USUARIO' }, 1),
    ).rejects.toThrow('último administrador');
  });
  it('invalida sesión de usuario desactivado', async () => {
    await author();
    const otherSession = new MemoryStorage();
    otherSession.data = new Map(session.data);
    await admin();
    forum.deactivateUser(2);
    const reloaded = await ForumEngine.create(local, otherSession);
    expect(reloaded.currentUser).toBeNull();
  });
  it('búsqueda combina categoría y texto sin mostrar temas ocultos', async () => {
    await author();
    const topic = forum.saveTopic({
      title: 'Cerámica digital',
      content: 'Diseño y creatividad en comunidad.',
      categoryId: 1,
    });
    expect(forum.search('CERÁMICA', 1).map((t) => t.id)).toContain(topic.id);
    expect(forum.search('cerámica', 2)).toHaveLength(0);
    await admin();
    forum.moderate('TEMA', topic.id, true, 'En revisión');
    expect(forum.search('cerámica').map((t) => t.id)).not.toContain(topic.id);
  });
  it('carga semilla si el almacenamiento está corrupto o tiene referencias inválidas', async () => {
    const key = [...local.data.keys()][0];
    local.setItem(key, '{roto');
    expect((await ForumEngine.create(local, session)).state.categories).toHaveLength(5);
    const broken = JSON.parse(local.getItem(key)!);
    broken.topics[0].categoryId = 99999;
    local.setItem(key, JSON.stringify(broken));
    expect((await ForumEngine.create(local, session)).state.topics[0].categoryId).not.toBe(99999);
  });
  it('rechaza categoría inexistente y texto vacío por llamada directa', async () => {
    await author();
    expect(() =>
      forum.saveTopic({ title: 'Tema correcto', content: 'Contenido correcto', categoryId: 999 }),
    ).toThrow();
    expect(() => forum.saveComment(1, '   ')).toThrow();
  });
  it('cambio de contraseña exige la actual y actualiza el verificador', async () => {
    await author();
    await expect(forum.changePassword('Incorrecta1!', 'OtraClave2!')).rejects.toThrow();
    await forum.changePassword('Comunidad2026!', 'OtraClave2!');
    forum.logout();
    await expect(author()).rejects.toThrow();
    await forum.login('usuario@nexo.test', 'OtraClave2!');
    expect(forum.currentUser?.id).toBe(2);
  });
  it('perfil valida correo y evita duplicados', async () => {
    await author();
    expect(() => forum.updateProfile('Nombre nuevo', 'admin@nexo.test')).toThrow('correo');
    forum.updateProfile('Nombre nuevo', 'nuevo@nexo.test');
    expect(forum.currentUser?.name).toBe('Nombre nuevo');
  });
  it('fallo de persistencia no anuncia una operación guardada', async () => {
    await author();
    local.setItem = () => {
      throw new Error('quota');
    };
    expect(() => forum.saveComment(1, 'Comentario nuevo')).toThrow('guardar');
    expect(forum.state.comments.some((c) => c.content === 'Comentario nuevo')).toBe(false);
  });
  it('otra pestaña pierde sesión al desactivarse y no reactiva la cuenta escribiendo', async () => {
    const member = await ForumEngine.create(local, new MemoryStorage());
    await member.login('usuario@nexo.test', 'Comunidad2026!');
    await admin();
    forum.deactivateUser(2);
    expect(member.currentUser).toBeNull();
    expect(() => member.saveComment(1, 'No debe guardarse')).toThrow('sesión');
    const reloaded = await ForumEngine.create(local, new MemoryStorage());
    expect(reloaded.state.users.find((u) => u.id === 2)?.active).toBe(false);
  });
  it('otra pestaña respeta baneos recientes y no sobreescribe decisiones', async () => {
    const member = await ForumEngine.create(local, new MemoryStorage());
    await member.login('usuario@nexo.test', 'Comunidad2026!');
    await admin();
    forum.moderate('TEMA', 1, true, 'Revisión reciente');
    expect(() => member.saveComment(1, 'No debe publicarse')).toThrow('disponible');
    member.saveTopic({
      title: 'Otro tema de ejemplo',
      content: 'Otro contenido de ejemplo.',
      categoryId: 2,
    });
    const reloaded = await ForumEngine.create(local, new MemoryStorage());
    expect(reloaded.isBanned('TEMA', 1)).toBe(true);
  });
  it('registro simultáneo desde dos instancias no duplica el correo', async () => {
    const other = await ForumEngine.create(local, new MemoryStorage());
    const input = {
      name: 'Persona nueva',
      email: 'concurrente@nexo.test',
      password: 'NuevaClave1!',
    };
    const results = await Promise.allSettled([forum.register(input), other.register(input)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const reloaded = await ForumEngine.create(local, new MemoryStorage());
    expect(reloaded.state.users.filter((u) => u.email === input.email)).toHaveLength(1);
  });
});
