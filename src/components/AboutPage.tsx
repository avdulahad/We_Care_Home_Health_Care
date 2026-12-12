import { useState } from 'react';
import {
  ArrowRight, HeartHandshake, Lightbulb, ShieldCheck, Sparkles, UsersRound,
} from 'lucide-react';

const PRINCIPLES = [
  {
    title: 'Care should feel close',
    text: 'We bring dependable nursing support into the places people feel safest: their own homes.',
    icon: HeartHandshake,
  },
  {
    title: 'Every minute matters',
    text: 'Real availability, travel time, duty status, and qualifications work together before a visit is offered.',
    icon: Lightbulb,
  },
  {
    title: 'Trust is designed in',
    text: 'Patient ownership, doctor-only controls, audit trails, and clear reminders protect every step.',
    icon: ShieldCheck,
  },
];

export default function AboutPage() {
  const [activePrinciple, setActivePrinciple] = useState(0);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-deep-teal-900 px-6 py-12 text-white sm:px-12 sm:py-16">
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-teal-500/20 blur-2xl" />
        <div className="relative max-w-2xl">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-teal-200">
            <Sparkles className="h-4 w-4" /> Our mission
          </p>
          <h1 className="text-3xl font-semibold leading-tight sm:text-5xl">Better care, closer to home.</h1>
          <p className="mt-5 max-w-xl text-base leading-8 text-teal-50 sm:text-lg">
            CareSync helps families find the right nurse at the right time, while giving care teams the clarity to deliver thoughtful, continuous support.
          </p>
          <div className="mt-8 inline-flex items-center gap-2 rounded-full border border-teal-300/30 bg-white/10 px-4 py-2 text-sm font-medium text-teal-50">
            <span className="h-2 w-2 rounded-full bg-teal-300" /> Compassion, coordinated.
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="card flex flex-col justify-between">
          <div>
            <p className="eyebrow">The CareSync promise</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">A calmer way to coordinate home health.</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600">
              From the first request to the final follow-up, CareSync keeps patients, families, nurses, and doctors connected around the moments that matter.
            </p>
          </div>
          <div className="mt-8 flex items-center gap-3 border-t border-slate-100 pt-5 text-sm font-medium text-teal-700">
            <UsersRound className="h-5 w-5" /> Built for people, not paperwork.
          </div>
        </div>

        <div className="card">
          <p className="eyebrow">How we work</p>
          <div className="mt-4 space-y-2">
            {PRINCIPLES.map(({ title, text, icon: Icon }, index) => {
              const active = activePrinciple === index;
              return (
                <button
                  key={title}
                  type="button"
                  onClick={() => setActivePrinciple(index)}
                  className={`w-full rounded-2xl border p-4 text-left transition-all ${active ? 'border-teal-300 bg-teal-50 dark:border-teal-400 dark:bg-deep-teal-800' : 'border-slate-100 hover:border-teal-200 hover:bg-slate-50 dark:border-teal-800 dark:hover:border-teal-400 dark:hover:bg-deep-teal-800'}`}
                >
                  <span className="flex items-center gap-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-teal-600 text-white' : 'bg-teal-50 text-teal-700 dark:bg-teal-700 dark:text-teal-50'}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="flex-1 font-semibold text-slate-900 dark:text-teal-50">{title}</span>
                    <ArrowRight className={`h-4 w-4 transition-transform ${active ? 'translate-x-1 text-teal-600 dark:text-teal-200' : 'text-slate-300 dark:text-teal-300'}`} />
                  </span>
                  {active && <span className="mt-3 block pl-[52px] text-sm leading-6 text-slate-600 dark:text-teal-100">{text}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-teal-100 bg-teal-50/70 p-6 text-center sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-teal-700">Our motto</p>
        <p className="mt-3 text-2xl font-semibold text-deep-teal-900 sm:text-3xl">“When care is coordinated, confidence comes home.”</p>
      </section>
    </div>
  );
}
