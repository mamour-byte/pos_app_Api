import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url, ip } = request;
    const userAgent = request.get('user-agent') || 'unknown';
    const startTime = Date.now();

    return next.handle().pipe(
      tap(
        (data) => {
          const duration = Date.now() - startTime;
          this.logger.log(
            `${method} ${url} - IP: ${ip} - Duration: ${duration}ms - Status: 200`,
          );
        },
        (error) => {
          const duration = Date.now() - startTime;
          const status = error?.status || 500;
          this.logger.error(
            `${method} ${url} - IP: ${ip} - Duration: ${duration}ms - Status: ${status} - Error: ${error?.message || 'Unknown'}`,
          );
        },
      ),
    );
  }
}
