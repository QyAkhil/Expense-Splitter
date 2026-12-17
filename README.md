# HostelSplit — IIT-R Hostel Expense Splitter

A full-stack web app for splitting shared expenses in IIT-R hostel life: a clean, practical Splitwise made for your room, mess table, trip, or club event. Users create groups, log expenses with equal, exact-amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.

**Repo:** https://github.com/QyAkhil/Expense-Splitter 

## Tech Stack
- **Frontend:** React (JavaScript), Vite, Tailwind CSS
- **Backend:** Python, FastAPI, SQLAlchemy
- **Database:** SQLite for local development, PostgreSQL (Supabase) for deployment
- **Auth:** email verification with Gmail SMTP, email + password (PBKDF2 hashing), and 30-day JWT sessions
- **Testing:** pytest (API integration tests and debt-simplifier unit tests)
- **Deployment:** Render (backend), Vercel (frontend), Supabase (database)

I picked FastAPI over Node/Express because I'm already comfortable with Python, and the debt-simplification logic is easiest to write and test there.

## Proposed Approach
- **Money as integer paise.** Every amount is stored as an integer number of paise (`₹100.50` = `10050`). Splits that don't divide evenly are distributed with the largest-remainder method, so a bill's splits always add up exactly and balances always sum to zero.
- **Four core tables:** `users`, `groups` (with `group_members`), `expenses`, and `expense_splits`, plus a `settlements` table for recorded payments.
- **Balances are computed, not stored.** A member's balance is derived from all expenses and settlements in the group, so editing or deleting a bill can never leave balances out of sync.
- **Settle-Up with a greedy algorithm.** Net balances go into two max-heaps (creditors and debtors). The largest debtor repeatedly pays the largest creditor until everyone is settled, which turns a tangle of debts into a short list of transfers.

## 4-Week Roadmap

| Week | Goal | Status |
|---|---|---|
| 1 | Web & database basics: design the core tables, signup/login, create a group saved to the database | Done |
| 2 | Core MVP: Add Expense form with Equal, Exact and Percentage splits in integer paise, group expense history, edit/delete | Done |
| 3 | Settle-Up plan and UI: greedy debt simplification, Record Settlement button, mobile-friendly UI | Done |
| 4 | Test with 3-4 friends on real bills, fix edge cases, deploy live, record a 2-minute demo video | In progress |

**Stretch goals (done):** UPI payment deep links with QR codes, and CSV export.

**Extras built along the way:** shares/ratio splits, a receipt-item splitter, guest roommates who can claim their profile later, 1-on-1 friend ledgers, recurring bills, and spending analytics.

## Features
- **Accounts & Groups:** Create groups (`Room`, `Mess / Canteen`, `Trip`, `Club / Fest`) and share a 6-character invite code.
- **Verified accounts:** Only `@iitr.ac.in` addresses (including department subdomains) can register, and new accounts must verify mailbox access with a one-time code before signing in. Codes expire after 10 minutes, allow five attempts, and can be resent once per minute.
- **Forgot password:** Request a one-time reset code by email, set a new password, and invalidate sessions created with the old password.
- **1-on-1 Friend Ledgers:** Add a registered friend by email, or add someone who hasn't signed up as a guest by name only. Guests can claim their profile and past bills later.
- **Guest Roommates:** Add a roommate to a group before they sign up; they can claim the profile and past splits when they join.
- **Split Modes:** Equal (with per-member checkboxes), Exact amounts, Percentage, Shares/ratios, and an itemized receipt helper that assigns items to specific people.
- **Settle-Up:** Greedy debt simplification (toggle between *Simplified* and *Direct*) and a Record Settlement flow.
- **UPI Links & QR:** Generates `upi://pay?...` links and scannable QR codes from the receiver's UPI ID, plus one-click WhatsApp reminders.
- **Recurring Bills, Analytics & CSV Export:** Re-log recurring bills (Wi-Fi/rent) in one click, see category and member spending charts, and download the ledger as CSV.

## Project Structure
```text
├── backend/
│   ├── main.py               # FastAPI REST endpoints
│   ├── database.py           # SQLAlchemy ORM models (SQLite / PostgreSQL)
│   ├── auth.py               # PBKDF2 password hashing & JWT auth
│   ├── schemas.py            # Pydantic validation models
│   ├── debt_simplifier.py    # Integer-paise split math & greedy debt simplification
│   └── tests/                # Pytest unit & API integration tests
├── frontend/
│   └── src/
│       ├── api.js
│       ├── utils/money.js
│       ├── context/AuthContext.jsx
│       ├── components/       # AddExpenseModal, SettleUpModal, GroupAnalytics, Navbar
│       └── pages/            # AuthPage, DashboardPage, GroupPage, ProfilePage
├── render.yaml               # Render blueprint for the backend
└── .env.example              # Environment variables (backend + frontend)
```

## Local Setup

### 1. Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
Interactive API docs are available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run Tests
```powershell
cd backend
.venv\Scripts\pytest -v
```

## Deployment Guide
Render's free disk is ephemeral, so production uses PostgreSQL (a free Supabase project) instead of SQLite.

1. **Database (Supabase):** create a project and copy the Postgres connection string (Project Settings → Database).
2. **Email sender (Gmail):** enable 2-Step Verification on the sender Google account and create an App Password. Use the Gmail address and App Password in Render; never use your regular Google password. Managed Google accounts may not permit App Passwords.
3. **Backend (Render):** create a Web Service from this repo with root directory `backend`, build command `pip install -r requirements.txt`, and start command `uvicorn main:app --host 0.0.0.0 --port $PORT` (or use the included `render.yaml`). Set:
   - `JWT_SECRET`: a long random string
   - `DATABASE_URL`: the Supabase connection string
   - `FRONTEND_ORIGIN`: your Vercel URL, with no trailing slash
   - `GMAIL_ADDRESS`: the Gmail account used to send email
   - `GMAIL_APP_PASSWORD`: that account's 16-character Google App Password
4. **Frontend (Vercel):** import the repo with root directory `frontend`, build command `npm run build`, output directory `dist`, and environment variable `VITE_API_URL` set to your Render URL.
5. Redeploy the backend once the Vercel URL is known so CORS picks up `FRONTEND_ORIGIN`.

Render's free tier sleeps when idle, so the first request after a while can take about a minute.

## Deliverables
- [x] User accounts, groups, and equal/exact/percentage splits
- [x] Settle-Up flow that minimizes payments and records settlements
- [x] Tests for the split math, debt simplifier and API flows
- [ ] Deployed web app (live URL)
- [ ] Tested with 3-4 friends on a real hostel or trip bill
- [ ] 2-minute demo video
- [x] README with plan and setup (project notes below, to be finished after testing)

## Project Notes
**Tools used:** React, Vite, Tailwind CSS, FastAPI, SQLAlchemy, SQLite, PostgreSQL (Supabase), pytest, Render, Vercel.

**What broke so far**
- Adding a guest roommate failed with a validation error because the request schema required an email that guests don't have. Fixed by removing the field from the guest schemas, and added an API test that covers it.
- Adding a friend by email silently ignored unregistered emails. It now rejects them with a clear message, and people who haven't signed up are added through a separate name-only guest option.
- SQLite doesn't survive redeploys on Render's free tier, so production uses Supabase PostgreSQL.

**What I learned so far**
- Storing money as integer paise and distributing remainders with the largest-remainder method keeps every split exact.
- A greedy max-heap pass over net balances turns many debts into a few transfers.
- Deployment needs matching CORS, JWT and database settings on the backend and frontend.

_More notes will be added after testing with friends._
