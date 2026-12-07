import { ViewportScroller } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { KEEP_SCROLL, provideScrollHandling } from './scroll-handling';

describe('provideScrollHandling', () => {
  const events = new Subject<unknown>();
  const lastNavigation = signal<{ extras: { state?: Record<string, unknown> } } | null>(null);
  let scrollToPosition: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollToPosition = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events, lastSuccessfulNavigation: lastNavigation } },
        { provide: ViewportScroller, useValue: { scrollToPosition } },
        provideScrollHandling(),
      ],
    });
    TestBed.inject(Router);   // creates the environment, which runs the initializer
  });

  function navigated(state: Record<string, unknown> | undefined, position: [number, number] | null = null, anchor: string | null = null): void {
    lastNavigation.set({ extras: { state } });
    events.next(new Scroll(new NavigationEnd(1, '/x', '/x'), position, anchor));
  }

  it('a new page starts at the top', () => {
    navigated(undefined);
    expect(scrollToPosition).toHaveBeenCalledWith([0, 0]);
  });

  it('a navigation that asked for KEEP_SCROLL (a shop filter) stays where it is', () => {
    navigated(KEEP_SCROLL);
    expect(scrollToPosition).not.toHaveBeenCalled();
  });

  it('Back/Forward return to the remembered position', () => {
    navigated(undefined, [0, 640]);
    expect(scrollToPosition).toHaveBeenCalledWith([0, 640]);
  });

  it('#anchors are left to the router', () => {
    navigated(undefined, null, 'projects');
    expect(scrollToPosition).not.toHaveBeenCalled();
  });
});
