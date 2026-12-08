import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';

/** Any URL no route knows (a typo, an old link). Shows where you are instead of silently going home. */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  template: `
    <section class="not-found">
      <p class="code" aria-hidden="true">404</p>
      <h1>Page not found</h1>
      <p class="muted">
        There is no page at <code>{{ path }}</code>. The link may be old, or the address may have a typo.
      </p>
      <div class="actions">
        <a mat-flat-button routerLink="/shop"><mat-icon>storefront</mat-icon> Go to the shop</a>
        <a mat-stroked-button routerLink="/forge"><mat-icon>auto_awesome</mat-icon> Build a PC with ForgeAI</a>
        <a mat-button routerLink="/">Home</a>
      </div>
    </section>
  `,
  styles: `
    .not-found {
      max-width: 640px;
      margin: 0 auto;
      padding: 96px 24px;
      text-align: center;
    }
    .code {
      margin: 0;
      font-family: 'Orbitron', sans-serif;
      font-size: clamp(4.5rem, 16vw, 8rem);
      font-weight: 900;
      line-height: 1;
      color: var(--ft-primary);
      text-shadow: 0 0 32px color-mix(in srgb, var(--ft-primary) 45%, transparent);
    }
    h1 {
      margin: 16px 0 8px;
    }
    .muted {
      color: var(--ft-text-muted);
    }
    code {
      color: var(--ft-text);
      word-break: break-all;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
      margin-top: 28px;

      a {
        border-radius: 999px;
      }
    }
  `,
})
export class NotFoundComponent {
  // the path only (no ?query), so a pasted link with tokens in it isn't echoed back on screen
  readonly path = inject(Router).url.split(/[?#]/)[0];
}
