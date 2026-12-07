"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck, Mail, KeyRound, ArrowRight, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { useRouter } from "next/navigation";

export default function EvaluatorLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "info" | "error" | "success" } | null>(null);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
      document.documentElement.style.backgroundColor = "#f8fafc";
      document.body.style.backgroundColor = "#f8fafc";
      document.body.style.color = "#1a1a2e";
    }
  }, []);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) {
      setMessage({ text: "Please enter a valid email address", type: "error" });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/ams/evaluator/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();
      setMessage({ text: data.message || "If this email has evaluator access, a verification code has been sent.", type: "info" });
      setStep("otp");

      // For automated local dev/test convenience if returned:
      if (data._devOtp) {
        setDevOtp(data._devOtp);
        console.log("[Dev Notice] Local test OTP:", data._devOtp);
      }
    } catch (err: any) {
      setMessage({ text: "If this email has evaluator access, a verification code has been sent.", type: "info" });
      setStep("otp");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim()) {
      setMessage({ text: "Please enter the verification code", type: "error" });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/ams/evaluator/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp: otp.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessage({ text: data.error || "Verification failed. Check the code and try again.", type: "error" });
        return;
      }

      setMessage({ text: "Verification successful! Redirecting to Evaluator Workspace...", type: "success" });
      setTimeout(() => {
        router.push("/evaluator");
      }, 800);
    } catch (err: any) {
      setMessage({ text: "Network error occurred. Please try again.", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen text-slate-800 flex flex-col justify-center items-center p-4 relative overflow-hidden"
      style={{ backgroundColor: "#f8fafc", color: "#1a1a2e" }}
    >
      {/* Background subtle decoration */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-indigo-500/5 blur-[120px] rounded-full pointer-events-none" />

      <div 
        className="w-full max-w-md border border-slate-200/90 rounded-2xl p-8 shadow-xl relative z-10"
        style={{ backgroundColor: "#ffffff" }}
      >
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-14 h-14 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 mb-4 shadow-sm">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <span className="text-xs uppercase tracking-widest font-bold text-indigo-600 mb-1">
            SkillLinkr AMS
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#1a1a2e]">
            Evaluator Portal
          </h1>
          <p className="text-sm text-[#6b6b80] mt-1">
            Institutional Evaluation Governance & Verification
          </p>
        </div>

        {message && (
          <div
            className={`p-4 rounded-xl text-xs mb-6 flex items-start gap-2.5 border shadow-sm ${
              message.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : message.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-indigo-50 border-indigo-200 text-indigo-900"
            }`}
          >
            {message.type === "error" ? (
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
            ) : message.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-indigo-600 mt-0.5" />
            )}
            <span className="leading-relaxed font-medium">{message.text}</span>
          </div>
        )}

        {step === "email" ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label htmlFor="evaluator-email-input" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Evaluator Official / Personal Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="evaluator-email-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@university.edu or expert@company.com"
                  required
                  autoFocus
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Portal access is passwordless and granted exclusively through institutional evaluation appointments.
              </p>
            </div>

            <button
              id="request-otp-button"
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-semibold text-sm rounded-xl transition duration-150 flex items-center justify-center gap-2 shadow-sm hover:shadow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Appointment...</span>
                </>
              ) : (
                <>
                  <span>Continue with Email</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            {devOtp && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-xs text-indigo-900 shadow-xs">
                <span>Development OTP: <strong className="font-mono text-indigo-700 text-sm tracking-widest">{devOtp}</strong></span>
                <button
                  type="button"
                  onClick={() => setOtp(devOtp)}
                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition shadow-xs cursor-pointer"
                >
                  Auto-fill
                </button>
              </div>
            )}
            <div>
              <div className="flex justify-between items-center mb-2">
                <label htmlFor="evaluator-otp-input" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  6-Digit Verification Code
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setOtp("");
                    setMessage(null);
                  }}
                  className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer"
                >
                  Change Email
                </button>
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="evaluator-otp-input"
                  type="text"
                  maxLength={8}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter 6-digit OTP"
                  required
                  autoFocus
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl text-sm font-mono tracking-widest text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Code sent to <span className="text-slate-800 font-mono font-medium">{email}</span>
              </p>
            </div>

            <button
              id="verify-otp-button"
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-semibold text-sm rounded-xl transition duration-150 flex items-center justify-center gap-2 shadow-sm hover:shadow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Code...</span>
                </>
              ) : (
                <>
                  <span>Access Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-8 pt-6 border-t border-slate-100 text-center text-xs text-slate-400">
          <span>Protected Academic Evaluation System &bull; AMS v2.0</span>
        </div>
      </div>
    </div>
  );
}
