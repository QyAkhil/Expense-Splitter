import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function ProfilePage({ onBack }) {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [upiId, setUpiId] = useState(user?.upi_id || "");
  const [bhawanRoom, setBhawanRoom] = useState(user?.bhawan_room || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await updateProfile({ name, username, upi_id: upiId, bhawan_room: bhawanRoom });
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <button
        onClick={onBack}
        className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to groups
      </button>

      <div className="rounded-xl border border-stone-200 bg-white p-6">
        <h1 className="text-lg font-bold text-stone-900">Profile settings</h1>
        <p className="mt-1 text-xs text-stone-500">
          Your username is how friends find you. Your UPI ID is used for payment links and QR codes.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        {saved && (
          <div className="mt-4 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <Check className="h-3.5 w-3.5" /> Saved
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Username
            </label>
            <input
              type="text"
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9_]{3,32}"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              UPI ID
            </label>
            <input
              type="text"
              placeholder="akhil@oksbi"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Bhawan &amp; Room
            </label>
            <input
              type="text"
              placeholder="Rajendra Bhawan 204"
              value={bhawanRoom}
              onChange={(e) => setBhawanRoom(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </form>
      </div>
    </div>
  );
}
