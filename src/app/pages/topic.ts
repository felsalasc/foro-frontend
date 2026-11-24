import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ForumStore } from '../core/forum-store';
import { trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
import { Confirmation } from '../shared/confirm-dialog';
@Component({
  selector: 'app-topic',
  imports: [RouterLink, ReactiveFormsModule, DatePipe, FieldErrors],
  templateUrl: './topic.html',
})
export class TopicPage {
  store = inject(ForumStore);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private confirm = inject(Confirmation);
  private fb = inject(FormBuilder);
  get id() {
    return Number(this.route.snapshot.paramMap.get('id'));
  }
  get engine() {
    this.store.revision();
    return this.store.engine;
  }
  get topic() {
    return this.engine.topicVisible(this.id)
      ? this.engine.state.topics.find((t) => t.id === this.id)
      : undefined;
  }
  form = this.fb.nonNullable.group({ content: ['', trimmedLength(1, 2000)] });
  editForm = this.fb.nonNullable.group({ content: ['', trimmedLength(1, 2000)] });
  editing = signal<number | null>(null);
  async comment() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    if (
      await this.store.perform(
        () => this.engine.saveComment(this.id, this.form.controls.content.value),
        'Tu comentario ya es parte de la conversación.',
      )
    )
      this.form.reset();
  }
  startEdit(id: number, content: string) {
    this.editing.set(id);
    this.editForm.reset({ content });
  }
  async saveEdit() {
    this.editForm.markAllAsTouched();
    if (this.editForm.invalid || !this.editing()) return;
    if (
      await this.store.perform(
        () =>
          this.engine.saveComment(this.id, this.editForm.controls.content.value, this.editing()!),
        'Comentario actualizado.',
      )
    )
      this.editing.set(null);
  }
  async deleteComment(id: number) {
    if (
      await this.confirm.ask(
        '¿Eliminar este comentario?',
        'El comentario dejará de estar disponible. Esta acción no se puede deshacer.',
      )
    )
      await this.store.perform(() => this.engine.deleteComment(id), 'Comentario eliminado.');
  }
  async deleteTopic() {
    if (
      !(await this.confirm.ask(
        '¿Eliminar esta conversación?',
        'Se eliminarán el tema y sus comentarios. Esta acción no se puede deshacer.',
      ))
    )
      return;
    if (await this.store.perform(() => this.engine.deleteTopic(this.id), 'Conversación eliminada.'))
      await this.router.navigateByUrl('/');
  }
}
