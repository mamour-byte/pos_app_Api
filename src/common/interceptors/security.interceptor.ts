import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class SecurityInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    // Add security headers
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'SAMEORIGIN');
    response.setHeader('X-XSS-Protection', '1; mode=block');
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    // Log security relevant information
    const clientIp = request.ip;
    const method = request.method;
    const url = request.url;
    const userAgent = request.get('user-agent') || 'unknown';

    return next.handle().pipe(
      tap(() => {
        // Log successful requests
        console.log(
          `[Security] ${method} ${url} from ${clientIp} using ${userAgent}`,
        );
      }),
    );
  }
}