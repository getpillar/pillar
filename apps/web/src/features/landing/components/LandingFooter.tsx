import { Link } from "react-router-dom";
import { resolveDocsUrl } from "@/lib/docs-url";
import { ArrowUp } from "lucide-react";

export function LandingFooter() {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="bg-[#070707] border-t border-white/[0.08] text-zinc-300 py-16 lg:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 lg:gap-8 mb-16">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link
              to="/"
              className="flex items-center gap-3"
              aria-label="Pillar Home"
            >
              <img
                src="/logo-dark.png"
                alt="Pillar"
                className="h-7 w-auto object-contain"
              />
              <span className="font-semibold tracking-[0.2em] text-sm text-zinc-100 uppercase">
                Pillar
              </span>
            </Link>

            <p className="text-sm text-zinc-300 max-w-sm leading-relaxed">
              The operating system for commercial construction teams.
              Synchronizing jobsite field operations, project accounting, and
              compliance in one unified real-time control plane.
            </p>

            {/* Live Operational Status Badge */}
            <div className="pt-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-white/[0.03] border border-white/[0.06] text-xs font-mono text-zinc-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>All Systems Operational • 99.99% Uptime</span>
              </div>
            </div>
          </div>

          {/* Column 1: Platform */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Platform
            </h4>
            <ul className="space-y-2.5 text-xs text-zinc-300">
              <li>
                <a
                  href="#platform"
                  className="hover:text-white transition-colors"
                >
                  Field Daily Logs
                </a>
              </li>
              <li>
                <a
                  href="#platform"
                  className="hover:text-white transition-colors"
                >
                  AIA Progress Billing
                </a>
              </li>
              <li>
                <a
                  href="#platform"
                  className="hover:text-white transition-colors"
                >
                  Change Order Tracking
                </a>
              </li>
              <li>
                <a
                  href="#platform"
                  className="hover:text-white transition-colors"
                >
                  OSHA Compliance Audits
                </a>
              </li>
              <li>
                <a
                  href="#platform"
                  className="hover:text-white transition-colors"
                >
                  PillarAI Forecasting
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Solutions */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Solutions
            </h4>
            <ul className="space-y-2.5 text-xs text-zinc-300">
              <li>
                <a
                  href="#workflow"
                  className="hover:text-white transition-colors"
                >
                  General Contractors
                </a>
              </li>
              <li>
                <a
                  href="#workflow"
                  className="hover:text-white transition-colors"
                >
                  Real Estate Developers
                </a>
              </li>
              <li>
                <a
                  href="#workflow"
                  className="hover:text-white transition-colors"
                >
                  Construction Managers
                </a>
              </li>
              <li>
                <a
                  href="#workflow"
                  className="hover:text-white transition-colors"
                >
                  Trade Subcontractors
                </a>
              </li>
              <li>
                <a
                  href="#security"
                  className="hover:text-white transition-colors"
                >
                  Enterprise Security
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Resources & Docs */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Resources
            </h4>
            <ul className="space-y-2.5 text-xs text-zinc-300">
              <li>
                <a
                  href={resolveDocsUrl("/docs")}
                  className="hover:text-white transition-colors"
                >
                  Documentation
                </a>
              </li>
              <li>
                <Link
                  to="/login"
                  className="hover:text-white transition-colors"
                >
                  Sign In
                </Link>
              </li>
              <li>
                <Link
                  to="/register"
                  className="hover:text-white transition-colors"
                >
                  Start Free Trial
                </Link>
              </li>
              <li>
                <a
                  href="mailto:support@pillar.build"
                  className="hover:text-white transition-colors"
                >
                  Support & Contact
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <p>
            © {new Date().getFullYear()} Pillar Technologies Inc. All rights
            reserved.
          </p>

          <div className="flex items-center gap-6">
            <a href="#security" className="hover:text-white transition-colors">
              Security
            </a>
            <span className="text-zinc-700">•</span>
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-white transition-colors focus:outline-none focus-visible:text-[#a68b5b]"
              aria-label="Scroll back to top"
            >
              <span>Back to Top</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
