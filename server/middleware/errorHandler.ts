import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/errors";
import { logEvent } from "../utils/logger";
import { redactSecrets } from "../config/env";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

export function notFoundMiddleware(req: Request, res: Response): void {
  const requestId = req.requestId || "req_unknown";
  res.status(404).json({
    error: {
      code: "ENDPOINT_NOT_FOUND",
      message: `Route '${req.method} ${req.originalUrl}' does not exist.`,
      requestId,
    },
  });
}

export function createErrorHandler(secretToRedact?: string | null) {
  return function globalErrorHandler(
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ): void {
    const requestId = req.requestId || "req_unknown";

    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: redactSecrets(err.message, secretToRedact),
          details: err.details,
          requestId,
        },
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
          details: {
            issues: err.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          },
          requestId,
        },
      });
      return;
    }

    if (err && typeof err === "object" && "name" in err && (err as any).name === "MulterError") {
      const multerCode = (err as any).code as string;
      const isSize = multerCode === "LIMIT_FILE_SIZE";
      res.status(isSize ? 413 : 400).json({
        error: {
          code: isSize ? "FILE_TOO_LARGE" : "UPLOAD_ERROR",
          message: isSize
            ? "Uploaded file exceeds maximum allowed size limit."
            : `Upload failed (${multerCode}).`,
          requestId,
        },
      });
      return;
    }

    if (err instanceof SyntaxError && "body" in (err as any)) {
      res.status(400).json({
        error: {
          code: "MALFORMED_JSON",
          message: "Request body contains malformed JSON.",
          requestId,
        },
      });
      return;
    }

    const rawMsg = err instanceof Error ? err.message : "Unexpected server error";
    logEvent(
      "error",
      "unhandled_api_error",
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        errorMessage: rawMsg,
      },
      secretToRedact
    );

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred. Please try again or inspect server logs.",
        requestId,
      },
    });
  };
}
