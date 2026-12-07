export const passwordRequirements =
  'Use at least six characters, including an uppercase letter, a lowercase letter, a number and a symbol.';

// Only the server enforces the Identity password policy. This is immediate form feedback.
export function passwordFormError(password: string, confirmation: string): string {
  if (password !== confirmation) return 'Passwords do not match.';
  return password.length < 6 ? passwordRequirements : '';
}

export const differentPassword = 'Choose a password different from your current password.';
