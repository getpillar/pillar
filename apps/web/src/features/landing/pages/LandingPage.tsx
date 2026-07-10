import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Play,
  ChevronDown,
  Wrench,
  Users,
  FileText,
  Database,
  Lock,
  Layers,
  ShieldAlert,
  FileCheck,
  Calendar,
  Menu,
  X,
  CheckCircle,
  AlertTriangle,
  Send,
  HardHat,
  Briefcase,
  Wallet,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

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

// --- CORE SYSTEM CAPABILITIES DATA ---
const capabilitiesInfo = {
  fieldOps: {
    title: "Field Operations",
    description: "Connect office managers with on-site supers in real-time.",
    items: [
      "Daily Reports",
      "Site Logistics",
      "Utility Locates",
      "Waste Management",
      "FIP Checklists",
      "Inspections",
      "Punch Lists",
    ],
  },
  finance: {
    title: "Budget & Finance",
    description: "Total cost visibility from breaking ground to handoff.",
    items: [
      "Budget Analytics",
      "Expense Tracking",
      "Change Orders",
      "Purchase Orders",
      "Retainage",
      "Check Runs",
      "Per Diem",
    ],
  },
  scheduling: {
    title: "Scheduling & Labor",
    description: "Manage labor capacity and track scheduling timelines.",
    items: [
      "Timelines & Gantt",
      "Capacity Planner",
      "Workers Directory",
      "Timecards Tracker",
      "Resource Calendar",
    ],
  },
  safety: {
    title: "Compliance & Safety",
    description: "Maintain rigid standards with OSHA-ready auditing.",
    items: [
      "Safety Incidents",
      "Safety Intelligence",
      "Toolbox Talks",
      "Insurance Certificates",
      "Worker Certs",
    ],
  },
  assetsDocs: {
    title: "Assets & Documents",
    description: "Centralized file versioning and heavy equipment monitoring.",
    items: [
      "BIM 3D Model Viewer",
      "Blueprint Viewer",
      "Revision Overlay",
      "Equipment Tracking",
      "Tool Crib",
    ],
  },
};

// --- HERO INTERACTIVE PROJECT DATA ---
const projectProfiles = {
  tower: {
    title: "Metropolitan Tower",
    budget: "$14,890,200",
    spent: "$48,200 spent today",
    safetyStatus: "Compliant (OSHA)",
    clashRate: "99.2% Resolved",
    assets: "12 active cranes/hoists",
    logs: [
      {
        msg: "BIM: Clash resolved at Level 14 structural steel connection.",
        type: "bim",
      },
      {
        msg: "Safety: Toolbox talk completed: Fall Protection (14 attendees).",
        type: "safety",
      },
      {
        msg: "Timecard: Crew A logged 8.5 hours concrete formwork.",
        type: "labor",
      },
    ],
    chartData: [
      { name: "Month 1", spent: 450000 },
      { name: "Month 2", spent: 780000 },
      { name: "Month 3", spent: 1050000 },
      { name: "Month 4", spent: 1210000 },
      { name: "Month 5", spent: 1390000 },
      { name: "Month 6", spent: 1450000 },
    ],
  },
  logistics: {
    title: "Horizon Logistics",
    budget: "$8,240,500",
    spent: "$22,100 spent today",
    safetyStatus: "98.5% (Excavation warn)",
    clashRate: "100.0% Resolved",
    assets: "6 dumpsters / loader sync",
    logs: [
      {
        msg: "Daily Log: Foundation load concrete pour slab completed.",
        type: "report",
      },
      {
        msg: "Equipment: Telemetry check-in for Loader #04 (Fuel: 42 gal).",
        type: "equip",
      },
      {
        msg: "Compliance: General liability certificate verified for Masonry Sub.",
        type: "cert",
      },
    ],
    chartData: [
      { name: "Month 1", spent: 220000 },
      { name: "Month 2", spent: 390000 },
      { name: "Month 3", spent: 580000 },
      { name: "Month 4", spent: 650000 },
      { name: "Month 5", spent: 710000 },
      { name: "Month 6", spent: 780000 },
    ],
  },
  station: {
    title: "Pinnacle Station",
    budget: "$22,450,000",
    spent: "$112,800 spent today",
    safetyStatus: "Compliant (OSHA)",
    clashRate: "97.8% (2 clashes flag)",
    assets: "18 utility machinery logs",
    logs: [
      {
        msg: "Utility: Permit #8849 approved. Utility locates completed.",
        type: "permit",
      },
      {
        msg: "Material: Smart Crib check-out: Hilti Rotary Hammer (Crew A).",
        type: "equip",
      },
      {
        msg: "Progress: Subcontractor portal registered excavation milestone.",
        type: "sub",
      },
    ],
    chartData: [
      { name: "Month 1", spent: 850000 },
      { name: "Month 2", spent: 1650000 },
      { name: "Month 3", spent: 2400000 },
      { name: "Month 4", spent: 2950000 },
      { name: "Month 5", spent: 3500000 },
      { name: "Month 6", spent: 4100000 },
    ],
  },
};

interface VendorItem {
  name: string;
  risk: string;
  liability: string;
  comp: string;
  noticeSent: boolean | "sending" | "done";
}

export function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "bim" | "checklist" | "gantt" | "vendors"
  >("bim");
  const [selectedRole, setSelectedRole] = useState<
    "gc" | "sub" | "owner" | "inspector"
  >("gc");
  const [activeHeroProject, setActiveHeroProject] = useState<
    "tower" | "logistics" | "station"
  >("tower");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navFeaturesDropdown, setNavFeaturesDropdown] = useState(false);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileMenuOpen]);

  // States for interactive widgets
  const [bimLayers, setBimLayers] = useState({
    steel: true,
    hvac: true,
    plumbing: false,
    concrete: true,
  });
  const [checklistItems, setChecklistItems] = useState([
    { id: "c1", label: "OSHA Fall Protection check completed", checked: true },
    {
      id: "c2",
      label: "Excavation shoring certified by engineer",
      checked: true,
    },
    {
      id: "c3",
      label: "Personal Protective Equipment (PPE) inspection",
      checked: false,
    },
    {
      id: "c4",
      label: "Hazardous materials stored and labeled",
      checked: false,
    },
  ]);
  const [ganttTasks, setGanttTasks] = useState([
    {
      id: "t1",
      label: "Excavation & Shoring",
      progress: 100,
      status: "complete",
      start: "June 01",
      end: "June 12",
    },
    {
      id: "t2",
      label: "Foundation Concrete",
      progress: 75,
      status: "in_progress",
      start: "June 10",
      end: "June 25",
    },
    {
      id: "t3",
      label: "Framing & Structure",
      progress: 20,
      status: "in_progress",
      start: "June 20",
      end: "July 15",
    },
    {
      id: "t4",
      label: "Utility Rough-Ins",
      progress: 0,
      status: "scheduled",
      start: "July 10",
      end: "July 30",
    },
  ]);
  const [vendorsList, setVendorsList] = useState<VendorItem[]>([
    {
      name: "Apex Concrete",
      risk: "Low",
      liability: "Verified",
      comp: "Verified",
      noticeSent: false,
    },
    {
      name: "Titan HVAC",
      risk: "Medium",
      liability: "Expired",
      comp: "Verified",
      noticeSent: false,
    },
    {
      name: "Horizon Electrical",
      risk: "High",
      liability: "Verified",
      comp: "Expired",
      noticeSent: false,
    },
    {
      name: "Cascade Plumbing",
      risk: "Low",
      liability: "Verified",
      comp: "Verified",
      noticeSent: false,
    },
  ]);

  const [vendorFilter, setVendorFilter] = useState<"all" | "expired" | "high">(
    "all",
  );
  const [subscribedEmail, setSubscribedEmail] = useState("");
  const [subscriptionSuccess, setSubscriptionSuccess] = useState(false);

  // Parallax elements
  const heroParallax = useParallax(0.25);
  const textParallax = useParallax(0.12);
  const legacySection = useInView(0.15);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // 3D HUD Cockpit Tilt States
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const cockpitRef = useRef<HTMLDivElement>(null);

  const handleCockpitMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cockpitRef.current) return;
    const rect = cockpitRef.current.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    const x = e.clientX - rect.left - width / 2;
    const y = e.clientY - rect.top - height / 2;
    const maxTilt = 8; // Maximum tilt rotation degrees
    const tiltX = -(y / (height / 2)) * maxTilt;
    const tiltY = (x / (width / 2)) * maxTilt;
    setTilt({ x: tiltX, y: tiltY });
  };

  const handleCockpitMouseLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  const [lifecycleStep, setLifecycleStep] = useState(0);

  // Interactive Checklist handlers
  const toggleChecklistItem = (id: string) => {
    setChecklistItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item,
      ),
    );
  };
  const checklistScore = Math.round(
    (checklistItems.filter((item) => item.checked).length /
      checklistItems.length) *
      100,
  );

  // Interactive Gantt handlers
  const updateGanttProgress = (id: string, value: number) => {
    setGanttTasks((prev) =>
      prev.map((task) => {
        if (task.id === id) {
          const status =
            value === 100
              ? "complete"
              : value > 0
                ? "in_progress"
                : "scheduled";
          return { ...task, progress: value, status };
        }
        return task;
      }),
    );
  };

  // Interactive Vendor handlers
  const sendNotice = (index: number) => {
    setVendorsList((prev) =>
      prev.map((v, i) => (i === index ? { ...v, noticeSent: "sending" } : v)),
    );
    setTimeout(() => {
      setVendorsList((prev) =>
        prev.map((v, i) => (i === index ? { ...v, noticeSent: "done" } : v)),
      );
    }, 1800);
  };

  const filteredVendors = vendorsList.filter((v) => {
    if (vendorFilter === "expired")
      return v.liability === "Expired" || v.comp === "Expired";
    if (vendorFilter === "high") return v.risk === "High";
    return true;
  });

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscribedEmail.includes("@")) return;
    setSubscriptionSuccess(true);
    setTimeout(() => {
      setSubscriptionSuccess(false);
      setSubscribedEmail("");
    }, 4000);
  };

  // eslint-disable-next-line security/detect-object-injection
  const curHeroProject = projectProfiles[activeHeroProject];

  return (
    <div className="min-h-screen bg-[var(--obsidian)] text-white selection:bg-[var(--gold)] selection:text-[var(--obsidian)] font-sans antialiased overflow-x-hidden">
      {/* ---------------- NAVIGATION HEADER ---------------- */}
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 border-b ${
          scrolled || mobileMenuOpen
            ? "bg-[#090909]/95 backdrop-blur-xl border-[#1c1c1c] py-5 shadow-2xl"
            : "bg-transparent border-transparent py-8"
        }`}
      >
        <div className="container max-w-7xl mx-auto px-8 flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-4 group">
            <img
              src="/logo-dark.png"
              alt="Pillar Logo"
              className="h-11 w-auto"
            />
            <div>
              <span className="text-[var(--ivory)] text-lg font-semibold tracking-wide group-hover:text-white transition-colors">
                PILLAR
              </span>
              <span className="block text-[10px] text-[var(--slate-light)] tracking-widest uppercase mt-0.5">
                Construction Intelligence
              </span>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <div className="hidden lg:flex items-center gap-12">
            {/* Capabilities Mega Dropdown */}
            <div
              className="relative"
              onMouseEnter={() => setNavFeaturesDropdown(true)}
              onMouseLeave={() => setNavFeaturesDropdown(false)}
            >
              <button
                className={`flex items-center gap-2 text-base font-medium tracking-wide transition-colors ${
                  navFeaturesDropdown
                    ? "text-[var(--gold)]"
                    : "text-[var(--concrete)] hover:text-white"
                }`}
              >
                Capabilities
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-300 ${navFeaturesDropdown ? "rotate-180" : ""}`}
                />
              </button>

              {/* Flyout Mega Menu */}
              <div
                className={`absolute top-full -left-48 mt-4 w-[840px] bg-[#0c0c0c] border border-[#222] p-8 shadow-2xl rounded-none transition-all duration-300 origin-top ${
                  navFeaturesDropdown
                    ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
                    : "opacity-0 scale-95 -translate-y-2 pointer-events-none"
                }`}
              >
                {/* Visual grid line accents */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.015)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.015)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

                <div className="relative z-10 grid grid-cols-4 gap-8">
                  {Object.entries(capabilitiesInfo)
                    .slice(0, 4)
                    .map(([key, cap]) => (
                      <div
                        key={key}
                        className="border-r border-[#1a1a1a] pr-4 last:border-0"
                      >
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--gold)] mb-4">
                          {cap.title}
                        </h4>
                        <p className="text-[11px] text-[var(--slate-light)] mb-5 leading-relaxed">
                          {cap.description}
                        </p>
                        <ul className="space-y-3">
                          {cap.items.slice(0, 5).map((item) => (
                            <li key={item}>
                              <Link
                                to="/login"
                                className="text-xs text-[var(--concrete)]/70 hover:text-white hover:translate-x-1.5 transition-all flex items-center gap-1.5"
                              >
                                <span className="w-1 h-1 bg-white/20 rounded-full" />
                                {item}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>

                <div className="relative z-10 border-t border-[#1a1a1a] mt-6 pt-5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-2.5 w-2.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                    </span>
                    <span className="text-xs font-medium text-emerald-400 tracking-wider uppercase">
                      Pillar Cloud: 100% Operational
                    </span>
                  </div>
                  <Link
                    to="/docs"
                    className="text-xs text-[var(--gold)] hover:text-white transition-colors flex items-center gap-2"
                  >
                    Read Technical Docs
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>

            <Link
              to="/docs"
              className="text-base font-medium text-[var(--concrete)] hover:text-white transition-colors"
            >
              Documentation
            </Link>
            <a
              href="#value"
              className="text-base font-medium text-[var(--concrete)] hover:text-white transition-colors"
            >
              Platform Value
            </a>
            <a
              href="#approach"
              className="text-base font-medium text-[var(--concrete)] hover:text-white transition-colors"
            >
              Methodology
            </a>
          </div>

          {/* CTA & Actions */}
          <div className="hidden sm:flex items-center gap-8">
            <Link
              to="/login"
              className="text-base font-medium text-[var(--concrete)] hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-8 py-3.5 bg-transparent border border-[var(--gold)] text-[var(--gold)] hover:bg-[var(--gold)] hover:text-black font-bold uppercase tracking-wider transition-all duration-300 text-xs"
            >
              Start Free Trial
            </Link>
          </div>

          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 flex items-center gap-2 text-[var(--concrete)] hover:text-white transition-colors"
          >
            {/* <span className="text-xs font-mono font-bold tracking-widest uppercase mt-0.5">
              {mobileMenuOpen ? "Close" : "Menu"}
            </span> */}
            {mobileMenuOpen ? (
              <X className="w-9 h-9" />
            ) : (
              <Menu className="w-9 h-9" />
            )}
          </button>
        </div>

        {/* Mobile Dropdown Panel */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-x-0 top-[77px] h-[calc(100dvh-77px)] bg-[#090909]/95 backdrop-blur-2xl border-t border-[#1c1c1c] z-50 p-6 flex flex-col justify-between overflow-y-auto pb-12 animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-6 pl-2">
                Navigation
              </span>
              <div className="flex flex-col space-y-1">
                <a
                  href="#control-center"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between p-4 rounded-lg hover:bg-white/5 active:bg-white/10 transition-colors text-[var(--concrete)] hover:text-white"
                >
                  <span className="text-lg font-medium tracking-wide">
                    Workbench
                  </span>
                  <ArrowRight className="w-5 h-5 opacity-50" />
                </a>
                <a
                  href="#value"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between p-4 rounded-lg hover:bg-white/5 active:bg-white/10 transition-colors text-[var(--concrete)] hover:text-white"
                >
                  <span className="text-lg font-medium tracking-wide">
                    Platform Value
                  </span>
                  <ArrowRight className="w-5 h-5 opacity-50" />
                </a>
                <a
                  href="#approach"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between p-4 rounded-lg hover:bg-white/5 active:bg-white/10 transition-colors text-[var(--concrete)] hover:text-white"
                >
                  <span className="text-lg font-medium tracking-wide">
                    Methodology
                  </span>
                  <ArrowRight className="w-5 h-5 opacity-50" />
                </a>
                <Link
                  to="/docs"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between p-4 rounded-lg hover:bg-white/5 active:bg-white/10 transition-colors text-[var(--concrete)] hover:text-white"
                >
                  <span className="text-lg font-medium tracking-wide">
                    Documentation
                  </span>
                  <ArrowRight className="w-5 h-5 opacity-50" />
                </Link>
              </div>

              {/* Additional Capabilities Map */}
              <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mt-10 mb-6 pl-2">
                Capabilities
              </span>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    name: "Field Ops",
                    icon: (
                      <HardHat className="w-4 h-4 mb-2 text-[var(--gold)]" />
                    ),
                  },
                  {
                    name: "Financials",
                    icon: <Wallet className="w-4 h-4 mb-2 text-emerald-400" />,
                  },
                  {
                    name: "Project Mgmt",
                    icon: <Briefcase className="w-4 h-4 mb-2 text-sky-400" />,
                  },
                  {
                    name: "Compliance",
                    icon: (
                      <ShieldAlert className="w-4 h-4 mb-2 text-rose-400" />
                    ),
                  },
                ].map((module) => (
                  <Link
                    key={module.name}
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex flex-col items-start p-4 bg-[#111] border border-[#222] rounded-xl hover:border-[#333] transition-colors"
                  >
                    {module.icon}
                    <span className="text-sm font-medium text-white">
                      {module.name}
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 mt-10">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-4 bg-[#111] text-white border border-[#222] text-sm font-bold tracking-wide hover:bg-[#1a1a1a] transition-all rounded-xl"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-4 bg-[var(--gold)] text-black text-sm font-bold tracking-wide hover:bg-[#cba86a] transition-all rounded-xl"
              >
                Start Free Trial
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* ---------------- REDESIGNED HIGH-IMPACT HERO SECTION ---------------- */}
      <section className="relative min-h-screen lg:min-h-[110vh] flex flex-col justify-start pt-28 pb-20 lg:pt-40 lg:pb-32 overflow-hidden bg-[#070707]">
        {/* 
            HIGH-FIDELITY VECTOR BLUEPRINT BACKDROP:
            Renders a complex drawing schematic of columns, gridlines, coordinate notes, and dimensions.
          */}
        <div
          className="absolute inset-0 z-0 pointer-events-none opacity-[0.22] select-none transition-transform duration-300"
          style={{ transform: `translateY(${heroParallax}px)` }}
        >
          {/* Subtle architectural plan layout */}
          <svg
            className="w-full h-full text-zinc-800"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern
                id="grid-pattern"
                width="64"
                height="64"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 64 0 L 0 0 0 64"
                  fill="none"
                  stroke="rgba(255,255,255,0.02)"
                  strokeWidth="1"
                />
                <circle cx="0" cy="0" r="1.2" fill="rgba(166, 139, 91, 0.15)" />
              </pattern>
            </defs>

            {/* Grid overlay */}
            <rect width="100%" height="100%" fill="url(#grid-pattern)" />

            {/* CAD drawing lines */}
            <g stroke="rgba(166, 139, 91, 0.06)" strokeWidth="1" fill="none">
              {/* Vertical layout lines */}
              <line x1="10%" y1="0" x2="10%" y2="100%" strokeDasharray="4 8" />
              <line x1="30%" y1="0" x2="30%" y2="100%" />
              <line x1="50%" y1="0" x2="50%" y2="100%" strokeWidth="1.5" />
              <line x1="70%" y1="0" x2="70%" y2="100%" />
              <line x1="90%" y1="0" x2="90%" y2="100%" strokeDasharray="4 8" />

              {/* Horizontal layout lines */}
              <line x1="0" y1="20%" x2="100%" y2="20%" />
              <line x1="0" y1="50%" x2="100%" y2="50%" strokeWidth="1.5" />
              <line x1="0" y1="80%" x2="100%" y2="80%" />

              {/* Dimension markers */}
              <circle cx="30%" cy="20%" r="24" />
              <circle cx="70%" cy="80%" r="36" />
              <rect
                x="48%"
                y="15%"
                width="4%"
                height="10%"
                strokeDasharray="2 2"
              />
              <rect
                x="48%"
                y="75%"
                width="4%"
                height="10%"
                strokeDasharray="2 2"
              />
            </g>

            {/* Coordinate Label Annotations */}
            <g
              fill="rgba(166, 139, 91, 0.2)"
              fontSize="9"
              fontFamily="monospace"
              letterSpacing="1"
            >
              <text x="11%" y="5%">
                GRID LINE A-1
              </text>
              <text x="31%" y="5%">
                GRID LINE B-2
              </text>
              <text x="51%" y="5%">
                GRID LINE C-3
              </text>
              <text x="71%" y="5%">
                GRID LINE D-4
              </text>

              <text x="1%" y="21.5%">
                SECTOR PLAN 01
              </text>
              <text x="1%" y="51.5%">
                SECTOR PLAN 02
              </text>
              <text x="1%" y="81.5%">
                SECTOR PLAN 03
              </text>
            </g>
          </svg>
        </div>

        {/* Ambient color light sweeps */}
        <div className="absolute top-[20%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(1200px,200vw)] h-[500px] bg-[var(--gold)]/5 rounded-full blur-[200px] pointer-events-none" />

        <div
          className="container max-w-7xl mx-auto px-4 sm:px-8 relative z-10 animate-fade lg:translate-y-0"
          style={
            typeof window !== "undefined" && window.innerWidth >= 1024
              ? { transform: `translateY(${textParallax}px)` }
              : undefined
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 lg:gap-8 items-center text-left">
            {/* LEFT COLUMN: Deep architectural copy, CTAs, and industrial metrics */}
            <div className="lg:col-span-5 flex flex-col items-start space-y-8">
              {/* High-Impact Typography Heading */}
              <h1 className="text-4xl sm:text-5xl xl:text-6xl font-light tracking-tight text-white leading-tight">
                The Jobsite
                <br />
                <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-[var(--gold)] via-[#ffdf9e] to-[var(--gold)]">
                  Control Plane.
                </span>
              </h1>

              {/* Premium sub-pitch */}
              <p className="text-base sm:text-lg text-[var(--concrete)]/75 leading-relaxed max-w-lg">
                Pillar synchronizes 3D BIM models, active labor timecards,
                compliance certificates, and budget escrows. A single isolated
                multi-tenant environment designed for absolute certainty from
                breaking ground to handoff.
              </p>

              {/* Call to action buttons */}
              <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
                <Link
                  to="/register"
                  className="px-8 py-4 bg-[var(--gold)] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 hover:bg-[#cba86a] transition-all duration-300 hover:shadow-[0_0_20px_rgba(166,139,91,0.35)]"
                >
                  Access Platform
                  <ArrowRight className="w-4.5 h-4.5" />
                </Link>
                <a
                  href="#control-center"
                  className="px-8 py-4 bg-[#111] hover:bg-[#1a1a1a] text-white border border-[#222] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all duration-300"
                >
                  <Play className="w-3.5 h-3.5 text-[var(--gold)]" />
                  Interactive Workbench
                </a>
              </div>

              {/* Core Hardwood telemetry metrics */}
              <div className="grid grid-cols-3 gap-2 sm:gap-4 border-t border-[#1c1c1c] pt-8 w-full">
                <div>
                  <span className="block text-[8px] text-[#555] font-bold tracking-widest uppercase mb-1">
                    CLASH sync
                  </span>
                  <span className="text-sm font-semibold font-mono text-[var(--gold)]">
                    99.2% OK
                  </span>
                </div>
                <div>
                  <span className="block text-[8px] text-[#555] font-bold tracking-widest uppercase mb-1">
                    TENANT ISOLATION
                  </span>
                  <span className="text-sm font-semibold font-mono text-emerald-400">
                    100% SECURE
                  </span>
                </div>
                <div>
                  <span className="block text-[8px] text-[#555] font-bold tracking-widest uppercase mb-1">
                    ESCROW CAPACITY
                  </span>
                  <span className="text-sm font-semibold font-mono text-white">
                    $14.8M Max
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Holographic 3D Interactive Cockpit — DESKTOP ONLY */}
            <div className="hidden lg:flex lg:col-span-7 items-center justify-center relative select-none">
              {/* Dynamic project-color glow background */}
              <div
                className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[350px] rounded-full blur-[140px] opacity-65 pointer-events-none transition-all duration-700 ${
                  activeHeroProject === "tower"
                    ? "bg-[var(--gold)]/10 shadow-[0_0_150px_rgba(166,139,91,0.2)]"
                    : activeHeroProject === "logistics"
                      ? "bg-sky-500/10 shadow-[0_0_150px_rgba(56,189,248,0.2)]"
                      : "bg-emerald-500/10 shadow-[0_0_150px_rgba(16,185,129,0.2)]"
                }`}
              />

              {/* Perspective viewport wrapper */}
              <div
                className="w-full max-w-[500px] h-[480px] flex items-center justify-center mr-8"
                style={{ perspective: "1500px" }}
              >
                {/* Mouse-tilted 3D Dashboard container */}
                <div
                  ref={cockpitRef}
                  onMouseMove={handleCockpitMouseMove}
                  onMouseLeave={handleCockpitMouseLeave}
                  className="w-full h-full relative transition-transform duration-200 ease-out"
                  style={{
                    transformStyle: "preserve-3d",
                    transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
                  }}
                >
                  {/* ==========================================
                      1. BASE LAYER: 3D BIM Wireframe Canvas (translate-z-0)
                      ========================================== */}
                  <div
                    className="absolute inset-0 bg-[#0c0c0c]/85 border border-[#222] p-4 sm:p-6 shadow-2xl flex flex-col justify-between overflow-hidden"
                    style={{
                      transform: "translateZ(0px)",
                      transformStyle: "preserve-3d",
                    }}
                  >
                    <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.003)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.003)_1px,transparent_1px)] bg-[size:16px_16px] pointer-events-none" />

                    {/* Header */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-[#1f1f1f] pb-3 mb-4 gap-3 sm:gap-0">
                      <div className="flex bg-[#070707] p-0.5 border border-[#242424] text-[8px] font-bold w-full sm:w-auto overflow-x-auto">
                        {(["tower", "logistics", "station"] as const).map(
                          (proj) => (
                            <button
                              key={proj}
                              onClick={() => setActiveHeroProject(proj)}
                              className={`flex-1 sm:flex-none px-2 py-1.5 uppercase transition-all whitespace-nowrap ${
                                activeHeroProject === proj
                                  ? "bg-[var(--gold)] text-black"
                                  : "text-zinc-500 hover:text-white"
                              }`}
                            >
                              {proj === "tower"
                                ? "Tower"
                                : proj === "logistics"
                                  ? "Logistics"
                                  : "Station"}
                            </button>
                          ),
                        )}
                      </div>

                      {/* Layer checkmarks */}
                      <div className="hidden sm:flex gap-2.5 font-mono text-[8px] text-zinc-500">
                        {["steel", "hvac", "concrete"].map((layer) => (
                          <label
                            key={layer}
                            className="flex items-center gap-1 cursor-pointer select-none hover:text-white transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={
                                bimLayers[layer as keyof typeof bimLayers]
                              }
                              onChange={() =>
                                setBimLayers((prev) => ({
                                  ...prev,
                                  [layer]: !prev[layer as keyof typeof prev],
                                }))
                              }
                              className="accent-[var(--gold)] w-2.5 h-2.5"
                            />
                            <span className="uppercase">{layer}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Adaptive Render Canvas */}
                    <div className="flex-1 bg-[#070707] border border-[#1b1b1b] relative p-4 flex items-center justify-center min-h-[160px] sm:min-h-[220px]">
                      {activeHeroProject === "tower" && (
                        <svg
                          className="w-full max-w-[240px] h-[150px] sm:h-[200px]"
                          viewBox="0 0 100 100"
                        >
                          <g fill="none" strokeWidth="0.5">
                            {bimLayers.concrete && (
                              <g stroke="rgba(255,255,255,0.12)">
                                <line
                                  x1="20"
                                  y1="90"
                                  x2="80"
                                  y2="90"
                                  strokeWidth="1.2"
                                />
                                <line x1="22" y1="75" x2="78" y2="75" />
                                <line x1="24" y1="60" x2="76" y2="60" />
                                <line x1="26" y1="45" x2="74" y2="45" />
                                <line x1="28" y1="30" x2="72" y2="30" />
                                <line x1="30" y1="15" x2="70" y2="15" />
                              </g>
                            )}
                            {bimLayers.steel && (
                              <g stroke="#a68b5b" strokeWidth="0.8">
                                <line x1="30" y1="15" x2="30" y2="90" />
                                <line x1="42" y1="15" x2="42" y2="90" />
                                <line x1="58" y1="15" x2="58" y2="90" />
                                <line x1="70" y1="15" x2="70" y2="90" />
                                <line x1="30" y1="90" x2="42" y2="75" />
                                <line x1="42" y1="90" x2="30" y2="75" />
                                <line x1="58" y1="90" x2="70" y2="75" />
                                <line x1="70" y1="90" x2="58" y2="75" />
                                <line x1="42" y1="75" x2="58" y2="60" />
                                <line x1="58" y1="75" x2="42" y2="60" />
                                <line x1="30" y1="60" x2="42" y2="45" />
                                <line x1="42" y1="60" x2="30" y2="45" />
                                <line x1="58" y1="60" x2="70" y2="45" />
                                <line x1="70" y1="60" x2="58" y2="45" />
                              </g>
                            )}
                            {bimLayers.hvac && (
                              <g stroke="#2b6cb0" strokeWidth="1" opacity="0.5">
                                <line x1="50" y1="15" x2="50" y2="90" />
                                <line x1="50" y1="30" x2="64" y2="30" />
                                <line x1="50" y1="60" x2="36" y2="60" />
                                <circle
                                  cx="64"
                                  cy="30"
                                  r="1.2"
                                  fill="#2b6cb0"
                                />
                                <circle
                                  cx="36"
                                  cy="60"
                                  r="1.2"
                                  fill="#2b6cb0"
                                />
                              </g>
                            )}
                          </g>
                        </svg>
                      )}

                      {activeHeroProject === "logistics" && (
                        <svg
                          className="w-full max-w-[240px] h-[150px] sm:h-[200px]"
                          viewBox="0 0 100 100"
                        >
                          <g fill="none" strokeWidth="0.5">
                            {bimLayers.concrete && (
                              <g stroke="rgba(255,255,255,0.12)">
                                <rect
                                  x="10"
                                  y="25"
                                  width="80"
                                  height="55"
                                  strokeWidth="1"
                                />
                                <line
                                  x1="10"
                                  y1="40"
                                  x2="90"
                                  y2="40"
                                  strokeDasharray="2 2"
                                />
                                <line
                                  x1="10"
                                  y1="65"
                                  x2="90"
                                  y2="65"
                                  strokeDasharray="2 2"
                                />
                              </g>
                            )}
                            {bimLayers.steel && (
                              <g stroke="#a68b5b" strokeWidth="0.8">
                                <circle
                                  cx="20"
                                  cy="32"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="40"
                                  cy="32"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="60"
                                  cy="32"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="80"
                                  cy="32"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="20"
                                  cy="52"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="40"
                                  cy="52"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="60"
                                  cy="52"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="80"
                                  cy="52"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="20"
                                  cy="72"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="40"
                                  cy="72"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="60"
                                  cy="72"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="80"
                                  cy="72"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <line x1="20" y1="32" x2="80" y2="32" />
                                <line x1="20" y1="52" x2="80" y2="52" />
                                <line x1="20" y1="72" x2="80" y2="72" />
                                <line x1="20" y1="32" x2="20" y2="72" />
                                <line x1="40" y1="32" x2="40" y2="72" />
                                <line x1="60" y1="32" x2="60" y2="72" />
                                <line x1="80" y1="32" x2="80" y2="72" />
                              </g>
                            )}
                            {bimLayers.hvac && (
                              <g stroke="#2b6cb0" strokeWidth="1" opacity="0.5">
                                <rect
                                  x="25"
                                  y="38"
                                  width="50"
                                  height="28"
                                  fill="none"
                                />
                                <line x1="25" y1="52" x2="75" y2="52" />
                              </g>
                            )}
                          </g>
                        </svg>
                      )}

                      {activeHeroProject === "station" && (
                        <svg
                          className="w-full max-w-[240px] h-[150px] sm:h-[200px]"
                          viewBox="0 0 100 100"
                        >
                          <g fill="none" strokeWidth="0.5">
                            {bimLayers.concrete && (
                              <g stroke="rgba(255,255,255,0.12)">
                                <path
                                  d="M 10 90 A 40 40 0 0 1 90 90"
                                  strokeWidth="1"
                                />
                                <path d="M 15 90 A 35 35 0 0 1 85 90" />
                                <line
                                  x1="10"
                                  y1="90"
                                  x2="90"
                                  y2="90"
                                  strokeWidth="1.5"
                                />
                              </g>
                            )}
                            {bimLayers.steel && (
                              <g stroke="#a68b5b" strokeWidth="0.8">
                                <line x1="50" y1="90" x2="50" y2="50" />
                                <line x1="50" y1="90" x2="22" y2="62" />
                                <line x1="50" y1="90" x2="78" y2="62" />
                                <line x1="50" y1="90" x2="13" y2="77" />
                                <line x1="50" y1="90" x2="87" y2="77" />
                                <circle
                                  cx="50"
                                  cy="50"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="22"
                                  cy="62"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                                <circle
                                  cx="78"
                                  cy="62"
                                  r="1.2"
                                  fill="#a68b5b"
                                />
                              </g>
                            )}
                            {bimLayers.hvac && (
                              <g stroke="#2b6cb0" strokeWidth="1" opacity="0.5">
                                <path
                                  d="M 25 90 A 25 25 0 0 1 75 90"
                                  fill="none"
                                />
                              </g>
                            )}
                          </g>
                        </svg>
                      )}

                      <div className="absolute bottom-2 right-2 font-mono text-[7px] text-[#444] uppercase tracking-wider">
                        BIM Canvas Engine: ACTIVE
                      </div>
                    </div>

                    {/* Footer confirmation */}
                    <div className="flex items-center justify-between text-[8px] font-mono text-zinc-500 mt-3 pt-3 border-t border-[#1a1a1a]">
                      <span>{curHeroProject.title.toUpperCase()}</span>
                      <span className="text-[var(--gold)] font-bold">
                        GRID SYNCED
                      </span>
                    </div>
                  </div>

                  {/* ==========================================
                      2. FLOATING OVERLAY A: Cumulative Cost Chart (translate-z-16)
                      ========================================== */}
                  <div
                    className="lg:absolute hidden lg:flex lg:-bottom-6 lg:-left-12 lg:w-72 bg-[#0c0c0c]/90 backdrop-blur-xl border border-[#2d2d2d] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.8)] p-4 font-mono text-[9px] flex-col justify-between"
                    style={{
                      transform: "translateZ(30px)",
                      transformStyle: "preserve-3d",
                    }}
                  >
                    <div className="flex justify-between items-center text-[8px] text-[#555] uppercase mb-2">
                      <span>FINANCIAL BURN</span>
                      <span className="text-[var(--gold)] font-bold">
                        {curHeroProject.budget} CAP
                      </span>
                    </div>

                    <div className="h-24 bg-[#070707] border border-[#1b1b1b] p-0.5">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={curHeroProject.chartData}>
                          <defs>
                            <linearGradient
                              id="heroTiltGlow"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="5%"
                                stopColor="#a68b5b"
                                stopOpacity={0.2}
                              />
                              <stop
                                offset="95%"
                                stopColor="#a68b5b"
                                stopOpacity={0}
                              />
                            </linearGradient>
                          </defs>
                          <CartesianGrid
                            strokeDasharray="2 2"
                            stroke="#161616"
                          />
                          <XAxis
                            dataKey="name"
                            stroke="#444"
                            fontSize={7}
                            tickLine={false}
                          />
                          <YAxis stroke="#444" fontSize={7} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#0c0c0c",
                              borderColor: "#222",
                              fontSize: 8,
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="spent"
                            stroke="#a68b5b"
                            strokeWidth={1}
                            fillOpacity={1}
                            fill="url(#heroTiltGlow)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="flex justify-between text-[8px] text-zinc-400 mt-2.5">
                      <span>TOTAL OUTLAY</span>
                      <span className="font-bold text-white">
                        {curHeroProject.spent}
                      </span>
                    </div>
                  </div>

                  {/* ==========================================
                      3. FLOATING OVERLAY B: Log Alert Streams (translate-z-28)
                      ========================================== */}
                  <div
                    className="lg:absolute hidden lg:flex lg:-top-8 lg:-right-8 lg:w-64 bg-[#0a0a0a]/95 backdrop-blur-xl border border-[#2d2d2d] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.8)] p-3.5 font-mono text-[9px] flex-col gap-2"
                    style={{
                      transform: "translateZ(60px)",
                      transformStyle: "preserve-3d",
                    }}
                  >
                    <div className="flex items-center justify-between border-b border-[#1b1b1b] pb-2">
                      <span className="text-[8px] text-red-500 font-bold flex items-center gap-1 animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                        TELEMETRY WARN
                      </span>
                      <span className="text-[#444] text-[7px]">v2.4.9</span>
                    </div>

                    <div className="space-y-1.5 text-[8px]">
                      {curHeroProject.logs.slice(0, 2).map((log, i) => (
                        <div
                          key={i}
                          className="text-zinc-400 flex items-start gap-1 leading-normal"
                        >
                          <span className="text-[var(--gold)]">&gt;</span>
                          <span>{log.msg}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* ==========================================
                      4. FLOATING OVERLAY C: OSHA Compliance Badge (translate-z-12)
                      ========================================== */}
                  <div
                    className="lg:absolute hidden lg:flex lg:top-[38%] lg:-right-12 bg-[#0c0c0c]/90 backdrop-blur-md border border-emerald-500/20 px-3.5 py-2.5 shadow-2xl items-center gap-2.5 text-[9px] font-mono"
                    style={{
                      transform: "translateZ(20px)",
                      transformStyle: "preserve-3d",
                    }}
                  >
                    <span className="flex h-2.5 w-2.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                    </span>
                    <div>
                      <span className="block text-[7px] text-[#555]">
                        SAFETY SHIELD
                      </span>
                      <span className="text-emerald-400 font-bold uppercase">
                        {curHeroProject.safetyStatus}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE HERO CARD — shown only on mobile as a replacement for the 3D cockpit */}
          <div className="lg:hidden mt-12">
            <div className="bg-[#0c0c0c] border border-[#1e1e1e] rounded-xl overflow-hidden">
              {/* Project Tabs */}
              <div className="flex border-b border-[#1a1a1a]">
                {(["tower", "logistics", "station"] as const).map((proj) => (
                  <button
                    key={proj}
                    onClick={() => setActiveHeroProject(proj)}
                    className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-widest transition-colors ${
                      activeHeroProject === proj
                        ? "text-[var(--gold)] bg-[var(--gold)]/5 border-b-2 border-[var(--gold)]"
                        : "text-zinc-500 hover:text-white"
                    }`}
                  >
                    {proj === "tower"
                      ? "Tower"
                      : proj === "logistics"
                        ? "Logistics"
                        : "Station"}
                  </button>
                ))}
              </div>

              {/* Stats Grid */}
              <div className="p-5">
                <div className="flex items-center gap-2 mb-4">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[10px] font-bold tracking-widest uppercase text-emerald-400">
                    {curHeroProject.safetyStatus}
                  </span>
                </div>

                <h3 className="text-lg font-semibold text-white mb-1">
                  {curHeroProject.title}
                </h3>
                <p className="text-xs text-zinc-500 mb-5">
                  Budget: {curHeroProject.budget} · Spent:{" "}
                  {curHeroProject.spent}
                </p>

                {/* Mini Progress Chart */}
                <div className="h-20 bg-[#070707] border border-[#1b1b1b] rounded-lg p-1 mb-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={curHeroProject.chartData}>
                      <defs>
                        <linearGradient
                          id="mobileGlow"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#a68b5b"
                            stopOpacity={0.3}
                          />
                          <stop
                            offset="95%"
                            stopColor="#a68b5b"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="spent"
                        stroke="#a68b5b"
                        strokeWidth={1.5}
                        fillOpacity={1}
                        fill="url(#mobileGlow)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Alert Log Snippets */}
                <div className="space-y-2">
                  {curHeroProject.logs.slice(0, 2).map((log, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs">
                      <span
                        className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                          log.type === "warn"
                            ? "bg-amber-400"
                            : log.type === "critical"
                              ? "bg-red-500"
                              : "bg-emerald-400"
                        }`}
                      />
                      <span className="text-zinc-400 leading-relaxed">
                        {log.msg}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- INTERACTIVE OPERATIONS WORKBENCH ---------------- */}
      <section
        id="control-center"
        className="py-40 bg-[#0a0a0a] relative border-t border-[#1a1a1a]"
      >
        {/* Glow Element */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-[var(--gold)]/5 rounded-full blur-[180px] pointer-events-none" />

        <div className="container max-w-7xl mx-auto px-8 relative z-10">
          <div className="max-w-4xl mx-auto text-center mb-20">
            <span className="text-xs font-bold tracking-widest text-[var(--gold)] uppercase block mb-3">
              ARCHITECTURAL WORKBENCH
            </span>
            <h2 className="text-4xl sm:text-5xl font-medium text-white tracking-tight mb-6">
              Unified Construction Control Plane
            </h2>
            <p className="text-base sm:text-lg text-[var(--concrete)]/75 max-w-2xl mx-auto leading-relaxed">
              Explore the core engines syncing office analytics with jobsites.
              Interact with the panels below to view structural clashes, safety
              checkmarks, scheduling forecasts, and subcontractor insurance
              locks.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            {/* Left Column: Custom Interactive Selector Cards */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {(
                [
                  {
                    id: "bim",
                    label: "3D BIM Clash Engine",
                    desc: "Overlay mechanical layers and analyze structural steel clashes directly inside blueprints.",
                    icon: Layers,
                  },
                  {
                    id: "checklist",
                    label: "OSHA Field Inspections",
                    desc: "Complete daily checkmarks and audit safety compliance with direct GPS signatures.",
                    icon: FileCheck,
                  },
                  {
                    id: "gantt",
                    label: "Weather-Gantt Scheduler",
                    desc: "Manage timeline phases. System flags rainfall delay warnings and shifts milestones.",
                    icon: Calendar,
                  },
                  {
                    id: "vendors",
                    label: "Insurance Compliance Registry",
                    desc: "Log subcontractor policies. Expired liability certificates lock financial check runs automatically.",
                    icon: ShieldAlert,
                  },
                ] as const
              ).map((tab) => {
                const TabIcon = tab.icon;
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`text-left p-6 border transition-all duration-300 relative rounded-none flex items-start gap-4 ${
                      isSelected
                        ? "bg-[#111] border-[var(--gold)] shadow-[0_0_20px_rgba(166,139,91,0.1)] border-l-4"
                        : "bg-transparent border-[#1e1e1e] hover:border-[#333] hover:bg-[#0c0c0c]"
                    }`}
                  >
                    <div
                      className={`p-2.5 border shrink-0 transition-colors ${
                        isSelected
                          ? "border-[var(--gold)] bg-[var(--gold)]/10 text-[var(--gold)]"
                          : "border-zinc-800 bg-[#121212] text-zinc-500"
                      }`}
                    >
                      <TabIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h4
                        className={`text-base font-bold uppercase tracking-wider ${isSelected ? "text-white" : "text-[var(--concrete)]"}`}
                      >
                        {tab.label}
                      </h4>
                      <p className="text-xs text-[var(--slate-light)] mt-2 leading-relaxed">
                        {tab.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Column: Massive Visualization Console */}
            <div className="lg:col-span-7 flex">
              <div className="w-full bg-[#0c0c0c] border border-[#1e1e1e] p-8 sm:p-10 shadow-3xl relative overflow-hidden flex flex-col justify-between min-h-[460px]">
                {/* Grid Line Accents */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:20px_20px] pointer-events-none" />

                {/* TAB CONTENT: BIM VIEW */}
                {activeTab === "bim" && (
                  <div className="flex flex-col justify-between h-full relative z-10 gap-8">
                    <div className="flex-1 flex justify-center items-center">
                      <div className="w-full max-w-[420px] h-[300px] bg-[#080808] border border-[#222] p-5 relative flex items-center justify-center overflow-hidden font-mono text-[10px] text-gray-500">
                        {/* SVG architectural blueprint drawing */}
                        <svg
                          className="w-full h-full text-zinc-800"
                          viewBox="0 0 100 100"
                        >
                          <circle
                            cx="50"
                            cy="50"
                            r="45"
                            fill="none"
                            stroke="#121212"
                            strokeWidth="0.5"
                          />
                          <line
                            x1="50"
                            y1="0"
                            x2="50"
                            y2="100"
                            stroke="#121212"
                            strokeWidth="0.5"
                          />
                          <line
                            x1="0"
                            y1="50"
                            x2="100"
                            y2="50"
                            stroke="#121212"
                            strokeWidth="0.5"
                          />

                          {/* CONCRETE LAYERS */}
                          {bimLayers.concrete && (
                            <g className="transition-opacity duration-500 opacity-100">
                              <rect
                                x="20"
                                y="20"
                                width="60"
                                height="60"
                                fill="none"
                                stroke="#555"
                                strokeWidth="2"
                                strokeDasharray="3 3"
                              />
                              <circle
                                cx="50"
                                cy="50"
                                r="30"
                                fill="none"
                                stroke="#444"
                                strokeWidth="1.5"
                              />
                            </g>
                          )}

                          {/* STRUCTURAL STEEL LAYERS */}
                          {bimLayers.steel && (
                            <g className="transition-opacity duration-500 opacity-100">
                              <line
                                x1="15"
                                y1="15"
                                x2="85"
                                y2="85"
                                stroke="#a68b5b"
                                strokeWidth="1.5"
                              />
                              <line
                                x1="85"
                                y1="15"
                                x2="15"
                                y2="85"
                                stroke="#a68b5b"
                                strokeWidth="1.5"
                              />
                              <rect
                                x="25"
                                y="25"
                                width="50"
                                height="50"
                                fill="none"
                                stroke="#a68b5b"
                                strokeWidth="1"
                              />
                            </g>
                          )}

                          {/* HVAC DUCTS */}
                          {bimLayers.hvac && (
                            <g className="transition-opacity duration-500 opacity-100">
                              <rect
                                x="35"
                                y="10"
                                width="10"
                                height="80"
                                fill="none"
                                stroke="#2b6cb0"
                                strokeWidth="2"
                                opacity="0.6"
                              />
                              <rect
                                x="10"
                                y="35"
                                width="80"
                                height="10"
                                fill="none"
                                stroke="#2b6cb0"
                                strokeWidth="2"
                                opacity="0.6"
                              />
                            </g>
                          )}

                          {/* PLUMBING CONDUITS */}
                          {bimLayers.plumbing && (
                            <g className="transition-opacity duration-500 opacity-100">
                              <circle
                                cx="28"
                                cy="28"
                                r="4"
                                fill="none"
                                stroke="#e53e3e"
                                strokeWidth="1"
                              />
                              <circle
                                cx="72"
                                cy="28"
                                r="4"
                                fill="none"
                                stroke="#e53e3e"
                                strokeWidth="1"
                              />
                              <circle
                                cx="28"
                                cy="72"
                                r="4"
                                fill="none"
                                stroke="#e53e3e"
                                strokeWidth="1"
                              />
                              <circle
                                cx="72"
                                cy="72"
                                r="4"
                                fill="none"
                                stroke="#e53e3e"
                                strokeWidth="1"
                              />
                            </g>
                          )}
                        </svg>

                        <div className="absolute top-3 left-3 bg-[#0c0c0c]/90 border border-[#222] px-2.5 py-1 text-[9px] uppercase tracking-wider text-emerald-400">
                          BIM CLASH SYNC: ACTIVE
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono text-xs">
                        {Object.entries(bimLayers).map(([layer, isChecked]) => (
                          <label
                            key={layer}
                            className="flex items-center gap-2.5 cursor-pointer select-none py-2 px-3 border border-[#222] bg-[#101010]/50 hover:bg-[#151515] transition-all"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setBimLayers((prev) => ({
                                  ...prev,
                                  [layer]: !prev[layer as keyof typeof prev],
                                }))
                              }
                              className="accent-[var(--gold)] w-4 h-4"
                            />
                            <span className="uppercase text-[9px] font-bold tracking-wider text-zinc-300">
                              {layer}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB CONTENT: INSPECTIONS CHECKLIST */}
                {activeTab === "checklist" && (
                  <div className="flex flex-col justify-between h-full relative z-10 gap-6">
                    <div className="bg-[#080808] border border-[#222] p-6 font-mono text-xs flex-1 flex flex-col justify-between">
                      <div className="flex items-center justify-between border-b border-[#222] pb-3 mb-4">
                        <span className="text-[11px] font-bold text-[var(--gold)] uppercase">
                          OSHA Site Audit Checklist
                        </span>
                        <span className="text-[10px] text-[#555]">
                          Inspection ID: #INSP-8472
                        </span>
                      </div>

                      <div className="space-y-3">
                        {checklistItems.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => toggleChecklistItem(item.id)}
                            className={`flex items-start gap-3 p-3 border transition-all cursor-pointer select-none ${
                              item.checked
                                ? "bg-emerald-950/20 border-emerald-800/40 text-white"
                                : "bg-[#111] border-[#222] text-zinc-500 hover:border-[#333]"
                            }`}
                          >
                            <span
                              className={`w-4 h-4 border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                                item.checked
                                  ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                                  : "border-zinc-700 bg-transparent"
                              }`}
                            >
                              {item.checked && "✓"}
                            </span>
                            <span className="text-[12px] leading-snug">
                              {item.label}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="border-t border-[#222] mt-6 pt-4 flex items-center justify-between">
                        <span className="text-[10px] text-[#555] uppercase font-bold tracking-wider">
                          Completion Status
                        </span>
                        <div className="flex items-center gap-4">
                          <div className="w-32 h-2 bg-[#1a1a1a] rounded-none overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-500"
                              style={{ width: `${checklistScore}%` }}
                            />
                          </div>
                          <span className="font-bold text-emerald-400 text-xs">
                            {checklistScore}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-emerald-950/25 border border-emerald-900/45 font-mono text-xs text-emerald-300 leading-relaxed flex items-center gap-3">
                      <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
                      <div>
                        {checklistScore === 100
                          ? "All safety protocols signed. Site cleared for general operations."
                          : `Checklist is in progress (${checklistScore}%). Excavation zone remains flagged.`}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB CONTENT: GANTT TIMELINE */}
                {activeTab === "gantt" && (
                  <div className="flex flex-col justify-between h-full relative z-10 gap-6">
                    <div className="bg-[#080808] border border-[#222] p-6 font-mono text-xs flex-1">
                      <div className="flex items-center justify-between border-b border-[#222] pb-3 mb-5 text-[#555] uppercase font-bold tracking-wider text-[9px]">
                        <span>Scheduling Timeline</span>
                        <span>Adjust Task Progress</span>
                      </div>

                      <div className="space-y-5">
                        {ganttTasks.map((task) => (
                          <div key={task.id} className="space-y-2">
                            <div className="flex justify-between items-center text-zinc-300">
                              <span className="font-bold text-sm">
                                {task.label}
                              </span>
                              <span className="text-[var(--gold)] font-bold">
                                {task.progress}%
                              </span>
                            </div>

                            <div className="flex items-center gap-4">
                              <div className="flex-1 h-3.5 bg-[#111] border border-[#222] p-0.5 relative rounded-none">
                                <div
                                  className={`h-full transition-all duration-300 ${
                                    task.status === "complete"
                                      ? "bg-emerald-500"
                                      : "bg-[var(--gold)]"
                                  }`}
                                  style={{ width: `${task.progress}%` }}
                                />
                              </div>

                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={task.progress}
                                onChange={(e) =>
                                  updateGanttProgress(
                                    task.id,
                                    parseInt(e.target.value),
                                  )
                                }
                                className="w-20 accent-[var(--gold)]"
                              />
                            </div>
                            <div className="flex justify-between text-[9px] text-[#555]">
                              <span>Start: {task.start}</span>
                              <span>End: {task.end}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-4 bg-amber-950/25 border border-amber-900/45 font-mono text-xs text-amber-300 leading-relaxed flex items-center gap-3">
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                      <div>
                        <span className="font-bold uppercase block text-xs mb-0.5">
                          WEATHER SHIFT INDICATOR
                        </span>
                        Shifting task sliders adjusts down-stream milestone
                        dates across the monorepo database.
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB CONTENT: VENDORS REGISTER */}
                {activeTab === "vendors" && (
                  <div className="flex flex-col justify-between h-full relative z-10 gap-6">
                    <div className="bg-[#080808] border border-[#222] p-5 font-mono text-xs flex-1 flex flex-col justify-between">
                      <div className="flex items-center justify-between border-b border-[#222] pb-3 mb-4">
                        <span className="font-bold text-[var(--gold)] uppercase">
                          Subcontractor Insurance
                        </span>
                        <div className="flex gap-2">
                          {(["all", "expired"] as const).map((f) => (
                            <button
                              key={f}
                              onClick={() => setVendorFilter(f)}
                              className={`px-2.5 py-1 border text-[9px] uppercase font-bold transition-all ${
                                vendorFilter === f
                                  ? "bg-[var(--gold)] text-black border-[var(--gold)]"
                                  : "text-zinc-500 border-zinc-800 hover:text-white"
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left">
                          <thead>
                            <tr className="border-b border-[#1c1c1c] text-[#555] uppercase font-bold text-[9px]">
                              <th className="pb-2">Company</th>
                              <th className="pb-2">Risk</th>
                              <th className="pb-2">Liability</th>
                              <th className="pb-2">Workers Comp</th>
                              <th className="pb-2 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#181818]">
                            {filteredVendors.map((vendor, idx) => (
                              <tr key={vendor.name} className="text-zinc-300">
                                <td className="py-2 font-bold">
                                  {vendor.name}
                                </td>
                                <td className="py-2">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[8px] font-bold ${
                                      vendor.risk === "Low"
                                        ? "bg-emerald-950 text-emerald-400 border border-emerald-900"
                                        : vendor.risk === "Medium"
                                          ? "bg-amber-950 text-amber-400 border border-amber-900"
                                          : "bg-red-950 text-red-400 border border-red-900"
                                    }`}
                                  >
                                    {vendor.risk}
                                  </span>
                                </td>
                                <td className="py-2 text-[10px]">
                                  <span
                                    className={
                                      vendor.liability === "Verified"
                                        ? "text-emerald-400"
                                        : "text-red-500 font-bold"
                                    }
                                  >
                                    {vendor.liability}
                                  </span>
                                </td>
                                <td className="py-2 text-[10px]">
                                  <span
                                    className={
                                      vendor.comp === "Verified"
                                        ? "text-emerald-400"
                                        : "text-red-500 font-bold"
                                    }
                                  >
                                    {vendor.comp}
                                  </span>
                                </td>
                                <td className="py-2 text-right">
                                  {vendor.liability === "Expired" ||
                                  vendor.comp === "Expired" ? (
                                    <button
                                      onClick={() => sendNotice(idx)}
                                      disabled={vendor.noticeSent !== false}
                                      className={`px-2 py-1 text-[9px] uppercase tracking-wider font-bold transition-all ${
                                        vendor.noticeSent === "done"
                                          ? "bg-[#111] text-emerald-400 border border-emerald-950 cursor-default"
                                          : vendor.noticeSent === "sending"
                                            ? "bg-[#111] text-zinc-500 cursor-not-allowed"
                                            : "bg-red-950/40 text-red-400 border border-red-900 hover:bg-red-900 hover:text-white"
                                      }`}
                                    >
                                      {vendor.noticeSent === "done"
                                        ? "Sent ✓"
                                        : vendor.noticeSent === "sending"
                                          ? "Sending..."
                                          : "Alert"}
                                    </button>
                                  ) : (
                                    <span className="text-[#555]">-</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="p-4 bg-[#111] border border-[#222] font-mono text-xs text-zinc-400 leading-normal flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-[var(--gold)] shrink-0" />
                      <div>
                        <span className="font-bold block uppercase text-white mb-0.5">
                          COMPLIANCE ESCROW LOCK
                        </span>
                        Active safety compliance policies verify sub credentials
                        automatically to mitigate liability risks.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- INTERACTIVE ROLES SANDBOX ---------------- */}
      <section
        id="value"
        className="py-40 bg-[#090909] border-t border-[#1a1a1a] relative"
      >
        <div className="container max-w-7xl mx-auto px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 items-center">
            {/* Left Content Column */}
            <div className="lg:col-span-5 flex flex-col items-start">
              <span className="text-xs font-bold tracking-widest text-[var(--gold)] uppercase block mb-3">
                MULTI-TENANT ROLE SANDBOX
              </span>
              <h2 className="text-4xl sm:text-5xl font-semibold text-white tracking-tight mb-8 leading-tight">
                Unified Data,
                <br />
                Strict Tenant Isolation
              </h2>
              <p className="text-base text-[var(--concrete)]/75 leading-relaxed mb-10">
                Pillar runs on a strict tenant-isolated architecture. Click on
                the roles to simulate the partitioned views. Subcontractors can
                submit progress records but are isolated from master budget
                spreadsheets.
              </p>

              {/* Toggles */}
              <div className="flex flex-col gap-3.5 w-full">
                {(
                  [
                    {
                      id: "gc",
                      label: "General Contractor (Admin)",
                      icon: HardHat,
                      desc: "Full controls: budget charts, subcert registries, and OSHA audits.",
                    },
                    {
                      id: "sub",
                      label: "Subcontractor Portal",
                      icon: Users,
                      desc: "Submit daily logs, timecards, and track assigned punch lists.",
                    },
                    {
                      id: "owner",
                      label: "Developer & Owner View",
                      icon: Briefcase,
                      desc: "High-level financials, change order approvals, and BIM logs.",
                    },
                    {
                      id: "inspector",
                      label: "Third-Party Inspector",
                      icon: FileCheck,
                      desc: "Audit permits, check excavation safety, sign off checklists.",
                    },
                  ] as const
                ).map((role) => {
                  const RoleIcon = role.icon;
                  return (
                    <button
                      key={role.id}
                      onClick={() => setSelectedRole(role.id)}
                      className={`text-left p-5 border transition-all ${
                        selectedRole === role.id
                          ? "bg-[#111] border-[var(--gold)] border-l-4"
                          : "bg-transparent border-[#1a1a1a] hover:border-[#333]"
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <RoleIcon
                          className={`w-5 h-5 ${selectedRole === role.id ? "text-[var(--gold)]" : "text-zinc-500"}`}
                        />
                        <span
                          className={`text-xs font-bold uppercase tracking-wider ${selectedRole === role.id ? "text-white" : "text-[var(--concrete)]"}`}
                        >
                          {role.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--slate-light)] mt-2 pl-8 leading-normal">
                        {role.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Sandbox Screen Preview Column */}
            <div className="lg:col-span-7 flex justify-center">
              <div className="w-full max-w-[600px] bg-[#0c0c0c] border border-[#242424] overflow-hidden shadow-2xl relative font-mono text-[11px]">
                {/* Interface Header */}
                <div className="flex items-center justify-between px-5 py-4 bg-[#121212] border-b border-[#202020] text-gray-500 text-[9px]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  </div>
                  <span>
                    PILLAR SECURE CLIENT SESSION // {selectedRole.toUpperCase()}
                  </span>
                  <Lock className="w-3.5 h-3.5" />
                </div>

                {/* Simulated Screen Body */}
                <div className="p-8 min-h-[300px] flex flex-col justify-between">
                  {selectedRole === "gc" && (
                    <div className="space-y-5">
                      <div className="flex justify-between items-center border-b border-[#222] pb-3.5">
                        <span className="font-bold text-[var(--gold)] uppercase text-xs">
                          Master GC Control Board
                        </span>
                        <span className="text-[10px] text-[#555]">
                          Scope: Full Admin
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-5">
                        <div className="border border-[#222] p-4 bg-[#111]">
                          <span className="block text-[9px] text-[#555] mb-1.5 uppercase">
                            PROJECT ESCROW BUDGETS
                          </span>
                          <span className="text-base font-semibold text-white">
                            $14,890,200.00
                          </span>
                        </div>
                        <div className="border border-[#222] p-4 bg-[#111]">
                          <span className="block text-[9px] text-[#555] mb-1.5 uppercase">
                            SUBCONTRACTOR FLAGS
                          </span>
                          <span className="text-base font-semibold text-amber-500">
                            2 Non-Compliant
                          </span>
                        </div>
                      </div>
                      <div className="border border-emerald-950 bg-emerald-950/10 p-4 text-emerald-400 text-[10px] leading-relaxed">
                        ★ System Auto-Log: All daily logs compiled. Weather
                        delay reports synced automatically. Ready for client
                        inspection sign-off.
                      </div>
                    </div>
                  )}

                  {selectedRole === "sub" && (
                    <div className="space-y-5">
                      <div className="flex justify-between items-center border-b border-[#222] pb-3.5">
                        <span className="font-bold text-sky-400 uppercase text-xs">
                          Subcontractor Portal
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          Scope: Assigned Tasks Only
                        </span>
                      </div>
                      <div className="border border-zinc-800 bg-[#111] p-4 rounded">
                        <span className="block text-[9px] text-[#555] mb-2 uppercase">
                          ASSIGNED FIELD PUNCH LIST
                        </span>
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between text-zinc-300 border-b border-[#1f1f1f] pb-2">
                            <span>1. Patch drywalls Level 2</span>
                            <span className="text-[10px] text-amber-500 font-bold">
                              Pending
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-zinc-300 border-b border-[#1f1f1f] pb-2">
                            <span>2. Install electrical fittings Zone B</span>
                            <span className="text-[10px] text-emerald-400 font-bold">
                              Complete ✓
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="border border-[#222] p-4 text-zinc-500 text-[9px] leading-relaxed">
                        🔒 Note: Financial ledger metrics and escrow retainage
                        rules are hidden under role isolation protocols.
                      </div>
                    </div>
                  )}

                  {selectedRole === "owner" && (
                    <div className="space-y-5">
                      <div className="flex justify-between items-center border-b border-[#222] pb-3.5">
                        <span className="font-bold text-[var(--gold)] uppercase text-xs">
                          Developer & Owner Overview
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          Scope: Read-Only Budgets & Approvals
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="border border-[#222] p-3 bg-[#111]">
                          <span className="block text-[9px] text-[#555] mb-1 uppercase">
                            ESTIMATED PROJECTIONS
                          </span>
                          <span className="font-bold text-white text-sm">
                            $12.4M handoff
                          </span>
                        </div>
                        <div className="border border-[#222] p-3 bg-[#111]">
                          <span className="block text-[9px] text-[#555] mb-1 uppercase">
                            COMPLIANCE REVIEW
                          </span>
                          <span className="font-bold text-emerald-400 text-sm">
                            98.2% Passing
                          </span>
                        </div>
                      </div>
                      <div className="border border-amber-950/40 bg-amber-950/15 p-4 flex items-center justify-between text-[10px] text-amber-300">
                        <span>Pending Change Order CO-08 ($12,500)</span>
                        <button className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-black font-bold uppercase text-[9px]">
                          Approve Scope
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedRole === "inspector" && (
                    <div className="space-y-5">
                      <div className="flex justify-between items-center border-b border-[#222] pb-3.5">
                        <span className="font-bold text-purple-400 uppercase text-xs">
                          Third-Party Safety Audit
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          Scope: Safety / Permits Verification
                        </span>
                      </div>
                      <div className="border border-[#222] p-4 bg-[#111] space-y-2.5">
                        <div className="flex items-center justify-between text-zinc-300">
                          <span>Permit #8849-LOC (Excavation)</span>
                          <span className="text-emerald-400 font-bold">
                            Approved ✓
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-zinc-300">
                          <span>Permit #9012-STR (Roof Framing)</span>
                          <span className="text-amber-500 font-bold">
                            Pending Review
                          </span>
                        </div>
                      </div>
                      <button className="w-full py-3 bg-transparent border border-purple-500 text-purple-400 font-bold uppercase text-[10px] hover:bg-purple-950/30">
                        + Issue Safety Citation Notice
                      </button>
                    </div>
                  )}

                  <div className="border-t border-[#1c1c1c] pt-4 flex items-center justify-between text-[9px] text-gray-500">
                    <span>Tenant Partition Isolation: Active</span>
                    <span className="text-[var(--gold)]">AES-256</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- PROJECT LIFECYCLE SIMULATOR (UNIQUE FEATURES SECTION) ---------------- */}
      <section
        id="approach"
        className="py-40 bg-[#080808] border-t border-[#1a1a1a] relative overflow-hidden"
      >
        {/* Ambient sweeps */}
        <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-[600px] h-[300px] bg-[var(--gold)]/5 rounded-full blur-[160px] pointer-events-none" />

        <div className="container max-w-7xl mx-auto px-8 relative z-10 animate-fade">
          {/* Header */}
          <div className="max-w-4xl mx-auto text-center mb-20">
            <span className="text-xs font-bold tracking-widest text-[var(--gold)] uppercase block mb-3">
              Lifecycle Diagnostic Simulator
            </span>
            <h2 className="text-4xl sm:text-5xl font-semibold text-white tracking-tight mb-6">
              Features in Project Motion
            </h2>
            <p className="text-base sm:text-lg text-[var(--concrete)]/75 max-w-2xl mx-auto leading-relaxed">
              Step through an industrial build lifecycle. See how Pillar's
              features activate at each phase to prevent clash costs, secure
              schedules, and enforce regulatory compliance.
            </p>
          </div>

          {/* Timeline Node Selector */}
          <div className="max-w-5xl mx-auto mb-16 relative">
            {/* Background line */}
            <div className="absolute top-1/2 left-0 right-0 h-px bg-zinc-800 -translate-y-1/2 z-0 hidden md:block" />

            {/* Glowing Active Track */}
            <div
              className="absolute top-1/2 left-0 h-0.5 bg-[var(--gold)] -translate-y-1/2 z-0 transition-all duration-500 hidden md:block"
              style={{ width: `${(lifecycleStep / 3) * 100}%` }}
            />

            <div className="relative z-10 grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
              {[
                {
                  label: "01 / PRE-CON DESIGN",
                  desc: "Clash & Overlay checks",
                },
                {
                  label: "02 / ASSEMBLY STAGE",
                  desc: "Weather timelines & Gantt",
                },
                {
                  label: "03 / INTERNAL SYSTEMS",
                  desc: "Sub-compliance checkruns",
                },
                {
                  label: "04 / SITE HANDOFF",
                  desc: "Safety audits & approvals",
                },
              ].map((step, idx) => {
                const isActive = lifecycleStep === idx;
                return (
                  <button
                    key={idx}
                    onClick={() => setLifecycleStep(idx)}
                    className="flex flex-col items-center gap-3 p-4 focus:outline-none group bg-[#0c0c0c]/40 md:bg-transparent border border-zinc-900 md:border-0"
                  >
                    {/* Node Dot */}
                    <div
                      className={`w-8 h-8 rounded-full border flex items-center justify-center font-mono text-xs font-bold transition-all duration-500 ${
                        isActive
                          ? "bg-black border-[var(--gold)] text-[var(--gold)] shadow-[0_0_15px_rgba(166,139,91,0.5)]"
                          : "bg-[#0c0c0c] border-zinc-800 text-zinc-600 group-hover:border-[#444] group-hover:text-zinc-300"
                      }`}
                    >
                      {idx + 1}
                    </div>

                    <div>
                      <span
                        className={`block text-[10px] font-bold tracking-wider uppercase transition-colors ${
                          isActive
                            ? "text-white"
                            : "text-zinc-500 group-hover:text-zinc-300"
                        }`}
                      >
                        {step.label}
                      </span>
                      <span className="block text-[9px] text-[#555] mt-1 font-mono uppercase">
                        {step.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Diagnostic Console Panel Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 max-w-6xl mx-auto items-stretch">
            {/* LEFT DIAGNOSTICS DISPLAY SCREEN (col-span-6) */}
            <div className="lg:col-span-6 bg-[#0c0c0c] border border-[#222] p-8 shadow-3xl relative flex flex-col justify-between min-h-[380px]">
              <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.002)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.002)_1px,transparent_1px)] bg-[size:16px_16px] pointer-events-none" />

              {/* Screen Header */}
              <div className="flex items-center justify-between border-b border-[#202020] pb-3.5 mb-6 text-[9px] font-mono text-zinc-500 uppercase tracking-widest relative z-10">
                <span>
                  DIAGNOSTIC TELEMETRY PORT // SHIELD_{lifecycleStep + 1}
                </span>
                <span className="text-emerald-400 font-bold animate-pulse">
                  SYSTEMS LOGGED
                </span>
              </div>

              {/* Dynamic Viewport Content */}
              <div className="flex-1 bg-[#070707] border border-[#1b1b1b] p-6 flex items-center justify-center relative min-h-[240px]">
                {/* Phase 1: Radar Clash scan */}
                {lifecycleStep === 0 && (
                  <div className="w-full max-w-[280px] h-[200px] flex items-center justify-center relative overflow-hidden font-mono text-[9px]">
                    {/* Animated Radar Sweep */}
                    <div className="absolute w-[200px] h-[200px] border border-dashed border-[#a68b5b]/20 rounded-full flex items-center justify-center">
                      <div className="w-[120px] h-[120px] border border-dashed border-[#a68b5b]/15 rounded-full" />
                      <div className="w-[50px] h-[50px] border border-dashed border-[#a68b5b]/10 rounded-full" />

                      {/* Sweep Line */}
                      <div className="absolute inset-0 bg-gradient-to-r from-[var(--gold)]/10 to-transparent origin-center rounded-full animate-[spin_5s_linear_infinite]" />
                    </div>

                    {/* Detected Clash Points */}
                    <div className="absolute top-[30%] left-[65%] flex items-center gap-1.5 animate-pulse">
                      <span className="w-2.5 h-2.5 bg-red-600 rounded-full animate-ping absolute" />
                      <span className="w-2.5 h-2.5 bg-red-600 rounded-full" />
                      <span className="bg-red-950/70 border border-red-800 text-red-400 px-1 py-0.5 text-[7px] uppercase font-bold">
                        Clash: #C14
                      </span>
                    </div>

                    <div className="absolute bottom-[25%] left-[25%] flex items-center gap-1.5 opacity-70">
                      <span className="w-2 h-2 bg-emerald-500 rounded-full" />
                      <span className="bg-emerald-950/70 border border-emerald-900 text-emerald-400 px-1 py-0.5 text-[7px] uppercase font-bold">
                        RESOLVED // A04
                      </span>
                    </div>

                    <span className="absolute bottom-2 left-2 text-[#444] text-[8px] uppercase">
                      Sweep frequency: 4.8hz
                    </span>
                  </div>
                )}

                {/* Phase 2: Weather Timeline offsets */}
                {lifecycleStep === 1 && (
                  <div className="w-full max-w-[320px] h-[200px] flex flex-col justify-between font-mono text-[9px]">
                    <div className="flex justify-between items-center text-[#555] uppercase text-[8px] mb-2">
                      <span>Timeline Precipitation Warnings</span>
                      <span className="text-amber-500 font-bold">
                        RAIN DELAY RISK
                      </span>
                    </div>

                    {/* Weather Timeline mock chart */}
                    <div className="flex-1 border-l border-b border-zinc-800 flex items-end justify-between p-2 relative">
                      <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-amber-950/30 border border-amber-900/40 text-amber-300 p-1.5 text-[7px] uppercase leading-none">
                        <span>Milestone Shift: +4 Days Forecasted</span>
                      </div>

                      {/* Bar 1 */}
                      <div className="w-[12%] bg-zinc-800 h-[30%] flex items-center justify-center text-[7px] text-zinc-500">
                        Mon
                      </div>
                      {/* Bar 2 */}
                      <div className="w-[12%] bg-zinc-800 h-[45%] flex items-center justify-center text-[7px] text-zinc-500">
                        Tue
                      </div>
                      {/* Bar 3 (RAIN SPIKE) */}
                      <div className="w-[12%] bg-amber-600/40 border-t-2 border-amber-500 h-[85%] flex items-center justify-center text-[7px] text-amber-300 font-bold animate-pulse">
                        Wed
                      </div>
                      {/* Bar 4 */}
                      <div className="w-[12%] bg-zinc-800 h-[25%] flex items-center justify-center text-[7px] text-zinc-500">
                        Thu
                      </div>
                      {/* Bar 5 */}
                      <div className="w-[12%] bg-zinc-800 h-[35%] flex items-center justify-center text-[7px] text-zinc-500">
                        Fri
                      </div>
                    </div>
                  </div>
                )}

                {/* Phase 3: Financial compliance checks lock */}
                {lifecycleStep === 2 && (
                  <div className="w-full max-w-[320px] h-[200px] flex flex-col justify-between font-mono text-[9px] relative">
                    <div className="flex justify-between items-center text-[#555] uppercase text-[8px] border-b border-[#202020] pb-2">
                      <span>Compliance Checkruns Ledger</span>
                      <span className="text-red-500 font-bold">
                        LEDGER LOCKED
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-center gap-2.5 py-3 select-none">
                      <div className="flex justify-between text-zinc-300 border-b border-[#111] pb-1.5">
                        <span>Apex Concrete</span>
                        <span>$42,500.00</span>
                        <span className="text-emerald-400">PASSED</span>
                      </div>
                      <div className="flex justify-between text-zinc-300 border-b border-[#111] pb-1.5">
                        <span>Titan HVAC</span>
                        <span>$18,200.00</span>
                        <span className="text-red-500 font-bold">BLOCKED</span>
                      </div>
                    </div>

                    {/* Lock overlay */}
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center border border-red-900/30">
                      <div className="w-10 h-10 border border-red-900 bg-red-950/30 flex items-center justify-center text-red-500">
                        🔒
                      </div>
                      <div>
                        <span className="text-red-500 font-bold uppercase text-[8px] tracking-wider block">
                          GL Insurance Expired
                        </span>
                        <span className="text-[7px] text-zinc-400 mt-1 block">
                          Subcontractor checkruns frozen automatically.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Phase 4: GPS inspection log */}
                {lifecycleStep === 3 && (
                  <div className="w-full max-w-[320px] h-[200px] flex flex-col justify-between font-mono text-[9px]">
                    <div className="flex justify-between items-center text-[#555] uppercase text-[8px] mb-3">
                      <span>Inspection Clearances</span>
                      <span className="text-emerald-400 font-bold">
                        OSHA SIGNED
                      </span>
                    </div>

                    <div className="flex-1 space-y-2 border border-zinc-900 bg-[#090909] p-3 leading-relaxed">
                      <div className="flex justify-between text-zinc-400">
                        <span>INSPECTOR:</span>
                        <span className="text-white font-bold">
                          Dave K. (Reg #883)
                        </span>
                      </div>
                      <div className="flex justify-between text-zinc-400">
                        <span>STATION COORDINATES:</span>
                        <span className="text-white">
                          37.7749° N, 122.4194° W
                        </span>
                      </div>
                      <div className="flex justify-between text-zinc-400 border-t border-[#1a1a1a] pt-1.5 mt-1.5">
                        <span>STATUS:</span>
                        <span className="text-emerald-400 font-bold uppercase">
                          Passed & Logged
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Status footer */}
              <div className="flex items-center justify-between text-[8px] font-mono text-zinc-600 mt-4 pt-3.5 border-t border-[#1a1a1a] relative z-10">
                <span>Diag frequency: Live</span>
                <span className="text-[var(--gold)] font-bold">ISO-SECURE</span>
              </div>
            </div>

            {/* RIGHT DESCRIPTION PITCH PANEL (col-span-6) */}
            <div className="lg:col-span-6 flex flex-col justify-between py-6">
              {/* Dynamic Feature Text block */}
              <div>
                <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest block mb-2">
                  Lifecycle Phase {lifecycleStep + 1}
                </span>

                {lifecycleStep === 0 && (
                  <div className="space-y-6 animate-fade">
                    <h3 className="text-2xl font-semibold text-white tracking-tight">
                      Automatic Clash Audits & PDF Delta Comparison
                    </h3>
                    <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                      Before ground is broken, Pillar aggregates structural
                      designs, plumbing blueprints, and electrical ducts into
                      one layout grid. It highlights inter-system overlaps
                      automatically—sparing you the $80k cost of a pipe-clash
                      during framing.
                    </p>
                    <ul className="space-y-3 pl-1 text-xs text-zinc-400 font-mono">
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Automated structural CAD layers intersection check
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Blueprint overlay revision slider with opacity controls
                      </li>
                    </ul>
                  </div>
                )}

                {lifecycleStep === 1 && (
                  <div className="space-y-6 animate-fade">
                    <h3 className="text-2xl font-semibold text-white tracking-tight">
                      Weather-Integrated Gantt Milestones
                    </h3>
                    <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                      Sync timelines with dynamic weather feeds. When rainfall
                      thresholds exceed safety parameters, Pillar automatically
                      recalculates masonry and excavation milestones, alerting
                      suppliers and shift leaders instantly.
                    </p>
                    <ul className="space-y-3 pl-1 text-xs text-zinc-400 font-mono">
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Precipitation delay warnings bound to timeline database
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Automatic downstream milestone recalculations
                      </li>
                    </ul>
                  </div>
                )}

                {lifecycleStep === 2 && (
                  <div className="space-y-6 animate-fade">
                    <h3 className="text-2xl font-semibold text-white tracking-tight">
                      Insurance Locks & Automatic Escrow Holds
                    </h3>
                    <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                      Mitigate liability risk. If a subcontractor's General
                      Liability or Workers' Comp insurance policy expires,
                      Pillar's compliance registry locks their ledger account,
                      blocking automated check runs until they upload verified
                      certificates.
                    </p>
                    <ul className="space-y-3 pl-1 text-xs text-zinc-400 font-mono">
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Automated subcontractor insurance verification
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Financial escrow ledger blocking on expired credentials
                      </li>
                    </ul>
                  </div>
                )}

                {lifecycleStep === 3 && (
                  <div className="space-y-6 animate-fade">
                    <h3 className="text-2xl font-semibold text-white tracking-tight">
                      GPS-Stamped OSHA Inspection Audit Log
                    </h3>
                    <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                      Finalize builds with absolute regulatory certainty.
                      Inspectors log daily checkmarks, sign off excavation
                      safety criteria, and capture geo-tagged inspector records,
                      writing directly to our secure client session database.
                    </p>
                    <ul className="space-y-3 pl-1 text-xs text-zinc-400 font-mono">
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        Geo-targeted GPS coordinate audit compliance log
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 bg-[var(--gold)]" />
                        OSHA-ready safety templates with digital signatures
                      </li>
                    </ul>
                  </div>
                )}
              </div>

              {/* Working App Link & Metrics */}
              <div className="border-t border-[#1a1a1a] pt-6 mt-8 flex items-center justify-between">
                <div>
                  <span className="block text-[8px] text-[#555] font-bold tracking-widest uppercase mb-0.5">
                    Corresponding Workspace Route
                  </span>
                  <span className="font-mono text-xs text-[var(--gold)]">
                    {lifecycleStep === 0 && "/projects/:id/bim"}
                    {lifecycleStep === 1 && "/projects/:id/timeline"}
                    {lifecycleStep === 2 && "/projects/:id/budget"}
                    {lifecycleStep === 3 && "/projects/:id/tool-box-talks"}
                  </span>
                </div>

                <Link
                  to="/login"
                  className="px-5 py-3 border border-zinc-800 hover:border-white font-bold text-[10px] uppercase tracking-wider transition-colors"
                >
                  Inspect Feature
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- BENTO FEATURE GRID ---------------- */}
      <section className="py-40 bg-[#0a0a0a] border-t border-[#1a1a1a]">
        <div className="container max-w-7xl mx-auto px-8">
          <div className="max-w-4xl mx-auto text-center mb-24">
            <span className="text-xs font-bold tracking-widest text-[var(--gold)] uppercase block mb-3">
              PRODUCT CAPABILITIES
            </span>
            <h2 className="text-4xl sm:text-5xl font-medium text-white tracking-tight mb-6">
              Comprehensive Construction Control
            </h2>
            <p className="text-base sm:text-lg text-[var(--concrete)]/75 max-w-2xl mx-auto leading-relaxed">
              Every system capability advertised below is a fully working page
              inside the project workspace. 100% operational, real-time sync.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Card 1: 3D BIM Viewer */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <Layers className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  3D BIM Model Integration
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  View layered 3D blueprints inside the browser viewport. Toggle
                  between structural components, plumbing conduits, and
                  mechanical HVAC installations on structural sheet plans.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /projects/:id/bim
              </span>
            </div>

            {/* Card 2: Gantt Timelines */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <Calendar className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  Gantt Timelines & Delays
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  Track scheduling phases and dependencies. Weather conditions
                  integrate automatically to flag prospective delay warnings on
                  excavation and exterior masonry tasks.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /projects/:id/timeline
              </span>
            </div>

            {/* Card 3: Finance Escrow */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <Wallet className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  Retainage & Purchase Orders
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  Verify financial metrics per contractor. Automate escrow
                  calculations, release pending check runs, and log daily
                  expenses with secure auditing protocols.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /projects/:id/budget
              </span>
            </div>

            {/* Card 4: Equipment & Fuel Logging */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <Wrench className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  Asset Management & Fuel Logs
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  Log heavy machine allocations. Monitor utilization rates,
                  schedule maintenance plans, and keep a clean history of fuel
                  logs and carbon emission stats.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /equipment/:id/fuel-mileage
              </span>
            </div>

            {/* Card 5: Compliance and Toolbox Talks */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  Toolbox Talks & Incidents
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  Schedule OSHA-standard safety meetings from standard script
                  templates. Log safety incidents, track worker training
                  certifications, and verify insurance validation checklists.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /projects/:id/tool-box-talks
              </span>
            </div>

            {/* Card 6: Document Overlays */}
            <div className="group border border-[#1e1e1e] bg-[#0c0c0c] p-10 flex flex-col justify-between hover:border-[var(--gold)]/60 transition-all duration-500 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-[var(--gold)]/5 to-transparent pointer-events-none" />
              <div>
                <div className="w-14 h-14 border border-[#2d2d2d] bg-[#121212] flex items-center justify-center mb-8 text-[var(--gold)] group-hover:scale-110 transition-transform">
                  <FileText className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-medium text-white mb-3 group-hover:text-[var(--gold)] transition-colors">
                  Blueprint overlays
                </h3>
                <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                  Compare two revisions of structural PDFs side by side or
                  stacked with adjustable opacities. Highlight additions and
                  removals in design sheets instantly.
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#444] tracking-widest uppercase mt-10 block">
                /projects/:id/revision-overlay
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- METHODOLOGY: OUR APPROACH ---------------- */}
      <section
        id="approach"
        ref={legacySection.ref}
        className="py-40 bg-[#070707] relative overflow-hidden border-t border-[#1a1a1a]"
      >
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--carbon)_0%,transparent_100%)] opacity-50" />
          <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-transparent via-[#222] to-transparent" />
          <div className="absolute top-0 left-1/2 w-px h-full bg-gradient-to-b from-transparent via-[#222] to-transparent" />
          <div className="absolute top-0 left-3/4 w-px h-full bg-gradient-to-b from-transparent via-[#222] to-transparent" />
        </div>

        <div className="container max-w-7xl mx-auto px-8 relative">
          <div className="mb-28 flex flex-col md:flex-row md:items-end justify-between gap-8">
            <div>
              <span className="text-xs font-bold tracking-widest text-[var(--gold)] uppercase block mb-3">
                METHODOLOGY
              </span>
              <h2 className="text-4xl sm:text-5xl font-light text-white tracking-tight leading-none">
                Our Systemized
                <br />
                <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-[var(--gold)] to-[#ffe6b3]">
                  Approach
                </span>
              </h2>
            </div>
            <p className="text-base text-[var(--concrete)]/75 max-w-sm">
              We align field activities with back-office analytics instantly,
              eliminating operational friction.
            </p>
          </div>

          <div className="space-y-0">
            {[
              {
                number: "01",
                title: "Centralized Isolated Data",
                subtitle: "Single Source of Truth",
                description:
                  "Eliminate siloed files. All RFIs, permits, change orders, and daily logs are stored in partitioned tenant databases, ensuring strict isolation and sub-millisecond retrieval.",
                icon: Database,
              },
              {
                number: "02",
                title: "Role-Partitioned Portals",
                subtitle: "Targeted User Scope",
                description:
                  "Enforce secure access control. Subcontractors log field tasks while developer-owners review financial milestones, ensuring sensitive budgets remain secure.",
                icon: Lock,
              },
              {
                number: "03",
                title: "Compliance Automation",
                subtitle: "OSHA & Insurance Checklists",
                description:
                  "Mitigate litigation risk. The platform automatically blocks check runs for vendors with expired GL/WC insurance policies, and registers safety signatures.",
                icon: ShieldAlert,
              },
              {
                number: "04",
                title: "Clash & Overlay Analysis",
                subtitle: "BIM Sheets Verification",
                description:
                  "Stop structural clashes before framing. Stack engineering sheets in real-time and toggle 3D model overlays on-site using the mobile inspector portal.",
                icon: Layers,
              },
            ].map((item, i) => {
              const ItemIcon = item.icon;
              return (
                <div
                  key={i}
                  className={`group relative border-t border-[#1e1e1e] transition-all duration-1000 ${
                    legacySection.isInView
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-10"
                  }`}
                  style={{ transitionDelay: `${i * 150}ms` }}
                >
                  <div className="absolute inset-0 bg-[#0f0f0f]/40 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                  <div className="relative py-16 grid grid-cols-12 gap-8 items-center">
                    <div className="col-span-12 md:col-span-2">
                      <span className="text-6xl md:text-7xl font-bold text-zinc-800 group-hover:text-[var(--gold)]/40 transition-colors duration-500 tracking-tighter">
                        {item.number}
                      </span>
                    </div>

                    <div className="col-span-12 md:col-span-4">
                      <span className="text-[10px] font-bold text-[var(--gold)] tracking-widest uppercase block mb-2">
                        {item.subtitle}
                      </span>
                      <h3 className="text-2xl font-bold text-white group-hover:translate-x-2 transition-transform duration-500">
                        {item.title}
                      </h3>
                    </div>

                    <div className="col-span-12 md:col-span-4">
                      <p className="text-sm text-[var(--concrete)]/75 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="col-span-12 md:col-span-2 flex md:justify-end">
                      <div className="w-16 h-16 rounded-full border border-zinc-800 flex items-center justify-center text-zinc-500 group-hover:text-[var(--gold)] group-hover:border-[var(--gold)]/50 transition-all duration-500">
                        <ItemIcon className="w-6 h-6" />
                      </div>
                    </div>
                  </div>

                  {/* Highlight bar */}
                  <div className="absolute top-0 left-0 w-0 h-px bg-[var(--gold)] group-hover:w-32 transition-all duration-500" />
                </div>
              );
            })}
          </div>

          <div className="border-t border-[#1e1e1e]" />
        </div>
      </section>

      {/* ---------------- BILLION DOLLAR MINIMAL FOOTER ---------------- */}
      <footer className="relative bg-[#080808] pt-32 pb-16 overflow-hidden border-t border-[#1a1a1a]">
        {/* Subtle gridline elements */}
        <div className="absolute inset-0 pointer-events-none opacity-20">
          <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-zinc-800 to-transparent" />
          <div className="absolute top-0 left-1/2 w-px h-full bg-gradient-to-b from-zinc-800 to-transparent" />
          <div className="absolute top-0 left-3/4 w-px h-full bg-gradient-to-b from-zinc-800 to-transparent" />
        </div>

        {/* Glow */}
        <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-[var(--gold)]/5 rounded-full blur-[120px] pointer-events-none -translate-x-1/3 -translate-y-1/3" />

        <div className="container max-w-7xl mx-auto px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-16 lg:gap-8 mb-20">
            {/* Left Column: Big Brand Callout */}
            <div className="col-span-1 lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-2.5 px-3.5 py-1 bg-[#121212] border border-[#222] mb-6">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--gold)] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--gold)]"></span>
                  </span>
                  <span className="text-[10px] font-bold text-white tracking-widest uppercase">
                    Tenant Access Active
                  </span>
                </div>

                <h2 className="text-3xl sm:text-4xl xl:text-5xl font-light text-white tracking-tight mb-8 leading-none">
                  Build with
                  <br />
                  <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-[var(--gold)] to-[#ffd27f]">
                    Absolute Certainty.
                  </span>
                </h2>

                <p className="text-sm text-[var(--concrete)]/75 max-w-sm leading-relaxed mb-8">
                  Pillar provides developers and contractors the infrastructure
                  to synchronize BIM sheets, budget escrows, and labor
                  compliance under one isolated platform.
                </p>

                <form
                  onSubmit={handleSubscribe}
                  className="flex gap-2.5 max-w-md"
                >
                  <input
                    type="email"
                    required
                    placeholder="Corporate email address..."
                    value={subscribedEmail}
                    onChange={(e) => setSubscribedEmail(e.target.value)}
                    className="flex-1 bg-[#0f0f0f] border border-[#282828] text-xs px-4 py-3.5 text-white placeholder-zinc-600 focus:outline-none focus:border-[var(--gold)] font-mono"
                  />
                  <button
                    type="submit"
                    className="px-6 py-3.5 bg-[var(--gold)] hover:bg-[#cba86a] text-black font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    Subscribe
                  </button>
                </form>

                {subscriptionSuccess && (
                  <p className="text-[10px] text-emerald-400 font-mono mt-3">
                    ✓ Subscription request submitted. Welcome to the
                    intelligence circle.
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Simplified Minimal Footer Links */}
            <div className="col-span-1 lg:col-span-6 lg:col-start-7">
              <div className="grid grid-cols-3 gap-10">
                {/* Platform capabilities */}
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-widest text-[var(--gold)] border-b border-[#1b1b1b] pb-2 mb-4">
                    Platform
                  </h4>
                  <ul className="space-y-3 font-mono text-[11px] text-zinc-500">
                    <li>
                      <Link
                        to="/login"
                        className="hover:text-white transition-colors"
                      >
                        Modules Control
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/login"
                        className="hover:text-white transition-colors"
                      >
                        3D BIM Sync
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/login"
                        className="hover:text-white transition-colors"
                      >
                        Financial Escrow
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/login"
                        className="hover:text-white transition-colors"
                      >
                        Compliance Audit
                      </Link>
                    </li>
                  </ul>
                </div>

                {/* Technical / Resources */}
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-widest text-white border-b border-[#1b1b1b] pb-2 mb-4">
                    Resources
                  </h4>
                  <ul className="space-y-3 font-mono text-[11px] text-zinc-500">
                    <li>
                      <Link
                        to="/docs"
                        className="hover:text-white transition-colors"
                      >
                        Technical Docs
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/docs"
                        className="hover:text-white transition-colors"
                      >
                        API Reference
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/login"
                        className="hover:text-white transition-colors"
                      >
                        ERP Integrations
                      </Link>
                    </li>
                    <li>
                      <a
                        href="mailto:hello@divyanshusoni.com"
                        className="hover:text-white transition-colors"
                      >
                        System Support
                      </a>
                    </li>
                  </ul>
                </div>

                {/* Company details */}
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-widest text-white border-b border-[#1b1b1b] pb-2 mb-4">
                    Company
                  </h4>
                  <ul className="space-y-3 font-mono text-[11px] text-zinc-500">
                    <li>
                      <a
                        href="mailto:hello@divyanshusoni.com"
                        className="hover:text-white transition-colors"
                      >
                        About Pillar
                      </a>
                    </li>
                    <li>
                      <a
                        href="mailto:hello@divyanshusoni.com"
                        className="hover:text-white transition-colors"
                      >
                        Careers
                      </a>
                    </li>
                    <li>
                      <a
                        href="mailto:hello@divyanshusoni.com"
                        className="hover:text-white transition-colors"
                      >
                        Direct Inquiry
                      </a>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Status and Contact Card */}
              <div className="mt-12 p-6 border border-[#222] bg-[#0c0c0c] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div>
                  <span className="block text-[9px] text-[#555] font-bold tracking-widest uppercase mb-1">
                    Direct Inquiries
                  </span>
                  <a
                    href="mailto:hello@divyanshusoni.com"
                    className="text-xs text-[var(--gold)] font-mono hover:text-white transition-colors block"
                  >
                    hello@divyanshusoni.com
                  </a>
                </div>

                {/* System Status pulse */}
                <div className="flex items-center gap-2">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-400 tracking-widest uppercase">
                    All Systems Operational
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Branding & Details */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-10 border-t border-[#1b1b1b]">
            <div className="flex items-center gap-3">
              <img
                src="/logo-dark.png"
                alt="Pillar Logo"
                className="h-9 w-auto"
              />
              <span className="text-[10px] text-zinc-600 font-mono tracking-wider uppercase">
                © {new Date().getFullYear()} PILLAR CONSTRUCTION PLATFORM. ALL
                RIGHTS RESERVED.
              </span>
            </div>

            <div className="flex gap-8 font-mono text-[10px] text-zinc-600 uppercase tracking-widest">
              <a href="#" className="hover:text-white transition-colors">
                Privacy Policy
              </a>
              <a href="#" className="hover:text-white transition-colors">
                Terms of Service
              </a>
              <a href="#" className="hover:text-white transition-colors">
                Security Audit
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
