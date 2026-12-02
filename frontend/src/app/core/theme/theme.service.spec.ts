import { DOCUMENT } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AppComponent } from '../../app.component';
import { ThemeService } from './theme.service';

@Component({ template: '' })
class EmptyPage {}

describe('theme switch (store green / ForgeAI orange)', () => {
  let html: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([
        { path: '', component: EmptyPage },
        { path: 'build', component: EmptyPage, data: { theme: 'forge' } },
        { path: 'forge', data: { theme: 'forge' }, children: [{ path: 'recommend', component: EmptyPage }] },
      ])],
    });
    html = TestBed.inject(DOCUMENT).documentElement;
    html.classList.remove('theme-forge');
  });

  async function go(url: string): Promise<void> {
    const fixture = TestBed.createComponent(AppComponent);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('the store pages use the green store look', async () => {
    await go('/');
    expect(html.classList.contains('theme-forge')).toBe(false);
    expect(TestBed.inject(ThemeService).current()).toBe('store');
  });

  it('a ForgeAI page switches the whole site to the orange look', async () => {
    await go('/build');
    expect(html.classList.contains('theme-forge')).toBe(true);
  });

  it('leaving ForgeAI switches back', async () => {
    await go('/build');
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.tick();
    expect(html.classList.contains('theme-forge')).toBe(false);
  });

  it('a child page inherits the look from its parent route', async () => {
    await go('/forge/recommend');
    expect(html.classList.contains('theme-forge')).toBe(true);
  });
});
