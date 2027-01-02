import { Catch, IntrinsicException, type ArgumentsHost, type HttpServer } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { logError } from '../engine/safety/log-error.js';

/**
 * Nest answers an unexpected error with a plain 500 and logs the whole error object, which can
 * hold a request with its token. This gives the same answer and logs the cleaned text only.
 */
@Catch()
export class UnexpectedErrorFilter extends BaseExceptionFilter {
  handleUnknownError(exception: unknown, host: ArgumentsHost, server: HttpServer): void {
    if (!(exception instanceof IntrinsicException)) logError('Unexpected error while answering a request.', exception);
    // Nest leaves this kind of error out of the log. The answer needs these two fields only.
    const quiet = new IntrinsicException();
    if (this.isHttpError(exception)) {
      Object.assign(quiet, { statusCode: exception.statusCode, message: exception.message });
    }
    super.handleUnknownError(quiet, host, server as never);
  }
}
