"use client";

import React, { useState, useRef, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, Eye, EyeOff, Lock, ArrowRight, Loader2, RotateCcw, CheckCircle2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

function PasswordSetupForm() {
    const searchParams = useSearchParams();
    const queryEmail = searchParams.get("email") || "";
    const queryDevOtp = searchParams.get("devOtp") || "";
    const [email, setEmail] = useState(queryEmail);
    const [otpArray, setOtpArray] = useState(["", "", "", "", "", ""]);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [devOtp, setDevOtp] = useState(queryDevOtp);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [resendCooldown, setResendCooldown] = useState(60);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (queryEmail && !email) {
            setEmail(queryEmail);
        }
    }, [queryEmail]);

    useEffect(() => {
        let timer: any;
        if (resendCooldown > 0) {
            timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
        }
        return () => clearTimeout(timer);
    }, [resendCooldown]);

    // Focus first OTP input on mount
    useEffect(() => {
        inputRefs.current[0]?.focus();
    }, []);

    const handleOtpChange = (index: number, value: string) => {
        const cleaned = value.replace(/\D/g, "");
        if (!cleaned) {
            const newArr = [...otpArray];
            newArr[index] = "";
            setOtpArray(newArr);
            return;
        }
        if (cleaned.length === 1) {
            const newArr = [...otpArray];
            newArr[index] = cleaned;
            setOtpArray(newArr);
            if (index < 5) {
                inputRefs.current[index + 1]?.focus();
            }
        } else {
            const newArr = [...otpArray];
            for (let i = 0; i < cleaned.length && index + i < 6; i++) {
                newArr[index + i] = cleaned[i];
            }
            setOtpArray(newArr);
            const nextIdx = Math.min(index + cleaned.length, 5);
            inputRefs.current[nextIdx]?.focus();
        }
    };

    const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Backspace" && !otpArray[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        e.preventDefault();
        const pastedData = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        if (pastedData) {
            const newArr = [...otpArray];
            for (let i = 0; i < pastedData.length; i++) {
                newArr[i] = pastedData[i];
            }
            setOtpArray(newArr);
            const nextIdx = Math.min(pastedData.length, 5);
            inputRefs.current[nextIdx]?.focus();
        }
    };

    const handleResendCode = async () => {
        if (resendCooldown > 0 || isResending || !email.trim()) return;
        setIsResending(true);
        setError("");
        try {
            const res = await fetch("/api/ams/auth/reset-otp", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.toLowerCase().trim() }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to resend verification code");
            if (data.devOtp) setDevOtp(data.devOtp);
            setResendCooldown(60);
        } catch (err: any) {
            setError(err.message || "Failed to resend verification code");
        } finally {
            setIsResending(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading || success) return;

        const otp = otpArray.join("").trim();
        if (otp.length !== 6) {
            setError("Please enter the complete 6-digit verification code");
            return;
        }
        if (newPassword.length < 8) {
            setError("Permanent password must be at least 8 characters");
            return;
        }
        if (newPassword !== confirmPassword) {
            setError("Permanent passwords do not match");
            return;
        }

        try {
            setIsLoading(true);
            setError("");

            const res = await fetch("/api/ams/auth/complete-password-setup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: email.toLowerCase().trim(),
                    otp,
                    password: newPassword,
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to establish permanent password");
            }

            setSuccess(true);

            if (data.session?.access_token && typeof window !== 'undefined') {
                localStorage.setItem('p473_kc_token', data.session.access_token);
            }

            setTimeout(() => {
                window.location.href = "/ams";
            }, 1200);
        } catch (err: any) {
            setError(err.message || "Failed to setup permanent password");
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full flex bg-[#F0F0F3] text-slate-900" data-theme="light">
            <style suppressHydrationWarning>{`
                .ams-bg { background-color: #F0F0F3 !important; }
                .ams-card-bg { background-color: #ffffff !important; }
                .ams-text-dark { color: #1a1a2e !important; }
                .ams-text-muted { color: #6b6b80 !important; }
                .ams-border { border-color: #e4e4e8 !important; }
                .ams-input-bg { background-color: #f7f7f9 !important; }
            `}</style>

            {/* Left Panel - Branding */}
            <div className="hidden lg:flex flex-col flex-1 p-12 xl:p-24 relative overflow-hidden bg-gradient-to-br from-emerald-50 to-[#F0F0F3]">
                <div className="relative z-10 max-w-2xl mt-12">
                    <div className="flex items-center gap-2 mb-20">
                        <ShieldCheck className="w-8 h-8 text-[#10b981]" />
                        <span className="text-2xl font-bold ams-text-dark tracking-tight">SkillLinkr <span className="font-normal text-slate-600">AMS</span></span>
                    </div>
                    <div className="space-y-6">
                        <p className="text-xs font-bold tracking-[0.2em] text-[#10b981] uppercase">Account Security</p>
                        <h1 className="text-5xl xl:text-6xl font-extrabold ams-text-dark leading-[1.1] tracking-tight">
                            Set Permanent<br />Password
                        </h1>
                        <p className="text-lg ams-text-muted max-w-md mt-6 leading-relaxed">
                            For security purposes, accounts provisioned with a temporary administrator password must verify their email with a 6-digit code and create a permanent password before entering the platform.
                        </p>
                    </div>
                </div>
                
                <div className="absolute top-0 right-0 -mr-32 -mt-32 w-[500px] h-[500px] rounded-full bg-emerald-100/50 blur-3xl z-0 pointer-events-none"></div>
            </div>

            {/* Right Panel - OTP & Password Form */}
            <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-12 ams-bg lg:bg-transparent min-h-screen relative z-10">
                <div className="lg:hidden flex items-center gap-2 mb-8">
                    <ShieldCheck className="w-8 h-8 text-[#10b981]" />
                    <span className="text-2xl font-bold ams-text-dark tracking-tight">SkillLinkr <span className="font-normal text-slate-600">AMS</span></span>
                </div>

                <div className="w-full max-w-md p-8 sm:p-10 rounded-3xl ams-card-bg border ams-border shadow-xl">
                    <div className="mb-6">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-[#10b981] border border-emerald-200 mb-3">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>First-Time Security Setup</span>
                        </div>
                        <h2 className="text-[26px] font-bold ams-text-dark tracking-tight">Verify OTP & Set Password</h2>
                        <p className="text-[14px] ams-text-muted mt-1 leading-relaxed">
                            Enter the 6-digit verification code sent to <strong className="text-slate-900">{email || "your email"}</strong> and choose your permanent password.
                        </p>
                    </div>

                    {devOtp && (
                        <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="font-bold uppercase tracking-wider text-[10px] bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded">Dev Test Code</span>
                                <span>Code: <strong className="font-mono text-sm tracking-widest text-amber-950">{devOtp}</strong></span>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const digits = devOtp.split("").slice(0, 6);
                                    setOtpArray(digits);
                                }}
                                className="text-xs font-semibold text-amber-800 hover:text-amber-950 underline cursor-pointer"
                            >
                                Auto-fill
                            </button>
                        </div>
                    )}

                    {error && (
                        <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5">
                            <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                            <p className="text-xs text-red-700 font-semibold">{error}</p>
                        </div>
                    )}

                    {success && (
                        <div className="mb-5 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3">
                            <CheckCircle2 className="w-6 h-6 text-[#10b981] shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-emerald-900">Permanent Password Set!</p>
                                <p className="text-xs text-emerald-700 mt-0.5">Onboarding completed. Entering AMS portal...</p>
                            </div>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* Email display / fallback input */}
                        {!queryEmail && (
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-bold ams-text-dark">Account Email</label>
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="your-email@university.edu"
                                    className="w-full px-4 py-2.5 ams-input-bg border ams-border rounded-xl text-sm font-medium ams-text-dark focus:outline-none focus:ring-2 focus:ring-[#10b981] focus:bg-white transition-all"
                                />
                            </div>
                        )}

                        {/* 6 Individual OTP Boxes */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-[13px] font-bold ams-text-dark">
                                    6-Digit Verification Code
                                </label>
                                <span className="text-[11px] ams-text-muted">Enter code from email</span>
                            </div>
                            <div className="flex justify-between gap-1.5 sm:gap-2">
                                {otpArray.map((digit, index) => (
                                    <input
                                        key={index}
                                        ref={(el) => { inputRefs.current[index] = el; }}
                                        type="text"
                                        inputMode="numeric"
                                        data-otp-index={index}
                                        id={`otp-input-${index}`}
                                        
                                        maxLength={1}
                                        value={digit}
                                        onChange={(e) => handleOtpChange(index, e.target.value)}
                                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                                        onPaste={handleOtpPaste}
                                        className="w-12 h-14 text-center text-2xl font-bold ams-input-bg border ams-border rounded-xl focus:outline-none focus:ring-2 focus:ring-[#10b981] focus:bg-white ams-text-dark transition-all shadow-sm" style={{ width: "46px", height: "54px" }}
                                    />
                                ))}
                            </div>
                        </div>

                        {/* New Permanent Password */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold ams-text-dark">
                                New Permanent Password
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type={showNewPassword ? "text" : "password"}
                                    required
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    placeholder="Minimum 8 characters (mixed case & numbers)"
                                    className="w-full pl-10 pr-10 py-3 ams-input-bg border ams-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#10b981] focus:bg-white ams-text-dark transition-all font-medium"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowNewPassword(!showNewPassword)}
                                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors"
                                    title={showNewPassword ? "Hide password" : "Show password"}
                                >
                                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        {/* Confirm Permanent Password */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold ams-text-dark">
                                Confirm Permanent Password
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type={showConfirmPassword ? "text" : "password"}
                                    required
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="Re-enter your permanent password"
                                    className="w-full pl-10 pr-10 py-3 ams-input-bg border ams-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#10b981] focus:bg-white ams-text-dark transition-all font-medium"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors"
                                    title={showConfirmPassword ? "Hide password" : "Show password"}
                                >
                                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <Button
                            type="submit"
                            className="w-full bg-[#10b981] hover:bg-emerald-600 text-white font-bold h-12 rounded-xl shadow-[0_4px_14px_0_rgba(16,185,129,0.39)] hover:shadow-[0_6px_20px_rgba(16,185,129,0.23)] hover:-translate-y-[1px] active:translate-y-0 transition-all flex items-center justify-center gap-2 mt-2 cursor-pointer"
                            disabled={isLoading || success}
                        >
                            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                                <>
                                    <span>Verify & Set Permanent Password</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </Button>
                    </form>

                    <div className="flex items-center justify-between pt-4 mt-4 border-t ams-border text-xs">
                        <button
                            type="button"
                            onClick={handleResendCode}
                            disabled={resendCooldown > 0 || isResending}
                            className="text-[#10b981] hover:text-emerald-700 font-semibold disabled:text-slate-400 flex items-center gap-1 transition-colors cursor-pointer"
                        >
                            <RotateCcw className={`w-3.5 h-3.5 ${isResending ? "animate-spin" : ""}`} />
                            <span>{resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend code"}</span>
                        </button>
                        <Link
                            href="/ams/login"
                            className="ams-text-muted hover:text-slate-800 transition-colors font-medium flex items-center gap-1"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back to Login</span>
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function AmsPasswordSetupPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen w-full flex items-center justify-center bg-[#F0F0F3]">
                <Loader2 className="w-8 h-8 animate-spin text-[#10b981]" />
            </div>
        }>
            <PasswordSetupForm />
        </Suspense>
    );
}
