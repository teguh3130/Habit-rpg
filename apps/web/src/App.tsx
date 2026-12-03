import { Navigate, Route, Routes } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AuthProvider } from "./auth/AuthContext";
import { api } from "./lib/api";
import { ThemeProvider } from "./theme/ThemeProvider";
import { GuestOnlyRoute, ProtectedRoute } from "./components/auth/RouteGuards";
import { AppShell } from "./components/layout/AppShell";
import { FoundationPreviewPage } from "./pages/FoundationPreviewPage";
import { DashboardPage } from "./pages/DashboardPage";
import { QuestJournalPage } from "./pages/QuestJournalPage";
import { CharacterPage } from "./pages/CharacterPage";
import { AchievementHallPage } from "./pages/AchievementHallPage";
import { StatisticsPage } from "./pages/StatisticsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";

function AppRoutes() {
  const { data, isLoading } = useQuery({
    queryKey: ["health"],
    queryFn: api.getHealth,
    retry: false,
  });

  const apiOnline = data?.status === "ok";

  return (
    <AppShell apiOnline={apiOnline} apiChecking={isLoading}>
      <Routes>
        <Route path="/" element={<FoundationPreviewPage />} />

        <Route element={<GuestOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/app" element={<DashboardPage />} />
          <Route path="/quests" element={<QuestJournalPage />} />
          <Route path="/character" element={<CharacterPage />} />
          <Route path="/achievements" element={<AchievementHallPage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ThemeProvider>
  );
}