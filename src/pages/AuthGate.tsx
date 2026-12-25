import { ArrowRight, ShieldCheck, Database, Smartphone, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ErrorBanner } from '../components/ui/Primitives.tsx';

export function AuthGate() {
  const { signIn, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F4] flex flex-col lg:flex-row">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:w-[54%] min-h-[260px] lg:min-h-screen overflow-hidden flex flex-col justify-between p-6 lg:p-12 bg-[#080A09]">
        <img
          src="/src/assets/images/careeros_auth_hero_1798127088976.jpg"
          alt="Obsidian geometric CareerOS sculpture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D0C] via-[#0B0D0C]/45 to-[#0B0D0C]/35" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/src/assets/images/careeros_app_icon_1798127087840.jpg"
            alt="CareerOS emblem"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover"
          />
          <span className="font-display text-xl font-bold tracking-tight">CareerOS</span>
        </div>

        <div className="relative z-10 mt-16 lg:mt-0 max-w-lg">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.1] text-[#F4F6F4]">
            Every Skill. Every Project. Every Achievement. One Journey.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[#A4AEA6] leading-relaxed">
            A private personal career operating system that preserves your verified growth across learning, projects, skills, opportunities, communication, and resumes.
          </p>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md">
          <h2 className="font-display text-2xl font-bold tracking-tight">Sign in to your workspace</h2>
          <p className="mt-2 text-sm text-[#9AA39C]">
            Use your Google account to access your private career database across desktop and mobile.
          </p>

          {authError && (
            <div className="mt-5">
              <ErrorBanner message={authError} />
            </div>
          )}

          <button
            onClick={signIn}
            className="mt-6 w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-[#a9f24e] active:scale-[0.98] transition cursor-pointer"
          >
            <span>Continue with Google</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="mt-10 pt-8 border-t border-[#202621] space-y-4">
            {[
              {
                icon: Database,
                title: 'Zero fabricated metrics',
                desc: 'Every chart, streak, and analytics report is calculated strictly from records you log.',
              },
              {
                icon: ShieldCheck,
                title: 'Private ownership',
                desc: 'All personal records live in PostgreSQL scoped exclusively to your verified account.',
              },
              {
                icon: Smartphone,
                title: 'Offline-ready capture',
                desc: 'Install as a mobile app and queue activity drafts offline for seamless sync later.',
              },
              {
                icon: Sparkles,
                title: 'Grounded AI career drafts',
                desc: 'Generate skill-gap reviews and resume bullets strictly from your saved history.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#151A16] border border-[#242B25] flex items-center justify-center text-[#B9FF62] shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[#F4F6F4]">{item.title}</div>
                    <div className="text-xs text-[#8C968E] mt-0.5">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
