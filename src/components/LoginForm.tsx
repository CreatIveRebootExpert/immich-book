"use client";
import { useActionState } from "react";
import { loginAction } from "@/app/actions";

export function LoginForm({ submit, error }: { submit: string; error?: string }) {
  const [state, run, pending] = useActionState(loginAction, { error });
  return (
    <form action={run} className="space-y-3">
      {state.error && <p role="alert" className="text-danger">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Einen Moment …" : submit}</button>
    </form>
  );
}
