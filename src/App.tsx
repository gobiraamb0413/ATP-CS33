import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Home } from "@/team/nivethith/pages/Home";

const Workspace = lazy(() => import("@/team/nivethith/pages/Workspace"));
const Auth = lazy(() => import("@/team/saeyon/pages/Auth"));
const Dashboard = lazy(() => import("@/team/gobiraam/pages/Dashboard"));
const NotFound = lazy(() =>
  import("@/team/sarukan/pages/NotFound").then((m) => ({ default: m.NotFound }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-xs font-mono">
    Loading DevConcord module…
  </div>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/workspace" element={<Workspace />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/panel" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
