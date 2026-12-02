import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

/**
 * The store's contact details, in one place. PLACEHOLDER: the real email (and a phone number or address,
 * if wanted) still has to be given by the owner; .example is a reserved domain that can't receive mail.
 */
export const CONTACT = {
  email: 'hello@futuretech.example',
};

@Component({
  selector: 'app-contact',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './contact.component.html',
  styleUrl: './contact.component.scss',
})
export class ContactComponent {
  readonly contact = CONTACT;
}
