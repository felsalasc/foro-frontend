import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../app.routes';
import { ForumStore } from '../core/forum-store';
import { ForumEngine } from '../core/forum-engine';
import { Auth } from './auth';
import { Home } from './home';
import { TopicEditor } from './topic-editor';
import { TopicPage } from './topic';
import { Profile } from './profile';
import { Moderation } from './moderation';
import { Users } from './users';
import { App } from '../app';

describe('Recorrido Angular con rutas y formularios reales', () => {
  let store: ForumStore;
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    store = TestBed.inject(ForumStore);
    await store.init();
    harness = await RouterTestingHarness.create();
  });
  const login = async (s: ForumStore, admin = false) => {
    await s.perform(() =>
      s.engine.login(
        admin ? 'admin@nexo.test' : 'usuario@nexo.test',
        admin ? 'Arcilla2026!' : 'Comunidad2026!',
      ),
    );
  };
  it('visitante recibe login y destino original al abrir una ruta protegida', async () => {
    await harness.navigateByUrl('/publicar', Auth);
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fpublicar');
    expect(harness.routeNativeElement?.textContent).toContain('Qué bueno encontrarte');
  });
  it('usuario no accede al panel administrativo por URL directa', async () => {
    await login(store);
    await harness.navigateByUrl('/usuarios', Home);
    expect(TestBed.inject(Router).url).toBe('/');
    expect(store.notice()?.error).toBe(true);
  });
  it('login válido regresa al destino solicitado', async () => {
    const page = await harness.navigateByUrl('/login?returnUrl=%2Fpublicar', Auth);
    page.form.patchValue({ email: 'usuario@nexo.test', password: 'Comunidad2026!' });
    await page.submit();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/publicar');
  });
  it('registro muestra errores y no crea una cuenta inválida', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.patchValue({ name: 'A', email: 'ADMIN', password: 'debil', confirm: 'otra' });
    await page.submit();
    harness.detectChanges();
    expect(store.engine.state.users).toHaveLength(3);
    expect(harness.routeNativeElement?.querySelectorAll('.field-error').length).toBeGreaterThan(2);
  });
  it('publicación y comentario llegan al detalle con su autor', async () => {
    await login(store);
    const editor = await harness.navigateByUrl('/publicar', TopicEditor);
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('#topic-title')!;
    input.value = 'Una nueva conversación';
    input.dispatchEvent(new Event('input'));
    editor.form.patchValue({
      content: 'Una experiencia para compartir con la comunidad.',
      categoryId: 1,
    });
    await editor.submit();
    harness.detectChanges();
    expect(store.engine.state.topics.at(-1)?.title).toBe('Una nueva conversación');
    const topicId = store.engine.state.topics.at(-1)!.id;
    const detail = await harness.navigateByUrl(`/temas/${topicId}`, TopicPage);
    detail.form.controls.content.setValue('Me gustaría aportar esta idea.');
    await detail.comment();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Me gustaría aportar esta idea.');
    expect(harness.routeNativeElement?.textContent).toContain('Tomás Silva');
  });
  it('admin banea desde formulario y el detalle público oculta el recurso', async () => {
    await login(store, true);
    const page = await harness.navigateByUrl('/moderacion', Moderation);
    const row = page.rows().find((r) => r.type === 'TEMA' && r.id === 1)!;
    page.select(row);
    page.form.controls.reason.setValue('Revisión por normas de comunidad');
    await page.submit();
    await harness.navigateByUrl('/temas/1', TopicPage);
    expect(harness.routeNativeElement?.textContent).toContain(
      'Esta conversación no está disponible',
    );
    expect(harness.routeNativeElement?.textContent).not.toContain('¿Qué herramienta');
  });
  it('recuperación valida correo y no altera credenciales', async () => {
    const page = await harness.navigateByUrl('/recuperar', Auth);
    const before = structuredClone(store.engine.state.users);
    page.form.controls.email.setValue('ADMIN');
    await page.submit();
    expect(page.sent()).toBe(false);
    page.form.controls.email.setValue('nadie@nexo.test');
    await page.submit();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('no envía emails');
    expect(store.engine.state.users).toEqual(before);
  });
  it('perfil modifica nombre y correo y conserva rol', async () => {
    await login(store);
    const page = await harness.navigateByUrl('/perfil', Profile);
    page.form.setValue({ name: 'Persona de prueba', email: 'perfil@nexo.test' });
    await page.save();
    expect(store.currentUser()?.name).toBe('Persona de prueba');
    expect(store.currentUser()?.role).toBe('USUARIO');
  });
  it('gestión de usuarios crea una cuenta y valida rol y contraseña', async () => {
    await login(store, true);
    const page = await harness.navigateByUrl('/usuarios', Users);
    page.edit();
    page.form.setValue({
      name: 'Nueva persona',
      email: 'nueva@nexo.test',
      role: 'USUARIO',
      password: 'NuevaClave1!',
    });
    await page.save();
    expect(store.engine.state.users).toHaveLength(4);
    expect(page.showForm()).toBe(false);
  });
  it('cabecera y navegación móvil cambian según rol y cierran sesión', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Moderación');
    await login(store, true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Moderación');
    fixture.componentInstance.menu.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#mobile-nav')).toBeTruthy();
    await fixture.componentInstance.logout();
    fixture.detectChanges();
    expect(store.currentUser()).toBeNull();
  });
  it('un cambio de otra pestaña no expulsa al visitante de su formulario', async () => {
    const page = await harness.navigateByUrl('/registro', Auth);
    page.form.controls.name.setValue('Persona escribiendo');
    window.dispatchEvent(new StorageEvent('storage', { key: 'nexo.forum.v1' }));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/registro');
    expect(page.form.controls.name.value).toBe('Persona escribiendo');
  });
  it('un cambio de otra pestaña cierra el perfil de una cuenta desactivada', async () => {
    await login(store);
    await harness.navigateByUrl('/perfil', Profile);
    const otherSession = {
      getItem: (_key: string) => null,
      setItem: (_key: string, _value: string) => {},
      removeItem: (_key: string) => {},
    };
    const admin = await ForumEngine.create(localStorage, otherSession);
    await admin.login('admin@nexo.test', 'Arcilla2026!');
    admin.deactivateUser(2);
    window.dispatchEvent(new StorageEvent('storage', { key: 'nexo.forum.v1' }));
    await harness.fixture.whenStable();
    expect(store.currentUser()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});
