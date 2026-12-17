import { useMemo, useState } from "react";
import { Plus, Receipt, Repeat, Trash2, X } from "lucide-react";
import { apiFetch } from "../api";
import {
  EXPENSE_CATEGORIES,
  formatINR,
  paiseToInput,
  rupeesToPaise,
} from "../utils/money";

const SPLIT_TABS = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact (₹)" },
  { id: "percentage", label: "Percent (%)" },
  { id: "shares", label: "Shares (x)" },
];

export default function AddExpenseModal({
  groupId,
  members,
  currentUserId,
  initialExpense,
  onClose,
  onSaved,
}) {
  const isEditing = Boolean(initialExpense);

  const [title, setTitle] = useState(initialExpense?.title || "");
  const [amountInput, setAmountInput] = useState(
    initialExpense ? paiseToInput(initialExpense.amount_paise) : ""
  );
  const [category, setCategory] = useState(
    initialExpense?.category || "Canteen / Tapri"
  );
  const [paidBy, setPaidBy] = useState(
    initialExpense?.paid_by || currentUserId
  );
  const [splitType, setSplitType] = useState(
    initialExpense?.split_type || "equal"
  );
  const [isRecurring, setIsRecurring] = useState(
    Boolean(initialExpense?.is_recurring)
  );
  const [notes, setNotes] = useState(initialExpense?.notes || "");
  const [expenseDate, setExpenseDate] = useState(
    initialExpense?.expense_date
      ? initialExpense.expense_date.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );

  const initialSplitMap = useMemo(() => {
    const map = {};
    if (initialExpense?.splits) {
      for (const s of initialExpense.splits) {
        map[s.user_id] = s;
      }
    }
    return map;
  }, [initialExpense]);

  const [includedIds, setIncludedIds] = useState(() => {
    if (initialExpense?.splits) {
      return initialExpense.splits.map((s) => s.user_id);
    }
    return members.map((m) => m.id);
  });

  const [exactInputs, setExactInputs] = useState(() => {
    const obj = {};
    for (const m of members) {
      const s = initialSplitMap[m.id];
      obj[m.id] = s ? paiseToInput(s.amount_paise) : "";
    }
    return obj;
  });

  const [percentInputs, setPercentInputs] = useState(() => {
    const obj = {};
    const defaultPct = members.length ? (100 / members.length).toFixed(2) : "0";
    for (const m of members) {
      const s = initialSplitMap[m.id];
      obj[m.id] =
        initialExpense?.split_type === "percentage" && s?.share_value != null
          ? String(s.share_value)
          : defaultPct;
    }
    return obj;
  });

  const [shareInputs, setShareInputs] = useState(() => {
    const obj = {};
    for (const m of members) {
      const s = initialSplitMap[m.id];
      obj[m.id] =
        initialExpense?.split_type === "shares" && s?.share_value != null
          ? String(s.share_value)
          : "1";
    }
    return obj;
  });

  const [showItemized, setShowItemized] = useState(false);
  const [items, setItems] = useState(() => {
    if (initialExpense?.items_json) {
      try {
        return JSON.parse(initialExpense.items_json);
      } catch {
        return [];
      }
    }
    return [{ name: "", price: "", sharedBy: members.map((m) => m.id) }];
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const totalPaise = rupeesToPaise(amountInput);
  const exactTotalPaise = members.reduce(
    (sum, m) => sum + rupeesToPaise(exactInputs[m.id] || 0),
    0
  );
  const percentTotal = members.reduce(
    (sum, m) => sum + (Number(percentInputs[m.id]) || 0),
    0
  );
  const totalShares = members.reduce(
    (sum, m) => sum + Math.max(0, Number(shareInputs[m.id]) || 0),
    0
  );

  function toggleEqualMember(uid) {
    setIncludedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  function applyItemizedToExact() {
    const validItems = items.filter(
      (it) => rupeesToPaise(it.price) > 0 && it.sharedBy.length > 0
    );
    if (validItems.length === 0) {
      setError("Add at least one item with a price and 1+ person sharing it.");
      return;
    }
    setError("");

    const perUserPaise = Object.fromEntries(members.map((m) => [m.id, 0]));
    let grandTotal = 0;

    for (const item of validItems) {
      const pricePaise = rupeesToPaise(item.price);
      grandTotal += pricePaise;
      const count = item.sharedBy.length;
      const base = Math.floor(pricePaise / count);
      const rem = pricePaise % count;
      item.sharedBy.forEach((uid, idx) => {
        perUserPaise[uid] = (perUserPaise[uid] || 0) + base + (idx < rem ? 1 : 0);
      });
    }

    setAmountInput(paiseToInput(grandTotal));
    setSplitType("exact");
    const nextExact = {};
    for (const m of members) {
      nextExact[m.id] = paiseToInput(perUserPaise[m.id] || 0);
    }
    setExactInputs(nextExact);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!title.trim()) {
      setError("Please enter a description.");
      return;
    }
    if (totalPaise <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }

    let splits = [];
    if (splitType === "equal") {
      if (includedIds.length === 0) {
        setError("Select at least one person.");
        return;
      }
      splits = includedIds.map((uid) => ({ user_id: uid }));
    } else if (splitType === "exact") {
      splits = members.map((m) => ({
        user_id: m.id,
        amount_paise: rupeesToPaise(exactInputs[m.id] || 0),
      }));
    } else if (splitType === "percentage") {
      splits = members.map((m) => ({
        user_id: m.id,
        share_value: Number(percentInputs[m.id]) || 0,
      }));
    } else if (splitType === "shares") {
      splits = members.map((m) => ({
        user_id: m.id,
        share_value: Math.max(0, Number(shareInputs[m.id]) || 0),
      }));
    }

    const payload = {
      title: title.trim(),
      category,
      amount_paise: totalPaise,
      paid_by: Number(paidBy),
      split_type: splitType,
      splits,
      is_recurring: isRecurring,
      notes: notes.trim(),
      items_json: showItemized
        ? JSON.stringify(items)
        : initialExpense?.items_json || null,
      expense_date: new Date(`${expenseDate}T12:00:00Z`).toISOString(),
    };

    setSubmitting(true);
    try {
      const path = isEditing
        ? `/api/groups/${groupId}/expenses/${initialExpense.id}`
        : `/api/groups/${groupId}/expenses`;
      await apiFetch(path, {
        method: isEditing ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-stone-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">
            {isEditing ? "Edit bill" : "Log bill"}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Description
              </label>
              <input
                type="text"
                placeholder="Tapri chai & maggi"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="num w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold focus:border-stone-900 focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Paid by
              </label>
              <select
                value={paidBy}
                onChange={(e) => setPaidBy(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm focus:border-stone-900 focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === currentUserId ? `${m.name} (you)` : m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm focus:border-stone-900 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Date
              </label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
          </div>

          {/* Itemized Receipt Helper */}
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowItemized((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-stone-950"
              >
                <Receipt className="h-3.5 w-3.5" />
                {showItemized
                  ? "Hide item-by-item splitter"
                  : "Split by receipt items (who had what)"}
              </button>
              {showItemized && (
                <button
                  type="button"
                  onClick={applyItemizedToExact}
                  className="rounded-md bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-stone-800"
                >
                  Apply items
                </button>
              )}
            </div>

            {showItemized && (
              <div className="mt-3 space-y-2">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-stone-200 bg-white p-2.5"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Item name"
                        value={item.name}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...item, name: e.target.value };
                          setItems(next);
                        }}
                        className="flex-1 rounded border border-stone-200 px-2 py-1 text-xs"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="₹"
                        value={item.price}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...item, price: e.target.value };
                          setItems(next);
                        }}
                        className="num w-24 rounded border border-stone-200 px-2 py-1 text-xs"
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                          className="p-1 text-stone-400 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {members.map((m) => {
                        const checked = item.sharedBy.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              const next = [...items];
                              const updatedShared = checked
                                ? item.sharedBy.filter((id) => id !== m.id)
                                : [...item.sharedBy, m.id];
                              next[idx] = { ...item, sharedBy: updatedShared };
                              setItems(next);
                            }}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                              checked
                                ? "bg-stone-900 text-white"
                                : "bg-stone-100 text-stone-500"
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setItems([
                      ...items,
                      { name: "", price: "", sharedBy: members.map((m) => m.id) },
                    ])
                  }
                  className="flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Add item
                </button>
              </div>
            )}
          </div>

          {/* Split Method */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-600">
              Split method
            </label>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-stone-100 p-1">
              {SPLIT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSplitType(tab.id)}
                  className={`rounded-md py-1.5 text-xs font-semibold transition ${
                    splitType === tab.id
                      ? "bg-white text-stone-900 shadow-2xs"
                      : "text-stone-500 hover:text-stone-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-stone-200 p-3">
            {splitType === "equal" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span>
                    {includedIds.length} of {members.length} included
                  </span>
                  {includedIds.length > 0 && totalPaise > 0 && (
                    <span className="num font-semibold text-stone-800">
                      {formatINR(Math.round(totalPaise / includedIds.length))}/person
                    </span>
                  )}
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {members.map((m) => {
                    const checked = includedIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                          checked
                            ? "border-stone-900 bg-stone-50 text-stone-900"
                            : "border-stone-200 bg-white text-stone-500"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEqualMember(m.id)}
                          className="accent-stone-900"
                        />
                        {m.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {splitType === "exact" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-500">Exact ₹ per person</span>
                  <span
                    className={`num font-semibold ${
                      exactTotalPaise === totalPaise
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {exactTotalPaise === totalPaise
                      ? "Balanced"
                      : `Left: ${formatINR(totalPaise - exactTotalPaise)}`}
                  </span>
                </div>
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-stone-700">{m.name}</span>
                    <div className="relative w-32">
                      <span className="absolute left-2.5 top-1.5 text-xs text-stone-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0"
                        value={exactInputs[m.id] || ""}
                        onChange={(e) =>
                          setExactInputs({ ...exactInputs, [m.id]: e.target.value })
                        }
                        className="num w-full rounded-lg border border-stone-300 py-1 pl-6 pr-2 text-right text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {splitType === "percentage" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-500">Total must equal 100%</span>
                  <span
                    className={`num font-semibold ${
                      Math.abs(percentTotal - 100) <= 0.05
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {percentTotal.toFixed(1)}%
                  </span>
                </div>
                {members.map((m) => {
                  const pct = Number(percentInputs[m.id]) || 0;
                  const previewPaise = Math.round((totalPaise * pct) / 100);
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-stone-700">
                        {m.name}{" "}
                        <span className="num text-stone-400">
                          ({formatINR(previewPaise)})
                        </span>
                      </span>
                      <div className="relative w-24">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={percentInputs[m.id] || ""}
                          onChange={(e) =>
                            setPercentInputs({
                              ...percentInputs,
                              [m.id]: e.target.value,
                            })
                          }
                          className="num w-full rounded-lg border border-stone-300 py-1 pl-2 pr-6 text-right text-xs"
                        />
                        <span className="absolute right-2 top-1.5 text-xs text-stone-400">
                          %
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {splitType === "shares" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span>Weight multiplier (0 to exclude)</span>
                  <span className="num">Total: {totalShares}x</span>
                </div>
                {members.map((m) => {
                  const wt = Math.max(0, Number(shareInputs[m.id]) || 0);
                  const previewPaise =
                    totalShares > 0 ? Math.round((totalPaise * wt) / totalShares) : 0;
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-stone-700">
                        {m.name}{" "}
                        <span className="num text-stone-400">
                          ({formatINR(previewPaise)})
                        </span>
                      </span>
                      <div className="relative w-24">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={shareInputs[m.id] || ""}
                          onChange={(e) =>
                            setShareInputs({ ...shareInputs, [m.id]: e.target.value })
                          }
                          className="num w-full rounded-lg border border-stone-300 py-1 pl-2 pr-6 text-right text-xs"
                        />
                        <span className="absolute right-2 top-1.5 text-xs text-stone-400">
                          x
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <input
              type="text"
              placeholder="Optional note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs focus:border-stone-900 focus:outline-none"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="accent-stone-900"
              />
              <Repeat className="h-3.5 w-3.5 text-stone-500" />
              Monthly recurring
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
            >
              {submitting ? "Saving..." : isEditing ? "Save changes" : "Add bill"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
