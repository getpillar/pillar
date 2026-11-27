import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Loader2, ArrowRight, CheckCircle2 } from "lucide-react";
import { authApi } from "@/lib/api";

interface ForgotPasswordForm {
  email: string;
}

export function ForgotPasswordPage() {
  const [error, setError] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordForm>();

  const forgotPasswordMutation = useMutation({
    mutationFn: (data: ForgotPasswordForm) =>
      authApi.forgotPassword({ email: data.email }),
    onSuccess: () => {
      setIsSubmitted(true);
    },
    onError: (err: unknown) => {
      const msg = (
        err as { response?: { data?: { error?: { message?: string } } } }
      )?.response?.data?.error?.message;
      setError(msg || "Failed to dispatch reset request");
    },
  });

  const onSubmit = (data: ForgotPasswordForm) => {
    setError("");
    setSubmittedEmail(data.email);
    forgotPasswordMutation.mutate(data);
  };

  return (
    <div className="min-h-screen flex bg-[#0A0A0A]">
      {/* Left Panel - Architectural Imagery */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1200&q=80"
          alt="Architectural interior"
          className="absolute inset-0 w-full h-full object-cover grayscale-[60%]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0A0A0A]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-[#0A0A0A]/40" />

        <div className="relative z-10 flex flex-col justify-end p-16">
          <div className="max-w-md">
            <p className="text-xs tracking-[0.3em] text-[#A68B5B] mb-4 uppercase">
              Account Recovery
            </p>
            <h2 className="text-4xl font-medium text-white leading-tight tracking-tight mb-6">
              Restore Access
              <br />
              To Your Operations
            </h2>
            <div className="w-16 h-px bg-[#A68B5B]" />
          </div>
        </div>
      </div>

      {/* Right Panel - Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 lg:p-16">
        <div className="w-full max-w-md">
          {/* Logo & Header */}
          <div className="mb-12">
            <div className="flex items-center gap-4 mb-10">
              <img
                src="/logo-dark.png"
                alt="Pillar Logo"
                className="h-12 w-auto"
              />
              <span className="text-white font-medium tracking-tight text-xl">
                Pillar
              </span>
            </div>

            <h1 className="text-3xl md:text-4xl font-medium text-white tracking-tight mb-4">
              Reset Passphrase
            </h1>
            <p className="text-[#718096] text-sm tracking-wide">
              Enter your registered email address to receive secure reset
              instructions.
            </p>
          </div>

          {isSubmitted ? (
            <div className="space-y-6">
              <div className="p-6 border border-[#A68B5B]/30 bg-[#141414] rounded-lg space-y-4">
                <div className="flex items-center gap-3 text-[#A68B5B]">
                  <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
                  <span className="font-medium text-white">
                    Instructions Dispatched
                  </span>
                </div>
                <p className="text-sm text-[#D4D4D8] leading-relaxed">
                  If an account is associated with{" "}
                  <strong className="text-white">{submittedEmail}</strong>, an
                  email with a secure password reset link has been dispatched.
                  Please check your inbox.
                </p>
                <p className="text-xs text-[#718096]">
                  For security, the reset link is valid for 60 minutes.
                </p>
              </div>

              <div className="pt-4">
                <Link
                  to="/login"
                  className="w-full py-4 bg-transparent border border-[#A68B5B] text-[#A68B5B] text-sm font-medium tracking-[0.15em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500 flex items-center justify-center gap-3 group"
                >
                  <span>Return to Sign In</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" />
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
              {error && (
                <div className="p-4 border border-red-500/30 bg-red-500/10 text-red-400 text-sm">
                  {error}
                </div>
              )}

              {/* Email Field */}
              <div className="group">
                <label
                  htmlFor="email"
                  className="block text-xs tracking-[0.2em] text-[#718096] uppercase mb-4"
                >
                  Email Address
                </label>
                <div className="relative">
                  <input
                    id="email"
                    type="email"
                    {...register("email", {
                      required: "Email is required",
                      pattern: {
                        value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                        message: "Invalid email address",
                      },
                    })}
                    className="w-full bg-transparent border-0 border-b border-[#3A3A3A] text-white text-lg py-3 px-0 placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors duration-500"
                    placeholder="architect@example.com"
                  />
                  <div className="absolute bottom-0 left-0 w-0 h-px bg-[#A68B5B] group-focus-within:w-full transition-all duration-500" />
                </div>
                {errors.email && (
                  <p className="mt-2 text-xs text-red-400">
                    {errors.email.message}
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={forgotPasswordMutation.isPending}
                className="w-full mt-8 py-4 bg-transparent border border-[#A68B5B] text-[#A68B5B] text-sm font-medium tracking-[0.15em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 group"
              >
                {forgotPasswordMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Dispatching...</span>
                  </>
                ) : (
                  <>
                    <span>Send Reset Instructions</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Footer Link */}
          <div className="mt-16 pt-8 border-t border-[#1A1A1A]">
            <p className="text-sm text-[#4A5568]">
              Remember your passphrase?{" "}
              <Link
                to="/login"
                className="text-[#A68B5B] hover:text-white transition-colors duration-300"
              >
                Sign In
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
