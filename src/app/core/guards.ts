import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ForumStore } from './forum-store';
export const authGuard: CanActivateFn = (_route, state) => {
  const store = inject(ForumStore);
  const router = inject(Router);
  return store.currentUser()
    ? true
    : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
export const adminGuard: CanActivateFn = (_route, state) => {
  const store = inject(ForumStore);
  const router = inject(Router);
  if (!store.currentUser())
    return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  if (store.currentUser()?.role === 'ADMINISTRADOR') return true;
  store.fail(new Error('Esta sección requiere permisos de administrador.'));
  return router.createUrlTree(['/']);
};
