import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { finalize, Observable } from 'rxjs';
import { SavedBuildService } from '../../core/api/saved-build.service';
import { isApiError } from '../../core/errors/api-error';
import { BuildItem, USE_CASES } from '../../core/models/forge';
import { BuildSource, BuildVisibility, SaveBuildRequest, SavedBuild } from '../../core/models/saved-build';
import { showFieldErrors } from '../auth/auth-errors';
import { OpenedBuild } from './build-draft.service';

export interface SaveBuildData {
  /** the saved build the draft came from: then "Save changes" updates it */
  opened: OpenedBuild | null;
  items: BuildItem[];
  /** compatible and complete: only then may it be shared in the shop (the backend checks it too) */
  shareable: boolean;
  /** a ForgeAI recommendation: its name and use case prefilled, saved as an AI build */
  suggested?: { name: string; useCase: string; source: BuildSource };
}

/** Opens the pop-up; emits the saved build, or undefined when closed without saving. */
export function saveBuild(dialog: MatDialog, data: SaveBuildData): Observable<SavedBuild | undefined> {
  return dialog.open<SaveBuildDialogComponent, SaveBuildData, SavedBuild>(SaveBuildDialogComponent, {
    data,
    width: '480px',
    maxWidth: '95vw',
  }).afterClosed();
}

/** Name, use case and who can see it. Sharing puts the build in the shop's "ForgeAI Models". */
@Component({
  selector: 'app-save-build-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatRadioModule],
  templateUrl: './save-build-dialog.component.html',
  styleUrl: './save-build-dialog.component.scss',
})
export class SaveBuildDialogComponent {
  private readonly savedBuilds = inject(SavedBuildService);
  private readonly dialogRef = inject<MatDialogRef<SaveBuildDialogComponent, SavedBuild>>(MatDialogRef);
  readonly data = inject<SaveBuildData>(MAT_DIALOG_DATA);

  readonly useCases = USE_CASES;
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  /** It was shared, but its parts no longer make a complete, compatible PC: saving makes it private. */
  readonly loseSharing = !this.data.shareable && (this.data.opened?.visibility ?? 'PRIVATE') !== 'PRIVATE';

  readonly form = new FormGroup({
    name: new FormControl(this.data.opened?.name ?? this.data.suggested?.name ?? '', {
      nonNullable: true, validators: [Validators.required, Validators.maxLength(100)],
    }),
    useCase: new FormControl(this.data.opened?.useCase ?? this.data.suggested?.useCase ?? '', { nonNullable: true }),
    visibility: new FormControl<BuildVisibility>(
      this.data.shareable ? this.data.opened?.visibility ?? 'PRIVATE' : 'PRIVATE', { nonNullable: true }),
  });

  /** asNew: "Save as new" while a saved build is open; otherwise the open one is updated. */
  save(asNew: boolean): void {
    this.form.controls.name.setValue(this.form.controls.name.value.trim());
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, useCase, visibility } = this.form.getRawValue();
    const request: SaveBuildRequest = { name, useCase: useCase || undefined, items: this.data.items, visibility,
      source: this.data.suggested?.source };
    const opened = this.data.opened;
    const call = opened && !asNew ? this.savedBuilds.update(opened.id, request) : this.savedBuilds.create(request);

    this.saving.set(true);
    this.error.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => this.dialogRef.close(saved),
      error: (error: unknown) => {
        if (showFieldErrors(error, this.form)) {
          return;
        }
        if (isApiError(error) && error.status === 404) {
          this.error.set('That build was deleted. Use "Save as new" to keep these parts.');
        } else {
          this.error.set(isApiError(error) ? error.message : 'Something went wrong. Please try again.');
        }
      },
    });
  }
}
