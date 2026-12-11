"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { ActionForm } from "../../components/forms/action-form";
import type { FormMessage } from "../../types/verdia";
import { useAuthNavigation } from "./auth-scene";

export function AuthForm({ children, ...form }: {
  action: (previous: FormMessage, data: FormData) => Promise<FormMessage>;
  submit: string;
  waiting: string;
  children: ReactNode;
}) {
  const animation = useRef<HTMLInputElement>(null);
  const navigate = useAuthNavigation();
  const showDashboard = useCallback(() => navigate("/dashboard"), [navigate]);

  useEffect(() => {
    if (animation.current) animation.current.value = "yes";
  }, []);

  return (
    <ActionForm {...form} onSuccess={showDashboard} oneTime>
      <input ref={animation} type="hidden" name="animate_success" />
      {children}
    </ActionForm>
  );
}
