import { Component, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountStore } from '../core/account-store';
import { ContentStore } from '../core/content-store';
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './home.html',
})
export class Home {
  account = inject(AccountStore);
  content = inject(ContentStore);
  query = signal('');
  categoryId = signal(0);
  constructor() {
    effect(() => {
      const user = this.account.currentUser();
      if (user)
        untracked(() => {
          void this.search();
        });
    });
  }
  search(): Promise<void> {
    return this.content.loadFeed(this.query(), this.categoryId());
  }
  selectCategory(id: number): void {
    this.categoryId.set(id);
    void this.search();
  }
  clear(): void {
    this.query.set('');
    this.categoryId.set(0);
    void this.search();
  }
}
