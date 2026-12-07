/**
 * Mask an email address for log output so logs do not contain full addresses (PII).
 *
 * Keeps the first character of the local part and the domain:
 * `john.doe@gmail.com` → `j***@gmail.com`. Input without `@` becomes `***`.
 *
 * @param email - Email address (or any string) to mask
 * @returns Masked value safe to write to logs
 */
export function maskEmail(email: string): string {
  if (typeof email !== 'string') {
    return '***';
  }

  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) {
    return '***';
  }

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const first = local.slice(0, 1);

  return `${first}***@${domain}`;
}
