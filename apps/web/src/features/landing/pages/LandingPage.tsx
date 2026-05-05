import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Play,
  ChevronDown,
  Building2,
  Wallet,
  FileQuestion,
  Wrench,
  Users,
  Camera,
  FileText,
  Database,
  Lock,
  Workflow,
} from "lucide-react";

// --- PARALLAX HOOK ---
function useParallax(speed: number = 0.5) {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      setOffset(window.scrollY * speed);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [speed]);

  return offset;
}

// --- INTERSECTION OBSERVER HOOK ---
function useInView(threshold: number = 0.1) {
  const ref = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry.isIntersecting),
      { threshold },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [threshold]);

  return { ref, isInView };
}

// --- PLATFORM METRICS ---
const metrics = [
  { value: "Multi", label: "Tenant Architecture" },
  { value: "Role", label: "Based Access" },
  { value: "Real-time", label: "Data Sync" },
  { value: "Secure", label: "Cloud Storage" },
];

// --- MAIN LANDING PAGE ---
export function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const heroParallax = useParallax(0.3);
  const textParallax = useParallax(0.15);
  const legacySection = useInView(0.2);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--obsidian)]">
      {/* Navigation */}
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-700 ease-[cubic-bezier(0.25,0.1,0.25,1)] ${
          scrolled
            ? "bg-[#0A0A0A]/90 backdrop-blur-xl border-b border-[#1A1A1A] py-4"
            : "py-6"
        }`}
      >
        <div className="container flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-4 group">
            <div className="w-10 h-10 border border-[var(--steel)] flex items-center justify-center transition-colors duration-500 group-hover:border-[var(--gold)]">
              <span className="text-[var(--ivory)] font-medium text-lg tracking-tighter">
                B
              </span>
            </div>
            <div className="hidden md:block">
              <span className="text-[var(--ivory)] font-medium tracking-tight">
                BuildTrack
              </span>
              <span className="block text-caption mt-0.5">
                Construction Intelligence
              </span>
            </div>
          </Link>

          {/* Nav Links */}
          <div className="hidden lg:flex items-center gap-12">
            {["Features", "Value", "Approach", "Contact"].map((item) => (
              <a
                key={item}
                href={`#${item.toLowerCase()}`}
                className="text-sm text-[var(--concrete)] hover:text-[var(--ivory)] transition-colors duration-500 tracking-wide"
              >
                {item}
              </a>
            ))}
          </div>

          {/* CTA */}
          <div className="flex items-center gap-6">
            <Link
              to="/login"
              className="hidden md:block text-sm text-[var(--concrete)] hover:text-[var(--ivory)] transition-colors duration-500 tracking-wide"
            >
              Sign In
            </Link>
            <Link to="/register" className="btn-gold">
              Start Project
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative min-h-screen flex flex-col justify-end pt-32 pb-24 overflow-hidden">
        {/* Background Image with Parallax */}
        <div
          className="absolute inset-0 animate-fade"
          style={{ transform: `translateY(${heroParallax}px)` }}
        >
          <img
            src="https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1920&q=80"
            alt="Architectural visualization"
            className="w-full h-[120%] object-cover grayscale-[50%] opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--obsidian)] via-[var(--obsidian)]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--obsidian)] via-transparent to-transparent" />
        </div>

        {/* Content */}
        <div className="container relative z-10">
          <div className="grid-12">
            {/* Main headline - spans 8 columns */}
            <div
              className="col-span-12 lg:col-span-8 xl:col-span-7 relative"
              style={{ transform: `translateY(${textParallax}px)` }}
            >
              {/* Subtle glowing aura */}
              <div className="absolute top-1/2 left-1/4 -translate-y-1/2 -translate-x-1/2 w-96 h-96 bg-[var(--gold)]/10 rounded-full blur-[100px] pointer-events-none" />

              {/* Badge */}
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--gold)]/30 bg-[var(--gold)]/5 backdrop-blur-md mb-8 animate-unveil">
                <span className="w-2 h-2 rounded-full bg-[var(--gold)] animate-pulse" />
                <span className="text-xs font-medium text-[var(--gold)] tracking-wide uppercase">
                  Enterprise Ready
                </span>
              </div>

              <h1 className="text-display text-[var(--ivory)] mb-8 animate-unveil delay-200 relative z-10 drop-shadow-2xl">
                Building
                <br />
                Tomorrow's
                <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[var(--gold)] to-[#FAD961]">
                  Legacy
                </span>
              </h1>

              <p className="text-body max-w-lg mb-12 animate-unveil delay-400">
                We orchestrate complex construction projects with precision,
                leveraging AI-driven insights to deliver exceptional outcomes
                for discerning institutional investors.
              </p>

              <div className="flex flex-col sm:flex-row items-start gap-6 animate-unveil delay-600">
                <Link to="/register" className="btn-primary group">
                  <span>Begin Your Project</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-500 group-hover:translate-x-1" />
                </Link>
                <button className="btn-primary group">
                  <Play className="w-4 h-4" />
                  <span>View Showreel</span>
                </button>
              </div>
            </div>

            {/* Scroll indicator */}
            <div className="col-span-12 mt-16 animate-unveil delay-800">
              <div className="flex items-center gap-4">
                <div className="w-px h-16 bg-gradient-to-b from-transparent via-[var(--steel)] to-transparent" />
                <div className="flex flex-col items-center">
                  <ChevronDown className="w-4 h-4 text-[var(--slate-light)] animate-bounce" />
                  <span className="text-caption mt-2">Scroll</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Bar */}
      <section className="py-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--obsidian)] via-[var(--carbon)] to-[var(--obsidian)] pointer-events-none" />
        <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-[var(--titanium)] to-transparent" />
        <div className="absolute bottom-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-[var(--titanium)] to-transparent" />

        <div className="container relative z-10">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-12 md:gap-0">
            {metrics.map((metric, i) => (
              <div
                key={i}
                className={`text-center relative ${i % 2 !== 0 ? "md:translate-y-4" : ""} transition-transform duration-700 hover:-translate-y-2`}
              >
                {i !== 0 && (
                  <div className="hidden md:block absolute top-1/2 -left-px -translate-y-1/2 w-px h-12 bg-gradient-to-b from-transparent via-[var(--titanium)] to-transparent" />
                )}
                <div className="text-4xl md:text-5xl font-medium text-[var(--ivory)] tracking-tight mb-3 drop-shadow-lg">
                  {metric.value}
                </div>
                <div className="text-xs uppercase tracking-widest text-[var(--gold)]/80">
                  {metric.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section
        id="features"
        className="py-32 bg-[var(--obsidian)] border-b border-[var(--titanium)]/30"
      >
        <div className="container">
          <div className="mb-20 text-center max-w-3xl mx-auto">
            <p className="text-subhead mb-4 text-[var(--gold)]">
              Core Capabilities
            </p>
            <h2 className="text-headline text-[var(--ivory)] mb-6 text-4xl md:text-5xl font-medium tracking-tight">
              Comprehensive Construction Management
            </h2>
            <p className="text-body text-[var(--concrete)]/80 leading-relaxed">
              A unified suite of tools designed specifically for the
              complexities of modern construction, ensuring data integrity,
              multi-tenant isolation, and operational excellence.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 md:gap-6 auto-rows-[300px]">
            {[
              {
                title: "Project & Task Management",
                description:
                  "Hierarchical task structures, Gantt charts, and timeline tracking to orchestrate complex construction phases with absolute precision.",
                icon: <Building2 className="w-8 h-8 text-[var(--gold)]" />,
                spanClass: "md:col-span-2 md:row-span-2",
                gradient:
                  "from-[var(--gold)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "Budget & Expense Tracking",
                description:
                  "Real-time visibility into project budgets, expenses, and financial health to prevent cost overruns.",
                icon: <Wallet className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-2 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "RFI Management",
                description:
                  "Streamlined workflows. Track questions, official answers, and statuses.",
                icon: <FileQuestion className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-1 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "Equipment Tracking",
                description:
                  "Monitor utilization, allocation, and maintenance globally.",
                icon: <Wrench className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-1 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "Subcontractor Portals",
                description:
                  "Dedicated access for subcontractors to submit progress, view assigned tasks, and communicate efficiently.",
                icon: <Users className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-2 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "Document Control",
                description:
                  "Centralized repository for blueprints and permits.",
                icon: <Camera className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-1 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
              {
                title: "Change Orders",
                description:
                  "Manage scope changes and financial impacts seamlessly.",
                icon: <FileText className="w-6 h-6 text-[var(--gold)]" />,
                spanClass: "md:col-span-1 md:row-span-1",
                gradient:
                  "from-[var(--titanium)]/10 via-[var(--obsidian)] to-[var(--obsidian)]",
              },
            ].map((feature, i) => (
              <div
                key={i}
                className={`group relative p-8 md:p-10 border border-[var(--titanium)]/30 bg-[#0A0A0A] overflow-hidden transition-all duration-700 hover:border-[var(--gold)]/60 hover:shadow-[0_0_40px_rgba(212,175,55,0.1)] flex flex-col ${feature.spanClass}`}
              >
                {/* Dynamic Background Gradients */}
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${feature.gradient} opacity-50 group-hover:opacity-100 transition-opacity duration-1000`}
                />

                {/* Blueprint grid overlay for architectural feel */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)] opacity-0 group-hover:opacity-100 transition-opacity duration-1000" />

                {/* Glass sweep effect on hover */}
                <div className="absolute top-0 -left-[150%] w-[150%] h-full bg-gradient-to-r from-transparent via-white/5 to-transparent skew-x-[-45deg] group-hover:left-[150%] transition-all duration-[1.5s] ease-in-out pointer-events-none z-20" />

                {/* Top border glow */}
                <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-[var(--gold)]/0 to-transparent group-hover:via-[var(--gold)]/80 transition-all duration-700 z-20" />

                {/* Massive background watermark icon */}
                <div className="absolute -bottom-12 -right-12 text-[var(--titanium)]/10 group-hover:text-[var(--gold)]/10 transition-all duration-1000 pointer-events-none transform group-hover:scale-125 group-hover:-rotate-12 z-0">
                  <div style={{ transform: "scale(8)" }}>{feature.icon}</div>
                </div>

                <div className="relative z-10 flex flex-col h-full">
                  <div
                    className={`w-14 h-14 border border-[var(--titanium)]/50 bg-[#141414] flex items-center justify-center mb-auto group-hover:scale-110 group-hover:border-[var(--gold)]/40 group-hover:bg-[var(--gold)]/10 transition-all duration-500 shadow-2xl ${i === 0 ? "mb-16 w-16 h-16" : "mb-8"}`}
                  >
                    {feature.icon}
                  </div>

                  <div className="mt-auto">
                    <h3
                      className={`font-medium text-[var(--ivory)] tracking-tight mb-3 transition-colors duration-500 group-hover:text-white ${i === 0 ? "text-4xl md:text-5xl leading-tight" : "text-2xl"}`}
                    >
                      {feature.title}
                    </h3>
                    <p
                      className={`text-[var(--concrete)]/70 leading-relaxed transition-colors duration-500 group-hover:text-[var(--concrete)] ${i === 0 ? "text-lg max-w-xl" : "text-sm"}`}
                    >
                      {feature.description}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Value Proposition Section */}
      <section
        id="value"
        className="py-32 bg-[var(--obsidian)] border-b border-[var(--titanium)]/30"
      >
        <div className="container">
          <div className="grid-12 mb-16">
            <div className="col-span-12 lg:col-span-6">
              <p className="text-subhead mb-4 text-[var(--gold)]">
                Why BuildTrack?
              </p>
              <h2 className="text-headline text-[var(--ivory)] text-4xl md:text-5xl font-medium tracking-tight">
                Built for Modern
                <br />
                Construction Firms
              </h2>
            </div>
            <div className="col-span-12 lg:col-span-5 lg:col-start-8 flex items-end">
              <p className="text-body text-[var(--concrete)]/80 leading-relaxed">
                Replace fragmented spreadsheets and disconnected tools with a
                unified platform. BuildTrack helps contractors, developers, and
                project managers maintain control over schedules, budgets, and
                communication.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative mt-24 pb-12">
            {/* Background connecting line */}
            <div className="hidden md:block absolute top-1/2 left-0 w-full h-px bg-gradient-to-r from-transparent via-[var(--titanium)] to-transparent -translate-y-1/2" />

            {[
              {
                title: "Secure Multi-Tenancy",
                desc: "Manage multiple projects and portfolios securely. Our architecture ensures strict data isolation, meaning your sensitive financial and project data remains completely partitioned.",
              },
              {
                title: "Financial Oversight",
                desc: "Track budgets, expenses, and change orders in real-time. Catch discrepancies early and ensure your projects stay profitable from groundbreaking to handover.",
              },
              {
                title: "Streamlined Field Ops",
                desc: "Bridge the gap between the field and the office. Subcontractor portals, daily reports, and centralized document control keep all stakeholders aligned.",
              },
            ].map((val, i) => (
              <div
                key={i}
                className={`relative p-8 border border-[var(--titanium)]/30 bg-[var(--obsidian)]/90 backdrop-blur-xl shadow-2xl transition-all duration-700 hover:-translate-y-4 hover:border-[var(--gold)]/40 hover:shadow-[0_20px_40px_rgba(0,0,0,0.5)] ${
                  i === 1 ? "md:-translate-y-6" : "md:translate-y-6"
                }`}
              >
                {/* Number Watermark */}
                <div className="absolute top-4 right-6 text-6xl font-bold text-[var(--titanium)]/10 select-none pointer-events-none">
                  0{i + 1}
                </div>

                <div className="w-10 h-px bg-[var(--gold)] mb-8" />
                <h3 className="text-2xl font-medium text-[var(--ivory)] mb-4 relative z-10">
                  {val.title}
                </h3>
                <p className="text-body text-[var(--concrete)]/80 leading-relaxed relative z-10">
                  {val.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Approach - Architectural Statement */}
      <section
        id="approach"
        ref={legacySection.ref}
        className="relative py-40 bg-[var(--carbon)] overflow-hidden"
      >
        {/* Architectural Grid Overlay */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--carbon)_0%,transparent_100%)] opacity-50" />
          <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-transparent via-[var(--titanium)]/20 to-transparent" />
          <div className="absolute top-0 left-1/2 w-px h-full bg-gradient-to-b from-transparent via-[var(--titanium)]/20 to-transparent" />
          <div className="absolute top-0 left-3/4 w-px h-full bg-gradient-to-b from-transparent via-[var(--titanium)]/20 to-transparent" />
        </div>

        <div className="container relative">
          {/* Section Header - Dramatic Typography */}
          <div className="mb-32">
            <div className="flex items-end gap-8 mb-8">
              <span className="text-[12rem] md:text-[16rem] font-medium leading-none text-[var(--titanium)]/40 tracking-tighter select-none">
                A
              </span>
              <div className="pb-8">
                <p className="text-subhead mb-4 text-[var(--gold)]">
                  Methodology
                </p>
                <h2 className="text-4xl md:text-6xl font-medium text-[var(--ivory)] tracking-tight leading-none">
                  Our Approach
                </h2>
              </div>
            </div>
            <div className="max-w-xl ml-auto">
              <p className="text-body text-[var(--concrete)]/80 text-right">
                A systematic methodology designed to bring order to complex
                construction workflows.
              </p>
            </div>
          </div>

          {/* Asymmetric Feature Blocks */}
          <div className="space-y-0">
            {[
              {
                number: "01",
                title: "Centralized Data",
                subtitle: "Single Source of Truth",
                description:
                  "Eliminate siloed information. Every RFI, permit, change order, and daily report is stored in one unified system, ensuring all stakeholders are working from the most current data.",
                icon: <Database className="w-8 h-8" />,
              },
              {
                number: "02",
                title: "Role-Based Portals",
                subtitle: "Targeted Access",
                description:
                  "Provide dedicated portals for subcontractors and team members. Ensure everyone has access to the exact tasks and documents they need, without exposing sensitive financial data.",
                icon: <Lock className="w-8 h-8" />,
              },
              {
                number: "03",
                title: "Process Standardization",
                subtitle: "Consistent Execution",
                description:
                  "Standardize how your team handles approvals, budgets, and equipment tracking across all projects. Consistent workflows lead to predictable outcomes and easier onboarding.",
                icon: <Workflow className="w-8 h-8" />,
              },
              {
                number: "04",
                title: "Field-to-Office Sync",
                subtitle: "Bridging the Gap",
                description:
                  "Connect site superintendents with the back office instantly. Daily reports, photos, and equipment logs flow seamlessly, ensuring project managers make decisions based on today's reality, not yesterday's paperwork.",
                icon: <Building2 className="w-8 h-8" />,
              },
              {
                number: "05",
                title: "Proactive Financial Control",
                subtitle: "Protecting Margins",
                description:
                  "Gain absolute visibility into project health before cost overruns occur. By linking change orders and daily expenses directly to the master budget, your team can protect profit margins proactively.",
                icon: <Wallet className="w-8 h-8" />,
              },
            ].map((item, i) => (
              <div
                key={i}
                className={`group relative border-t border-[var(--titanium)]/50 transition-all duration-700 ${
                  legacySection.isInView ? "opacity-100" : "opacity-0"
                }`}
                style={{ transitionDelay: `${i * 0.2}s` }}
              >
                {/* Hover Background */}
                <div className="absolute inset-0 bg-[var(--graphite)] opacity-0 group-hover:opacity-100 transition-opacity duration-700" />

                <div className="relative py-16 grid grid-cols-12 gap-8 items-start">
                  {/* Large Number */}
                  <div className="col-span-12 md:col-span-2">
                    <span className="text-7xl md:text-8xl font-medium text-[var(--titanium)]/60 group-hover:text-[var(--gold)]/40 transition-colors duration-700 tracking-tighter">
                      {item.number}
                    </span>
                  </div>

                  {/* Title Block */}
                  <div className="col-span-12 md:col-span-4">
                    <p className="text-caption text-[var(--gold)] mb-3">
                      {item.subtitle}
                    </p>
                    <h3 className="text-2xl md:text-3xl font-medium text-[var(--ivory)] tracking-tight group-hover:translate-x-2 transition-transform duration-500">
                      {item.title}
                    </h3>
                  </div>

                  {/* Description */}
                  <div className="col-span-12 md:col-span-4">
                    <p className="text-body text-[var(--concrete)]/80 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  {/* Icon */}
                  <div className="col-span-12 md:col-span-2 flex md:justify-end">
                    <div className="w-20 h-20 rounded-full border border-[var(--titanium)]/50 flex items-center justify-center text-[var(--titanium)] group-hover:text-[var(--gold)] group-hover:border-[var(--gold)]/50 transition-all duration-500">
                      {item.icon}
                    </div>
                  </div>
                </div>

                {/* Gold accent line on hover */}
                <div className="absolute top-0 left-0 w-0 h-px bg-[var(--gold)] group-hover:w-32 transition-all duration-700" />
              </div>
            ))}
          </div>

          {/* Bottom Divider */}
          <div className="border-t border-[var(--titanium)]/50" />
        </div>
      </section>

      {/* Integrated CTA & Premium Footer */}
      <footer className="relative bg-[var(--obsidian)] pt-40 pb-8 overflow-hidden border-t border-[var(--titanium)]/20">
        {/* Deep architectural background lines */}
        <div className="absolute inset-0 pointer-events-none opacity-20">
          <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-[var(--titanium)] to-transparent" />
          <div className="absolute top-0 left-1/2 w-px h-full bg-gradient-to-b from-[var(--titanium)] to-transparent" />
          <div className="absolute top-0 left-3/4 w-px h-full bg-gradient-to-b from-[var(--titanium)] to-transparent" />

          {/* Subtle noise grid */}
          <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_at_top_left,black_20%,transparent_70%)]" />
        </div>

        {/* Ambient Glow */}
        <div className="absolute top-0 left-0 w-[800px] h-[800px] bg-[var(--gold)]/5 rounded-full blur-[150px] pointer-events-none -translate-x-1/2 -translate-y-1/2" />

        <div className="container relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 lg:gap-8 mb-32">
            {/* Left Side: Massive CTA */}
            <div className="col-span-1 lg:col-span-6 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full border border-[var(--gold)]/30 bg-[var(--gold)]/5 backdrop-blur-md mb-8">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--gold)] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--gold)]"></span>
                  </span>
                  <span className="text-xs font-medium text-[var(--gold)] tracking-widest uppercase">
                    Accepting New Tenants
                  </span>
                </div>

                <h2 className="text-display text-[var(--ivory)] mb-6 tracking-tighter leading-none">
                  Build
                  <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-[var(--gold)] to-[#FAD961]">
                    Extraordinary.
                  </span>
                </h2>

                <p className="text-lg text-[var(--concrete)]/80 max-w-md leading-relaxed mb-12">
                  Join the intelligence platform trusted by top-tier developers,
                  institutional investors, and global construction firms.
                </p>

                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <Link
                    to="/register"
                    className="btn-gold relative overflow-hidden group w-full sm:w-auto"
                  >
                    <span className="relative z-10 flex items-center justify-center gap-2">
                      Start Your Project
                      <ArrowRight className="w-4 h-4 transition-transform duration-500 group-hover:translate-x-1" />
                    </span>
                    <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-500 ease-[cubic-bezier(0.25,0.1,0.25,1)]" />
                  </Link>
                  <Link
                    to="/login"
                    className="text-sm font-medium text-[var(--concrete)] hover:text-[var(--gold)] transition-colors flex items-center gap-2 group"
                  >
                    <span className="w-0 h-px bg-[var(--gold)] transition-all duration-300 group-hover:w-4" />
                    Sign In to Portal
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Side: Structural Footer Links */}
            <div className="col-span-1 lg:col-span-5 lg:col-start-8">
              <div className="grid grid-cols-2 gap-12 mb-16">
                {/* Platform */}
                <div>
                  <p className="text-xs font-medium text-[var(--ivory)] uppercase tracking-[0.2em] mb-8 flex items-center gap-3">
                    <span className="w-3 h-px bg-[var(--titanium)]" /> Platform
                  </p>
                  <ul className="space-y-5">
                    {[
                      "Features",
                      "Pricing",
                      "Security",
                      "Integrations",
                      "API Docs",
                    ].map((item) => (
                      <li key={item}>
                        <a
                          href={`#${item.toLowerCase()}`}
                          className="text-sm text-[var(--concrete)]/70 hover:text-[var(--ivory)] transition-colors flex items-center gap-3 group/link"
                        >
                          <span className="w-1 h-1 rounded-full bg-[var(--titanium)]/50 group-hover/link:bg-[var(--gold)] transition-colors group-hover/link:scale-150" />
                          <span className="group-hover/link:translate-x-1 transition-transform duration-300">
                            {item}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Company */}
                <div>
                  <p className="text-xs font-medium text-[var(--ivory)] uppercase tracking-[0.2em] mb-8 flex items-center gap-3">
                    <span className="w-3 h-px bg-[var(--titanium)]" /> Company
                  </p>
                  <ul className="space-y-5">
                    {["About Us", "Careers", "Press Kit", "Contact"].map(
                      (item) => (
                        <li key={item}>
                          <a
                            href={`#${item.toLowerCase()}`}
                            className="text-sm text-[var(--concrete)]/70 hover:text-[var(--ivory)] transition-colors flex items-center gap-3 group/link"
                          >
                            <span className="w-1 h-1 rounded-full bg-[var(--titanium)]/50 group-hover/link:bg-[var(--gold)] transition-colors group-hover/link:scale-150" />
                            <span className="group-hover/link:translate-x-1 transition-transform duration-300">
                              {item}
                            </span>
                          </a>
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              </div>

              {/* Newsletter / Contact Block */}
              <div className="p-8 border border-[var(--titanium)]/30 bg-[#111] relative overflow-hidden group">
                <div className="absolute inset-0 bg-gradient-to-br from-[var(--gold)]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-1000" />
                <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                  <div>
                    <p className="text-xs font-medium text-[var(--ivory)] uppercase tracking-[0.2em] mb-2">
                      Direct Inquiry
                    </p>
                    <a
                      href="mailto:hello@buildtrack.com"
                      className="text-lg text-[var(--concrete)] hover:text-[var(--gold)] transition-colors"
                    >
                      hello@divyanshusoni.com
                    </a>
                  </div>
                  <div className="flex gap-2">
                    {["LI", "TW", "IG"].map((social, i) => (
                      <a
                        key={i}
                        href="#"
                        className="w-10 h-10 rounded-full border border-[var(--titanium)]/50 bg-[#0A0A0A] flex items-center justify-center hover:border-[var(--gold)] hover:text-[var(--gold)] text-[var(--concrete)] transition-all duration-300 hover:-translate-y-1"
                      >
                        <span className="text-[10px] tracking-wider font-medium">
                          {social}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Branding & Legal */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 pt-8 border-t border-[var(--titanium)]/20 relative">
            <div className="flex items-center gap-4 group cursor-default">
              <div className="w-8 h-8 border border-[var(--titanium)]/50 bg-[var(--carbon)] flex items-center justify-center transition-all duration-700 group-hover:border-[var(--gold)]">
                <span className="text-[var(--ivory)] font-medium text-sm tracking-tighter">
                  B
                </span>
              </div>
              <span className="text-[11px] text-[var(--concrete)]/40 tracking-[0.2em] uppercase">
                © {new Date().getFullYear()} BuildTrack. All rights reserved.
              </span>
            </div>

            <div className="flex flex-wrap justify-center items-center gap-6">
              {["Privacy Policy", "Terms of Service", "Cookie Settings"].map(
                (legal) => (
                  <a
                    key={legal}
                    href="#"
                    className="text-[10px] text-[var(--concrete)]/50 hover:text-[var(--ivory)] transition-colors uppercase tracking-[0.1em]"
                  >
                    {legal}
                  </a>
                ),
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
