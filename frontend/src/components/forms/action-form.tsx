"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import type { FormMessage } from "../../types/verdia";

export function ActionForm({ action, submit, waiting, children, oneTime = false, onSuccess }: {
  action: (previous: FormMessage, data: FormData) => Promise<FormMessage>;
  submit: string;
  waiting: string;
  children: ReactNode;
  oneTime?: boolean;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, { message: "" });
  const working = pending || Boolean(state.success && onSuccess);

  useEffect(() => {
    if (state.success) onSuccess?.();
  }, [state, onSuccess]);

  return (
    <form action={formAction} className="workspace-form">
      {children}
      {state.message && (
        <p className={`form-message ${state.success ? "form-success" : "form-error"}`}
          role={state.success ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={working || (oneTime && state.success)}>
        {working ? waiting : submit} <span aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
