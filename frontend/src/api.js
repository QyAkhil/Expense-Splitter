const API_BASE = import.meta.env.VITE_API_URL || "";

export function getToken() {
  return localStorage.getItem("hostelsplit_token") || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem("hostelsplit_token", token);
  } else {
    localStorage.removeItem("hostelsplit_token");
  }
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return null;
  }

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    if (Array.isArray(data.detail)) {
      const msg = data.detail
        .map((err) => {
          const field = Array.isArray(err.loc) ? err.loc[err.loc.length - 1] : "";
          return field ? `${field}: ${err.msg}` : err.msg;
        })
        .join("; ");
      throw new Error(msg || "Invalid input");
    }
    if (typeof data.detail === "string" && data.detail) {
      throw new Error(data.detail);
    }
    if (res.status >= 500) {
      throw new Error(
        `Backend server error (HTTP ${res.status}). Make sure FastAPI is running on port 8000.`
      );
    }
    throw new Error(`Request failed (HTTP ${res.status})`);
  }
  return data;
}

export async function downloadGroupCsv(groupId, groupName) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/groups/${groupId}/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Failed to export CSV");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${groupName.replace(/[^a-z0-9_-]/gi, "_")}_ledger.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
