import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  QrCode,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { apiFetch } from "../api";
import {
  buildUpiLink,
  buildWhatsAppShareUrl,
  formatINR,
  paiseToInput,
  rupeesToPaise,
} from "../utils/money";

const UPI_APPS = [
  { id: "any", label: "Any UPI App" },
  { id: "gpay", label: "Google Pay" },
  { id: "phonepe", label: "PhonePe" },
  { id: "paytm", label: "Paytm" },
];

export default function SettleUpModal({
  group,
  currentUserId,
  preselectedTransfer,
  onClose,
  onSettled,
}) {
  const firstTransfer =
    preselectedTransfer ||
    group.simplified_transfers[0] || {
      from_user_id: currentUserId,
      to_user_id:
        group.members.find((m) => m.id !== currentUserId)?.id || currentUserId,
      amount_paise: 0,
    };

  const [fromId, setFromId] = useState(firstTransfer.from_user_id);
  const [toId, setToId] = useState(firstTransfer.to_user_id);
  const [amountInput, setAmountInput] = useState(
    firstTransfer.amount_paise ? paiseToInput(firstTransfer.amount_paise) : ""
  );
  const [settleMode, setSettleMode] = useState("upi_redirect"); // "upi_redirect" | "manual"
  const [method, setMethod] = useState("UPI");
  const [note, setNote] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Tracks a launched UPI payment so returning to this tab prompts 1-tap confirmation
  const storageKey = `hostelsplit_pending_upi_${group.id}`;
  const [pendingUpi, setPendingUpi] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [returnedFromApp, setReturnedFromApp] = useState(Boolean(pendingUpi));

  const receiver = group.members.find((m) => m.id === Number(toId));
  const payer = group.members.find((m) => m.id === Number(fromId));
  const amountPaise = rupeesToPaise(amountInput);

  const canDirectUpi = Boolean(receiver?.upi_id && amountPaise > 0);
  const genericUpiLink = canDirectUpi
    ? buildUpiLink({
        upiId: receiver.upi_id,
        name: receiver.name,
        amountPaise,
        note: `${group.name} settle-up`,
        app: "any",
      })
    : "";

  // Detect when user switches back from UPI app to the browser tab
  useEffect(() => {
    function handleReturn() {
      if (document.visibilityState === "visible" && pendingUpi) {
        setReturnedFromApp(true);
      }
    }
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
    };
  }, [pendingUpi]);

  function selectSuggestion(t) {
    setFromId(t.from_user_id);
    setToId(t.to_user_id);
    setAmountInput(paiseToInput(t.amount_paise));
    setError("");
  }

  function copyReminder(t, idx) {
    const toMember = group.members.find((m) => m.id === t.to_user_id);
    const upiSuffix = toMember?.upi_id ? ` (UPI: ${toMember.upi_id})` : "";
    const msg = `Hey ${t.from_user_name}! Settling up for "${group.name}": ${formatINR(
      t.amount_paise
    )} to ${t.to_user_name}${upiSuffix}`;
    navigator.clipboard.writeText(msg);
    setCopiedId(idx);
    setTimeout(() => setCopiedId(null), 2000);
  }

  function launchUpiApp(appId, appLabel) {
    setError("");
    if (Number(fromId) === Number(toId)) {
      setError("Payer and receiver cannot be the same person.");
      return;
    }
    if (!canDirectUpi) {
      setError("Receiver needs a UPI ID and amount must be > ₹0.");
      return;
    }

    const pending = {
      from_user_id: Number(fromId),
      from_name: payer?.name || "Member",
      to_user_id: Number(toId),
      to_name: receiver.name,
      upi_id: receiver.upi_id,
      amount_paise: amountPaise,
      app_label: appLabel,
    };
    localStorage.setItem(storageKey, JSON.stringify(pending));
    setPendingUpi(pending);
    setReturnedFromApp(false);

    const url = buildUpiLink({
      upiId: receiver.upi_id,
      name: receiver.name,
      amountPaise,
      note: `${group.name} settle-up`,
      app: appId,
    });
    window.location.href = url;
  }

  function clearPendingUpi() {
    localStorage.removeItem(storageKey);
    setPendingUpi(null);
    setReturnedFromApp(false);
  }

  async function confirmPendingUpiPayment() {
    if (!pendingUpi) return;
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(`/api/groups/${group.id}/settlements`, {
        method: "POST",
        body: JSON.stringify({
          from_user_id: pendingUpi.from_user_id,
          to_user_id: pendingUpi.to_user_id,
          amount_paise: pendingUpi.amount_paise,
          method: "UPI",
          note: `Paid via ${pendingUpi.app_label} (${pendingUpi.upi_id})`,
        }),
      });
      clearPendingUpi();
      onSettled();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleManualRecord(e) {
    e.preventDefault();
    setError("");
    if (Number(fromId) === Number(toId)) {
      setError("Payer and receiver cannot be the same person.");
      return;
    }
    if (amountPaise <= 0) {
      setError("Enter an amount greater than ₹0.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/groups/${group.id}/settlements`, {
        method: "POST",
        body: JSON.stringify({
          from_user_id: Number(fromId),
          to_user_id: Number(toId),
          amount_paise: amountPaise,
          method,
          note: note.trim(),
        }),
      });
      clearPendingUpi();
      onSettled();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-3 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-stone-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">Settle up</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Return-from-UPI-app Confirmation Banner */}
        {pendingUpi && (
          <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5">
            <div className="text-xs font-bold text-emerald-900">
              {returnedFromApp
                ? `Welcome back! Did your ${formatINR(pendingUpi.amount_paise)} payment to ${pendingUpi.to_name} succeed?`
                : `Waiting for ${pendingUpi.app_label} payment of ${formatINR(pendingUpi.amount_paise)}...`}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-emerald-800">
              UPI ID: {pendingUpi.upi_id}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={confirmPendingUpiPayment}
                className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {submitting ? "Recording..." : "Yes, I paid — Record it"}
              </button>
              <button
                type="button"
                onClick={clearPendingUpi}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
              >
                Cancel / Didn&apos;t pay
              </button>
            </div>
          </div>
        )}

        {/* Suggested Transfers */}
        {group.simplified_transfers.length > 0 && (
          <div className="mb-4 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">
              Simplified plan ({group.simplified_transfers.length} transfer
              {group.simplified_transfers.length > 1 ? "s" : ""})
            </div>
            <div className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-stone-50">
              {group.simplified_transfers.map((t, idx) => {
                const toMember = group.members.find((m) => m.id === t.to_user_id);
                const nudgeText = `Hey ${t.from_user_name}! Settling up for "${group.name}": ${formatINR(
                  t.amount_paise
                )} to ${t.to_user_name}${toMember?.upi_id ? ` (UPI: ${toMember.upi_id})` : ""}`;
                return (
                  <div
                    key={`${t.from_user_id}-${t.to_user_id}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 font-medium text-stone-800">
                      <span>{t.from_user_name}</span>
                      <ArrowRight className="h-3 w-3 text-stone-400" />
                      <span>{t.to_user_name}</span>
                      <span className="num ml-1 font-bold text-stone-900">
                        {formatINR(t.amount_paise)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <a
                        href={buildWhatsAppShareUrl(nudgeText)}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                      >
                        WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => copyReminder(t, idx)}
                        className="rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
                      >
                        <Copy className="mr-1 inline h-3 w-3" />
                        {copiedId === idx ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectSuggestion(t)}
                        className="rounded bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-stone-800"
                      >
                        Select
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Shared From / To / Amount fields */}
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                From
              </label>
              <select
                value={fromId}
                onChange={(e) => setFromId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                To
              </label>
              <select
                value={toId}
                onChange={(e) => setToId(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-600">
                Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="num w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs font-semibold"
                required
              />
            </div>
          </div>

          {/* Mode Switcher: Pay via UPI App vs Record Manually */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setSettleMode("upi_redirect")}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                settleMode === "upi_redirect"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-500 hover:text-stone-900"
              }`}
            >
              Pay via UPI App
            </button>
            <button
              type="button"
              onClick={() => setSettleMode("manual")}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                settleMode === "manual"
                  ? "bg-white text-stone-900 shadow-2xs"
                  : "text-stone-500 hover:text-stone-900"
              }`}
            >
              Already Paid (Manual)
            </button>
          </div>

          {settleMode === "upi_redirect" ? (
            <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3.5">
              {canDirectUpi ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-stone-600">
                      Paying{" "}
                      <strong className="num text-stone-900">
                        {formatINR(amountPaise)}
                      </strong>{" "}
                      to <span className="font-mono font-semibold">{receiver.upi_id}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQr((q) => !q)}
                      className="flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      {showQr ? "Hide QR" : "Show QR"}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {UPI_APPS.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => launchUpiApp(app.id, app.label)}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 transition hover:border-stone-900 hover:bg-stone-900 hover:text-white"
                      >
                        {app.label}
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    ))}
                  </div>

                  <p className="text-[11px] text-stone-500">
                    Opens your chosen UPI app with {formatINR(amountPaise)} pre-filled. When you return here, tap confirm to record it automatically.
                  </p>

                  {showQr && (
                    <div className="flex flex-col items-center rounded-lg border border-stone-200 bg-white p-3">
                      <QRCodeSVG value={genericUpiLink} size={150} />
                      <p className="num mt-2 text-[11px] text-stone-500">
                        Scan with any UPI app to pay {formatINR(amountPaise)} to{" "}
                        {receiver.name}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-stone-600">
                  {!receiver?.upi_id
                    ? `${receiver?.name || "This member"} hasn't saved a UPI ID yet. Switch to "Already Paid (Manual)" or ask them to add their UPI ID.`
                    : "Enter an amount above ₹0 to open a UPI app."}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleManualRecord} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">
                    Method
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="UPI">UPI (paid outside app)</option>
                    <option value="Cash">Cash</option>
                    <option value="Other">Bank / Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">
                    Note <span className="text-stone-400">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder={`${payer?.name || "Paid"} -> ${receiver?.name || "Receiver"}`}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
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
                  className="flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  {submitting ? "Saving..." : "Record payment"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
