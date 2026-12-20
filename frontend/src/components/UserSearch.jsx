import { useEffect, useState } from "react";
import { apiFetch } from "../api";

export default function UserSearch({ onSelect, buttonLabel = "Select" }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setUsers([]);
      setError("");
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setUsers([]);
    setLoading(true);
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const result = await apiFetch(
          `/api/users/search?q=${encodeURIComponent(term)}`,
          { signal: controller.signal }
        );
        setUsers(result);
      } catch (searchError) {
        if (searchError.name !== "AbortError") {
          setError(searchError.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function selectUser(user) {
    setError("");
    try {
      await onSelect(user);
      setQuery("");
      setUsers([]);
    } catch (selectionError) {
      setError(selectionError.message);
    }
  }

  return (
    <div className="space-y-2">
      <label className="mb-1 block text-xs font-medium text-stone-600">
        Search by name or username
      </label>
      <input
        type="search"
        autoComplete="off"
        placeholder="Type at least 2 characters"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
      />
      {loading && <p className="text-xs text-stone-500">Searching...</p>}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      {query.trim().length >= 2 && !loading && !error && users.length === 0 && (
        <p className="text-xs text-stone-500">No matching accounts.</p>
      )}
      {users.length > 0 && (
        <ul className="max-h-52 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200">
          {users.map((user) => (
            <li key={user.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-stone-800">{user.name}</div>
                <div className="truncate text-xs text-stone-500">@{user.username}</div>
              </div>
              <button
                type="button"
                onClick={() => selectUser(user)}
                className="shrink-0 rounded-md bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                {buttonLabel}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
