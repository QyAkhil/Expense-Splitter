import { LogOut, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Navbar({ onNavigate, activeRoute }) {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <button
          onClick={() => onNavigate("dashboard")}
          className="flex items-baseline gap-2 text-left"
        >
          <span className="text-base font-bold tracking-tight text-stone-900">
            HostelSplit
          </span>
          <span className="font-mono text-[11px] font-medium text-stone-400">
            IIT-R
          </span>
        </button>

        {user && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            {user.bhawan_room && (
              <span className="hidden rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[11px] text-stone-600 sm:inline-block">
                {user.bhawan_room}
              </span>
            )}
            <button
              onClick={() => onNavigate("profile")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                activeRoute === "profile"
                  ? "bg-stone-100 text-stone-900"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span className="max-w-[110px] truncate">{user.name}</span>
            </button>
            <button
              onClick={logout}
              title="Sign out"
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-stone-500 transition hover:bg-stone-100 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden text-xs sm:inline">Sign out</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
