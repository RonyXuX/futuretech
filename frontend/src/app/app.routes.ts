import { Routes } from '@angular/router';
import { ShopComponent } from './features/shop/shop.component';
import { BuildComponent } from './features/forge/build.component';

export const routes: Routes = [
  { path: '', component: ShopComponent },
  { path: 'build', component: BuildComponent },
  { path: '**', redirectTo: '' },
];
