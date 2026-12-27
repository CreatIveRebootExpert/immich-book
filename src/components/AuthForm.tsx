"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

type Props = { action: (s: FormState, f: FormData) => Promise<FormState>; submit: string; isNew?: boolean };

export function AuthForm({ action, submit, isNew }: Props) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="space-y-3">
      <label className="block">
        <span className="label">Benutzername</span>
        <input className="field" name="username" autoComplete={isNew ? "off" : "username"} autoCapitalize="none" required />
      </label>
      <label className="block">
        <span className="label">Passwort{isNew ? " (mindestens 10 Zeichen)" : ""}</span>
        <input className="field" name="password" type="password" autoComplete={isNew ? "new-password" : "current-password"} required />
      </label>
      {state.error && <p role="alert" className="text-danger">{state.error}</p>}
      {state.ok && <p role="status" className="text-accent">{state.ok}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Einen Moment …" : submit}</button>
    </form>
  );
}
