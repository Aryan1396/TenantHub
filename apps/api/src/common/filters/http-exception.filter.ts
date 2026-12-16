import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorCodes, type ApiErrorResponse, type ErrorCode } from '@tenanthub/contracts';
import { createLogger } from '@tenanthub/logger';
import { DomainException } from '../exceptions/domain.exception.js';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = createLogger({ service: 'api-errors' });

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = ErrorCodes.DEPENDENCY_UNAVAILABLE;
    let message = 'An unexpected error occurred';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof DomainException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        message = Array.isArray(obj.message)
          ? obj.message.join('; ')
          : String(obj.message ?? exception.message);
      }
      code = this.mapStatusToCode(status);
    } else if (exception instanceof Error) {
      this.logger.error(
        { requestId, path: req.url, err: exception.message, stack: exception.stack },
        'Unhandled exception',
      );
    }

    const payload: ApiErrorResponse = {
      error: {
        code,
        message,
        requestId,
        ...(details ? { details } : {}),
      },
    };

    res.status(status).json(payload);
  }

  private mapStatusToCode(status: number): ErrorCode {
    switch (status) {
      case 400:
        return ErrorCodes.VALIDATION_ERROR;
      case 401:
        return ErrorCodes.UNAUTHORIZED;
      case 403:
        return ErrorCodes.FORBIDDEN;
      case 404:
        return ErrorCodes.NOT_FOUND;
      case 409:
        return ErrorCodes.CONFLICT;
      case 422:
        return ErrorCodes.INVALID_STATE_TRANSITION;
      case 429:
        return ErrorCodes.RATE_LIMITED;
      default:
        return ErrorCodes.DEPENDENCY_UNAVAILABLE;
    }
  }
}
