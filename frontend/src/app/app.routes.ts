import { Routes } from '@angular/router';
import { ShopComponent } from './features/shop/shop.component';
import { BuildComponent } from './features/forge/build.component';

export const routes: Routes = [
  { path: '', component: ShopComponent },
  // ForgeAI pages switch the whole site to the orange ForgeAI look (ThemeService)
  { path: 'build', component: BuildComponent, data: { theme: 'forge' } },
  { path: '**', redirectTo: '' },
];
