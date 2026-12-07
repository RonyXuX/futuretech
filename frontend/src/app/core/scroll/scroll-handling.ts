import { ViewportScroller } from '@angular/common';
import { DestroyRef, inject, provideEnvironmentInitializer } from '@angular/core';
import { Router, Scroll } from '@angular/router';

/** Put this in a navigation's `state` to stay where the user is (e.g. a shop filter only changes the URL's ?query). */
export const KEEP_SCROLL = { keepScroll: true };

/**
 * Replaces the router's own "scroll to top after every navigation" (which made the shop jump up on every
 * filter click). Back/Forward return to where the user was, #anchors are left to the router, every other
 * navigation starts at the top unless it asked for KEEP_SCROLL.
 * Needs withInMemoryScrolling({ scrollPositionRestoration: 'disabled' }) so the router emits Scroll events
 * but doesn't move the page itself.
 */
export function provideScrollHandling() {
  return provideEnvironmentInitializer(() => {
    const router = inject(Router);
    const scroller = inject(ViewportScroller);
    const subscription = router.events.subscribe((event) => {
      if (!(event instanceof Scroll)) {
        return;
      }
      if (event.position) {
        scroller.scrollToPosition(event.position);
      } else if (!event.anchor && !router.lastSuccessfulNavigation()?.extras.state?.['keepScroll']) {
        scroller.scrollToPosition([0, 0]);
      }
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  });
}
