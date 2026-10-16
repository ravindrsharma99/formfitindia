"""Application-wide exceptions and error handling."""
from __future__ import annotations

import logging

from fastapi import HTTPException, Request, status
from fastapi.responses import JSONResponse

logger = logging.getLogger("formfit")


class AppError(Exception):
    """Base class for expected, user-facing application errors."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    code: str = "app_error"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class ValidationError(AppError):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "validation_error"


class EmailNotVerifiedError(AppError):
    """Credentials were correct but the address has not been confirmed yet.

    A distinct code (rather than the generic ``unauthorized``) lets the client
    offer a "resend confirmation email" action instead of a dead end. This is
    only ever raised *after* the password checks out, so it leaks nothing.
    """

    status_code = status.HTTP_403_FORBIDDEN
    code = "email_not_verified"


class UnsupportedFileTypeError(AppError):
    """The uploaded file's format is not accepted by the requested tool."""
    status_code = status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    code = "unsupported_file_type"


class FileTooLargeError(AppError):
    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    code = "file_too_large"


class EmptyFileError(AppError):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "empty_file"


class ProcessingError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    code = "processing_error"


class PasswordProtectedError(AppError):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "password_protected"


class NotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "not_found"


class AuthError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    code = "unauthorized"


class ForbiddenError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "forbidden"


class ConflictError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "conflict"


class ServiceUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "service_unavailable"


async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


async def http_error_handler(_: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": "http_error", "message": str(exc.detail)}},
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catch-all so unexpected failures return structured JSON, not a bare 500.

    Without this, an unhandled exception surfaces to the browser as an opaque
    ``500 Internal Server Error`` with an empty body, which the client can only
    report as a generic "Request failed (500)". Logging the traceback here keeps
    the real cause visible in the server logs.
    """
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "internal_error",
                "message": (
                    "Something went wrong while processing your request. "
                    "Please try again."
                ),
            }
        },
    )
