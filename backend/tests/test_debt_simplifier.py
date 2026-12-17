"""Unit tests for integer-paise split calculations and greedy debt simplification."""

import pytest

from debt_simplifier import (
    calculate_splits,
    compute_direct_debts,
    compute_net_balances,
    simplify_debts,
)


def test_equal_split_handles_remainder_paise():
    splits = calculate_splits(
        10000,  # ₹100.00 across 3 people -> 3334, 3333, 3333
        "equal",
        [{"user_id": 1}, {"user_id": 2}, {"user_id": 3}],
    )
    amounts = [s.amount_paise for s in splits]
    assert sum(amounts) == 10000
    assert sorted(amounts) == [3333, 3333, 3334]


def test_exact_split_validation():
    splits = calculate_splits(
        5000,
        "exact",
        [{"user_id": 1, "amount_paise": 3000}, {"user_id": 2, "amount_paise": 2000}],
    )
    assert [s.amount_paise for s in splits] == [3000, 2000]

    with pytest.raises(ValueError, match="Exact splits must equal"):
        calculate_splits(
            5000,
            "exact",
            [{"user_id": 1, "amount_paise": 2500}, {"user_id": 2, "amount_paise": 2000}],
        )


def test_percentage_split_sums_to_total():
    splits = calculate_splits(
        10001,
        "percentage",
        [
            {"user_id": 1, "share_value": 50},
            {"user_id": 2, "share_value": 25},
            {"user_id": 3, "share_value": 25},
        ],
    )
    assert sum(s.amount_paise for s in splits) == 10001


def test_shares_split_ratio():
    splits = calculate_splits(
        6000,
        "shares",
        [
            {"user_id": 1, "share_value": 2},
            {"user_id": 2, "share_value": 1},
            {"user_id": 3, "share_value": 1},
        ],
    )
    assert [s.amount_paise for s in splits] == [3000, 1500, 1500]


def test_greedy_simplification_reduces_chain():
    # A pays 300 for A, B, C (B owes A 100, C owes A 100)
    # B pays 300 for A, B, C (A owes B 100, C owes B 100)
    # Net: A +100, B +100, C -200 -> 2 transfers instead of pairwise mesh
    expenses = [
        {
            "paid_by": 1,
            "amount_paise": 30000,
            "splits": [
                {"user_id": 1, "amount_paise": 10000},
                {"user_id": 2, "amount_paise": 10000},
                {"user_id": 3, "amount_paise": 10000},
            ],
        },
        {
            "paid_by": 2,
            "amount_paise": 30000,
            "splits": [
                {"user_id": 1, "amount_paise": 10000},
                {"user_id": 2, "amount_paise": 10000},
                {"user_id": 3, "amount_paise": 10000},
            ],
        },
    ]
    balances = compute_net_balances(expenses, [], [1, 2, 3])
    assert sum(balances.values()) == 0
    assert balances == {1: 10000, 2: 10000, 3: -20000}

    transfers = simplify_debts(balances)
    assert len(transfers) == 2
    assert sum(t["amount_paise"] for t in transfers) == 20000
    assert all(t["from_user_id"] == 3 for t in transfers)


def test_settlement_updates_balances_and_direct_debts():
    expenses = [
        {
            "paid_by": 1,
            "amount_paise": 20000,
            "splits": [
                {"user_id": 1, "amount_paise": 10000},
                {"user_id": 2, "amount_paise": 10000},
            ],
        }
    ]
    settlements = [{"from_user_id": 2, "to_user_id": 1, "amount_paise": 6000}]
    balances = compute_net_balances(expenses, settlements, [1, 2])
    assert balances == {1: 4000, 2: -4000}

    direct = compute_direct_debts(expenses, settlements)
    assert direct == [{"from_user_id": 2, "to_user_id": 1, "amount_paise": 4000}]
