import { useState } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import { ToastProvider } from "./components/Toast";
import AccountsPage from "./pages/Accounts";
import UploadPage from "./pages/Upload";
import SchedulesPage from "./pages/Schedules";
import LoginPage from "./pages/Login";
import VideosPage from "./pages/Videos";
import LogsPage from "./pages/Logs";
import SettingsPage from "./pages/Settings";
import DraftsPage from "./pages/Drafts";

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <div key={location.pathname} className="animate-[pageIn_0.2s_ease-out]">
      <Routes location={location}>
        <Route path="/" element={<Navigate to="/accounts" replace />} />
        <Route path="/accounts" element={<AccountsPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/drafts" element={<DraftsPage />} />
        <Route path="/schedules" element={<SchedulesPage />} />
        <Route path="/logs" element={<LogsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/:sessionId" element={<LoginPage />} />
        <Route path="/videos" element={<VideosPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </div>
  );
}

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <ToastProvider>
      <div className="min-h-screen flex bg-tiktok-bg">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <Topbar onMenuClick={() => setMenuOpen(true)} />
          <main className="flex-1 p-4 sm:p-8 max-w-6xl overflow-x-hidden">
            <AnimatedRoutes />
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
