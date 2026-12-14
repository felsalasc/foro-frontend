import { Component, DestroyRef, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ForumStore } from '../core/forum-store';
import { ContentStore } from '../core/content-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
import { trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
@Component({
  selector: 'app-topic-editor',
  imports: [ReactiveFormsModule, RouterLink, FieldErrors],
  templateUrl: './topic-editor.html',
})
export class TopicEditor {
  store = inject(ForumStore);
  content = inject(ContentStore);
  account = inject(AccountStore);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroy = inject(DestroyRef);
  private generation = 0;
  get id() {
    const value = this.route.snapshot.paramMap.get('id');
    return value === null ? undefined : Number(value);
  }
  get allowed() {
    return (
      this.id === undefined ||
      (Number.isSafeInteger(this.id) &&
        this.id > 0 &&
        this.content.currentTopic()?.id === this.id &&
        this.content.currentTopic()?.authorId === this.account.currentUser()?.id)
    );
  }
  form = this.fb.nonNullable.group({
    title: ['', trimmedLength(1, 200)],
    categoryId: [0, [Validators.required, Validators.min(1)]],
    content: ['', [trimmedLength(1, 10000), Validators.maxLength(10000)]],
  });
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => {
      void this.reload();
    });
  }
  async reload(): Promise<void> {
    const generation = ++this.generation;
    const id = this.id;
    if (id !== undefined) {
      if (!Number.isSafeInteger(id) || id <= 0) return;
      await this.content.loadTopic(id);
      const topic = this.content.currentTopic();
      if (
        !this.destroy.destroyed &&
        generation === this.generation &&
        this.id === id &&
        topic?.id === id
      )
        this.form.reset({
          title: topic.title,
          content: topic.content,
          categoryId: topic.categoryId,
        });
    } else {
      this.form.reset();
      await this.content.loadCategories();
    }
  }
  async submit() {
    if (this.store.busy() || this.destroy.destroyed) return;
    this.form.markAllAsTouched();
    if (
      this.form.invalid ||
      !this.allowed ||
      this.content.loadingDetail() ||
      this.content.detailError()
    )
      return;
    let savedId: number | undefined;
    const targetId = this.id;
    const generation = this.generation;
    const value = this.form.getRawValue();
    if (
      await this.store.perform(
        async () => {
          try {
            savedId = (await this.content.saveTopic(value, targetId)).id;
          } catch (error) {
            if (
              !this.destroy.destroyed &&
              generation === this.generation &&
              this.id === targetId &&
              error instanceof AccountApiError
            )
              for (const [field, message] of Object.entries(error.fields)) {
                const name = (
                  { titulo: 'title', contenido: 'content', categoriaId: 'categoryId' } as Record<
                    string,
                    string
                  >
                )[field];
                this.form.get(name ?? '')?.setErrors({ server: message });
              }
            throw error;
          }
        },
        targetId ? 'Conversación actualizada.' : 'Tu conversación ya está publicada.',
      )
    )
      if (!this.destroy.destroyed && generation === this.generation && this.id === targetId)
        await this.router.navigate(['/temas', savedId]);
  }
}
