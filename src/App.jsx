import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from '@contexts/ThemeContext';
import { AuthProvider } from '@contexts/AuthContext';
import { NotificationProvider } from '@contexts/NotificationContext';

// Import all pages
import HomePage, { DesktopHome } from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import LegalPage from './pages/LegalPage';
import ForgotPasswordPage, { ResetPasswordPage, VerifyEmailPage } from './pages/ForgotPasswordPage';
import AdminPage from './pages/AdminPage';
import DevicesPage from './pages/DevicesPage';
import ToolsPage from './pages/ToolsPage';
import SettingsPage from './pages/SettingsPage';
import BillingPage from './pages/BillingPage';
import ModelsPage from './pages/ModelsPage';
import ChatPage from './pages/ChatPage';
import ArenaPage from './pages/ArenaPage';
import { OllamaWatcher } from './components/OllamaWatcher';
import { GuideProvider, ActivityProvider } from './client/ai.client';
import DashboardPage from './pages/DashboardPage';

// Import Navigation and NotificationDisplay components
import { Navigation, NotificationDisplay, RouteAccessControl, Page, Card, Typography } from '@components/Components';

// Development only: a page with rails of buttons, each with a second column, on both sides, for checking the rails.
function RailsTestPage() {
  const [left, setLeft] = React.useState(0);
  const [right, setRight] = React.useState(0);
  const [inner, setInner] = React.useState({ left: 0, right: 0 });
  const icons = ['FiHome', 'FiBox', 'FiCpu', 'FiLayers', 'FiGlobe'];
  const rail = (side, chosen, choose) => ({
    label: `${side} rail`,
    actions: icons.map((icon, at) => ({
      icon, label: `${side} ${at + 1}`, selected: at === chosen, onClick: () => choose(at),
      children: at === 3 ? icons.map((sub, place) => ({ icon: sub, label: `${side} 4.${place + 1}`, selected: inner[side] === place, onClick: () => setInner((now) => ({ ...now, [side]: place })) })) : null
    }))
  });
  return (
    <Page title="Rails test" lead="Choose the fourth button on either side for a second column." left={rail('left', left, setLeft)} right={rail('right', right, setRight)}>
      <Card padding="md"><Typography size="sm">The page's column, centred on the screen. Its edges should line up with the header above.</Typography></Card>
    </Page>
  );
}
import AppNotifications from '@components/AppNotifications';

// Main App Router
function AppRouter() {
  return (
    <>
      <OllamaWatcher />
      <Routes>
        {import.meta.env.DEV && <Route path="/rails-test" element={<RailsTestPage />} />}
        {/* Authentication routes */}
        <Route path="/terms" element={<LegalPage which="terms" />} />
        <Route path="/privacy" element={<LegalPage which="privacy" />} />
        <Route path="/login" element={
          <RouteAccessControl path="/login">
            <LoginPage />
          </RouteAccessControl>
        } />
        <Route path="/signup" element={
          <RouteAccessControl path="/signup">
            <SignupPage />
          </RouteAccessControl>
        } />
        <Route path="/forgot-password" element={
          <RouteAccessControl path="/forgot-password">
            <ForgotPasswordPage />
          </RouteAccessControl>
        } />
        <Route path="/reset-password/:token" element={
          <RouteAccessControl path="/reset-password">
            <ResetPasswordPage />
          </RouteAccessControl>
        } />
        <Route path="/verify-email/:token" element={
          <RouteAccessControl path="/verify-email">
            <VerifyEmailPage />
          </RouteAccessControl>
        } />

        {/* Application routes - access control handled by RouteAccessControl */}
        <Route path="/" element={
          <RouteAccessControl path="/">
            {window.desktop ? <DesktopHome /> : <HomePage />}
          </RouteAccessControl>
        } />
        <Route path="/admin" element={
          <RouteAccessControl path="/admin">
            <AdminPage />
          </RouteAccessControl>
        } />

        <Route path="/chat/:id?" element={
          <RouteAccessControl path="/chat">
            <ChatPage />
          </RouteAccessControl>
        } />
        <Route path="/arena" element={
          <RouteAccessControl path="/arena">
            <ArenaPage />
          </RouteAccessControl>
        } />
        <Route path="/models" element={
          <RouteAccessControl path="/models">
            <ModelsPage />
          </RouteAccessControl>
        } />
        <Route path="/devices" element={
          <RouteAccessControl path="/devices">
            <DevicesPage />
          </RouteAccessControl>
        } />
        <Route path="/tools" element={
          <RouteAccessControl path="/tools">
            <ToolsPage />
          </RouteAccessControl>
        } />
        <Route path="/billing" element={
          <RouteAccessControl path="/billing">
            <BillingPage />
          </RouteAccessControl>
        } />
        <Route path="/settings" element={
          <RouteAccessControl path="/settings">
            <SettingsPage />
          </RouteAccessControl>
        } />

        {/* Fallback redirects */}
        <Route path="/dashboard" element={
          <RouteAccessControl path="/dashboard">
            <DashboardPage />
          </RouteAccessControl>
        } />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      
      {/* Global Navigation FAB */}
      <Navigation 
        position="top-right"
        draggable={true}
        size="md"
      />
      
      {/* Global Notification Display */}
      <NotificationDisplay position="top-right" />
      <AppNotifications />
    </>
  );
}

function App() {
  return (
    <Router>
      <ThemeProvider> {/* Global theme provider - manages app-wide theme */}
        <NotificationProvider>
          <AuthProvider>
            <GuideProvider><ActivityProvider><AppRouter /></ActivityProvider></GuideProvider>
          </AuthProvider>
        </NotificationProvider>
      </ThemeProvider>
    </Router>
  );
}

export default App;
