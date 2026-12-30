import "server-only";
import { cookies } from "next/headers";
import { signIn } from "./accounts";
import { HttpError } from "./api";
import { newToken, pkceChallenge } from "./crypto";
import { env } from "./env";
import { ImmichClient } from "./immich/client";
import { currentUser, startSession } from "./session";

/** Merkt sich Zustand und PKCE-Schlüssel, bis der Browser vom Anmeldedienst zurückkommt. */
const COOKIE = "fotobuch_login";
const PATH = "/api/auth";
const redirectUri = () => `${env.appUrl}${PATH}/callback`;

/** Texte der Anmeldeseite; die Adresse trägt nur die Kennung. */
export const LOGIN_ERRORS: Record<string, string> = {
  abgebrochen: "Die Anmeldung wurde abgebrochen.",
  abgelaufen: "Die Anmeldung ist abgelaufen oder wurde in einem anderen Fenster begonnen. Bitte erneut versuchen.",
  abgelehnt: "Immich hat die Anmeldung nicht angenommen. Vielleicht gibt es dort kein Konto für dich.",
  immich_unreachable: "Der Immich-Server ist nicht erreichbar.",
};

export async function startLogin(): Promise<string> {
  const state = newToken();
  const verifier = newToken();
  const url = await new ImmichClient(null).startLogin(redirectUri(), state, pkceChallenge(verifier));
  (await cookies()).set(COOKIE, `${state}.${verifier}`, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https:"), path: PATH, maxAge: 600 });
  return url;
}

/** Schließt die Anmeldung ab. Ergebnis ist die Kennung eines Fehlers oder `null`. */
export async function finishLogin(query: URLSearchParams): Promise<string | null> {
  const jar = await cookies();
  const [state, verifier] = (jar.get(COOKIE)?.value ?? "").split(".");
  jar.delete({ name: COOKIE, path: PATH });
  if (!state || !verifier || query.get("state") !== state) return "abgelaufen";
  if (query.has("error")) return "abgebrochen";
  try {
    const immich = new ImmichClient(null);
    const login = await immich.finishLogin(`${redirectUri()}?${query}`, state, verifier);
    try {
      await startSession((await signIn(login, await currentUser())).id);
    } finally {
      // Ab hier genügt der API-Key, die Immich-Sitzung wird nicht aufbewahrt.
      await new ImmichClient({ session: login.token }).logout().catch(() => {});
    }
    return null;
  } catch (e) {
    console.error("Anmeldung über Immich gescheitert:", e);
    return e instanceof HttpError && e.code === "immich_unreachable" ? e.code : "abgelehnt";
  }
}
