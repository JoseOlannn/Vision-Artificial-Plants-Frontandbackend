from rest_framework.exceptions import (
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    PermissionDenied,
    ValidationError,
)
from rest_framework.views import exception_handler


def spanish_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return response
    if isinstance(exc, AuthenticationFailed):
        response.data = {"mensaje": "Credenciales no válidas."}
    elif isinstance(exc, NotAuthenticated):
        response.data = {"mensaje": "Se requiere autenticación."}
    elif isinstance(exc, PermissionDenied):
        response.data = {"mensaje": "No tienes permiso para realizar esta acción."}
    elif isinstance(exc, NotFound):
        response.data = {"mensaje": "No se encontró el recurso solicitado."}
    elif isinstance(exc, ValidationError):
        response.data = {
            "mensaje": "Los datos enviados no son válidos.",
            "detalles": response.data,
        }
    return response
