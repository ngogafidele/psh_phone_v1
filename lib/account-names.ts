// No imports, so scripts and tests can load it under plain node.

/**
 * What an account signs in with: its username, or its email when it has none.
 * Null for a phone-only account whose holder has not yet chosen a username or
 * email on their setup link.
 */
export function signInNameOf(account: {
  username: string | null;
  email: string | null;
}): string | null {
  return account.username ?? account.email;
}

/**
 * One line for an account in a list: its username if it has one, then where
 * its links go — "jean.mugisha · jean@school.rw", or just the email of an
 * account made before usernames, or the phone of one not yet set up.
 */
export function accountSummary(account: {
  username: string | null;
  email: string | null;
  phone: string | null;
}) {
  return [account.username, account.email ?? account.phone].filter(Boolean).join(" · ");
}
