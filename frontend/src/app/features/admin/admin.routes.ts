import { Routes } from '@angular/router';
import { adminOnlyGuard } from '../../core/auth/auth.guards';
import { AdminLayoutComponent } from './admin-layout.component';

/**
 * /admin/** (adminGuard in app.routes: admin or staff): loaded only when one of them opens it, so customers never
 * download it. Pages only the admin may use also have adminOnlyGuard.
 */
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
      {
        path: 'products',
        loadComponent: () => import('./admin-products.component').then((m) => m.AdminProductsComponent),
        title: 'Products | Admin | FutureTech',
      },
      {
        // before products/:id, so "new" isn't read as an id
        path: 'products/new',
        canActivate: [adminOnlyGuard],
        loadComponent: () => import('./admin-product-form.component').then((m) => m.AdminProductFormComponent),
        title: 'New product | Admin | FutureTech',
      },
      {
        path: 'products/:id',
        loadComponent: () => import('./admin-product-form.component').then((m) => m.AdminProductFormComponent),
        title: 'Product | Admin | FutureTech',
      },
      {
        path: 'reports',
        canActivate: [adminOnlyGuard],
        loadComponent: () => import('./admin-reports.component').then((m) => m.AdminReportsComponent),
        title: 'Sales report | Admin | FutureTech',
      },
      {
        path: 'staff',
        canActivate: [adminOnlyGuard],
        loadComponent: () => import('./admin-staff.component').then((m) => m.AdminStaffComponent),
        title: 'Staff | Admin | FutureTech',
      },
    ],
  },
];
