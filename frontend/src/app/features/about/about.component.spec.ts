import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CONTACT, ContactComponent } from '../contact/contact.component';
import { AboutComponent } from './about.component';

function render<T>(component: Type<T>): HTMLElement {
  TestBed.configureTestingModule({ imports: [component], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('AboutComponent', () => {
  it('tells who we are, what we offer, ForgeAI, and how we work', () => {
    const page = render(AboutComponent);

    expect(page.querySelector('h1')?.textContent).toContain('About FutureTech');
    expect(page.querySelectorAll('.ft-card')).toHaveLength(6);
    expect(page.querySelector('.forge a[href="/forge"]')).not.toBeNull();
    expect(page.querySelector('a[href="/contact"]')).not.toBeNull();
  });
});

describe('ContactComponent', () => {
  it('offers email, ForgeAI help and the shop', () => {
    const page = render(ContactComponent);

    const mail = page.querySelector<HTMLAnchorElement>('a[href^="mailto:"]');
    expect(mail?.getAttribute('href')).toBe(`mailto:${CONTACT.email}`);
    expect(page.querySelector('a[href="/forge"]')).not.toBeNull();
    expect(page.querySelector('a[href="/shop"]')).not.toBeNull();
  });
});
