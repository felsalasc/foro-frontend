import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ForumStore } from '../core/forum-store';
import { ResourceType } from '../core/models';
import { trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
type Row = {
  type: ResourceType;
  id: number;
  title: string;
  content: string;
  authorId: number;
  parentHidden: boolean;
  banned: boolean;
};
@Component({
  selector: 'app-moderation',
  imports: [FormsModule, ReactiveFormsModule, FieldErrors, DatePipe],
  templateUrl: './moderation.html',
})
export class Moderation {
  store = inject(ForumStore);
  private fb = inject(FormBuilder);
  query = signal('');
  type = signal('');
  status = signal('');
  selected = signal<Row | null>(null);
  form = this.fb.nonNullable.group({ reason: ['', trimmedLength(1, 500)] });
  get engine() {
    this.store.revision();
    return this.store.engine;
  }
  rows = computed(() => {
    this.store.revision();
    const engine = this.store.engine;
    const rows: Row[] = [
      ...engine.state.topics.map((t) => ({
        type: 'TEMA' as const,
        id: t.id,
        title: t.title,
        content: t.content,
        authorId: t.authorId,
        parentHidden: false,
        banned: engine.isBanned('TEMA', t.id),
      })),
      ...engine.state.comments.map((c) => ({
        type: 'COMENTARIO' as const,
        id: c.id,
        title: `Respuesta en: ${engine.state.topics.find((t) => t.id === c.topicId)?.title}`,
        content: c.content,
        authorId: c.authorId,
        parentHidden: engine.isBanned('TEMA', c.topicId),
        banned: engine.isBanned('COMENTARIO', c.id),
      })),
    ];
    return rows.filter(
      (r) =>
        (!this.type() || this.type() === r.type) &&
        (!this.status() ||
          (this.status() === 'hidden'
            ? r.banned || r.parentHidden
            : !r.banned && !r.parentHidden)) &&
        `${r.title} ${r.content} ${engine.authorName(r.authorId)}`
          .toLocaleLowerCase('es')
          .includes(this.query().trim().toLocaleLowerCase('es')),
    );
  });
  select(row: Row) {
    this.selected.set(row);
    this.form.reset();
    queueMicrotask(() => document.getElementById('moderation-reason')?.focus());
  }
  async submit() {
    this.form.markAllAsTouched();
    const row = this.selected();
    if (this.form.invalid || !row) return;
    if (
      await this.store.perform(
        () => this.engine.moderate(row.type, row.id, !row.banned, this.form.controls.reason.value),
        row.banned
          ? 'Recurso restaurado. Los baneos independientes se conservan.'
          : 'Recurso baneado. Su contenido se conserva.',
      )
    )
      this.selected.set(null);
  }
  decision(row: Row) {
    return this.engine.state.decisions.find((d) => d.type === row.type && d.resourceId === row.id);
  }
}
