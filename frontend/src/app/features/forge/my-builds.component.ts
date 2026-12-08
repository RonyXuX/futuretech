import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter, Observable, of, switchMap } from 'rxjs';
import { SavedBuildService } from '../../core/api/saved-build.service';
import { MAX_SAVED_BUILDS, SavedBuild, SavedBuildSummary, VISIBILITY_TEXT } from '../../core/models/saved-build';
import { confirmAction } from '../../shared/confirm-dialog.component';
import { BuildDraftService, toBuildPart } from './build-draft.service';
import { SkeletonComponent } from '../../shared/skeleton.component';

/**
 * "My builds" under the builder's summary (logged-in customers). Open loads a saved build into the builder
 * (asking first if that would lose unsaved parts); Delete asks first. The builder calls reload() after a save.
 */
@Component({
  selector: 'app-my-builds',
  imports: [SkeletonComponent, CurrencyPipe, DatePipe, MatButtonModule, MatIconModule],
  templateUrl: './my-builds.component.html',
  styleUrl: './my-builds.component.scss',
})
export class MyBuildsComponent implements OnInit {
  private readonly savedBuilds = inject(SavedBuildService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  readonly draft = inject(BuildDraftService);

  readonly max = MAX_SAVED_BUILDS;
  readonly visibilityText = VISIBILITY_TEXT;
  /** null while loading the first time */
  readonly builds = signal<SavedBuildSummary[] | null>(null);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.savedBuilds.list().subscribe({
      next: (builds) => {
        this.builds.set(builds);
        this.failed.set(false);
      },
      error: () => this.failed.set(true),
    });
  }

  open(build: SavedBuildSummary): void {
    this.askToReplace(build.name).pipe(
      filter((yes) => yes === true),
      switchMap(() => this.savedBuilds.get(build.id)),
    ).subscribe({
      next: (saved) => this.load(saved),
      error: () => this.reload(),   // errorInterceptor showed why; e.g. deleted in another tab, so refresh the list
    });
  }

  delete(build: SavedBuildSummary): void {
    const shared = build.visibility !== 'PRIVATE' ? ' It is also taken out of the shop.' : '';
    confirmAction(this.dialog, {
      title: `Delete "${build.name}"?`,
      message: `This saved build is deleted for good.${shared}`,
      confirm: 'Delete',
    }).pipe(
      filter((yes) => yes === true),
      switchMap(() => this.savedBuilds.delete(build.id)),
    ).subscribe({
      next: () => {
        // the parts stay in the builder; saving them again makes a new build
        if (this.draft.opened()?.id === build.id) {
          this.draft.forgetSaved();
        }
        this.snackBar.open(`"${build.name}" deleted.`, 'OK', { duration: 4000 });
        this.reload();
      },
      error: () => this.reload(),
    });
  }

  private askToReplace(name: string): Observable<boolean | undefined> {
    if (!this.draft.hasUnsavedChanges()) {
      return of(true);
    }
    return confirmAction(this.dialog, {
      title: `Open "${name}"?`,
      message: 'Your builder has parts that are not saved. Opening this build replaces them.',
      confirm: 'Open it',
      cancel: 'Keep my parts',
    });
  }

  private load(saved: SavedBuild): void {
    const sold = saved.items.filter((l) => l.available);
    this.draft.openSaved(
      sold.map(toBuildPart),
      { id: saved.id, name: saved.name, useCase: saved.useCase, visibility: saved.visibility,
        items: saved.items.map((l) => ({ productId: l.productId, quantity: l.quantity })) },
    );
    const skipped = saved.items.length - sold.length;
    this.snackBar.open(skipped === 0 ? `"${saved.name}" is open.`
      : `"${saved.name}" is open, without ${skipped} part(s) that are no longer sold.`, 'OK', { duration: 5000 });
  }
}
