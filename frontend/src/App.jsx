import { useState } from "react";
import Navbar from "./components/Navbar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import GroupPage from "./pages/GroupPage";
import ProfilePage from "./pages/ProfilePage";

function AppShell() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState("dashboard");
  const [selectedGroupId, setSelectedGroupId] = useState(null);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-xs text-stone-500">
        Loading HostelSplit...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  function openGroup(groupId) {
    setSelectedGroupId(groupId);
    setRoute("group");
  }

  return (
    <div className="min-h-screen bg-[#f6f5f1]">
      <Navbar
        activeRoute={route}
        onNavigate={(nextRoute) => setRoute(nextRoute)}
      />
      {route === "dashboard" && <DashboardPage onOpenGroup={openGroup} />}
      {route === "group" && selectedGroupId && (
        <GroupPage
          groupId={selectedGroupId}
          onBack={() => setRoute("dashboard")}
        />
      )}
      {route === "profile" && (
        <ProfilePage onBack={() => setRoute("dashboard")} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
