import { lazy, useEffect } from "react";
import { Route } from "react-router-dom";

function DocsBypass() {
  useEffect(() => {
    // Perform full native browser navigation so Vite dev proxy handles /docs
    window.location.replace(window.location.pathname);
  }, []);

  return null;
}

const LandingPage = lazy(() =>
  import("@/features/landing/pages/LandingPage").then((m) => ({
    default: m.LandingPage,
  })),
);
const LoginPage = lazy(() =>
  import("@/features/auth/pages/LoginPage").then((m) => ({
    default: m.LoginPage,
  })),
);
const SsoCallbackPage = lazy(() =>
  import("@/features/auth/pages/SsoCallbackPage").then((m) => ({
    default: m.SsoCallbackPage,
  })),
);
const RegisterPage = lazy(() =>
  import("@/features/auth/pages/RegisterPage").then((m) => ({
    default: m.RegisterPage,
  })),
);
const InvitationAcceptPage = lazy(() =>
  import("@/features/auth/pages/InvitationAcceptPage").then((m) => ({
    default: m.InvitationAcceptPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import("@/features/auth/pages/ForgotPasswordPage").then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import("@/features/auth/pages/ResetPasswordPage").then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const ClientPortalPage = lazy(() =>
  import("@/features/portals/pages/ClientPortalPage").then((m) => ({
    default: m.ClientPortalPage,
  })),
);
const SubcontractorPortalPage = lazy(() =>
  import("@/features/subcontractors/pages/SubcontractorPortalPage").then(
    (m) => ({ default: m.SubcontractorPortalPage }),
  ),
);

export const PublicRoutes = (
  <>
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/sso/callback" element={<SsoCallbackPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/invite/:token" element={<InvitationAcceptPage />} />
    <Route path="/client/:token" element={<ClientPortalPage />} />
    <Route path="/sub-portal" element={<SubcontractorPortalPage />} />
    <Route path="/docs/*" element={<DocsBypass />} />
  </>
);
