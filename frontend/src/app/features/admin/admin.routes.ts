import { Routes } from '@angular/router';
import { AdminLayoutComponent } from './admin-layout.component';

/** /admin/** (adminGuard in app.routes): loaded only when an admin opens it, so customers never download it. */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      {
        path: '',
        loadComponent: () => import('./admin-overview.component').then((m) => m.AdminOverviewComponent),
        title: 'Admin | FutureTech',
      },
      {
        path: 'orders',
        loadComponent: () => import('./admin-orders.component').then((m) => m.AdminOrdersComponent),
        title: 'Orders | Admin | FutureTech',
      },
      {
        path: 'orders/:id',
        loadComponent: () => import('./admin-order-detail.component').then((m) => m.AdminOrderDetailComponent),
        title: 'Order | Admin | FutureTech',
      },
      {
        path: 'customers',
        loadComponent: () => import('./admin-customers.component').then((m) => m.AdminCustomersComponent),
        title: 'Customers | Admin | FutureTech',
      },
      {
        path: 'customers/:id',
        loadComponent: () => import('./admin-customer-detail.component').then((m) => m.AdminCustomerDetailComponent),
        title: 'Customer | Admin | FutureTech',
      },
    ],
  },
];
