import { Routes, Route, Navigate } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import { ToastProvider } from "./components/Toast";
import AccountsPage from "./pages/Accounts";
import UploadPage from "./pages/Upload";
import SchedulesPage from "./pages/Schedules";
import LoginPage from "./pages/Login";
import VideosPage from "./pages/Videos";

export default function App() {
  return (
    <ToastProvider>
      <div className="min-h-screen flex bg-tiktok-bg">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Topbar />
          <main className="flex-1 p-8 max-w-6xl">
            <Routes>
              <Route path="/" element={<Navigate to="/accounts" replace />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/upload" element={<UploadPage />} />
              <Route path="/schedules" element={<SchedulesPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/login/:sessionId" element={<LoginPage />} />
              <Route path="/videos" element={<VideosPage />} />
            </Routes>
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
