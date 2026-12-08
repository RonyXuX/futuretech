import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/auth/auth.guards';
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
    // the page sets the real title (the product's name) once the product has loaded
    path: 'shop/product/:id',
    loadComponent: () => import('./features/product/product-detail.component').then((m) => m.ProductDetailComponent),
    title: 'Product | FutureTech',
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
    path: 'forge',
    loadComponent: () => import('./features/forge/recommend.component').then((m) => m.RecommendComponent),
    data: { theme: 'forge' },
    title: 'ForgeAI | FutureTech',
  },
  {
    path: 'build',
    loadComponent: () => import('./features/forge/build.component').then((m) => m.BuildComponent),
    data: { theme: 'forge' },
    title: 'ForgeAI builder | FutureTech',
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
    canActivate: [guestGuard],
    title: 'Log in | FutureTech',
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent),
    canActivate: [guestGuard],
    title: 'Create account | FutureTech',
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent),
    canActivate: [guestGuard],
    title: 'Forgot password | FutureTech',
  },
  {
    // No guestGuard: the emailed link must work even if this browser is still logged in
    path: 'reset-password',
    loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent),
    title: 'New password | FutureTech',
  },
  {
    path: 'cart',
    loadComponent: () => import('./features/cart/cart.component').then((m) => m.CartComponent),
    title: 'Cart | FutureTech',
  },
  {
    // guests are sent to log in and come back here (returnUrl)
    path: 'checkout',
    loadComponent: () => import('./features/checkout/checkout.component').then((m) => m.CheckoutComponent),
    canActivate: [authGuard],
    title: 'Checkout | FutureTech',
  },
  {
    path: 'orders/:id',
    loadComponent: () => import('./features/orders/order-detail.component').then((m) => m.OrderDetailComponent),
    canActivate: [authGuard],
    title: 'Order | FutureTech',
  },
  {
    // customers go home, guests log in first; the admin code is only downloaded by admins
    path: 'admin',
    canActivate: [adminGuard],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '**',
    loadComponent: () => import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
    title: 'Page not found | FutureTech',
  },
];
