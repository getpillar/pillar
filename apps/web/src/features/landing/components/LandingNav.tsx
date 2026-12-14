import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Menu, X, ArrowRight } from "lucide-react";
import { resolveDocsUrl } from "@/lib/docs-url";

export function LandingNav() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = [
    { label: "Platform", href: "#platform" },
    { label: "Solutions", href: "#solutions" },
    { label: "Workflow", href: "#workflow" },
    { label: "Security", href: "#security" },
    { label: "Documentation", href: resolveDocsUrl("/docs"), isExternal: true },
  ];

  return (
    <>
      {/* Accessible skip link for keyboard users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#a68b5b] focus:text-black focus:font-medium focus:text-sm focus:rounded-sm focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to main content
      </a>

      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          isScrolled
            ? "bg-[#0a0a0a]/90 backdrop-blur-md border-b border-white/[0.08] shadow-lg shadow-black/40 py-3.5"
            : "bg-transparent py-5"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            {/* Logo and Brand */}
            <Link
              to="/"
              className="flex items-center gap-3 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
              aria-label="Pillar Home"
            >
              <img
                src="/logo-dark.png"
                alt="Pillar"
                className="h-7 w-auto object-contain transition-transform duration-300 group-hover:scale-105"
              />
              <div className="flex flex-col">
                <span className="font-semibold tracking-[0.2em] text-sm text-zinc-100 uppercase font-sans">
                  Pillar
                </span>
                <span className="text-[10px] tracking-wider text-[#a68b5b] uppercase font-mono hidden sm:inline-block">
                  Construction OS
                </span>
              </div>
            </Link>

            {/* Desktop Navigation Links */}
            <nav
              className="hidden md:flex items-center gap-8"
              aria-label="Main Navigation"
            >
              {navLinks.map((link) =>
                link.isExternal ? (
                  <a
                    key={link.label}
                    href={link.href}
                    className="text-sm text-zinc-300 hover:text-white transition-colors duration-200 tracking-wide focus:outline-none focus-visible:text-[#a68b5b]"
                  >
                    {link.label}
                  </a>
                ) : (
                  <a
                    key={link.label}
                    href={link.href}
                    className="text-sm text-zinc-300 hover:text-white transition-colors duration-200 tracking-wide focus:outline-none focus-visible:text-[#a68b5b]"
                  >
                    {link.label}
                  </a>
                ),
              )}
            </nav>

            {/* Desktop Action Buttons */}
            <div className="hidden md:flex items-center gap-4">
              <Link
                to="/login"
                className="text-sm text-zinc-300 hover:text-white px-3 py-2 transition-colors duration-200 tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#0a0a0a] bg-[#a68b5b] hover:bg-[#bfa473] active:bg-[#92784b] transition-all duration-200 rounded-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Start Free Trial</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 text-zinc-400 hover:text-white hover:bg-white/[0.05] rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a68b5b]"
              aria-expanded={mobileMenuOpen}
              aria-label={
                mobileMenuOpen
                  ? "Close navigation menu"
                  : "Open navigation menu"
              }
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#0e0e0e] border-b border-white/[0.08] px-4 pt-3 pb-6 animate-in fade-in duration-200">
            <nav
              className="flex flex-col space-y-3"
              aria-label="Mobile Navigation"
            >
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2 text-base text-zinc-300 hover:text-white hover:bg-white/[0.04] rounded transition-colors"
                >
                  {link.label}
                </a>
              ))}
              <div className="pt-4 border-t border-white/[0.08] flex flex-col gap-3">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 text-sm text-zinc-200 hover:text-white border border-white/10 rounded-sm transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#0a0a0a] bg-[#a68b5b] hover:bg-[#bfa473] rounded-sm transition-colors"
                >
                  <span>Start Free Trial</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>
    </>
  );
}
