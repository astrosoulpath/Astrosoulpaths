import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';

/** No request URL, headers, body, account identity, exception message or stack is logged. */
@Catch()
export class SafeHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    if (status < 500 && exception instanceof HttpException) {
      const body = exception.getResponse();
      response
        .status(status)
        .json(
          typeof body === 'string'
            ? { statusCode: status, message: body }
            : body,
        );
      return;
    }
    const requestId = randomUUID();
    process.stderr.write(
      JSON.stringify({ event: 'http_server_error', status, requestId }) + '\n',
    );
    response.status(status).json({
      statusCode: status,
      message: 'Internal server error',
      requestId,
    });
  }
}
