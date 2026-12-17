import { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function AuthPage() {
  const {
    login,
    signup,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
  } = useAuth();
  const [mode, setMode] = useState("login");
  const [verificationStep, setVerificationStep] = useState(false);
  const [resetStep, setResetStep] = useState(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bhawanRoom, setBhawanRoom] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (resetStep === "request") {
        const result = await forgotPassword(email);
        setResetStep("code");
        setMessage(result.message);
        return;
      }
      if (resetStep === "code") {
        await resetPassword(email, resetCode, newPassword);
        return;
      }

      let result;
      if (mode === "login") {
        result = await login(email, password);
      } else {
        result = await signup({
          name,
          email,
          password,
          upi_id: upiId,
          bhawan_room: bhawanRoom,
        });
      }
      if (result?.verification_required) {
        setEmail(result.email || email);
        setVerificationStep(true);
        setMessage("Enter the verification code sent to your email.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await verifyEmail(email, verificationCode);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await resendVerification(email);
      setMessage(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetResend() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await forgotPassword(email);
      setMessage(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-6">
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight text-stone-900">
              HostelSplit
            </span>
            <span className="font-mono text-xs text-stone-400">IIT-R</span>
          </div>
          <p className="mt-1 text-sm text-stone-500">
            {verificationStep
              ? `Verify ${email} to continue.`
              : resetStep
              ? `Reset the password for ${email || "your account"}.`
              : mode === "login"
              ? "Sign in to your hostel expense ledger."
              : "Create an account to split bills with your wing or group."}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-2xs">
          <div className="mb-5 flex border-b border-stone-200 text-sm font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setVerificationStep(false);
                setResetStep(null);
                setError("");
                setMessage("");
              }}
              disabled={verificationStep || Boolean(resetStep)}
              className={`border-b-2 pb-2.5 pr-4 transition ${
                mode === "login"
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-400 hover:text-stone-600"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setVerificationStep(false);
                setResetStep(null);
                setError("");
                setMessage("");
              }}
              disabled={verificationStep || Boolean(resetStep)}
              className={`border-b-2 px-4 pb-2.5 transition ${
                mode === "signup"
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-400 hover:text-stone-600"
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {message && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              {message}
            </div>
          )}

          {verificationStep ? (
            <form onSubmit={handleVerify} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Six-digit verification code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-lg tracking-[0.3em] focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading || verificationCode.length !== 6}
                className="w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
              >
                {loading ? "Verifying..." : "Verify email"}
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={loading}
                className="w-full py-1 text-xs font-semibold text-stone-600 hover:text-stone-900 disabled:opacity-60"
              >
                Resend verification code
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerificationStep(false);
                  setVerificationCode("");
                  setError("");
                  setMessage("");
                }}
                disabled={loading}
                className="w-full py-1 text-xs text-stone-400 hover:text-stone-600"
              >
                Back
              </button>
            </form>
          ) : resetStep === "request" ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  IITR Email
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {loading ? "Sending..." : "Send reset code"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetStep(null);
                  setError("");
                  setMessage("");
                }}
                disabled={loading}
                className="w-full py-1 text-xs text-stone-400 hover:text-stone-600"
              >
                Back to sign in
              </button>
            </form>
          ) : resetStep === "code" ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Six-digit reset code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-lg tracking-[0.3em] focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  New password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading || resetCode.length !== 6 || newPassword.length < 6}
                className="w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {loading ? "Updating..." : "Change password"}
              </button>
              <button
                type="button"
                onClick={handleResetResend}
                disabled={loading}
                className="w-full py-1 text-xs font-semibold text-stone-600 hover:text-stone-900 disabled:opacity-60"
              >
                Resend reset code
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetStep("request");
                  setResetCode("");
                  setNewPassword("");
                  setError("");
                  setMessage("");
                }}
                disabled={loading}
                className="w-full py-1 text-xs text-stone-400 hover:text-stone-600"
              >
                Back
              </button>
            </form>
          ) : (
            <>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-600">
                    Name
                  </label>
                  <input
                    type="text"
                    placeholder="Akhil Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                    required
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Email
                </label>
                <input
                  type="email"
                  placeholder="you@iitr.ac.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">
                  Password
                </label>
                <input
                  type="password"
                  placeholder={mode === "signup" ? "Min 6 characters" : "••••••••"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  required
                />
              </div>

              {mode === "signup" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600">
                      UPI ID <span className="text-stone-400">(opt.)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="name@oksbi"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-xs focus:border-stone-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-600">
                      Bhawan <span className="text-stone-400">(opt.)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="RJB 204"
                      value={bhawanRoom}
                      onChange={(e) => setBhawanRoom(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs focus:border-stone-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-1 w-full rounded-lg bg-stone-900 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
              >
                {loading
                  ? "Working..."
                  : mode === "login"
                  ? "Sign in"
                  : "Create account"}
              </button>
            </form>
            {mode === "login" && (
              <button
                type="button"
                onClick={() => {
                  setResetStep("request");
                  setError("");
                  setMessage("");
                }}
                className="mt-3 w-full py-1 text-xs font-semibold text-stone-600 hover:text-stone-900"
              >
                Forgot password?
              </button>
            )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
