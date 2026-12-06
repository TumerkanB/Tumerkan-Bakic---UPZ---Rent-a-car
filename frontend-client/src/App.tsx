import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { ClientLayout } from './components/layout/ClientLayout';
import { ROUTES } from './config/constants';
import { AccountPage } from './features/account/AccountPage';
import { ClientAuthProvider } from './features/auth/ClientAuthContext';
import { ClientForgotPasswordPage } from './features/auth/ClientForgotPasswordPage';
import { ClientLoginPage } from './features/auth/ClientLoginPage';
import { ClientRegisterPage } from './features/auth/ClientRegisterPage';
import { ClientResetPasswordPage } from './features/auth/ClientResetPasswordPage';
import { ResultsPage } from './features/catalog/ResultsPage';
import { SearchPage } from './features/catalog/SearchPage';

export function App() {
  return (
    <ClientAuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<ClientLayout />}>
            <Route path={ROUTES.HOME} element={<SearchPage />} />
            <Route path={ROUTES.RESULTS} element={<ResultsPage />} />
            <Route path={ROUTES.LOGIN} element={<ClientLoginPage />} />
            <Route path={ROUTES.REGISTER} element={<ClientRegisterPage />} />
            <Route path={ROUTES.FORGOT_PASSWORD} element={<ClientForgotPasswordPage />} />
            <Route path={ROUTES.RESET_PASSWORD} element={<ClientResetPasswordPage />} />
            <Route path={ROUTES.ACCOUNT} element={<AccountPage />} />
          </Route>
          <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
        </Routes>
      </BrowserRouter>
    </ClientAuthProvider>
  );
}
