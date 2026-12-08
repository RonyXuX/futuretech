import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { NotFoundComponent } from './not-found.component';

@Component({ template: '' })
class StubComponent {}

describe('NotFoundComponent', () => {
  it('an unknown URL stays where it is and says the page does not exist (path only, no query)', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'shop', component: StubComponent }, { path: '**', component: NotFoundComponent }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/shopp?token=secret');

    expect(TestBed.inject(Router).url).toBe('/shopp?token=secret');
    const text = harness.routeNativeElement!.textContent!;
    expect(text).toContain('Page not found');
    expect(text).toContain('/shopp');
    expect(text).not.toContain('secret');
  });

  it('is the last route of the app (a catch-all placed earlier would hide real pages)', () => {
    const last = routes[routes.length - 1];
    expect(last.path).toBe('**');
    expect(last.redirectTo).toBeUndefined();
  });
});
