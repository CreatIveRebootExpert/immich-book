import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { LOGIN_ERRORS } from "@/lib/login";
import { currentUser } from "@/lib/session";

export const metadata = { title: "Anmelden" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ fehler?: string | string[] }> }) {
  const { fehler } = await searchParams;
  if (!fehler && (await currentUser())) redirect("/");
  return (
    <main className="mx-auto mt-[18vh] w-full max-w-sm px-4">
      <h1 className="mb-4 text-2xl font-semibold">Fotobuch</h1>
      <div className="card p-5">
        <p className="mb-4 text-muted">Du meldest dich mit deinem Immich-Konto an. Ein eigenes Passwort brauchst du hier nicht.</p>
        <LoginForm submit="Mit Immich anmelden" error={typeof fehler === "string" ? LOGIN_ERRORS[fehler] : undefined} />
      </div>
    </main>
  );
}
