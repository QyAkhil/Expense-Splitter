import { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function AuthPage() {
  const { login, signup, authError } = useAuth();
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "signup") {
        await signup({ name: name.trim(), username: username.trim(), password });
      } else {
        await login(username.trim(), password);
      }
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setPassword("");
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-6">
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight text-stone-900">
              HostelSplit
            </span>
            <span className="font-mono text-xs text-stone-400">IIT-R</span>
          </div>
          <p className="mt-1 text-sm text-stone-500">
            {mode === "login"
              ? "Sign in with your username and password."
              : "Create your account with a name, unique username, and password."}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-2xs">
          <div className="mb-5 flex border-b border-stone-200 text-sm font-semibold">
            <button
              type="button"
              onClick={() => changeMode("login")}
              className={`border-b-2 pb-2.5 pr-4 transition ${
                mode === "login"
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-400 hover:text-stone-600"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => changeMode("signup")}
              className={`border-b-2 px-4 pb-2.5 transition ${
                mode === "signup"
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-400 hover:text-stone-600"
              }`}
            >
              Create account
            </button>
          </div>

          {(error || authError) && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error || authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "signup" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Username
              </label>
              <input
                type="text"
                autoComplete="username"
                minLength={mode === "signup" ? 3 : undefined}
                maxLength={mode === "signup" ? 32 : 255}
                pattern={mode === "signup" ? "[A-Za-z0-9_]{3,32}" : undefined}
                placeholder={mode === "signup" ? "letters, numbers, underscores" : "your username"}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Password
              </label>
              <input
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                minLength={mode === "signup" ? 8 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-1 w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
            >
              {loading ? "Working..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
          <p className="mt-4 text-center text-[11px] text-stone-400">
            Passwords can’t be reset by email. Keep yours safe.
          </p>
        </div>
      </div>
    </div>
  );
}
