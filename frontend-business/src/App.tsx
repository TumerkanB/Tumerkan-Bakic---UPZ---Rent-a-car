import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { ToastProvider } from './components/ui/ToastContext';
import { ROUTES } from './config/constants';
import { AuthProvider } from './features/auth/AuthContext';
import { ChangePasswordPage } from './features/auth/ChangePasswordPage';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { LoginPage } from './features/auth/LoginPage';
import { NotFoundPage } from './features/auth/NotFoundPage';
import { PermissionRoute, ProtectedRoute } from './features/auth/ProtectedRoute';
import { ResetPasswordPage } from './features/auth/ResetPasswordPage';

const ProfilePage = lazy(() => import('./features/auth/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AuditLogsPage = lazy(() => import('./features/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const CurrenciesPage = lazy(() => import('./features/admin/CurrenciesPage').then((m) => ({ default: m.CurrenciesPage })));
const SettingsPage = lazy(() => import('./features/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const TaxRulesPage = lazy(() => import('./features/admin/TaxRulesPage').then((m) => ({ default: m.TaxRulesPage })));
const UsersRolesPage = lazy(() => import('./features/admin/UsersRolesPage').then((m) => ({ default: m.UsersRolesPage })));
const ClientDetailPage = lazy(() => import('./features/clients/ClientDetailPage').then((m) => ({ default: m.ClientDetailPage })));
const ClientsPage = lazy(() => import('./features/clients/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const VerificationQueuePage = lazy(() => import('./features/clients/VerificationQueuePage').then((m) => ({ default: m.VerificationQueuePage })));
const InvoicesPage = lazy(() => import('./features/finance/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const PaymentsPage = lazy(() => import('./features/finance/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const CarDetailPage = lazy(() => import('./features/fleet/CarDetailPage').then((m) => ({ default: m.CarDetailPage })));
const CatalogManagementPage = lazy(() => import('./features/fleet/CatalogManagementPage').then((m) => ({ default: m.CatalogManagementPage })));
const FleetCalendarPage = lazy(() => import('./features/fleet/FleetCalendarPage').then((m) => ({ default: m.FleetCalendarPage })));
const FleetPage = lazy(() => import('./features/fleet/FleetPage').then((m) => ({ default: m.FleetPage })));
const RegisterCarPage = lazy(() => import('./features/fleet/RegisterCarPage').then((m) => ({ default: m.RegisterCarPage })));
const BranchesPage = lazy(() => import('./features/locations/BranchesPage').then((m) => ({ default: m.BranchesPage })));
const DropoffsPage = lazy(() => import('./features/locations/DropoffsPage').then((m) => ({ default: m.DropoffsPage })));
const DamagesPage = lazy(() => import('./features/operations/DamagesPage').then((m) => ({ default: m.DamagesPage })));
const FinesPage = lazy(() => import('./features/operations/FinesPage').then((m) => ({ default: m.FinesPage })));
const MaintenancePage = lazy(() => import('./features/operations/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const CategoryPricesPage = lazy(() => import('./features/pricing/CategoryPricesPage').then((m) => ({ default: m.CategoryPricesPage })));
const ExtrasLoyaltyPage = lazy(() => import('./features/pricing/ExtrasLoyaltyPage').then((m) => ({ default: m.ExtrasLoyaltyPage })));
const PromosPage = lazy(() => import('./features/pricing/PromosPage').then((m) => ({ default: m.PromosPage })));
const CitiesPage = lazy(() => import('./features/reference/CitiesPage').then((m) => ({ default: m.CitiesPage })));
const CountriesPage = lazy(() => import('./features/reference/CountriesPage').then((m) => ({ default: m.CountriesPage })));
const ConditionReportsPage = lazy(() => import('./features/reservations/ConditionReportsPage').then((m) => ({ default: m.ConditionReportsPage })));
const NewReservationPage = lazy(() => import('./features/reservations/NewReservationPage').then((m) => ({ default: m.NewReservationPage })));
const ReservationDetailPage = lazy(() => import('./features/reservations/ReservationDetailPage').then((m) => ({ default: m.ReservationDetailPage })));
const ReservationsPage = lazy(() => import('./features/reservations/ReservationsPage').then((m) => ({ default: m.ReservationsPage })));

function PageLoader() {
  return (
    <div className="py-12 text-center text-sm text-slate-500">
      Loading page...
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path={ROUTES.LOGIN} element={<LoginPage />} />
              <Route path={ROUTES.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
              <Route path={ROUTES.RESET_PASSWORD} element={<ResetPasswordPage />} />

              <Route element={<ProtectedRoute />}>
                <Route path={ROUTES.CHANGE_PASSWORD} element={<ChangePasswordPage />} />

                <Route element={<AppLayout />}>
                  <Route path={ROUTES.PROFILE} element={<ProfilePage />} />

                  <Route element={<PermissionRoute permission="VIEW_REPORTS" />}>
                    <Route path={ROUTES.HOME} element={<DashboardPage />} />
                    <Route path={ROUTES.AUDIT_LOGS} element={<AuditLogsPage />} />
                  </Route>

                  <Route element={<PermissionRoute anyOf={['MANAGE_CARS', 'MANAGE_RESERVATIONS']} />}>
                    <Route path={ROUTES.CARS_CALENDAR} element={<FleetCalendarPage />} />
                  </Route>

                  <Route element={<PermissionRoute permission="MANAGE_CARS" />}>
                    <Route path={ROUTES.CARS_CATALOG} element={<CatalogManagementPage />} />
                    <Route path={ROUTES.CARS_MANAGE} element={<FleetPage />} />
                    <Route path={ROUTES.CARS_REGISTER} element={<RegisterCarPage />} />
                    <Route path={ROUTES.CARS_DETAIL} element={<CarDetailPage />} />
                    <Route path={ROUTES.BRANCHES} element={<BranchesPage />} />
                    <Route path={ROUTES.DROPOFFS} element={<DropoffsPage />} />
                  </Route>

                  <Route element={<PermissionRoute permission="MANAGE_CLIENTS" />}>
                    <Route path={ROUTES.CLIENTS} element={<ClientsPage />} />
                    <Route path={ROUTES.CLIENT_DETAIL} element={<ClientDetailPage />} />
                    <Route path={ROUTES.DOCUMENT_QUEUE} element={<VerificationQueuePage />} />
                  </Route>

                  <Route element={<PermissionRoute permission="MANAGE_RESERVATIONS" />}>
                    <Route path={ROUTES.RESERVATIONS} element={<ReservationsPage />} />
                    <Route path={ROUTES.RESERVATION_NEW} element={<NewReservationPage />} />
                    <Route path={ROUTES.RESERVATION_DETAIL} element={<ReservationDetailPage />} />
                    <Route path={ROUTES.CONDITIONS} element={<ConditionReportsPage />} />
                  </Route>

                  <Route element={<PermissionRoute permission="MANAGE_PAYMENTS" />}>
                    <Route path={ROUTES.PAYMENTS} element={<PaymentsPage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_INVOICES" />}>
                    <Route path={ROUTES.INVOICES} element={<InvoicesPage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_DAMAGES" />}>
                    <Route path={ROUTES.DAMAGES} element={<DamagesPage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_FINES" />}>
                    <Route path={ROUTES.FINES} element={<FinesPage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_MAINTENANCE" />}>
                    <Route path={ROUTES.MAINTENANCE} element={<MaintenancePage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_PRICES" />}>
                    <Route path={ROUTES.PRICING_CATEGORIES} element={<CategoryPricesPage />} />
                    <Route path={ROUTES.PRICING_EXTRAS} element={<ExtrasLoyaltyPage />} />
                  </Route>
                  <Route element={<PermissionRoute permission="MANAGE_PROMOS" />}>
                    <Route path={ROUTES.PRICING_PROMOS} element={<PromosPage />} />
                  </Route>

                  <Route element={<PermissionRoute adminOnly />}>
                    <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
                    <Route path={ROUTES.TAX_RULES} element={<TaxRulesPage />} />
                    <Route path={ROUTES.CURRENCIES} element={<CurrenciesPage />} />
                    <Route path={ROUTES.USERS_ROLES} element={<UsersRolesPage />} />
                    <Route path={ROUTES.COUNTRIES} element={<CountriesPage />} />
                    <Route path={ROUTES.CITIES} element={<CitiesPage />} />
                  </Route>

                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
