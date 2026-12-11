import type { ReactNode } from "react";
import { AuthScene } from "../../features/auth/auth-scene";
import "./auth.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthScene>{children}</AuthScene>;
}
