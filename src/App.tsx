import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { ToastProvider } from "@/components/ui/ToastRegion";
import { ConsentBanner } from "@/components/ui/ConsentBanner";
import { AssistantChatbot } from "@/components/product/AssistantChatbot";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import HomePage from "@/pages/HomePage";
import HowItWorksPage from "@/pages/HowItWorksPage";
import SafetyPage from "@/pages/SafetyPage";
import SocietiesPage from "@/pages/SocietiesPage";
import AboutPage from "@/pages/AboutPage";
import PrivacyPage from "@/pages/PrivacyPage";
import TermsPage from "@/pages/TermsPage";
import NotFoundPage from "@/pages/NotFoundPage";
import DiscoverPage from "@/pages/DiscoverPage";
import StartCirclePage from "@/pages/StartCirclePage";
import Onboarding from "@/pages/Onboarding";
import CircleRoomPage from "@/pages/CircleRoomPage";
import HostDashboardPage from "@/pages/HostDashboardPage";
import MemberDashboardPage from "@/pages/MemberDashboardPage";
import Wallet from "@/pages/Wallet";
import DisputesPage from "@/pages/DisputesPage";
import ProfilePage from "@/pages/ProfilePage";
import AdminOpsPage from "@/pages/AdminOpsPage";

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--cc-radius-md)] focus:bg-[var(--cc-green)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[#FAF8F3]"
      >
        Skip to main content
      </a>
      <ToastProvider>
        <div className="flex-1 flex flex-col">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/safety" element={<SafetyPage />} />
            <Route path="/societies" element={<SocietiesPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            <Route path="/app/onboarding" element={<Onboarding />} />
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <DiscoverPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/start"
              element={
                <ProtectedRoute>
                  <StartCirclePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/circles/:id"
              element={
                <ProtectedRoute>
                  <CircleRoomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/circles/:id/host"
              element={
                <ProtectedRoute>
                  <HostDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/circles/:id/member"
              element={
                <ProtectedRoute>
                  <MemberDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/wallet"
              element={
                <ProtectedRoute>
                  <Wallet />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/disputes"
              element={
                <ProtectedRoute>
                  <DisputesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <AdminOpsPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
        <AssistantChatbot />
        <ConsentBanner />
      </ToastProvider>
    </BrowserRouter>
  );
}
