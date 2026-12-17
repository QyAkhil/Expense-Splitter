"""Integer-paise expense splitting and greedy cash-flow debt simplification."""

import heapq
import math
from dataclasses import dataclass


@dataclass(frozen=True)
class ComputedSplit:
    user_id: int
    amount_paise: int
    share_value: float | None = None


def _allocate_proportional(
    total_paise: int,
    entries: list[tuple[int, float]],
) -> list[ComputedSplit]:
    """Distribute total_paise proportionally by weight using largest-remainder rounding."""
    total_weight = sum(weight for _, weight in entries)
    if total_weight <= 0:
        raise ValueError("Total weight must be greater than zero")

    raw_shares = []
    allocated_sum = 0
    for idx, (user_id, weight) in enumerate(entries):
        exact = (total_paise * weight) / total_weight
        floored = math.floor(exact + 1e-9)
        remainder = exact - floored
        raw_shares.append((idx, user_id, floored, remainder, weight))
        allocated_sum += floored

    leftover = total_paise - allocated_sum
    # Give +1 paisa to largest remainders (tie-break by original order)
    by_remainder = sorted(raw_shares, key=lambda item: (-item[3], item[0]))
    bonus_indices = {item[0] for item in by_remainder[:leftover]}

    return [
        ComputedSplit(
            user_id=user_id,
            amount_paise=floored + (1 if idx in bonus_indices else 0),
            share_value=weight,
        )
        for idx, user_id, floored, _, weight in raw_shares
    ]


def calculate_splits(
    total_paise: int,
    split_type: str,
    split_inputs: list[dict],
) -> list[ComputedSplit]:
    """Validate and compute exact integer-paise splits for an expense."""
    if total_paise <= 0:
        raise ValueError("Expense amount must be greater than 0 paise")
    if not split_inputs:
        raise ValueError("At least one split participant is required")

    user_ids = [item["user_id"] for item in split_inputs]
    if len(set(user_ids)) != len(user_ids):
        raise ValueError("Duplicate users in splits are not allowed")

    if split_type == "equal":
        entries = [(item["user_id"], 1.0) for item in split_inputs]
        return _allocate_proportional(total_paise, entries)

    if split_type == "exact":
        results = []
        total_entered = 0
        for item in split_inputs:
            amt = item.get("amount_paise")
            if amt is None or amt < 0:
                raise ValueError("Exact split amounts must be non-negative integers")
            total_entered += int(amt)
            results.append(ComputedSplit(user_id=item["user_id"], amount_paise=int(amt), share_value=None))
        if total_entered != total_paise:
            diff_rupees = (total_paise - total_entered) / 100
            raise ValueError(f"Exact splits must equal total amount (off by ₹{diff_rupees:.2f})")
        return results

    if split_type == "percentage":
        entries = []
        pct_sum = 0.0
        for item in split_inputs:
            pct = item.get("share_value")
            if pct is None or pct < 0:
                raise ValueError("Percentages must be non-negative")
            pct_sum += float(pct)
            entries.append((item["user_id"], float(pct)))
        if abs(pct_sum - 100.0) > 0.05:
            raise ValueError(f"Percentages must sum to 100% (currently {pct_sum:.2f}%)")
        return _allocate_proportional(total_paise, entries)

    if split_type == "shares":
        entries = []
        for item in split_inputs:
            weight = item.get("share_value")
            if weight is None or weight < 0:
                raise ValueError("Share weights must be non-negative")
            entries.append((item["user_id"], float(weight)))
        return _allocate_proportional(total_paise, entries)

    raise ValueError(f"Unsupported split type: {split_type}")


def compute_net_balances(
    expenses: list[dict],
    settlements: list[dict],
    member_ids: list[int] | None = None,
) -> dict[int, int]:
    """Compute each member's net balance in paise (+ve = is owed, -ve = owes)."""
    balances: dict[int, int] = {uid: 0 for uid in (member_ids or [])}

    for exp in expenses:
        payer_id = exp["paid_by"]
        balances[payer_id] = balances.get(payer_id, 0) + exp["amount_paise"]
        for split in exp["splits"]:
            uid = split["user_id"]
            balances[uid] = balances.get(uid, 0) - split["amount_paise"]

    for settlement in settlements:
        from_id = settlement["from_user_id"]
        to_id = settlement["to_user_id"]
        amt = settlement["amount_paise"]
        balances[from_id] = balances.get(from_id, 0) + amt
        balances[to_id] = balances.get(to_id, 0) - amt

    return balances


def simplify_debts(net_balances: dict[int, int]) -> list[dict]:
    """Minimize number of transfers using a greedy max-heap creditor/debtor match."""
    creditors: list[tuple[int, int]] = []  # (-amount_paise, user_id)
    debtors: list[tuple[int, int]] = []    # (-amount_paise, user_id)

    for user_id, balance in net_balances.items():
        if balance > 0:
            heapq.heappush(creditors, (-balance, user_id))
        elif balance < 0:
            heapq.heappush(debtors, (balance, user_id))  # negative balance is already negated

    transfers: list[dict] = []
    while creditors and debtors:
        neg_cred, cred_id = heapq.heappop(creditors)
        neg_debt, debt_id = heapq.heappop(debtors)

        cred_amt = -neg_cred
        debt_amt = -neg_debt
        transfer_amt = min(cred_amt, debt_amt)

        transfers.append({
            "from_user_id": debt_id,
            "to_user_id": cred_id,
            "amount_paise": transfer_amt,
        })

        if cred_amt > transfer_amt:
            heapq.heappush(creditors, (-(cred_amt - transfer_amt), cred_id))
        if debt_amt > transfer_amt:
            heapq.heappush(debtors, (-(debt_amt - transfer_amt), debt_id))

    return transfers


def compute_direct_debts(
    expenses: list[dict],
    settlements: list[dict],
) -> list[dict]:
    """Compute pairwise un-simplified debts between pairs of members."""
    pairwise: dict[tuple[int, int], int] = {}

    def _add_debt(debtor: int, creditor: int, amount: int) -> None:
        if debtor == creditor or amount == 0:
            return
        if debtor < creditor:
            key = (debtor, creditor)
            pairwise[key] = pairwise.get(key, 0) + amount
        else:
            key = (creditor, debtor)
            pairwise[key] = pairwise.get(key, 0) - amount

    for exp in expenses:
        payer_id = exp["paid_by"]
        for split in exp["splits"]:
            _add_debt(split["user_id"], payer_id, split["amount_paise"])

    for settlement in settlements:
        # Settling from A -> B reduces A's debt to B
        _add_debt(settlement["from_user_id"], settlement["to_user_id"], -settlement["amount_paise"])

    result = []
    for (u1, u2), net in sorted(pairwise.items()):
        if net > 0:
            result.append({"from_user_id": u1, "to_user_id": u2, "amount_paise": net})
        elif net < 0:
            result.append({"from_user_id": u2, "to_user_id": u1, "amount_paise": -net})
    return result
