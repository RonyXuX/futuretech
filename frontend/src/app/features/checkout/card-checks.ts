import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Luhn check, the checksum every real card number has (the backend's CardNumberValidator does the same):
 * from the rightmost digit, double every second digit, subtract 9 when that gives more than 9, add everything up.
 * The sum must end in 0. It catches a mistyped digit; it does not prove the card exists.
 */
export function passesLuhn(digits: string): boolean {
  let sum = 0;
  let doubleIt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (doubleIt) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    doubleIt = !doubleIt;
  }
  return sum % 10 === 0;
}

/** 13-19 digits (spaces or dashes allowed) that pass Luhn. Empty is left to Validators.required. */
export function cardNumber(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (!value) {
    return null;
  }
  const digits = value.replace(/[ -]/g, '');
  if (!/^\d{13,19}$/.test(digits)) {
    return { format: true };
  }
  return passesLuhn(digits) ? null : { luhn: true };
}

/** MM/YY that hasn't passed yet (a card is valid until the end of its month). */
export function notExpired(control: AbstractControl): ValidationErrors | null {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(control.value ?? '');
  if (!match) {
    return control.value ? { format: true } : null;
  }
  const now = new Date();
  const [month, year] = [Number(match[1]), 2000 + Number(match[2])];
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1) ? null : { expired: true };
}
