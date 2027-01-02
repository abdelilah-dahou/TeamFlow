export type SsoAnswer = { problem: string } | { code?: string; token?: string } | null;

/**
 * What the sign-in service sent back in the address, or null when nobody was sent here. Without the
 * same state on both sides, someone else may have started this sign-in, so it is refused.
 */
export function readSsoAnswer(search: string, hash: string, expectedState: string | null): SsoAnswer {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const error = query.get("error_description") || query.get("error");
  if (error) return { problem: `Keycloak error: ${error}` };

  const code = query.get("code") || undefined;
  // Tokens count only behind the "#", which is never sent to a server.
  const token = fragment.get("access_token") || fragment.get("id_token") || undefined;
  if (!code && !token) return null;

  const state = query.get("state") || fragment.get("state");
  if (!expectedState || state !== expectedState) {
    return { problem: "Invalid OAuth state parameter. Please start sign-in again." };
  }
  return { code, token };
}
