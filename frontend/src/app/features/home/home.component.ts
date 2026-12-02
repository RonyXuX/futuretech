import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DesktopShowcaseComponent } from './desktop-showcase.component';

export interface Activity {
  icon: string;
  title: string;
  text: string;
}

export const ACTIVITIES: Activity[] = [
  {
    icon: 'psychology',
    title: 'Artificial Intelligence',
    text: 'Intelligent applications and AI-powered solutions.',
  },
  {
    icon: 'memory',
    title: 'Technology & Hardware',
    text: 'Exploring hardware, computing, and technology.',
  },
  {
    icon: 'science',
    title: 'Innovation & Research',
    text: 'Experimenting with ideas and emerging technologies.',
  },
];

export const FORGE_STEPS: Activity[] = [
  {
    icon: 'inventory_2',
    title: 'Pick your parts',
    text: 'Choose a processor, graphics card, memory and the rest from our catalog, or let ForgeAI suggest a build for your budget.',
  },
  {
    icon: 'verified',
    title: 'Instant compatibility check',
    text: 'Every part is checked against the others as you go: socket, memory type, case size, power and cooling.',
  },
  {
    icon: 'auto_awesome',
    title: 'Save or upgrade, smartly',
    text: 'ForgeAI shows where you can save with almost no loss in speed, and where a little more buys a lot more.',
  },
];

/** The FutureTech introduction page: who we are, what we do, and our project ForgeAI. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, MatButtonModule, MatIconModule, DesktopShowcaseComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  readonly activities = ACTIVITIES;
  readonly forgeSteps = FORGE_STEPS;
}
