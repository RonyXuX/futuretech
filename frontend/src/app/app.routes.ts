import { Routes } from '@angular/router';
import { HomeComponent } from './features/home/home.component';

// Only the home page is in the first download; other pages load when first opened (keeps the start fast)
export const routes: Routes = [
  { path: '', component: HomeComponent, title: 'FutureTech' },
  {
    path: 'shop',
    loadComponent: () => import('./features/shop/shop.component').then((m) => m.ShopComponent),
    title: 'Shop | FutureTech',
  },
  {
    path: 'about',
    loadComponent: () => import('./features/about/about.component').then((m) => m.AboutComponent),
    title: 'About Us | FutureTech',
  },
  {
    path: 'contact',
    loadComponent: () => import('./features/contact/contact.component').then((m) => m.ContactComponent),
    title: 'Contact Us | FutureTech',
  },
  // ForgeAI pages switch the whole site to the orange ForgeAI look (ThemeService)
  {
    path: 'build',
    loadComponent: () => import('./features/forge/build.component').then((m) => m.BuildComponent),
    data: { theme: 'forge' },
    title: 'ForgeAI | FutureTech',
  },
  { path: '**', redirectTo: '' },
];
