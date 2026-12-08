import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyStateComponent } from './empty-state.component';
import { SkeletonComponent } from './skeleton.component';

describe('SkeletonComponent', () => {
  it('draws the asked number of placeholder cards and tells screen readers what is loading', () => {
    const fixture = TestBed.createComponent(SkeletonComponent);
    fixture.componentRef.setInput('kind', 'cards');
    fixture.componentRef.setInput('count', 3);
    fixture.componentRef.setInput('label', 'Loading products…');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('.card')).toHaveLength(3);
    const status = el.querySelector('[role=status]')!;
    expect(status.getAttribute('aria-label')).toBe('Loading products…');
  });

  it('rows by default', () => {
    const fixture = TestBed.createComponent(SkeletonComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.row')).toHaveLength(4);
  });
});

@Component({
  imports: [EmptyStateComponent],
  template: `<app-empty-state icon="shopping_cart" title="Your cart is empty." text="Add something.">
    <button type="button">Go to the shop</button>
  </app-empty-state>`,
})
class HostComponent {}

describe('EmptyStateComponent', () => {
  it('shows the title, the text and the buttons given to it', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h3')?.textContent).toBe('Your cart is empty.');
    expect(el.querySelector('p')?.textContent).toBe('Add something.');
    expect(el.querySelector('.actions button')?.textContent).toBe('Go to the shop');
  });
});
