export class ApiError extends Error {
  readonly status: number;
  readonly detalles?: Record<string, string[]>;

  constructor(status: number, mensaje: string, detalles?: Record<string, string[]>) {
    super(mensaje);
    this.status = status;
    this.detalles = detalles;
  }
}

export class AuthenticationFailedError extends ApiError {
  constructor(mensaje = "Credenciales no válidas.") {
    super(401, mensaje);
  }
}

export class NotAuthenticatedError extends ApiError {
  constructor(mensaje = "Se requiere autenticación.") {
    super(401, mensaje);
  }
}

export class PermissionDeniedError extends ApiError {
  constructor(mensaje = "No tienes permiso para realizar esta acción.") {
    super(403, mensaje);
  }
}

export class NotFoundError extends ApiError {
  constructor(mensaje = "No se encontró el recurso solicitado.") {
    super(404, mensaje);
  }
}

export class ValidationError extends ApiError {
  constructor(detalles: Record<string, string[]>, mensaje = "Los datos enviados no son válidos.") {
    super(400, mensaje, detalles);
  }
}

export class DomainBadRequestError extends ApiError {
  constructor(mensaje: string) {
    super(400, mensaje);
  }
}
