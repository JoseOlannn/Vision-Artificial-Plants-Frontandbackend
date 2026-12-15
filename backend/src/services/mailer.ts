import nodemailer from "nodemailer";
import type { AppConfig } from "../config/env.js";

export interface OutboxMessage {
  to: string;
  subject: string;
  text: string;
}

export interface MailerService {
  sendPasswordReset(to: string, resetUrl: string): Promise<void>;
  readonly outbox: OutboxMessage[];
}

export function createMailerService(config: AppConfig): MailerService {
  const outbox: OutboxMessage[] = [];
  const transporter = config.smtpHost
    ? nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: !config.smtpUseTls && config.smtpPort === 465,
        auth: config.smtpUser
          ? { user: config.smtpUser, pass: config.smtpPassword }
          : undefined,
      })
    : null;

  return {
    outbox,
    async sendPasswordReset(to: string, resetUrl: string): Promise<void> {
      const subject = "Restablecer contraseña en Verdia";
      const text = [
        "Recibimos una solicitud para restablecer tu contraseña en Verdia.",
        "",
        "Abre el siguiente enlace para continuar:",
        resetUrl,
        "",
        "Si no solicitaste este cambio, puedes ignorar este mensaje.",
      ].join("\n");

      if (transporter) {
        await transporter.sendMail({
          from: config.fromEmail,
          to,
          subject,
          text,
        });
        return;
      }

      if (config.nodeEnv === "test") {
        outbox.push({ to, subject, text });
        return;
      }

      console.info(`[Verdia Mail] Para: ${to} | Asunto: ${subject}\n${text}`);
    },
  };
}
