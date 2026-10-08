import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";

export function FinalCTA() {
  return (
    <section className="py-24 lg:py-32 bg-[#0d0d0d] relative overflow-hidden border-t border-white/[0.08]">
      {/* Subtle gold glow behind CTA */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[300px] bg-[#a68b5b]/[0.08] rounded-full blur-[140px] pointer-events-none"
        aria-hidden="true"
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
        {/* Eyebrow badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#a68b5b]/30 bg-[#a68b5b]/10 mb-6">
          <span className="w-1.5 h-1.5 rounded-full bg-[#a68b5b]" />
          <span className="text-xs font-medium uppercase tracking-[0.15em] text-[#a68b5b]">
            Get Started with Pillar
          </span>
        </div>

        {/* Headline */}
        <h2 className="text-3xl sm:text-5xl font-medium tracking-tight text-white mb-6 leading-tight max-w-3xl mx-auto">
          Build with precision. Protect your margins.
        </h2>

        {/* Subtitle */}
        <p className="text-base sm:text-lg text-zinc-300 max-w-2xl mx-auto mb-10 leading-relaxed">
          Join forward-thinking general contractors and developers who manage
          multi-million dollar commercial projects with total confidence.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-8">
          <Link
            to="/register"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 text-sm font-semibold uppercase tracking-wider text-[#0a0a0a] bg-[#a68b5b] hover:bg-[#bfa473] active:bg-[#92784b] transition-all duration-200 rounded-sm shadow-xl shadow-[#a68b5b]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>Start Free 14-Day Trial</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            to="/login"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 text-sm font-medium tracking-wide text-zinc-200 hover:text-white bg-[#141414] hover:bg-[#1c1c1c] border border-white/10 hover:border-white/20 transition-all duration-200 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
          >
            <span>Sign In to Your Workspace</span>
          </Link>
        </div>

        {/* Benefits list */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-400">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#a68b5b]" />
            <span>No credit card required</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#a68b5b]" />
            <span>Instant project workspace setup</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#a68b5b]" />
            <span>Full feature access during trial</span>
          </div>
        </div>
      </div>
    </section>
  );
}
