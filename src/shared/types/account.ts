/**
 * Account (sign-in) user shape.
 *
 * The wire format is snake_case (`is_admin`, `created_at`, `last_login_at`); the
 * API client maps it to this camelCase shape, matching the rest of the app.
 * There is no session token in this type: the session lives in an HttpOnly
 * cookie that JavaScript can never read.
 */
export interface AccountUser {
  id: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}
