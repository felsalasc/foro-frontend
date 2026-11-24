import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template:
    '<section class="empty-state mt-5"><span class="eyebrow">404 · Página no encontrada</span><h1 class="h2">Esta conversación tomó otro camino.</h1><p>La dirección que buscas no está disponible.</p><a routerLink="/" class="btn btn-primary">Volver a Nexo</a></section>',
})
export class NotFound {}
