import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowRight, Bot, CalendarCheck, CalendarPlus, ChevronDown, ChevronUp,
  ClipboardList, Loader2, MessageSquareHeart, Pill, RotateCcw, Send, ShieldAlert,
  Sparkles, Stethoscope, User, UtensilsCrossed,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate, formatTime } from '@/lib/format';
import type { BookingRequest, DietPlanItem, Medication, Nurse, Service } from '@/lib/types';

interface CareChatAssistantProps {
  userId: string;
  nurses: Nurse[];
  onBookVisit: () => void;
  onOpenSymptoms: () => void;
  onContactDoctor: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  streaming?: boolean;
}

const STARTER_PROMPTS = [
  {
    title: 'Explore nursing services',
    prompt: 'What nursing services are available at CareSync and what does each one include?',
    icon: Stethoscope,
  },
  {
    title: 'Help me choose a service',
    prompt: 'Can you help me figure out which home nursing service fits my situation?',
    icon: Sparkles,
  },
  {
    title: 'Prepare for a home visit',
    prompt: 'How should I prepare my home and paperwork before my nurse arrives?',
    icon: ClipboardList,
  },
  {
    title: 'Explain my diet plan',
    prompt: 'Please explain my doctor-provided diet plan, including foods to eat and foods to avoid.',
    icon: UtensilsCrossed,
  },
  {
    title: 'Review my medications',
    prompt: 'Walk me through my doctor-provided medication schedule and instructions.',
    icon: Pill,
  },
];

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={`${keyPrefix}-list`}
        className={`my-2 space-y-1.5 ps-5 ${isOrdered ? 'list-decimal' : 'list-disc'}`}
      >
        {listItems.map((item, i) => (
          <li key={i} className="leading-6">
            {renderInlineBold(item.text)}
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${idx}`);
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    const numMatch = line.match(/^\d+\.\s+(.+)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(`b-${idx}`);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    if (numMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(`b-${idx}`);
      listItems.push({ ordered: true, text: numMatch[1] });
      return;
    }

    flushList(`b-${idx}`);

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${idx}`} className="font-semibold mt-2.5 mb-1">
          {renderInlineBold(headingMatch[1])}
        </p>,
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="leading-6 [&:not(:first-child)]:mt-2">
        {renderInlineBold(line)}
      </p>,
    );
  });

  flushList('end');
  return <div className="text-sm">{blocks}</div>;
}

export default function CareChatAssistant({
  userId,
  nurses,
  onBookVisit,
  onOpenSymptoms,
  onContactDoctor,
}: CareChatAssistantProps) {
  const [services, setServices] = useState<Service[]>([]);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [dietPlans, setDietPlans] = useState<DietPlanItem[]>([]);
  const [contextLoading, setContextLoading] = useState(true);
  const [showContext, setShowContext] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function loadCareContext() {
      setContextLoading(true);
      const [svcRes, reqRes] = await Promise.all([
        supabase.from('services').select('*').eq('active', true).order('name'),
        supabase
          .from('booking_requests')
          .select('*')
          .eq('patient_user_id', userId)
          .in('status', ['booked', 'pending'])
          .order('scheduled_start', { ascending: true }),
      ]);

      if (!active) return;
      const loadedServices = (svcRes.data ?? []) as Service[];
      const loadedBookings = (reqRes.data ?? []) as BookingRequest[];
      setServices(loadedServices);
      setBookings(loadedBookings);

      if (loadedBookings.length > 0) {
        const careArrays = await Promise.all(
          loadedBookings.map(async (b) => {
            const [mRes, dRes] = await Promise.all([
              supabase.from('medications').select('*').eq('booking_request_id', b.id).order('created_at'),
              supabase.from('diet_plan_items').select('*').eq('booking_request_id', b.id).order('created_at'),
            ]);
            return {
              meds: (mRes.data ?? []) as Medication[],
              diet: (dRes.data ?? []) as DietPlanItem[],
            };
          }),
        );
        if (!active) return;
        setMedications(careArrays.flatMap((c) => c.meds));
        setDietPlans(careArrays.flatMap((c) => c.diet));
      } else {
        setMedications([]);
        setDietPlans([]);
      }
      setContextLoading(false);
    }
    loadCareContext();
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const nurseById = useMemo(
    () => Object.fromEntries(nurses.map((n) => [n.id, n.full_name])),
    [nurses],
  );
  const serviceById = useMemo(
    () => Object.fromEntries(services.map((s) => [s.id, s.name])),
    [services],
  );

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    setError(null);
    if (!overrideText) setInput('');

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const assistantId = `m-${Date.now() + 1}`;
    const historySnapshot = messages
      .filter((m) => !m.streaming && m.text.trim().length > 0)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'model', text: '', streaming: true },
    ]);
    setSending(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historySnapshot,
          context: {
            services: services.map((s) => ({
              name: s.name,
              description: s.description,
              duration_minutes: s.duration_minutes,
            })),
            bookings: bookings.map((b) => ({
              serviceName: serviceById[b.service_id] ?? 'Home visit',
              nurseName: b.assigned_nurse_id ? nurseById[b.assigned_nurse_id] ?? 'Assigned nurse' : 'Pending assignment',
              scheduledStart: b.scheduled_start
                ? `${formatDate(b.scheduled_start)} at ${formatTime(b.scheduled_start)}`
                : null,
              preferredDate: formatDate(b.preferred_date),
              status: b.status,
              address: b.address,
            })),
            medications: medications.map((m) => ({
              medicine_name: m.medicine_name,
              dosage: m.dosage,
              intake_time: m.intake_time,
              instructions: m.instructions,
            })),
            dietPlans: dietPlans.map((d) => ({
              category: d.category,
              food_name: d.food_name,
              meal_time: d.meal_time,
              reason: d.reason,
            })),
          },
        }),
      });

      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not reach the care assistant.');
      }

      if (!resp.body) {
        throw new Error('No response stream received.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload) as { text?: string; error?: string };
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (parsed.text) {
              accumulated += parsed.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: accumulated } : m)),
              );
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message !== 'Unexpected end of JSON input') {
              throw innerErr;
            }
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: m.text || 'I could not generate a response. Please try asking again.',
                streaming: false,
              }
            : m,
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      setError(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Assistant Header & Care Context */}
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
              <MessageSquareHeart className="w-6 h-6" />
            </span>
            <div>
              <p className="eyebrow">Personal Care Guide</p>
              <h1 className="text-2xl font-semibold text-slate-900 leading-tight">
                CareSync AI Assistant
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Ask about home healthcare, available nursing services, preparing for a visit, or your doctor-provided diet plan and medications.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => { setMessages([]); setError(null); }}
                disabled={sending}
                className="btn-ghost text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" /> New chat
              </button>
            )}
            <button type="button" onClick={onBookVisit} className="btn-primary text-xs">
              <CalendarPlus className="w-3.5 h-3.5" /> Book a visit
            </button>
          </div>
        </div>

        {/* Context Summary Strip */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Stethoscope className="w-3.5 h-3.5 text-teal-600" />
              {services.length} nursing services
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarCheck className="w-3.5 h-3.5 text-teal-600" />
              {contextLoading ? 'Loading visits…' : `${bookings.length} active visit${bookings.length === 1 ? '' : 's'}`}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Pill className="w-3.5 h-3.5 text-teal-600" />
              {medications.length} medication{medications.length === 1 ? '' : 's'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <UtensilsCrossed className="w-3.5 h-3.5 text-teal-600" />
              {dietPlans.length} diet item{dietPlans.length === 1 ? '' : 's'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowContext((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            {showContext ? 'Hide care summary' : 'View care summary'}
            {showContext ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showContext && (
          <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/50 p-4 text-xs space-y-3">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="font-semibold text-teal-900 mb-1.5 flex items-center gap-1.5">
                  <Pill className="w-3.5 h-3.5" /> Your doctor-provided medications
                </p>
                {medications.length === 0 ? (
                  <p className="text-slate-500">No medications recorded on your booked visits yet.</p>
                ) : (
                  <ul className="space-y-1 text-slate-700">
                    {medications.map((m) => (
                      <li key={m.id}>
                        <span className="font-medium text-slate-900">{m.medicine_name}</span> — {m.dosage} at {m.intake_time}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="font-semibold text-teal-900 mb-1.5 flex items-center gap-1.5">
                  <UtensilsCrossed className="w-3.5 h-3.5" /> Your doctor-provided diet plan
                </p>
                {dietPlans.length === 0 ? (
                  <p className="text-slate-500">No diet plan items recorded on your booked visits yet.</p>
                ) : (
                  <ul className="space-y-1 text-slate-700">
                    {dietPlans.map((d) => (
                      <li key={d.id}>
                        <span className={`font-medium ${d.category === 'avoid' ? 'text-red-700' : 'text-teal-800'}`}>
                          {d.category === 'avoid' ? 'Avoid:' : 'Eat:'}
                        </span>{' '}
                        {d.food_name}{d.meal_time ? ` (${d.meal_time})` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Chat Container */}
      <div className="card !p-0 overflow-hidden flex flex-col">
        <div className="p-5 sm:p-6 space-y-5 min-h-[380px] max-h-[540px] overflow-y-auto">
          {messages.length === 0 ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50/50 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                  <Bot className="w-5 h-5" />
                </span>
                <div className="text-sm text-slate-700 leading-6">
                  <p className="font-semibold text-slate-900">Hello! How can I help with your home care today?</p>
                  <p className="mt-1">
                    Choose a topic below or type your own question. I can explain CareSync&apos;s nursing services, help you select the right visit, share visit prep tips, and walk through your doctor&apos;s diet plan and medication instructions.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map(({ title, prompt, icon: Icon }) => (
                  <button
                    key={title}
                    type="button"
                    disabled={sending}
                    onClick={() => sendMessage(prompt)}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-teal-300 hover:bg-teal-50/40"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-slate-900">{title}</span>
                      <span className="mt-0.5 block text-xs text-slate-500 line-clamp-2">{prompt}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0 text-slate-300 mt-1" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((m) => {
                const isUser = m.role === 'user';
                return (
                  <div key={m.id} className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                    {!isUser && (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white mt-0.5">
                        <Bot className="w-4 h-4" />
                      </span>
                    )}
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-50 border border-slate-200 text-slate-800'
                      }`}
                    >
                      {isUser ? (
                        <p className="text-sm leading-6 whitespace-pre-line">{m.text}</p>
                      ) : m.text ? (
                        <FormattedText text={m.text} />
                      ) : (
                        <span className="inline-flex items-center gap-2 text-sm text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin" /> Thinking…
                        </span>
                      )}
                    </div>
                    {isUser && (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700 mt-0.5">
                        <User className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                );
              })}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Ask about nursing services, preparing for your visit, or your medication & diet instructions…"
              className="input flex-1 resize-none min-h-[46px] max-h-32"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="btn-primary h-[46px] shrink-0"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              General care guidance only — contact your doctor before changing any medication or call 911 for emergencies.
            </span>
            <div className="flex items-center gap-3">
              <button type="button" onClick={onOpenSymptoms} className="font-medium text-teal-700 hover:underline">
                Symptom Check
              </button>
              <button type="button" onClick={onContactDoctor} className="font-medium text-teal-700 hover:underline">
                Contact Doctor
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
