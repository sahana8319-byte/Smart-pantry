import React from 'react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  QrCode,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { AuthScreenMode } from '../types/pantry';

interface LandingPageProps {
  onOpenAuth: (mode: AuthScreenMode) => void;
  onEnterDemo: () => void;
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Buy groceries',
    description: 'Shop at your supermarket or neighborhood grocer and keep your printed or digital receipt.',
  },
  {
    step: '02',
    title: 'Scan grocery bill QR code',
    description: 'Use your camera or upload a bill image to decode structured QR data or extract items with Gemini AI.',
  },
  {
    step: '03',
    title: 'Import purchased products',
    description: 'Verify quantities, storage locations, and dates before confirming items into your personal pantry.',
  },
  {
    step: '04',
    title: 'Track expiry dates',
    description: 'Monitor manufacturer dates separately from estimated fresh-produce windows across fridge, freezer, and shelf.',
  },
  {
    step: '05',
    title: 'Receive reminders',
    description: 'Get timely alerts 7 days, 3 days, 1 day before, and on the expiry date so nothing spoils unnoticed.',
  },
  {
    step: '06',
    title: 'Reduce food waste',
    description: 'Cook expiring ingredients first with tailored recipe suggestions and track household waste reduction.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAuth, onEnterDemo }) => {
  return (
    <div className="min-h-screen bg-[#F8F9F7] text-[#141D16]">
      {/* Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-30 border-b border-[#E3E7E1] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#141D16] whitespace-nowrap shrink-0 font-display"
          >
            <BrandMark size={28} />
            <span>Smart Pantry</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B584E]">
            <a
              href="#how-it-works"
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#features"
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#waste-impact"
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
            >
              Waste Impact
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Login
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D]"
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-semibold tracking-wide text-[#14532D]">
                Smart Pantry · Grocery Expiry & Receipt Intelligence
              </p>
              <h1
                className="mt-4 font-display font-bold tracking-tight text-[#141D16] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)', textWrap: 'balance' }}
              >
                Never Forget Your Groceries Again
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4B584E] sm:text-lg">
                Scan grocery bill QR codes or upload receipts, confirm extracted products and
                expiry dates, and receive proactive reminders before fresh food spoils in your
                refrigerator or pantry.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-6 py-3 text-sm font-semibold text-white hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Get Started Free
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#D4DDD1] bg-white px-5 py-3 text-sm font-semibold text-[#141D16] hover:bg-[#F0F7F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Login to Account
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-3 text-sm font-medium text-[#14532D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Demo Workspace
                </button>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-6 border-t border-[#E3E7E1] pt-6 max-w-lg">
                <div>
                  <div className="font-mono text-xl font-semibold text-[#141D16] tabular-nums">
                    4 Intervals
                  </div>
                  <p className="mt-1 text-xs text-[#4B584E]">7d, 3d, 1d &amp; expiry-day alerts</p>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold text-[#141D16] tabular-nums">
                    QR + AI
                  </div>
                  <p className="mt-1 text-xs text-[#4B584E]">Receipt QR &amp; bill extraction</p>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold text-[#141D16] tabular-nums">
                    100% Private
                  </div>
                  <p className="mt-1 text-xs text-[#4B584E]">User-isolated pantry records</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] overflow-hidden rounded-2xl border border-[#E3E7E1] bg-white">
                <img
                  src="/src/assets/images/hero_smart_pantry_1795351070898.jpg"
                  alt="Organized modern kitchen countertop with fresh produce, glass jars, milk bottle, grocery receipt, and smartphone"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6 text-white">
                  <p className="text-xs font-medium text-emerald-200">
                    Receipt to Pantry · Verified Before Saving
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    Every scanned receipt opens an editable review table so dates and storage
                    locations stay accurate.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works: 6-step visual workflow */}
        <section id="how-it-works" className="border-t border-[#E3E7E1] bg-white py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold tracking-wide text-[#14532D]">
                  How It Works
                </p>
                <h2
                  className="mt-2 font-display text-3xl font-bold tracking-tight text-[#141D16]"
                  style={{ textWrap: 'balance' }}
                >
                  From checkout receipt to zero-waste kitchen in six clear steps
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#4B584E]">
                  Instead of typing every grocery item manually, Smart Pantry decodes supported
                  receipt QR formats or extracts bill rows with Gemini AI, keeps manufacturer
                  expiry dates distinct from produce freshness estimates, and alerts you early.
                </p>
                <div className="mt-6 overflow-hidden rounded-xl border border-[#E3E7E1] bg-[#F8F9F7]">
                  <img
                    src="/src/assets/images/workflow_qr_scan_1795351070892.jpg"
                    alt="Scanning a grocery receipt QR code with a smartphone on a kitchen table"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
                {WORKFLOW_STEPS.map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-5"
                  >
                    <div className="font-mono text-xs font-semibold text-[#14532D]">
                      {item.step}
                    </div>
                    <h3 className="mt-2 font-display text-base font-semibold text-[#141D16]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#4B584E]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Main Features Asymmetric Showcase */}
        <section id="features" className="border-t border-[#E3E7E1] bg-[#F8F9F7] py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#14532D]">
                Core Capabilities
              </p>
              <h2
                className="mt-2 font-display text-3xl font-bold tracking-tight text-[#141D16]"
                style={{ textWrap: 'balance' }}
              >
                Built for honest data accuracy and everyday household kitchens
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-[#E3E7E1] bg-white p-6 lg:col-span-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                    <QrCode className="h-4 w-4" />
                    <span>01. Receipt QR &amp; Gemini AI Bill Reader</span>
                  </div>
                  <h3 className="mt-3 font-display text-xl font-bold text-[#141D16]">
                    Scan QR receipts, generate test bills, or parse printed bills
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B584E]">
                    Includes camera and image-upload QR decoding, duplicate bill prevention, clear
                    rejection of payment-only QR codes, and structured Gemini AI extraction that
                    never invents packaged expiry dates.
                  </p>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-4">
                  <img
                    src="/src/assets/images/pantry_fresh_produce_1795351070283.jpg"
                    alt="Fresh apples, tomatoes, and bananas stored in kitchen baskets"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full rounded-xl border border-[#E3E7E1] object-cover"
                  />
                  <img
                    src="/src/assets/images/pantry_dairy_staples_1795351069712.jpg"
                    alt="Glass milk bottle, fresh yogurt bowl, artisan bread, and basmati rice jar"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full rounded-xl border border-[#E3E7E1] object-cover"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:col-span-5">
                <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                    <CalendarClock className="h-4 w-4" />
                    <span>02. Expiry Calendar &amp; Bucket Tracking</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B584E]">
                    Automatic grouping for expiring today, tomorrow, within 3 days, within 7 days,
                    and expired items—plus a visual monthly expiry calendar.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                    <Bell className="h-4 w-4" />
                    <span>03. Multi-Interval Reminders</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B584E]">
                    Configurable reminders at 7 days, 3 days, 1 day, and expiry day with
                    duplicate-alert prevention and notification history.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                    <ChefHat className="h-4 w-4" />
                    <span>04. Expiring-First Recipe Ideas</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B584E]">
                    Prioritizes safe, active ingredients nearing expiry while strictly excluding
                    expired items from meal suggestions.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Benefits of Reducing Food Waste */}
        <section id="waste-impact" className="border-t border-[#E3E7E1] bg-white py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="rounded-2xl border border-[#E3E7E1] bg-[#14532D] p-8 text-white lg:p-12">
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7">
                  <p className="text-xs font-semibold tracking-wide text-emerald-200">
                    Why Reduce Household Food Waste
                  </p>
                  <h2
                    className="mt-2 font-display text-3xl font-bold tracking-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    Keep fresh food on your table instead of the bin
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-emerald-100/90 max-w-2xl">
                    Most household spoilage happens because items get pushed to the back of the
                    refrigerator or shelf. Clear visibility into upcoming expiry dates helps
                    families consume dairy, produce, and baked goods in time.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5">
                  <div className="rounded-xl bg-white/10 p-4 border border-white/15">
                    <TrendingDown className="h-5 w-5 text-emerald-200" />
                    <div className="mt-2 font-display text-base font-semibold">
                      Prevent Forgotten Spoilage
                    </div>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Sort groceries by nearest expiry date and storage zone.
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/15">
                    <Sparkles className="h-5 w-5 text-emerald-200" />
                    <div className="mt-2 font-display text-base font-semibold">
                      Smarter Meal Planning
                    </div>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Turn 3-day milk, curd, tomatoes, and bananas into dinner tonight.
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/15">
                    <CheckCircle2 className="h-5 w-5 text-emerald-200" />
                    <div className="mt-2 font-display text-base font-semibold">
                      Honest Savings Estimates
                    </div>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Track consumed vs. expired value transparently without inflated claims.
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/15">
                    <ShieldCheck className="h-5 w-5 text-emerald-200" />
                    <div className="mt-2 font-display text-base font-semibold">
                      Clear Date Provenance
                    </div>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Know whether a date is manufacturer-printed or a freshness estimate.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-white/15 pt-6">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-[#14532D] hover:bg-emerald-50 transition-colors cursor-pointer"
                >
                  Create Your Pantry Account
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Open Live Demo Preview
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E3E7E1] bg-[#F8F9F7] py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BrandMark size={24} />
            <span className="font-display text-sm font-semibold text-[#141D16]">
              Smart Pantry – AI Grocery Expiry Tracker
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#4B584E]">
            <a href="#how-it-works" className="hover:text-[#14532D]">
              How It Works
            </a>
            <a href="#features" className="hover:text-[#14532D]">
              Features
            </a>
            <a href="#waste-impact" className="hover:text-[#14532D]">
              Waste Impact
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#14532D] cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
