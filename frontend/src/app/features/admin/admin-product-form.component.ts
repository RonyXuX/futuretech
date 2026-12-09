import { Component, computed, DestroyRef, inject, input, numberAttribute, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { finalize, map, startWith, Subscription } from 'rxjs';
import { AdminService } from '../../core/api/admin.service';
import { AuthService } from '../../core/auth/auth.service';
import { isApiError } from '../../core/errors/api-error';
import {
  AdminProduct, PRODUCT_TYPES, ProductRequest, SPEC_FIELDS, SpecField, SpecKind, specKindOf, typeInfo,
} from '../../core/models/admin-product';
import { ProductType } from '../../core/models/product';
import { showFieldErrors } from '../auth/auth-errors';
import { restock } from './restock-dialog.component';
import { applyVisibility, buildSpecsGroup, isShown, specsRequest, SpecsGroup } from './spec-form';
import { SkeletonComponent } from '../../shared/skeleton.component';

type PageState = 'loading' | 'not-found' | 'error' | 'ready';

/** Two decimals at most, up to 8 digits before the point (the price column is NUMERIC(10,2)). */
const PRICE = /^\d{1,8}(\.\d{1,2})?$/;
const WHOLE = /^\d+$/;

/**
 * /admin/products/new and /admin/products/:id. The specs part is drawn from SPEC_FIELDS for the chosen type, so
 * the 9 spec kinds share one template. The backend checks everything again (e.g. threads >= cores) and its 400
 * errors land on the matching field ("specs.threads" -> the Threads input).
 */
@Component({
  selector: 'app-admin-product-form',
  imports: [SkeletonComponent, NgTemplateOutlet, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './admin-product-form.component.html',
  styleUrl: './admin-product-form.component.scss',
})
export class AdminProductFormComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  /** Staff see the product read-only (the server refuses their edits); they can still restock. */
  readonly isAdmin = inject(AuthService).isAdmin;

  /** Missing on /admin/products/new. */
  readonly id = input(null, { transform: (v: unknown) => v == null ? null : numberAttribute(v, 0) });

  readonly types = PRODUCT_TYPES;
  readonly isShown = isShown;

  readonly form = new FormGroup({
    productType: new FormControl<ProductType>('CPU', { nonNullable: true }),
    sku: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(50)] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
    brand: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    description: new FormControl('', { nonNullable: true }),
    imageUrl: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    price: new FormControl<number | null>(null, [Validators.required, Validators.min(0), Validators.pattern(PRICE)]),
    costPrice: new FormControl<number | null>(null, [Validators.required, Validators.min(0), Validators.pattern(PRICE)]),
    stockQuantity: new FormControl<number | null>(0, [Validators.required, Validators.min(0), Validators.pattern(WHOLE)]),
    warrantyMonths: new FormControl<number | null>(12, [Validators.required, Validators.min(0), Validators.pattern(WHOLE)]),
    performanceScore: new FormControl<number | null>(null, [Validators.min(0), Validators.max(100), Validators.pattern(WHOLE)]),
    specs: buildSpecsGroup('CPU') as SpecsGroup,
  });

  readonly state = signal<PageState>('ready');
  readonly loadError = signal<string | null>(null);
  /** The product as last loaded or saved (edit mode). */
  readonly product = signal<AdminProduct | null>(null);
  readonly kind = signal<SpecKind | null>('CPU');
  readonly specFields = computed<SpecField[]>(() => {
    const kind = this.kind();
    return kind ? SPEC_FIELDS[kind] : [];
  });

  private readonly prices = toSignal(this.form.valueChanges.pipe(
    startWith(null),
    map(() => ({ price: this.form.controls.price.value, cost: this.form.controls.costPrice.value })),
  ), { requireSync: true });

  /** "Margin 12.0% ($24.00 a piece)" under the cost field, so a typo (cost above price) shows at once. */
  readonly marginText = computed(() => {
    const { price, cost } = this.prices();
    if (typeof price !== 'number' || typeof cost !== 'number' || price <= 0) {
      return 'What the store pays the supplier. Never shown in the shop.';
    }
    const profit = price - cost;
    const percent = (profit / price * 100).toFixed(1);
    return profit < 0
      ? 'Sold at a loss: $' + (-profit).toFixed(2) + ' a piece below cost.'
      : `Margin ${percent}% ($` + profit.toFixed(2) + ' a piece). Never shown in the shop.';
  });

  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  private visibilityWatch?: Subscription;

  constructor() {
    // a new type means other spec fields (a new product only: the backend refuses changing the type later)
    this.form.controls.productType.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => this.useSpecsFor(type, null));
    this.watchVisibility();
  }

  ngOnInit(): void {
    const id = this.id();
    if (id === null) {
      return;
    }
    this.state.set('loading');
    this.admin.getProduct(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (product) => {
        this.fill(product);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        if (isApiError(error) && (error.status === 404 || error.status === 400)) {
          this.state.set('not-found');
        } else {
          this.loadError.set(isApiError(error) ? error.message : "Couldn't load this product.");
          this.state.set('error');
        }
      },
    });
  }

  typeLabel(type: ProductType): string {
    return typeInfo(type).label;
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.saveError.set('Some fields need fixing (marked in red).');
      return;
    }
    const request = this.toRequest();
    const product = this.product();
    this.saving.set(true);
    this.saveError.set(null);
    const call = product ? this.admin.updateProduct(product.id, request) : this.admin.createProduct(request);
    call.pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.snackBar.open(`"${saved.name}" ${product ? 'saved' : 'created'}.`, 'OK', { duration: 4000 });
        if (product) {
          this.fill(saved);
        } else {
          // new products start visible; the edit page has the Hide button
          void this.router.navigate(['/admin/products', saved.id], { replaceUrl: true });
        }
      },
      error: (error: unknown) => {
        if (showFieldErrors(error, this.form)) {
          this.saveError.set('Some fields need fixing (marked in red).');
        } else {
          // 409: the SKU is taken
          this.saveError.set(isApiError(error) ? error.message : "Couldn't save the product. Please try again.");
        }
      },
    });
  }

  toggleActive(): void {
    const product = this.product();
    if (!product) {
      return;
    }
    this.saving.set(true);
    this.admin.setProductActive(product.id, !product.active)
      .pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.product.set(saved);
          this.snackBar.open(saved.active ? 'Shown in the shop again.' : 'Hidden from the shop.', 'OK', { duration: 4000 });
        },
        error: (error: unknown) => this.saveError.set(isApiError(error) ? error.message : "Couldn't change it."),
      });
  }

  /** Adds to the saved stock right away (not on "Save changes"), and shows the new number in the form. */
  restock(): void {
    const product = this.product();
    if (!product) {
      return;
    }
    restock(this.dialog, { productId: product.id, name: product.name, stockQuantity: product.stockQuantity })
      .subscribe((saved) => {
        if (saved) {
          this.product.set(saved);
          this.form.controls.stockQuantity.setValue(saved.stockQuantity);
          this.snackBar.open(`${saved.stockQuantity} in stock now.`, 'OK', { duration: 4000 });
        }
      });
  }

  private fill(product: AdminProduct): void {
    this.product.set(product);
    this.form.controls.productType.setValue(product.productType, { emitEvent: false });
    this.form.controls.productType.disable({ emitEvent: false });
    this.form.patchValue({
      sku: product.sku, name: product.name, brand: product.brand, description: product.description ?? '',
      imageUrl: product.imageUrl ?? '', price: product.price, costPrice: product.costPrice ?? null,
      stockQuantity: product.stockQuantity,
      warrantyMonths: product.warrantyMonths, performanceScore: product.performanceScore,
    });
    this.useSpecsFor(product.productType, product);
    if (!this.isAdmin()) {
      this.form.disable({ emitEvent: false });
    }
    this.form.markAsPristine();
  }

  private useSpecsFor(type: ProductType, product: AdminProduct | null): void {
    const kind = specKindOf(type);
    this.kind.set(kind);
    this.form.setControl('specs', kind ? buildSpecsGroup(kind, product?.specs ?? null) : new FormGroup({}));
    this.watchVisibility();
  }

  /** e.g. picking "Liquid" shows the radiator size and hides the height */
  private watchVisibility(): void {
    this.visibilityWatch?.unsubscribe();
    const group = this.form.controls.specs;
    this.visibilityWatch = group.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const kind = this.kind();
      if (kind) {
        applyVisibility(kind, group);
      }
    });
  }

  private toRequest(): ProductRequest {
    const v = this.form.getRawValue();
    const kind = this.kind();
    const blankToNull = (s: string) => s.trim() === '' ? null : s.trim();
    return {
      sku: v.sku.trim(),
      name: v.name.trim(),
      brand: v.brand.trim(),
      description: blankToNull(v.description),
      imageUrl: blankToNull(v.imageUrl),
      price: v.price!,
      costPrice: v.costPrice!,
      stockQuantity: v.stockQuantity!,
      categorySlug: typeInfo(v.productType).category,
      productType: v.productType,
      warrantyMonths: v.warrantyMonths!,
      performanceScore: v.performanceScore ?? null,
      specs: kind ? specsRequest(kind, this.form.controls.specs) : null,
    };
  }
}
