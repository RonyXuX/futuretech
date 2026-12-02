import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { MAT_ICON_DEFAULT_OPTIONS } from '@angular/material/icon';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';
import { errorInterceptor } from './core/errors/error.interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Order matters: errorInterceptor is outermost, so authInterceptor sees a 401 first and can renew the
    // token and retry before any error message is shown.
    provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
      // Required: ShopComponent receives ?category= and ?page= through its inputs.
      // Removing this silently breaks filtering and paging.
      withComponentInputBinding(),
    ),
    // a refresh cookie from an earlier visit logs the customer back in before the first page shows
    provideAppInitializer(() => inject(AuthService).restoreSession()),
    // <mat-icon>name</mat-icon> uses the Material Symbols font loaded in index.html
    { provide: MAT_ICON_DEFAULT_OPTIONS, useValue: { fontSet: 'material-symbols-outlined' } },
  ],
};
