import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ForumStore } from '../core/forum-store';
import { ContentStore } from '../core/content-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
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
  content = inject(ContentStore);
  account = inject(AccountStore);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private confirm = inject(Confirmation);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  get id() {
    return Number(this.route.snapshot.paramMap.get('id'));
  }
  get topic() {
    return this.content.currentTopic();
  }
  form = this.fb.nonNullable.group({
    content: ['', [trimmedLength(1, 2000), Validators.maxLength(2000)]],
  });
  editForm = this.fb.nonNullable.group({
    content: ['', [trimmedLength(1, 2000), Validators.maxLength(2000)]],
  });
  editing = signal<number | null>(null);
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => {
      this.editing.set(null);
      this.form.reset();
      void this.reload();
    });
  }
  reload(): Promise<void> {
    return this.content.loadTopic(this.id);
  }
  isOwn(authorId: number): boolean {
    return this.account.currentUser()?.id === authorId;
  }
  async comment() {
    if (this.store.busy() || this.destroyRef.destroyed) return;
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.topic) return;
    const topicId = this.id;
    const identity = this.account.currentUser();
    const value = this.form.controls.content.value;
    if (
      await this.store.perform(async () => {
        try {
          await this.content.saveComment(topicId, value);
        } catch (error) {
          if (
            !this.destroyRef.destroyed &&
            this.id === topicId &&
            this.form.controls.content.value === value &&
            error instanceof AccountApiError &&
            error.fields['contenido']
          )
            this.form.controls.content.setErrors({ server: error.fields['contenido'] });
          throw error;
        }
      }, 'Tu comentario ya es parte de la conversación.')
    )
      if (
        !this.destroyRef.destroyed &&
        this.id === topicId &&
        this.account.currentUser() === identity
      ) {
        if (this.form.controls.content.value === value) this.form.reset();
        else
          this.store.notice.set({
            text: 'Se publicó el comentario enviado. Tu nuevo borrador sigue sin publicar.',
            error: false,
          });
      }
  }
  startEdit(id: number, content: string) {
    const comment = this.content.comments().find((item) => item.id === id);
    if (!comment || !this.isOwn(comment.authorId)) return;
    this.editing.set(id);
    this.editForm.reset({ content });
  }
  async saveEdit() {
    if (this.store.busy() || this.destroyRef.destroyed) return;
    this.editForm.markAllAsTouched();
    if (this.editForm.invalid || !this.editing()) return;
    const topicId = this.id;
    const targetId = this.editing()!;
    const value = this.editForm.controls.content.value;
    const identity = this.account.currentUser();
    if (
      await this.store.perform(async () => {
        try {
          await this.content.saveComment(topicId, value, targetId);
        } catch (error) {
          if (
            !this.destroyRef.destroyed &&
            this.id === topicId &&
            this.editing() === targetId &&
            this.editForm.controls.content.value === value &&
            error instanceof AccountApiError &&
            error.fields['contenido']
          )
            this.editForm.controls.content.setErrors({ server: error.fields['contenido'] });
          throw error;
        }
      }, 'Comentario actualizado.')
    )
      if (
        !this.destroyRef.destroyed &&
        this.id === topicId &&
        this.account.currentUser() === identity &&
        this.editing() === targetId
      ) {
        if (this.editForm.controls.content.value === value) this.editing.set(null);
        else
          this.store.notice.set({
            text: 'Se guardó el comentario enviado. Tienes cambios nuevos sin guardar.',
            error: false,
          });
      }
  }
  async deleteComment(id: number) {
    if (this.store.busy() || this.destroyRef.destroyed) return;
    const comment = this.content.comments().find((item) => item.id === id);
    if (!comment || !this.isOwn(comment.authorId)) return;
    const topicId = this.id;
    const identity = this.account.currentUser();
    if (
      await this.confirm.ask(
        '¿Eliminar este comentario?',
        'El comentario dejará de estar disponible. Esta acción no se puede deshacer.',
      )
    )
      if (
        !this.destroyRef.destroyed &&
        this.id === topicId &&
        this.account.currentUser() === identity
      )
        await this.store.perform(() => this.content.deleteComment(id), 'Comentario eliminado.');
  }
  async deleteTopic() {
    const target = this.topic;
    const identity = this.account.currentUser();
    if (!target || !this.isOwn(target.authorId)) return;
    if (
      !(await this.confirm.ask(
        '¿Eliminar esta conversación?',
        'Se eliminarán el tema y sus comentarios. Esta acción no se puede deshacer.',
      ))
    )
      return;
    if (
      this.destroyRef.destroyed ||
      this.id !== target.id ||
      this.account.currentUser() !== identity
    )
      return;
    if (
      await this.store.perform(() => this.content.deleteTopic(target.id), 'Conversación eliminada.')
    ) {
      if (!this.destroyRef.destroyed && this.id === target.id) await this.router.navigateByUrl('/');
    }
  }
}
