import { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, getToken, setToken } from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch("/api/auth/me")
      .then((me) => setUser(me))
      .catch(() => {
        setToken("");
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.verification_required) {
      return res;
    }
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function signup(payload) {
    const res = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.verification_required) {
      return res;
    }
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function verifyEmail(email, code) {
    const res = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function resendVerification(email) {
    return apiFetch("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async function forgotPassword(email) {
    return apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async function resetPassword(email, code, newPassword) {
    const res = await apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email, code, new_password: newPassword }),
    });
    setToken(res.token);
    setUser(res.user);
    return res.user;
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
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
