import { AgentAccess } from "@/components/AgentAccess";
import { ClaudeKeyForm } from "@/components/ClaudeKeyForm";
import { Header } from "@/components/Header";
import { LoginForm } from "@/components/LoginForm";
import { Uploads } from "@/components/Uploads";
import { aiReady } from "@/lib/ai/key";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { accessList } from "@/lib/tokens";
import { deleteUserAction } from "../actions";

export const metadata = { title: "Einstellungen" };

export default async function SettingsPage() {
  const me = await requireUser();
  const [users, icc, fonts, access] = await Promise.all([
    me.role === "ADMIN" ? db.user.findMany({ select: { id: true, username: true, role: true, immichId: true }, orderBy: { createdAt: "asc" } }) : [],
    db.iccProfile.findMany({ where: { ownerId: me.id }, select: { id: true, name: true, colorSpace: true } }),
    db.font.findMany({ where: { ownerId: me.id }, select: { id: true, family: true } }),
    accessList(me.id),
  ]);
  return (
    <>
      <Header username={me.username} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-semibold">Einstellungen</h1>
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-semibold">Immich</h2>
          {me.immichKeyEnc && me.immichId
            ? <p className="mb-3">Verbunden mit <b>{env.immichUrl}</b> als <b>{me.username}</b>.</p>
            : <p className="mb-3">Dieses Konto stammt aus der Zeit eigener Passwörter. Verbinde es jetzt mit Immich, damit du dich weiter anmelden kannst.</p>}
          <LoginForm submit={me.immichId ? "Neu verbinden" : "Mit Immich verbinden"} />
          <p className="mt-3 text-muted">Die App hat dafür in Immich den API-Key „Fotobuch“ mit reinen Leserechten angelegt. Er liegt verschlüsselt auf dem Server und wird nie an den Browser geschickt.</p>
        </section>
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-semibold">Zugang für Agenten (MCP)</h2>
          <p className="mb-3 text-muted">Damit gestaltet dein eigener Agent, zum Beispiel Claude Code, Bücher in dieser App. Ein Anthropic-Schlüssel ist dafür nicht nötig.</p>
          <AgentAccess endpoint={`${env.appUrl}/api/mcp`} items={access} />
        </section>
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-semibold">Anordnung mit Claude</h2>
          <p className="mb-3 text-muted">Optional: Mit deinem eigenen Anthropic-Schlüssel ordnet Claude Seiten direkt im Editor an.</p>
          <ClaudeKeyForm hasKey={!!me.anthropicKeyEnc} enabled={aiReady(me)} />
        </section>
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-semibold">Farbprofile</h2>
          <p className="mb-3 text-muted">CMYK-Ausgabeprofile (.icc) deiner Druckerei für den Export, zum Beispiel „ISO Coated v2 300 %“ oder „PSO Coated v3“.</p>
          <Uploads kind="icc" items={icc.map((i) => ({ id: i.id, label: `${i.name} (${i.colorSpace})` }))} />
        </section>
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-semibold">Eigene Schriften</h2>
          <p className="mb-3 text-muted">TTF oder OTF. Achte darauf, dass die Lizenz das Einbetten in PDFs erlaubt.</p>
          <Uploads kind="fonts" items={fonts.map((f) => ({ id: f.id, label: f.family }))} />
        </section>
        {me.role === "ADMIN" && (
          <section className="card p-5">
            <h2 className="mb-1 text-lg font-semibold">Nutzer</h2>
            <p className="mb-3 text-muted">Konten entstehen bei der ersten Anmeldung über Immich. Wer dort Admin ist, ist es auch hier.</p>
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <li key={u.id} className="flex items-center gap-2 py-2">
                  {u.username} {u.role === "ADMIN" && <span className="text-muted">Admin</span>}
                  {!u.immichId && <span className="text-muted">noch nicht mit Immich verbunden</span>}
                  {u.id !== me.id && (
                    <details className="ml-auto">
                      <summary className="btn btn-danger">Löschen</summary>
                      <form action={deleteUserAction} className="mt-2 flex items-center gap-2">
                        <input type="hidden" name="id" value={u.id} />
                        <span>Löscht auch alle Bücher.</span>
                        <button className="btn btn-danger">Endgültig löschen</button>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
