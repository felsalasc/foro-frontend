import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ForumStore } from '../core/forum-store';
import { trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
@Component({
  selector: 'app-topic-editor',
  imports: [ReactiveFormsModule, RouterLink, FieldErrors],
  templateUrl: './topic-editor.html',
})
export class TopicEditor {
  store = inject(ForumStore);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  id = Number(this.route.snapshot.paramMap.get('id')) || undefined;
  existing = this.id ? this.store.engine.state.topics.find((t) => t.id === this.id) : undefined;
  allowed =
    !this.id ||
    (!!this.existing &&
      this.existing.authorId === this.store.currentUser()?.id &&
      this.store.engine.topicVisible(this.id));
  form = this.fb.nonNullable.group({
    title: [this.existing?.title ?? '', trimmedLength(5, 150)],
    categoryId: [this.existing?.categoryId ?? 0, [Validators.required, Validators.min(1)]],
    content: [this.existing?.content ?? '', trimmedLength(10, 10000)],
  });
  async submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.allowed) return;
    let savedId: number | undefined;
    if (
      await this.store.perform(
        () => {
          savedId = this.store.engine.saveTopic(this.form.getRawValue(), this.id).id;
        },
        this.id ? 'Conversación actualizada.' : 'Tu conversación ya está publicada.',
      )
    )
      await this.router.navigate(['/temas', savedId]);
  }
}
