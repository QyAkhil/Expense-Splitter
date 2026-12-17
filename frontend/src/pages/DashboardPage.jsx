import { useEffect, useState } from "react";
import { ArrowRight, KeyRound, Plus, Share2, UserPlus, X } from "lucide-react";
import { apiFetch } from "../api";
import {
  GROUP_CATEGORIES,
  buildWhatsAppShareUrl,
  formatINR,
  formatShortDate,
  formatSignedINR,
} from "../utils/money";

export default function DashboardPage({ onOpenGroup }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupCategory, setGroupCategory] = useState("Room");
  const [groupDesc, setGroupDesc] = useState("");

  const [showAddFriend, setShowAddFriend] = useState(false);
  const [friendMode, setFriendMode] = useState("registered"); // "registered" | "guest"
  const [friendName, setFriendName] = useState("");
  const [friendEmail, setFriendEmail] = useState("");
  const [friendUpi, setFriendUpi] = useState("");
  const [friendRoom, setFriendRoom] = useState("");

  const [showJoin, setShowJoin] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [preview, setPreview] = useState(null);
  const [claimGuestId, setClaimGuestId] = useState("");
  const [modalError, setModalError] = useState("");

  async function loadDashboard() {
    try {
      const res = await apiFetch("/api/dashboard");
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleCreateGroup(e) {
    e.preventDefault();
    setModalError("");
    try {
      const created = await apiFetch("/api/groups", {
        method: "POST",
        body: JSON.stringify({
          name: groupName,
          category: groupCategory,
          description: groupDesc,
        }),
      });
      setShowCreate(false);
      setGroupName("");
      setGroupDesc("");
      onOpenGroup(created.id);
    } catch (err) {
      setModalError(err.message);
    }
  }

  function resetFriendForm() {
    setFriendName("");
    setFriendEmail("");
    setFriendUpi("");
    setFriendRoom("");
    setFriendMode("registered");
  }

  async function handleAddFriend(e) {
    e.preventDefault();
    setModalError("");

    const isGuest = friendMode === "guest";
    if (isGuest && !friendName.trim()) {
      setModalError("Enter a name for your guest friend.");
      return;
    }
    if (!isGuest && !friendEmail.trim()) {
      setModalError("Enter your friend's registered email.");
      return;
    }

    try {
      const created = await apiFetch(
        isGuest ? "/api/friends/guest" : "/api/friends",
        {
          method: "POST",
          body: JSON.stringify(
            isGuest
              ? {
                  name: friendName.trim(),
                  upi_id: friendUpi.trim(),
                  bhawan_room: friendRoom.trim(),
                }
              : { email: friendEmail.trim() }
          ),
        }
      );
      setShowAddFriend(false);
      resetFriendForm();
      onOpenGroup(created.id);
    } catch (err) {
      setModalError(err.message);
    }
  }

  async function handlePreviewCode(e) {
    e.preventDefault();
    setModalError("");
    setPreview(null);
    setClaimGuestId("");
    try {
      const res = await apiFetch(
        `/api/groups/preview/${inviteCode.trim().toUpperCase()}`
      );
      setPreview(res);
    } catch (err) {
      setModalError(err.message);
    }
  }

  async function handleConfirmJoin() {
    setModalError("");
    try {
      const res = await apiFetch("/api/groups/join", {
        method: "POST",
        body: JSON.stringify({
          invite_code: inviteCode.trim().toUpperCase(),
          claim_guest_id: claimGuestId ? Number(claimGuestId) : null,
        }),
      });
      setShowJoin(false);
      setInviteCode("");
      setPreview(null);
      onOpenGroup(res.group_id);
    } catch (err) {
      setModalError(err.message);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-stone-500">
        Loading ledger...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Unified Summary Strip */}
      <div className="grid divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-stone-500">Net balance</div>
          <div
            className={`num mt-1 text-2xl font-bold tracking-tight ${
              data.net_balance_paise > 0
                ? "text-emerald-700"
                : data.net_balance_paise < 0
                ? "text-rose-700"
                : "text-stone-900"
            }`}
          >
            {formatSignedINR(data.net_balance_paise)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-stone-500">Owed to you</div>
          <div className="num mt-1 text-2xl font-bold tracking-tight text-emerald-700">
            {formatINR(data.total_owed_to_me_paise)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-stone-500">You owe</div>
          <div className="num mt-1 text-2xl font-bold tracking-tight text-rose-700">
            {formatINR(data.total_i_owe_paise)}
          </div>
        </div>
      </div>

      {/* 1-on-1 Friends Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-stone-900">
            Friends (1-on-1){" "}
            <span className="num ml-1 text-xs font-medium text-stone-400">
              {(data.friends || []).length}
            </span>
          </h2>
          <button
            onClick={() => {
              setModalError("");
              setFriendMode("registered");
              setShowAddFriend(true);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            <UserPlus className="h-3.5 w-3.5 text-stone-500" />
            Add friend
          </button>
        </div>

        {(data.friends || []).length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-6 text-center">
            <p className="text-xs text-stone-500">
              Track direct 1-on-1 IOUs with an individual friend without creating a full group.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {data.friends.map((fr) => (
              <div
                key={fr.id}
                className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-stone-50 sm:px-5"
              >
                <button
                  onClick={() => onOpenGroup(fr.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-stone-900">
                      {fr.name}
                    </span>
                    {fr.is_guest && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        Not joined
                      </span>
                    )}
                    {fr.upi_id && (
                      <span className="hidden font-mono text-[11px] text-stone-400 sm:inline">
                        {fr.upi_id}
                      </span>
                    )}
                  </div>
                  <div className="num mt-0.5 text-xs text-stone-500">
                    {fr.expense_count} bill{fr.expense_count !== 1 ? "s" : ""} ·{" "}
                    {formatINR(fr.total_spent_paise)} total
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2.5">
                  {fr.is_guest && (
                    <a
                      href={buildWhatsAppShareUrl(
                        `Hey ${fr.name}! Join our 1-on-1 expense ledger on HostelSplit (${window.location.origin}) using invite code: ${fr.invite_code}`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      title="Share invite code on WhatsApp"
                      className="flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                    >
                      <Share2 className="h-3 w-3" />
                      WhatsApp
                    </a>
                  )}
                  <button
                    onClick={() => onOpenGroup(fr.id)}
                    className="flex items-center gap-2"
                  >
                    <span
                      className={`num text-sm font-bold ${
                        fr.my_balance_paise > 0
                          ? "text-emerald-700"
                          : fr.my_balance_paise < 0
                          ? "text-rose-700"
                          : "text-stone-400"
                      }`}
                    >
                      {fr.my_balance_paise === 0
                        ? "Settled"
                        : formatSignedINR(fr.my_balance_paise)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-stone-300" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Groups Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-base font-bold text-stone-900">
            Groups{" "}
            <span className="num ml-1 text-xs font-medium text-stone-400">
              {data.groups.length}
            </span>
          </h1>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setModalError("");
                setShowJoin(true);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-stone-500" />
              Join code
            </button>
            <button
              onClick={() => {
                setModalError("");
                setShowCreate(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New group
            </button>
          </div>
        </div>

        {data.groups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
            <p className="text-sm font-semibold text-stone-800">
              No groups yet
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Create a group for your room, mess table, or trip—or join using an invite code.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {data.groups.map((grp) => (
              <button
                key={grp.id}
                onClick={() => onOpenGroup(grp.id)}
                className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition hover:bg-stone-50 sm:px-5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-stone-900">
                      {grp.name}
                    </span>
                    <span className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                      {grp.category}
                    </span>
                  </div>
                  <div className="num mt-0.5 text-xs text-stone-500">
                    {grp.member_count} members · {grp.expense_count} bills ·{" "}
                    {formatINR(grp.total_spent_paise)} total
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <div
                      className={`num text-sm font-bold ${
                        grp.my_balance_paise > 0
                          ? "text-emerald-700"
                          : grp.my_balance_paise < 0
                          ? "text-rose-700"
                          : "text-stone-400"
                      }`}
                    >
                      {grp.my_balance_paise === 0
                        ? "Settled"
                        : formatSignedINR(grp.my_balance_paise)}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-stone-300" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Recent Activity */}
      {data.recent_expenses.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-stone-900">Recent bills</h2>
          <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {data.recent_expenses.map((exp) => (
              <div
                key={exp.id}
                onClick={() => onOpenGroup(exp.group_id)}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-stone-50 sm:px-5"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-stone-900">
                    {exp.title}
                  </div>
                  <div className="text-xs text-stone-500">
                    {exp.is_direct ? `With ${exp.group_name}` : exp.group_name} · Paid by{" "}
                    {exp.paid_by_name} · {formatShortDate(exp.expense_date)}
                  </div>
                </div>
                <div className="num shrink-0 font-semibold text-stone-900">
                  {formatINR(exp.amount_paise)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Friend (1-on-1) Modal */}
      {showAddFriend && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900">
                Add friend (1-on-1)
              </h3>
              <button
                onClick={() => {
                  setShowAddFriend(false);
                  resetFriendForm();
                }}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode switcher */}
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
              {[
                { id: "registered", label: "Registered (email)" },
                { id: "guest", label: "Guest (name only)" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFriendMode(tab.id);
                    setModalError("");
                  }}
                  className={`rounded-md py-1.5 text-xs font-semibold transition ${
                    friendMode === tab.id
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500 hover:text-stone-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <p className="mb-3 text-xs text-stone-500">
              {friendMode === "registered"
                ? "Link directly to a friend who already has a HostelSplit account. The email must be registered."
                : "Friend hasn't signed up yet? Add them by name and track bills now. They can claim this profile later with the invite code."}
            </p>

            {modalError && (
              <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleAddFriend} className="space-y-3">
              {friendMode === "registered" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">
                    Friend&apos;s registered email
                  </label>
                  <input
                    type="email"
                    placeholder="friend@iitr.ac.in"
                    value={friendEmail}
                    onChange={(e) => setFriendEmail(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                    required
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600">
                      Friend&apos;s name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Kabir"
                      value={friendName}
                      onChange={(e) => setFriendName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="UPI ID (optional)"
                      value={friendUpi}
                      onChange={(e) => setFriendUpi(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Bhawan (optional)"
                      value={friendRoom}
                      onChange={(e) => setFriendRoom(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddFriend(false);
                    resetFriendForm();
                  }}
                  className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Start ledger
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900">New group</h3>
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}
            <form onSubmit={handleCreateGroup} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Group name
                </label>
                <input
                  type="text"
                  placeholder="RJB Wing 2 / Mussoorie Trip"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Type
                </label>
                <select
                  value={groupCategory}
                  onChange={(e) => setGroupCategory(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                >
                  {GROUP_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Note <span className="text-stone-400">(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Wing roommates, mess bill, or fest"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Create group
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join Group Modal */}
      {showJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900">
                Join with invite code
              </h3>
              <button
                onClick={() => setShowJoin(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}
            <form onSubmit={handlePreviewCode} className="flex gap-2">
              <input
                type="text"
                placeholder="6-char code (e.g., A8F2K9)"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="flex-1 rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm uppercase focus:border-stone-900 focus:outline-none"
                required
              />
              <button
                type="submit"
                className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
              >
                Look up
              </button>
            </form>

            {preview && (
              <div className="mt-4 space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                <div>
                  <div className="text-[11px] font-medium text-stone-500">
                    {preview.category} · {preview.member_count} members
                  </div>
                  <div className="text-sm font-bold text-stone-900">
                    {preview.name}
                  </div>
                </div>

                {preview.guests.length > 0 && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      Claim a guest roommate profile?
                    </label>
                    <select
                      value={claimGuestId}
                      onChange={(e) => setClaimGuestId(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="">No, join as new member</option>
                      {preview.guests.map((g) => (
                        <option key={g.id} value={g.id}>
                          Claim &ldquo;{g.name}&rdquo;
                          {g.bhawan_room ? ` (${g.bhawan_room})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleConfirmJoin}
                  className="w-full rounded-lg bg-stone-900 py-2 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  {preview.already_member ? "Open group" : "Join group"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
