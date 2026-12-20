import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Edit3,
  Plus,
  Repeat,
  Search,
  Share2,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { apiFetch, downloadGroupCsv } from "../api";
import AddExpenseModal from "../components/AddExpenseModal";
import GroupAnalytics from "../components/GroupAnalytics";
import SettleUpModal from "../components/SettleUpModal";
import UserSearch from "../components/UserSearch";
import { useAuth } from "../context/AuthContext";
import {
  EXPENSE_CATEGORIES,
  buildWhatsAppShareUrl,
  formatINR,
  formatShortDate,
  formatSignedINR,
} from "../utils/money";

export default function GroupPage({ groupId, onBack }) {
  const { user } = useAuth();
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("expenses");

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [debtView, setDebtView] = useState("simplified");

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [preselectedTransfer, setPreselectedTransfer] = useState(null);

  const [showGuestModal, setShowGuestModal] = useState(false);
  const [memberMode, setMemberMode] = useState("registered");
  const [guestName, setGuestName] = useState("");
  const [guestRoom, setGuestRoom] = useState("");
  const [guestUpi, setGuestUpi] = useState("");

  const [copiedCode, setCopiedCode] = useState(false);

  async function loadGroup() {
    try {
      const data = await apiFetch(`/api/groups/${groupId}`);
      setGroup(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    loadGroup();
  }, [groupId]);

  const filteredExpenses = useMemo(() => {
    if (!group) return [];
    return group.expenses.filter((exp) => {
      const matchesCategory =
        categoryFilter === "ALL" || exp.category === categoryFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        exp.title.toLowerCase().includes(q) ||
        exp.paid_by_name.toLowerCase().includes(q) ||
        (exp.notes || "").toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [group, searchQuery, categoryFilter]);

  function copyInviteCode() {
    navigator.clipboard.writeText(group.invite_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleDeleteExpense(expenseId) {
    if (!window.confirm("Delete this expense?")) return;
    await apiFetch(`/api/groups/${groupId}/expenses/${expenseId}`, {
      method: "DELETE",
    });
    loadGroup();
  }

  async function handleRepeatExpense(expenseId) {
    await apiFetch(`/api/groups/${groupId}/expenses/${expenseId}/repeat`, {
      method: "POST",
    });
    loadGroup();
  }

  async function handleDeleteSettlement(settlementId) {
    if (!window.confirm("Remove this settlement?")) return;
    await apiFetch(`/api/groups/${groupId}/settlements/${settlementId}`, {
      method: "DELETE",
    });
    loadGroup();
  }

  async function handleAddGuest(e) {
    e.preventDefault();
    await apiFetch(`/api/groups/${groupId}/guests`, {
      method: "POST",
      body: JSON.stringify({
        name: guestName,
        bhawan_room: guestRoom,
        upi_id: guestUpi,
      }),
    });
    setGuestName("");
    setGuestRoom("");
    setGuestUpi("");
    setShowGuestModal(false);
    loadGroup();
  }

  async function handleAddRegisteredMember(foundUser) {
    try {
      await apiFetch(`/api/groups/${groupId}/members`, {
        method: "POST",
        body: JSON.stringify({ username: foundUser.username }),
      });
      setShowGuestModal(false);
      loadGroup();
    } catch (addError) {
      throw new Error(addError.message);
    }
  }

  async function handleDeleteGroup() {
    if (!window.confirm(`Delete "${group.name}" and all its expenses?`)) return;
    await apiFetch(`/api/groups/${groupId}`, { method: "DELETE" });
    onBack();
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-stone-500">
        Loading group ledger...
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <button
          onClick={onBack}
          className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-stone-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || "Group not found"}
        </div>
      </div>
    );
  }

  const displayedTransfers =
    debtView === "simplified"
      ? group.simplified_transfers
      : group.direct_transfers;

  const whatsappInviteText = group
    ? group.is_direct
      ? `Hey ${group.name}! Join our 1-on-1 expense ledger on HostelSplit (${window.location.origin}) with code: ${group.invite_code}`
      : `Join "${group.name}" on HostelSplit (${window.location.origin}) using invite code: ${group.invite_code}`
    : "";

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 pb-20 sm:pb-8">
      {/* Breadcrumb + Secondary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {group.is_direct ? "Friends" : "Groups"}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={copyInviteCode}
            className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-stone-400" />
            )}
            <span className="font-mono font-semibold">{group.invite_code}</span>
          </button>
          <a
            href={buildWhatsAppShareUrl(whatsappInviteText)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share on WhatsApp
          </a>
          {!group.is_direct && (
            <button
              onClick={() => setShowGuestModal(true)}
              className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <UserPlus className="h-3.5 w-3.5 text-stone-500" />
              Add member
            </button>
          )}
          <button
            onClick={() => downloadGroupCsv(group.id, group.name)}
            className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5 text-stone-500" />
            Export CSV
          </button>
          {group.created_by === user.id && (
            <button
              onClick={handleDeleteGroup}
              title={group.is_direct ? "Delete ledger" : "Delete group"}
              className="rounded-lg border border-stone-300 bg-white p-1.5 text-stone-400 hover:border-rose-300 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Group Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <span className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">
              {group.is_direct ? "1-on-1 Friend" : group.category}
            </span>
            <span className="num">
              {group.is_direct
                ? `Total ${formatINR(group.analytics.total_spent_paise)}`
                : `${group.members.length} members · Total ${formatINR(group.analytics.total_spent_paise)}`}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-stone-900">
            {group.name}
          </h1>
          {group.is_direct && group.other_member?.upi_id && (
            <p className="mt-0.5 font-mono text-xs text-stone-500">
              UPI: {group.other_member.upi_id}
            </p>
          )}
          {!group.is_direct && group.description && (
            <p className="mt-0.5 text-xs text-stone-500">{group.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="border-r border-stone-200 pr-3 text-right">
            <div className="text-[11px] text-stone-400">Your balance</div>
            <div
              className={`num text-base font-bold ${
                group.my_balance_paise > 0
                  ? "text-emerald-700"
                  : group.my_balance_paise < 0
                  ? "text-rose-700"
                  : "text-stone-700"
              }`}
            >
              {group.my_balance_paise === 0
                ? "Settled"
                : formatSignedINR(group.my_balance_paise)}
            </div>
          </div>

          <button
            onClick={() => {
              setPreselectedTransfer(null);
              setShowSettleModal(true);
            }}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            Settle up
          </button>

          <button
            onClick={() => {
              setEditingExpense(null);
              setShowExpenseModal(true);
            }}
            className="flex items-center gap-1 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Log bill
          </button>
        </div>
      </div>

      {/* Member Balances Row */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {group.members.map((m) => (
          <div
            key={m.id}
            className="flex shrink-0 items-center gap-2.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs"
          >
            <span className="font-medium text-stone-800">
              {m.id === user.id ? `${m.name} (you)` : m.name}
            </span>
            {m.is_guest && (
              <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-800">
                Guest
              </span>
            )}
            <span
              className={`num font-semibold ${
                m.balance_paise > 0
                  ? "text-emerald-700"
                  : m.balance_paise < 0
                  ? "text-rose-700"
                  : "text-stone-400"
              }`}
            >
              {m.balance_paise === 0
                ? "0"
                : formatSignedINR(m.balance_paise)}
            </span>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-5 border-b border-stone-200 text-xs font-semibold">
        {[
          { id: "expenses", label: `Ledger (${group.expenses.length})` },
          {
            id: "settle",
            label: `Settle-up (${group.simplified_transfers.length})`,
          },
          { id: "analytics", label: "Breakdown" },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 pb-2.5 transition ${
                active
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-400 hover:text-stone-700"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LEDGER */}
      {activeTab === "expenses" && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                placeholder="Filter by title, payer, or note..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-white py-2 pl-8.5 pr-3 text-xs focus:border-stone-900 focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 focus:border-stone-900 focus:outline-none"
            >
              <option value="ALL">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center text-xs text-stone-500">
              No matching bills yet. Click &ldquo;Log bill&rdquo; to add one.
            </div>
          ) : (
            <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {filteredExpenses.map((exp) => {
                const mySplit = exp.splits.find((s) => s.user_id === user.id);
                const iPaid = exp.paid_by === user.id;
                const netForMe =
                  (iPaid ? exp.amount_paise : 0) -
                  (mySplit ? mySplit.amount_paise : 0);

                return (
                  <div
                    key={exp.id}
                    className="flex flex-col justify-between gap-3 px-4 py-3.5 hover:bg-stone-50/70 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 shrink-0 pt-0.5 font-mono text-[11px] uppercase text-stone-400">
                        {formatShortDate(exp.expense_date)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-stone-900">
                            {exp.title}
                          </span>
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                            {exp.category}
                          </span>
                          <span className="font-mono text-[10px] text-stone-400">
                            {exp.split_type}
                          </span>
                          {exp.is_recurring && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              <Repeat className="h-2.5 w-2.5" /> monthly
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-stone-500">
                          Paid by <span className="font-medium text-stone-700">{exp.paid_by_name}</span>
                          {exp.notes ? ` — ${exp.notes}` : ""}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-stone-400">
                          {exp.splits.map((s) => (
                            <span key={s.user_id}>
                              {s.user_name}: {formatINR(s.amount_paise)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right">
                        <div className="num text-sm font-bold text-stone-900">
                          {formatINR(exp.amount_paise)}
                        </div>
                        <div
                          className={`num text-[11px] font-medium ${
                            netForMe > 0
                              ? "text-emerald-700"
                              : netForMe < 0
                              ? "text-rose-700"
                              : "text-stone-400"
                          }`}
                        >
                          {netForMe > 0
                            ? `lent ${formatINR(netForMe)}`
                            : netForMe < 0
                            ? `owe ${formatINR(-netForMe)}`
                            : "—"}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {exp.is_recurring && (
                          <button
                            onClick={() => handleRepeatExpense(exp.id)}
                            title="Log again today"
                            className="rounded p-1.5 text-stone-400 hover:bg-stone-100 hover:text-amber-700"
                          >
                            <Repeat className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setEditingExpense(exp);
                            setShowExpenseModal(true);
                          }}
                          title="Edit"
                          className="rounded p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteExpense(exp.id)}
                          title="Delete"
                          className="rounded p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SETTLE UP */}
      {activeTab === "settle" && (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-stone-900">
                Transfers needed
              </h3>
              <div className="flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-semibold">
                <button
                  onClick={() => setDebtView("simplified")}
                  className={`rounded-md px-2.5 py-1 ${
                    debtView === "simplified"
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500"
                  }`}
                >
                  Simplified ({group.simplified_transfers.length})
                </button>
                <button
                  onClick={() => setDebtView("direct")}
                  className={`rounded-md px-2.5 py-1 ${
                    debtView === "direct"
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500"
                  }`}
                >
                  Direct ({group.direct_transfers.length})
                </button>
              </div>
            </div>

            {displayedTransfers.length === 0 ? (
              <p className="text-xs text-stone-500">
                All balances in this group are settled.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {displayedTransfers.map((t) => (
                  <div
                    key={`${t.from_user_id}-${t.to_user_id}`}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div className="text-xs">
                      <div className="flex items-center gap-1.5 font-medium text-stone-800">
                        <span>{t.from_user_name}</span>
                        <ArrowRight className="h-3 w-3 text-stone-400" />
                        <span>{t.to_user_name}</span>
                      </div>
                      <div className="num mt-0.5 font-bold text-stone-900">
                        {formatINR(t.amount_paise)}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setPreselectedTransfer(t);
                        setShowSettleModal(true);
                      }}
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                    >
                      Pay / Record
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-bold text-stone-900">
              Recorded settlements ({group.settlements.length})
            </h3>
            {group.settlements.length === 0 ? (
              <p className="text-xs text-stone-500">No settlements logged yet.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {group.settlements.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-stone-800">
                        {st.from_user_name} paid {st.to_user_name}{" "}
                        <span className="num font-bold text-emerald-700">
                          {formatINR(st.amount_paise)}
                        </span>
                      </div>
                      <div className="text-stone-400">
                        {st.method} · {formatShortDate(st.settled_at)}
                        {st.note ? ` · ${st.note}` : ""}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteSettlement(st.id)}
                      title="Undo"
                      className="rounded p-1 text-stone-400 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BREAKDOWN */}
      {activeTab === "analytics" && (
        <GroupAnalytics analytics={group.analytics} />
      )}

      {/* Modals */}
      {showExpenseModal && (
        <AddExpenseModal
          groupId={group.id}
          members={group.members}
          currentUserId={user.id}
          initialExpense={editingExpense}
          onClose={() => {
            setShowExpenseModal(false);
            setEditingExpense(null);
          }}
          onSaved={() => {
            setShowExpenseModal(false);
            setEditingExpense(null);
            loadGroup();
          }}
        />
      )}

      {showSettleModal && (
        <SettleUpModal
          group={group}
          currentUserId={user.id}
          preselectedTransfer={preselectedTransfer}
          onClose={() => setShowSettleModal(false)}
          onSettled={() => {
            setShowSettleModal(false);
            loadGroup();
          }}
        />
      )}

      {showGuestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900">Add group member</h3>
              <button
                onClick={() => setShowGuestModal(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
              {[
                { id: "registered", label: "Find account" },
                { id: "guest", label: "Add placeholder" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMemberMode(tab.id)}
                  className={`rounded-md py-1.5 text-xs font-semibold ${
                    memberMode === tab.id
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500 hover:text-stone-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {memberMode === "registered" ? (
              <UserSearch onSelect={handleAddRegisteredMember} buttonLabel="Add" />
            ) : (
            <form onSubmit={handleAddGuest} className="space-y-3">
              <p className="text-xs text-stone-500">
                Add someone who hasn’t created an account yet.
              </p>
              <input
                type="text"
                placeholder="Name (e.g., Kabir)"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="text"
                placeholder="Bhawan & Room (optional)"
                value={guestRoom}
                onChange={(e) => setGuestRoom(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="UPI ID (optional)"
                value={guestUpi}
                onChange={(e) => setGuestUpi(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGuestModal(false)}
                  className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Add to group
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
