export const GROUP_CATEGORIES = [
  "Room",
  "Mess / Canteen",
  "Trip",
  "Club / Fest",
  "Other",
];

export const EXPENSE_CATEGORIES = [
  "Canteen / Tapri",
  "Mess",
  "Groceries",
  "Cab / Auto",
  "Trip",
  "Club",
  "Utilities / Wi-Fi",
  "Other",
];

export function formatINR(paise) {
  const absRupees = Math.abs(paise) / 100;
  return `₹${absRupees.toLocaleString("en-IN", {
    minimumFractionDigits: absRupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSignedINR(paise) {
  if (paise === 0) return "₹0";
  const sign = paise > 0 ? "+" : "-";
  return `${sign}${formatINR(paise)}`;
}

export function rupeesToPaise(val) {
  const num = Number(val);
  if (Number.isNaN(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function paiseToInput(paise) {
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

export function buildUpiLink({ upiId, name, amountPaise, note, app = "any" }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name || "Hostel Mate",
    am: (amountPaise / 100).toFixed(2),
    cu: "INR",
    tn: note || "HostelSplit Settle-up",
  });
  const schemeMap = {
    any: "upi://pay",
    gpay: "tez://upi/pay",
    phonepe: "phonepe://pay",
    paytm: "paytmmp://pay",
  };
  const base = schemeMap[app] || schemeMap.any;
  return `${base}?${params.toString()}`;
}

export function buildWhatsAppShareUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function formatShortDate(isoStr) {
  const date = new Date(isoStr);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}
