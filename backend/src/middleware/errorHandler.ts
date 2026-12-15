import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/errors.js";

export function createErrorHandler(maxUploadMb: number) {
  return (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof ApiError) {
      const body: Record<string, unknown> = { mensaje: err.message };
      if (err.detalles) {
        body.detalles = err.detalles;
      }
      res.status(err.status).json(body);
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ mensaje: `La imagen supera el límite de ${maxUploadMb} MB.` });
        return;
      }
      res.status(400).json({ mensaje: "No se pudo procesar el archivo enviado." });
      return;
    }

    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ mensaje: "El cuerpo JSON no es válido." });
      return;
    }

    console.error("Error no controlado en API:", err);
    res.status(500).json({ mensaje: "Error interno del servidor." });
  };
}
