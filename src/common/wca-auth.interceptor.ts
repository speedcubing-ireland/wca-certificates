import {HttpErrorResponse, HttpInterceptorFn} from '@angular/common/http';
import {inject} from '@angular/core';
import {catchError, throwError} from 'rxjs';
import {environment} from '../environments/environment';
import {AuthService} from './auth';

export const wcaAuthInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(environment.wcaUrl)) return next(request);

  const authService = inject(AuthService);
  const token = authService.getValidAccessToken();
  return next(token ? request.clone({setHeaders: {Authorization: `Bearer ${token}`}}) : request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        authService.logout();
      }
      return throwError(() => error);
    })
  );
};
