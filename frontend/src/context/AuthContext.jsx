import { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, setToken } from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    if (!localStorage.getItem("hostelsplit_token")) {
      setLoading(false);
      return;
    }
    apiFetch("/api/auth/me")
      .then(setUser)
      .catch((error) => {
        setToken("");
        setUser(null);
        setAuthError(error.message);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(username, password) {
    const result = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(result.token);
    setUser(result.user);
    setAuthError("");
    return result.user;
  }

  async function signup(payload) {
    const result = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setToken(result.token);
    setUser(result.user);
    setAuthError("");
    return result.user;
  }

  async function updateProfile(payload) {
    const updated = await apiFetch("/api/auth/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    setUser(updated);
    return updated;
  }

  function logout() {
    setToken("");
    setUser(null);
    setAuthError("");
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, authError, login, signup, updateProfile, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
