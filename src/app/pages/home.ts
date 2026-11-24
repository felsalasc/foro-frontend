import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ForumStore } from '../core/forum-store';
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './home.html',
})
export class Home {
  store = inject(ForumStore);
  query = signal('');
  categoryId = signal(0);
  topics = computed(() => {
    this.store.revision();
    return this.store.engine.search(this.query(), this.categoryId());
  });
  get engine() {
    return this.store.engine;
  }
  categoryCount(id: number) {
    return this.engine.search('', id).length;
  }
  initials(name: string) {
    return name
      .split(' ')
      .map((w) => w[0])
      .slice(0, 2)
      .join('');
  }
}
