import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ForumStore } from '../core/forum-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
import { ModerationStore } from '../core/moderation-store';
import { Decision, ResourceType } from '../core/models';
import { trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
@Component({
  selector: 'app-moderation',
  imports: [FormsModule, ReactiveFormsModule, FieldErrors, DatePipe],
  templateUrl: './moderation.html',
})
export class Moderation implements OnInit {
  store = inject(ForumStore);
  account = inject(AccountStore);
  moderation = inject(ModerationStore);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private version = 0;
  query = signal('');
  type = signal<ResourceType | ''>('');
  status = signal('');
  rows = computed(() => {
    const query = this.query().trim().toLocaleLowerCase('es');
    return this.moderation
      .topics()
      .filter((topic) =>
        (topic.id + ' ' + topic.title + ' ' + topic.content + ' ' + topic.authorId)
          .toLocaleLowerCase('es')
          .includes(query),
      );
  });
  decisionRows = computed(() => {
    const query = this.query().trim().toLocaleLowerCase('es');
    return this.moderation
      .decisions()
      .filter((decision) =>
        (decision.resourceId + ' ' + decision.reason + ' ' + decision.adminId)
          .toLocaleLowerCase('es')
          .includes(query),
      );
  });
  form = this.fb.nonNullable.group({
    type: ['TEMA' as ResourceType, Validators.required],
    resourceId: [
      0,
      [
        Validators.required,
        Validators.min(1),
        (control: AbstractControl) =>
          Number.isSafeInteger(control.value) ? null : { integer: true },
      ],
    ],
    banned: [true],
    reason: ['', trimmedLength(1, 500)],
  });
  ngOnInit(): void {
    void this.reload();
  }
  reload(): Promise<void> {
    return this.moderation.load(
      this.type(),
      this.status() === 'banned' ? true : this.status() === 'restored' ? false : undefined,
    );
  }
  select(type: ResourceType, id: number, banned: boolean): void {
    if (this.store.busy()) return;
    this.version++;
    this.form.reset({ type, resourceId: id, banned, reason: '' });
    queueMicrotask(() => document.getElementById('moderation-reason')?.focus());
  }
  selectDecision(decision: Decision): void {
    this.select(decision.type, decision.resourceId, !decision.banned);
  }
  reviewTopic(id: number): Promise<void> {
    return this.moderation.loadComments(id);
  }
  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const version = this.version;
    const saved = await this.store.perform(
      async () => {
        try {
          await this.moderation.decide(value.type, value.resourceId, value.banned, value.reason);
        } catch (error) {
          if (error instanceof AccountApiError && error.fields['motivo'])
            this.form.controls.reason.setErrors({ server: error.fields['motivo'] });
          throw error;
        }
      },
      value.banned
        ? 'Recurso baneado. Su contenido se conserva.'
        : 'Recurso restaurado. Los baneos independientes se conservan.',
    );
    if (saved && !this.destroyRef.destroyed) {
      const current = this.form.getRawValue();
      if (
        version === this.version &&
        current.type === value.type &&
        current.resourceId === value.resourceId &&
        current.reason === value.reason &&
        current.banned === value.banned
      )
        this.form.reset({
          type: value.type,
          resourceId: value.resourceId,
          banned: !value.banned,
          reason: '',
        });
      await this.reload();
    }
  }
}
