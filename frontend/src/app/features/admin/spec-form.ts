import { FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { ProductRequest, SPEC_FIELDS, SpecField, SpecKind } from '../../core/models/admin-product';
import { ProductSpecs } from '../../core/models/product';

export type SpecsGroup = FormGroup<Record<string, FormControl<unknown>>>;

const WHOLE_NUMBER = /^-?\d+$/;

function validatorsFor(field: SpecField): ValidatorFn[] {
  const validators: ValidatorFn[] = [];
  if (field.required && field.type !== 'bool') {
    validators.push(Validators.required);
  }
  if (field.min !== undefined) {
    validators.push(Validators.min(field.min));
  }
  if (field.type === 'int') {
    validators.push(Validators.pattern(WHOLE_NUMBER));
  }
  if (field.maxLength !== undefined && field.type === 'text') {
    validators.push(Validators.maxLength(field.maxLength));
  }
  return validators;
}

/** What the input shows: a socket list as "AM4, AM5", a missing yes/no as "no". */
function initialValue(field: SpecField, saved: unknown): unknown {
  if (field.type === 'list') {
    return Array.isArray(saved) ? saved.join(', ') : '';
  }
  if (field.type === 'bool') {
    return saved === true;
  }
  if (field.type === 'select') {
    return saved ?? field.options![0].value;
  }
  return saved ?? null;
}

/** One control per field of this kind, filled from the saved specs when editing. */
export function buildSpecsGroup(kind: SpecKind, saved: ProductSpecs | null = null): SpecsGroup {
  const group: SpecsGroup = new FormGroup({});
  for (const field of SPEC_FIELDS[kind]) {
    group.addControl(field.key, new FormControl<unknown>(initialValue(field, saved?.[field.key]), validatorsFor(field)));
  }
  applyVisibility(kind, group);
  return group;
}

export function isShown(field: SpecField, group: SpecsGroup): boolean {
  return !field.showIf || group.get(field.showIf.key)?.value === field.showIf.value;
}

/**
 * A field that doesn't apply (a liquid cooler's height) is disabled: no validation, and it is left out of the
 * value, so it is sent as null, which the backend requires.
 */
export function applyVisibility(kind: SpecKind, group: SpecsGroup): void {
  for (const field of SPEC_FIELDS[kind]) {
    const control = group.get(field.key)!;
    if (isShown(field, group)) {
      control.enable({ emitEvent: false });
    } else {
      control.disable({ emitEvent: false });
    }
  }
}

/** The specs as the backend wants them: { kind, ...fields }, hidden fields null, blank optional text null. */
export function specsRequest(kind: SpecKind, group: SpecsGroup): NonNullable<ProductRequest['specs']> {
  const specs: NonNullable<ProductRequest['specs']> = { kind };
  for (const field of SPEC_FIELDS[kind]) {
    const control = group.get(field.key)!;
    const value = control.disabled ? null : control.value;
    switch (field.type) {
      case 'list':
        specs[field.key] = String(value ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
        break;
      case 'text':
        specs[field.key] = typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
        break;
      case 'bool':
        specs[field.key] = value === true;
        break;
      default:
        specs[field.key] = value === '' || value === undefined ? null : value as number | string | null;
    }
  }
  return specs;
}
