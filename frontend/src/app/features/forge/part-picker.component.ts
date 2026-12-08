import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { catchError, debounceTime, distinctUntilChanged, map, Observable, of, startWith, switchMap } from 'rxjs';
import { ProductService } from '../../core/api/product.service';
import { PageResponse } from '../../core/models/page';
import { ProductSort, ProductSummary } from '../../core/models/product';
import { productIcon } from '../shop/product-icon';
import { PartSlot } from './part-slots';
import { SkeletonComponent } from '../../shared/skeleton.component';

const PAGE_SIZE = 8;

type PickerState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; page: PageResponse<ProductSummary> };

/** Opens the picker for one slot; emits the chosen product, or undefined if closed without choosing. */
export function pickPart(dialog: MatDialog, slot: PartSlot): Observable<ProductSummary | undefined> {
  return dialog.open<PartPickerComponent, PartSlot, ProductSummary>(PartPickerComponent, {
    data: slot,
    width: '640px',
    maxWidth: '95vw',
  }).afterClosed();
}

/** The in-stock products of one part type, searchable and sortable. The rule engine checks the choice afterwards. */
@Component({
  selector: 'app-part-picker',
  imports: [SkeletonComponent, CurrencyPipe, ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './part-picker.component.html',
  styleUrl: './part-picker.component.scss',
})
export class PartPickerComponent {
  private readonly productService = inject(ProductService);
  private readonly dialogRef = inject(MatDialogRef<PartPickerComponent, ProductSummary>);
  readonly slot = inject<PartSlot>(MAT_DIALOG_DATA);
  readonly productIcon = productIcon;

  readonly searchBox = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(
    this.searchBox.valueChanges.pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged()),
    { initialValue: '' },
  );
  readonly sort = signal<ProductSort>('PRICE_ASC');
  readonly page = signal(0);
  readonly sorts: { value: ProductSort; label: string }[] = [
    { value: 'PRICE_ASC', label: 'Price: low to high' },
    { value: 'PRICE_DESC', label: 'Price: high to low' },
    { value: 'PERFORMANCE', label: 'Performance' },
  ];

  private readonly query = computed(() => ({
    category: this.slot.category,
    search: this.search() || undefined,
    sort: this.sort(),
    inStock: true,
    page: this.page(),
    size: PAGE_SIZE,
  }));

  readonly state = toSignal(
    toObservable(this.query).pipe(
      switchMap((q) => this.productService.searchProducts(q).pipe(
        map((page): PickerState => ({ status: 'ready', page })),
        catchError(() => of<PickerState>({ status: 'error' })),
        startWith<PickerState>({ status: 'loading' }),
      )),
    ),
    { initialValue: { status: 'loading' } as PickerState },
  );

  constructor() {
    // a new search starts again at the first page
    this.searchBox.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.page.set(0));
  }

  chooseSort(sort: ProductSort): void {
    this.sort.set(sort);
    this.page.set(0);
  }

  choose(product: ProductSummary): void {
    this.dialogRef.close(product);
  }
}
