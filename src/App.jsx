import NetworkBackdrop from "./components/NetworkBackdrop.jsx";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";

import {
  About,
  Contact,
  Experience,
  Hero,
  Navbar,
  Tech,
  Works,
} from "./components";

import Login from "./components/Login.jsx";
import PrivateArea from "./components/PrivateArea.jsx";

const PortfolioPage = () => {
  return (
    <div className="portfolio-page relative z-0 bg-primary">
      <NetworkBackdrop />
      <div className="bg-hero-pattern bg-cover bg-no-repeat bg-center">
        <Navbar />
        <Hero />
      </div>
      <About />
      <Experience />
      <Tech />
      <Works />
      <div className="relative z-0">
        <Contact />
      </div>
    </div>
  );
};

const PrivateRoute = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="min-h-screen bg-primary" role="status" />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!user.isAdmin && !(user.authProvider === "google" && user.portalAccess === true)) {
    return <Navigate to="/" replace />;
  }

  return <PrivateArea />;
};

const App = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/private" element={<PrivateRoute />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<PortfolioPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;