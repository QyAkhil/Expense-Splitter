import { formatINR } from "../utils/money";

export default function GroupAnalytics({ analytics }) {
  const { total_spent_paise, by_category, by_member } = analytics;
  const maxMemberAmt = Math.max(
    1,
    ...by_member.flatMap((m) => [m.paid_paise, m.share_paise])
  );

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="mb-4 flex items-baseline justify-between">
          <h3 className="text-sm font-bold text-stone-900">By category</h3>
          <span className="num text-xs text-stone-500">
            Total {formatINR(total_spent_paise)}
          </span>
        </div>

        {by_category.length === 0 ? (
          <p className="text-xs text-stone-500">No expenses logged yet.</p>
        ) : (
          <div className="space-y-3">
            {by_category.map((row) => {
              const pct =
                total_spent_paise > 0
                  ? Math.round((row.amount_paise / total_spent_paise) * 100)
                  : 0;
              return (
                <div key={row.category}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-stone-700">{row.category}</span>
                    <span className="num font-semibold text-stone-900">
                      {formatINR(row.amount_paise)}{" "}
                      <span className="text-stone-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-stone-800"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-900">Paid vs. share</h3>
          <div className="flex items-center gap-3 text-[11px] text-stone-500">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-stone-900" />
              Paid
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-stone-300" />
              Share
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {by_member.map((m) => (
            <div key={m.user_id} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-stone-800">{m.name}</span>
                <span className="num text-stone-500">
                  {formatINR(m.paid_paise)} paid · {formatINR(m.share_paise)} share
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-stone-900"
                    style={{ width: `${(m.paid_paise / maxMemberAmt) * 100}%` }}
                  />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-stone-300"
                    style={{ width: `${(m.share_paise / maxMemberAmt) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
