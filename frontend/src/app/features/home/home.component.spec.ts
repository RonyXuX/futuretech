import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ACTIVITIES, HomeComponent } from './home.component';

describe('HomeComponent (FutureTech introduction)', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    // the desktop slideshow asks for products; it has its own tests, so no answer is needed here
    TestBed.inject(HttpTestingController).match(() => true);
    return fixture.nativeElement as HTMLElement;
  }

  it('the hero introduces FutureTech, with the two buttons going to the sections below', () => {
    const page = render();

    expect(page.querySelector('.hero .lead')?.textContent)
      .toContain('FutureTech is an innovation-driven technology brand');
    const buttons = Array.from(page.querySelectorAll<HTMLAnchorElement>('.hero .actions a'));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Explore Our Projects', 'Discover FutureTech']);
    expect(buttons.map((b) => b.getAttribute('href'))).toEqual(['/#projects', '/#what-we-do']);
    expect(page.querySelector('#projects')).not.toBeNull();
    expect(page.querySelector('#what-we-do')).not.toBeNull();
  });

  it('What We Do shows the three activities', () => {
    const page = render();

    const titles = Array.from(page.querySelectorAll('.what-we-do .card h3')).map((h) => h.textContent?.trim());
    expect(titles).toEqual(ACTIVITIES.map((a) => a.title));
    expect(titles).toEqual(['Artificial Intelligence', 'Technology & Hardware', 'Innovation & Research']);
  });

  it('introduces ForgeAI with a button into the builder and the slideshow of shared builds', () => {
    const page = render();

    expect(page.querySelector('.forge h2')?.textContent).toContain('Build smarter. Build better.');
    expect(page.querySelector('.forge a[href="/build"]')?.textContent?.trim()).toBe('Start building');
    expect(page.querySelector('.forge app-model-showcase')).not.toBeNull();
  });

  it('explains how ForgeAI works in three numbered steps', () => {
    const page = render();

    const steps = Array.from(page.querySelectorAll('.forge .steps .step'));
    expect(steps.map((s) => s.querySelector('h4')?.textContent?.trim()))
      .toEqual(['Pick your parts', 'Instant compatibility check', 'Save or upgrade, smartly']);
    expect(steps.map((s) => s.querySelector('.step-number')?.textContent?.trim())).toEqual(['1', '2', '3']);
  });

  it('ends with a call to action: ForgeAI or the store', () => {
    const page = render();

    const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('.closing .actions a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/forge', '/shop']);
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Start with ForgeAI', 'Browse the store']);
  });
});
