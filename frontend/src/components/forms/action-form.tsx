"use client";

import { useActionState, type ReactNode } from "react";
import type { FormMessage } from "../../types/verdia";

export function ActionForm({ action, submit, waiting, children, oneTime = false }: {
  action: (previous: FormMessage, data: FormData) => Promise<FormMessage>;
  submit: string;
  waiting: string;
  children: ReactNode;
  oneTime?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, { message: "" });

  return (
    <form action={formAction} className="workspace-form">
      {children}
      {state.message && (
        <p className={`form-message ${state.success ? "form-success" : "form-error"}`}
          role={state.success ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={pending || (oneTime && state.success)}>
        {pending ? waiting : submit} <span aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
