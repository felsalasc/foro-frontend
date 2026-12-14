import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccountStore } from './account-store';
import { ForumStore } from './forum-store';

export const authGuard: CanActivateFn = async (_route, state) => {
  const account = inject(AccountStore);
  const store = inject(ForumStore);
  const router = inject(Router);
  await account.init();
  const login = () => router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  if (!account.hasSession()) return login();
  try {
    await account.refreshIdentity();
    return true;
  } catch (error) {
    store.fail(error);
    return login();
  }
};

export const adminGuard: CanActivateFn = async (_route, state) => {
  const account = inject(AccountStore);
  const store = inject(ForumStore);
  const router = inject(Router);
  await account.init();
  const login = () => router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  if (!account.hasSession()) return login();
  try {
    const user = await account.refreshIdentity();
    if (user.role === 'ADMINISTRADOR') return true;
  } catch (error) {
    store.fail(error);
    return login();
  }
  store.fail(new Error('Esta sección requiere permisos de administrador.'));
  return router.createUrlTree(['/']);
};
