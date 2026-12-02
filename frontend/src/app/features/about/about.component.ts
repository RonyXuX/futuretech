import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

export interface Point {
  icon: string;
  title: string;
  text: string;
}

// Only what is true of the store today; no invented history, team or numbers
export const OFFERS: Point[] = [
  {
    icon: 'storefront',
    title: 'A complete tech store',
    text: 'Laptops, pre-built desktops, every PC part and the accessories around them, in one place.',
  },
  {
    icon: 'desktop_windows',
    title: 'FutureTech Forge desktops',
    text: 'Our own pre-built desktops, from quiet office machines to 4K workstations, assembled and tested by us.',
  },
  {
    icon: 'verified_user',
    title: 'Warranty and rewards',
    text: 'Every purchase records its warranty, and every order earns points: one point per whole dollar.',
  },
];

export const PRINCIPLES: Point[] = [
  {
    icon: 'rule',
    title: 'Checked, not guessed',
    text: 'ForgeAI checks compatibility with clear rules (socket, memory, size, power, cooling), and every AI suggestion passes those same checks before you see it.',
  },
  {
    icon: 'balance',
    title: 'Honest advice',
    text: 'We show where you can save with almost no loss in speed, not only where you can spend more.',
  },
  {
    icon: 'lock',
    title: 'Your data stays yours',
    text: 'The AI only sees our catalog and what you ask for, never your name, address or orders.',
  },
];

@Component({
  selector: 'app-about',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent {
  readonly offers = OFFERS;
  readonly principles = PRINCIPLES;
}
