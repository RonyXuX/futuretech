import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** "Nothing here yet" with an icon, a short explanation and (projected) buttons to move on. */
@Component({
  selector: 'app-empty-state',
  imports: [MatIconModule],
  template: `
    <div class="empty">
      <span class="icon" aria-hidden="true"><mat-icon>{{ icon() }}</mat-icon></span>
      <h3>{{ title() }}</h3>
      @if (text()) {
        <p>{{ text() }}</p>
      }
      <div class="actions"><ng-content /></div>
    </div>
  `,
  styles: `
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 40px 20px;
      text-align: center;
    }
    .icon {
      display: grid;
      place-items: center;
      width: 64px;
      height: 64px;
      margin-bottom: 8px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--ft-primary) 12%, transparent);
      color: var(--ft-primary);

      mat-icon {
        font-size: 32px;
        width: 32px;
        height: 32px;
      }
    }
    h3 {
      margin: 0;
      font-size: 1.1rem;
    }
    p {
      max-width: 420px;
      margin: 0;
      color: var(--ft-text-muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
      margin-top: 12px;
    }
    .actions:empty {
      display: none;
    }
  `,
})
export class EmptyStateComponent {
  readonly icon = input('inbox');
  readonly title = input.required<string>();
  readonly text = input<string>();
}
