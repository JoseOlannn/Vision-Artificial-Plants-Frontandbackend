import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "Verdia | Visión artificial para tus cultivos",
  description:
    "Conoce Verdia, un prototipo de evaluación visual de cultivos y orientación agronómica a partir de fotografías.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
