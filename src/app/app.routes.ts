import { Routes } from '@angular/router';
import { authGuard, adminGuard } from './core/guards';

export const routes: Routes = [
  {
    path: '',
    title: 'Conversaciones · Foro Nexo',
    loadComponent: () => import('./pages/home').then((m) => m.Home),
  },
  {
    path: 'login',
    title: 'Iniciar sesión · Foro Nexo',
    data: { mode: 'login' },
    loadComponent: () => import('./pages/auth').then((m) => m.Auth),
  },
  {
    path: 'registro',
    title: 'Crear cuenta · Foro Nexo',
    data: { mode: 'register' },
    loadComponent: () => import('./pages/auth').then((m) => m.Auth),
  },
  {
    path: 'recuperar',
    title: 'Recuperar contraseña · Foro Nexo',
    data: { mode: 'recover' },
    loadComponent: () => import('./pages/auth').then((m) => m.Auth),
  },
  {
    path: 'restablecer',
    title: 'Restablecer contraseña · Foro Nexo',
    loadComponent: () => import('./pages/reset-password').then((m) => m.ResetPassword),
  },
  {
    path: 'perfil',
    title: 'Mi perfil · Foro Nexo',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/profile').then((m) => m.Profile),
  },
  {
    path: 'publicar',
    title: 'Nueva conversación · Foro Nexo',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/topic-editor').then((m) => m.TopicEditor),
  },
  {
    path: 'temas/:id/editar',
    title: 'Editar conversación · Foro Nexo',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/topic-editor').then((m) => m.TopicEditor),
  },
  {
    path: 'temas/:id',
    title: 'Conversación · Foro Nexo',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/topic').then((m) => m.TopicPage),
  },
  {
    path: 'moderacion',
    title: 'Moderación · Foro Nexo',
    canActivate: [adminGuard],
    loadComponent: () => import('./pages/moderation').then((m) => m.Moderation),
  },
  {
    path: 'usuarios',
    title: 'Usuarios · Foro Nexo',
    canActivate: [adminGuard],
    loadComponent: () => import('./pages/users').then((m) => m.Users),
  },
  {
    path: '**',
    title: 'Página no encontrada · Foro Nexo',
    loadComponent: () => import('./pages/not-found').then((m) => m.NotFound),
  },
];
