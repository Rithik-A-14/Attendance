export const ALLOWED_EMAIL_DOMAIN = "veltech.edu.in";

/**
 * Checks whether an email address belongs to the allowed @veltech.edu.in domain.
 */
export function isAllowedVeltechEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`) && normalized.indexOf("@") > 0;
}
