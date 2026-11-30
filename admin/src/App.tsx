import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Suspense } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AdminLayout from './layouts/AdminLayout';
import { Spinner } from './components/ui';
import { lazyWithRetry } from './lib/lazyWithRetry';
import AdminErrorBoundary from './components/AdminErrorBoundary';

// Auth
import SignInPage from './modules/auth/SignInPage';

// Lazy-loaded modules with auto-retry and chunk mismatch recovery
const DashboardPage = lazyWithRetry(() => import('./modules/dashboard/DashboardPage'));
const OperationsPage = lazyWithRetry(() => import('./modules/operations/OperationsPage'));
const BrandPage = lazyWithRetry(() => import('./modules/brand/BrandPage'));
const StudioPage = lazyWithRetry(() => import('./modules/studio/StudioPage'));
const PageEditor = lazyWithRetry(() => import('./modules/studio/PageEditor'));
const StyleLayeringPage = lazyWithRetry(() => import('./modules/studio/StyleLayeringPage'));
const NavigationPage = lazyWithRetry(() => import('./modules/navigation/NavigationPage'));
const MediaLibraryPage = lazyWithRetry(() => import('./modules/media/MediaLibraryPage'));
const ProductsListPage = lazyWithRetry(() => import('./modules/catalog/ProductsListPage'));
const ProductEditor = lazyWithRetry(() => import('./modules/catalog/ProductEditor'));
const CategoriesPage = lazyWithRetry(() => import('./modules/catalog/CategoriesPage'));
const CollectionsPage = lazyWithRetry(() => import('./modules/catalog/CollectionsPage'));
const SizeGuidesPage = lazyWithRetry(() => import('./modules/catalog/SizeGuidesPage'));
const InventoryPage = lazyWithRetry(() => import('./modules/inventory/InventoryPage'));
const OrdersListPage = lazyWithRetry(() => import('./modules/orders/OrdersListPage'));
const OrderDetailPage = lazyWithRetry(() => import('./modules/orders/OrderDetailPage'));
const ShippingPage = lazyWithRetry(() => import('./modules/shipping/ShippingPage'));
const PaymentsPage = lazyWithRetry(() => import('./modules/payments/PaymentsPage'));
const CustomersListPage = lazyWithRetry(() => import('./modules/customers/CustomersListPage'));
const CustomerDetailPage = lazyWithRetry(() => import('./modules/customers/CustomerDetailPage'));
const ReturnsPage = lazyWithRetry(() => import('./modules/returns/ReturnsPage'));
const DisputesPage = lazyWithRetry(() => import('./modules/disputes/DisputesPage'));
const CouponsPage = lazyWithRetry(() => import('./modules/promotions/CouponsPage'));
const NewsletterPage = lazyWithRetry(() => import('./modules/marketing/NewsletterPage'));
const ReviewsPage = lazyWithRetry(() => import('./modules/reviews/ReviewsPage'));
const InquiriesPage = lazyWithRetry(() => import('./modules/concierge/InquiriesPage'));
const AnalyticsPage = lazyWithRetry(() => import('./modules/analytics/AnalyticsPage'));
const TemplatesPage = lazyWithRetry(() => import('./modules/messaging/TemplatesPage'));
const SettingsPage = lazyWithRetry(() => import('./modules/settings/SettingsPage'));
const SecurityPage = lazyWithRetry(() => import('./modules/security/SecurityPage'));
const SystemHealthPage = lazyWithRetry(() => import('./modules/system/SystemHealthPage'));

function PageLoading() {
  return (
    <div className="flex items-center justify-center h-64">
      <Spinner />
    </div>
  );
}

function RequirePerm({ perms, children }: { perms: string[]; children: React.ReactNode }) {
  const { hasPermission } = useAuth();
  if (perms.length > 0 && !perms.some((p) => hasPermission(p))) {
    return (
      <div className="max-w-lg mx-auto mt-16 bg-white border border-ink-200 rounded-2xl p-8 text-center shadow-sm">
        <p className="text-xs uppercase tracking-[0.2em] text-red-600 font-semibold">Access Restricted</p>
        <h2 className="text-lg font-display font-semibold text-ink-900 mt-2">Permission Required</h2>
        <p className="text-sm text-ink-500 mt-2">
          Your staff role does not include access to this Commerce OS module. Contact a Super Admin if you need access.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

function ProtectedApp() {
  const { user, loading, mfaRequired } = useAuth();
  if (loading) return <div className="flex items-center justify-center h-screen"><Spinner /></div>;
  if (!user || mfaRequired) return <Navigate to="/sign-in" replace />;

  return (
    <AdminLayout>
      <AdminErrorBoundary fallbackTitle="Module Display Notice">
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="operations" element={<RequirePerm perms={['dashboard.read']}><OperationsPage /></RequirePerm>} />
            <Route path="brand" element={<RequirePerm perms={['brand.write', 'cms.read']}><BrandPage /></RequirePerm>} />
            <Route path="studio" element={<RequirePerm perms={['cms.read', 'cms.write']}><StudioPage /></RequirePerm>} />
            <Route path="studio/:pageId" element={<RequirePerm perms={['cms.read', 'cms.write']}><PageEditor /></RequirePerm>} />
            <Route path="style-layering" element={<RequirePerm perms={['cms.read', 'cms.write']}><StyleLayeringPage /></RequirePerm>} />
            <Route path="navigation" element={<RequirePerm perms={['navigation.write', 'cms.read']}><NavigationPage /></RequirePerm>} />
            <Route path="media" element={<RequirePerm perms={['media.read', 'media.write']}><MediaLibraryPage /></RequirePerm>} />
            <Route path="catalog/products" element={<RequirePerm perms={['catalog.read', 'catalog.write']}><ProductsListPage /></RequirePerm>} />
            <Route path="catalog/products/new" element={<RequirePerm perms={['catalog.write']}><ProductEditor /></RequirePerm>} />
            <Route path="catalog/products/:id" element={<RequirePerm perms={['catalog.read', 'catalog.write']}><ProductEditor /></RequirePerm>} />
            <Route path="catalog/categories" element={<RequirePerm perms={['catalog.read', 'cms.read']}><CategoriesPage /></RequirePerm>} />
            <Route path="catalog/collections" element={<RequirePerm perms={['catalog.read', 'cms.read']}><CollectionsPage /></RequirePerm>} />
            <Route path="catalog/size-guides" element={<RequirePerm perms={['catalog.read', 'catalog.write']}><SizeGuidesPage /></RequirePerm>} />
            <Route path="inventory" element={<RequirePerm perms={['inventory.read', 'inventory.adjust']}><InventoryPage /></RequirePerm>} />
            <Route path="orders" element={<RequirePerm perms={['orders.read', 'orders.fulfill']}><OrdersListPage /></RequirePerm>} />
            <Route path="orders/:id" element={<RequirePerm perms={['orders.read', 'orders.fulfill']}><OrderDetailPage /></RequirePerm>} />
            <Route path="shipping" element={<RequirePerm perms={['orders.read', 'orders.fulfill', 'settings.write']}><ShippingPage /></RequirePerm>} />
            <Route path="payments" element={<RequirePerm perms={['orders.read', 'orders.refund', 'disputes.manage']}><PaymentsPage /></RequirePerm>} />
            <Route path="customers" element={<RequirePerm perms={['customers.read']}><CustomersListPage /></RequirePerm>} />
            <Route path="customers/:id" element={<RequirePerm perms={['customers.read']}><CustomerDetailPage /></RequirePerm>} />
            <Route path="returns" element={<RequirePerm perms={['returns.manage', 'orders.read']}><ReturnsPage /></RequirePerm>} />
            <Route path="disputes" element={<RequirePerm perms={['disputes.manage', 'orders.read']}><DisputesPage /></RequirePerm>} />
            <Route path="promotions/coupons" element={<RequirePerm perms={['coupons.read', 'coupons.write']}><CouponsPage /></RequirePerm>} />
            <Route path="marketing/newsletter" element={<RequirePerm perms={['customers.read']}><NewsletterPage /></RequirePerm>} />
            <Route path="reviews" element={<RequirePerm perms={['reviews.moderate']}><ReviewsPage /></RequirePerm>} />
            <Route path="concierge" element={<RequirePerm perms={['inquiries.manage']}><InquiriesPage /></RequirePerm>} />
            <Route path="analytics" element={<RequirePerm perms={['analytics.read']}><AnalyticsPage /></RequirePerm>} />
            <Route path="messaging/templates" element={<RequirePerm perms={['templates.write', 'logs.read']}><TemplatesPage /></RequirePerm>} />
            <Route path="seo" element={<Navigate to="/dashboard" replace />} />
            <Route path="settings" element={<RequirePerm perms={['settings.write', 'dashboard.read']}><SettingsPage /></RequirePerm>} />
            <Route path="security" element={<RequirePerm perms={['security.manage', 'logs.read']}><SecurityPage /></RequirePerm>} />
            <Route path="system/health" element={<RequirePerm perms={['health.read', 'settings.write', 'logs.read']}><SystemHealthPage /></RequirePerm>} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </AdminErrorBoundary>
    </AdminLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename="/admin">
        <Routes>
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="/*" element={<ProtectedApp />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
