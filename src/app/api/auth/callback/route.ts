import { redirect } from "next/navigation";
import { finishLogin } from "@/lib/login";

/** Rückkehr vom Anmeldedienst. Ohne `route(...)`, denn hier ist noch niemand angemeldet. */
export async function GET(req: Request) {
  const error = await finishLogin(new URL(req.url).searchParams);
  redirect(error ? `/login?fehler=${error}` : "/");
}
