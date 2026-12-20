import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";

/**
 * A password that can be read out or pasted, long enough to satisfy the
 * change-password rules its holder will meet on first sign-in. Issued with
 * `mustChangePassword: true`, so it only ever opens /change-password.
 *
 * Only `scripts/create-monitor.mts` still issues one, for the first monitor on
 * an empty database. Every other account gets an account link instead.
 */
export function generateTemporaryPassword() {
  return randomBytes(12).toString("base64url");
}

/**
 * The password of an account whose holder has not chosen one yet: a real
 * bcrypt hash of a random value that is never shown or kept, so no password
 * matches it. `passwordHash` is required, and a well-formed hash keeps sign-in
 * on its ordinary path. The account link is how its holder gets in.
 */
export function unusablePasswordHash() {
  return bcrypt.hash(randomBytes(32).toString("base64url"), 10);
}
