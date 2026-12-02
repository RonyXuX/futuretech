import { Validators } from '@angular/forms';

// The same rules as the backend's @StrongPassword, so the form agrees with the server
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;
const HAS_LETTER = /[A-Za-z]/;
const HAS_DIGIT = /\d/;

export const passwordValidators = [Validators.required, Validators.minLength(PASSWORD_MIN),
  Validators.maxLength(PASSWORD_MAX), Validators.pattern(HAS_LETTER), Validators.pattern(HAS_DIGIT)];

/** The rules shown under a new-password field, ticked as they are met. */
export function passwordRules(value: string): { text: string; met: boolean }[] {
  return [
    { text: `At least ${PASSWORD_MIN} characters`, met: value.length >= PASSWORD_MIN },
    { text: 'At least one letter', met: HAS_LETTER.test(value) },
    { text: 'At least one digit', met: HAS_DIGIT.test(value) },
  ];
}
