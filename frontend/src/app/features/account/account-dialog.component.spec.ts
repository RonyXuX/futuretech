import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { AccountDialogComponent } from './account-dialog.component';

@Component({ template: '' })
class BlankPage {}

describe('AccountDialogComponent (My account pop-up)', () => {
  it('closes itself when a link inside it opens another page', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'orders/:id', component: BlankPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { tab: 'orders' } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    TestBed.createComponent(AccountDialogComponent).detectChanges();
    expect(close).not.toHaveBeenCalled();

    await TestBed.inject(Router).navigateByUrl('/orders/41');

    expect(close).toHaveBeenCalled();
  });
});
