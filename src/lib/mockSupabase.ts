import type { Session, SupabaseClient, User } from '@supabase/supabase-js';

interface ServiceRow {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  buffer_minutes: number;
  active: boolean;
  created_at: string;
}

interface NurseRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  location: string;
  active: boolean;
  on_duty: boolean;
  default_travel_minutes: number;
  created_at: string;
}

interface NurseServiceRow {
  nurse_id: string;
  service_id: string;
}

interface NurseScheduleRow {
  id: string;
  nurse_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
}

interface NurseTimeOffRow {
  id: string;
  nurse_id: string;
  starts_on: string;
  ends_on: string;
  reason: string | null;
}

interface AppointmentRow {
  id: string;
  nurse_id: string;
  service_id: string;
  booking_request_id: string | null;
  scheduled_start: string;
  scheduled_end: string;
  location: string;
  address: string | null;
  status: 'confirmed' | 'completed' | 'cancelled' | 'rejected';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface BookingRequestRow {
  id: string;
  service_id: string;
  location: string;
  address: string | null;
  preferred_date: string;
  preferred_start: string;
  preferred_end: string;
  patient_name: string;
  patient_phone: string | null;
  patient_email: string | null;
  patient_user_id: string | null;
  notes: string | null;
  status: 'pending' | 'booked' | 'no_availability' | 'rejected' | 'cancelled' | 'completed';
  assigned_nurse_id: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  created_at: string;
  updated_at: string;
}

interface MedicationRow {
  id: string;
  booking_request_id: string;
  medicine_name: string;
  dosage: string;
  intake_time: string;
  instructions: string | null;
  created_at: string;
}

interface DietPlanItemRow {
  id: string;
  booking_request_id: string;
  category: 'include' | 'avoid';
  food_name: string;
  meal_time: string | null;
  reason: string | null;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  active: boolean;
  created_at: string;
}

interface EmergencyAlertRow {
  id: string;
  patient_user_id: string;
  patient_email: string | null;
  patient_name: string | null;
  address: string | null;
  message: string | null;
  nurse_id: string | null;
  status: 'open' | 'resolved';
  created_at: string;
}

interface StoredAccount {
  id: string;
  email: string;
  password: string;
  role: 'patient' | 'doctor';
}

interface MockDb {
  services: ServiceRow[];
  nurses: NurseRow[];
  nurse_services: NurseServiceRow[];
  nurse_schedules: NurseScheduleRow[];
  nurse_time_off: NurseTimeOffRow[];
  appointments: AppointmentRow[];
  booking_requests: BookingRequestRow[];
  medications: MedicationRow[];
  diet_plan_items: DietPlanItemRow[];
  audit_log: AuditLogRow[];
  announcements: AnnouncementRow[];
  emergency_alerts: EmergencyAlertRow[];
  accounts: StoredAccount[];
  currentUserId: string | null;
  adminAccessCode: string;
}

type TableRowMap = {
  services: ServiceRow;
  nurses: NurseRow;
  nurse_services: NurseServiceRow;
  nurse_schedules: NurseScheduleRow;
  nurse_time_off: NurseTimeOffRow;
  appointments: AppointmentRow;
  booking_requests: BookingRequestRow;
  medications: MedicationRow;
  diet_plan_items: DietPlanItemRow;
  audit_log: AuditLogRow;
  announcements: AnnouncementRow;
  emergency_alerts: EmergencyAlertRow;
};

type TableName = keyof TableRowMap;

const STORAGE_KEY = 'caresync-local-store-v1';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function localToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fromMinutes(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function makeLocalIso(dateStr: string, hhmm: string): string {
  return `${dateStr}T${hhmm.slice(0, 5)}:00`;
}

function parseMs(ts: string): number {
  return new Date(ts).getTime();
}

function createSeedDb(): MockDb {
  const nowIso = new Date().toISOString();
  const tomorrow = addDays(localToday(), 1);
  const nextWeekMonday = addDays(localToday(), 7);
  const nextWeekWed = addDays(localToday(), 9);

  const svcIds = {
    wound: '11111111-1111-4111-8111-111111111101',
    elderly: '11111111-1111-4111-8111-111111111102',
    postOp: '11111111-1111-4111-8111-111111111103',
    injection: '11111111-1111-4111-8111-111111111104',
    physio: '11111111-1111-4111-8111-111111111105',
    vitals: '11111111-1111-4111-8111-111111111106',
  };

  const services: ServiceRow[] = [
    { id: svcIds.wound, name: 'Wound Care', description: 'Dressing changes and wound assessment at home', duration_minutes: 45, buffer_minutes: 20, active: true, created_at: nowIso },
    { id: svcIds.elderly, name: 'Elderly Care', description: 'Assistance with daily activities and companionship', duration_minutes: 90, buffer_minutes: 30, active: true, created_at: nowIso },
    { id: svcIds.postOp, name: 'Post-Operative Care', description: 'Post-surgery monitoring and support', duration_minutes: 60, buffer_minutes: 25, active: true, created_at: nowIso },
    { id: svcIds.injection, name: 'Injection Administration', description: 'Medication injections at home', duration_minutes: 20, buffer_minutes: 10, active: true, created_at: nowIso },
    { id: svcIds.physio, name: 'Physiotherapy Session', description: 'Guided rehabilitation exercises', duration_minutes: 60, buffer_minutes: 20, active: true, created_at: nowIso },
    { id: svcIds.vitals, name: 'Vitals Check', description: 'Blood pressure, pulse and general check-up', duration_minutes: 30, buffer_minutes: 10, active: true, created_at: nowIso },
  ];

  const nurseIds = {
    amara: '22222222-2222-4222-8222-222222222201',
    david: '22222222-2222-4222-8222-222222222202',
    priya: '22222222-2222-4222-8222-222222222203',
    sofia: '22222222-2222-4222-8222-222222222204',
    jonas: '22222222-2222-4222-8222-222222222205',
    leila: '22222222-2222-4222-8222-222222222206',
    marcus: '22222222-2222-4222-8222-222222222207',
    hana: '22222222-2222-4222-8222-222222222208',
  };

  const nurses: NurseRow[] = [
    { id: nurseIds.amara, full_name: 'Amara Okafor', phone: '555-0101', email: 'amara.okafor@caresync.health', location: 'Central', active: true, on_duty: true, default_travel_minutes: 15, created_at: nowIso },
    { id: nurseIds.david, full_name: 'David Chen', phone: '555-0102', email: 'david.chen@caresync.health', location: 'Central', active: true, on_duty: true, default_travel_minutes: 20, created_at: nowIso },
    { id: nurseIds.priya, full_name: 'Priya Raman', phone: '555-0103', email: 'priya.raman@caresync.health', location: 'Central', active: true, on_duty: true, default_travel_minutes: 15, created_at: nowIso },
    { id: nurseIds.sofia, full_name: 'Sofia Marques', phone: '555-0104', email: 'sofia.marques@caresync.health', location: 'North', active: true, on_duty: true, default_travel_minutes: 25, created_at: nowIso },
    { id: nurseIds.jonas, full_name: 'Jonas Weber', phone: '555-0105', email: 'jonas.weber@caresync.health', location: 'North', active: true, on_duty: true, default_travel_minutes: 20, created_at: nowIso },
    { id: nurseIds.leila, full_name: 'Leila Haddad', phone: '555-0106', email: 'leila.haddad@caresync.health', location: 'South', active: true, on_duty: true, default_travel_minutes: 20, created_at: nowIso },
    { id: nurseIds.marcus, full_name: 'Marcus Bell', phone: '555-0107', email: 'marcus.bell@caresync.health', location: 'South', active: true, on_duty: true, default_travel_minutes: 30, created_at: nowIso },
    { id: nurseIds.hana, full_name: 'Hana Suzuki', phone: '555-0108', email: 'hana.suzuki@caresync.health', location: 'South', active: true, on_duty: true, default_travel_minutes: 20, created_at: nowIso },
  ];

  const nurse_services: NurseServiceRow[] = [
    { nurse_id: nurseIds.amara, service_id: svcIds.wound },
    { nurse_id: nurseIds.amara, service_id: svcIds.vitals },
    { nurse_id: nurseIds.amara, service_id: svcIds.injection },
    { nurse_id: nurseIds.david, service_id: svcIds.wound },
    { nurse_id: nurseIds.david, service_id: svcIds.postOp },
    { nurse_id: nurseIds.david, service_id: svcIds.physio },
    { nurse_id: nurseIds.priya, service_id: svcIds.elderly },
    { nurse_id: nurseIds.priya, service_id: svcIds.vitals },
    { nurse_id: nurseIds.sofia, service_id: svcIds.elderly },
    { nurse_id: nurseIds.sofia, service_id: svcIds.wound },
    { nurse_id: nurseIds.jonas, service_id: svcIds.physio },
    { nurse_id: nurseIds.jonas, service_id: svcIds.postOp },
    { nurse_id: nurseIds.leila, service_id: svcIds.injection },
    { nurse_id: nurseIds.leila, service_id: svcIds.vitals },
    { nurse_id: nurseIds.marcus, service_id: svcIds.postOp },
    { nurse_id: nurseIds.marcus, service_id: svcIds.elderly },
    { nurse_id: nurseIds.hana, service_id: svcIds.wound },
    { nurse_id: nurseIds.hana, service_id: svcIds.vitals },
    { nurse_id: nurseIds.hana, service_id: svcIds.physio },
  ];

  const nurse_schedules: NurseScheduleRow[] = [];
  const addWeekdays = (nurse_id: string, start_time: string, end_time: string, days = [1, 2, 3, 4, 5]) => {
    days.forEach((weekday) => {
      nurse_schedules.push({ id: uuid(), nurse_id, weekday, start_time, end_time });
    });
  };
  addWeekdays(nurseIds.amara, '08:00:00', '16:00:00');
  addWeekdays(nurseIds.david, '09:00:00', '17:00:00');
  addWeekdays(nurseIds.priya, '10:00:00', '18:00:00');
  addWeekdays(nurseIds.sofia, '08:00:00', '15:00:00');
  addWeekdays(nurseIds.jonas, '09:00:00', '17:00:00', [1, 2, 3, 4, 5]);
  addWeekdays(nurseIds.jonas, '09:00:00', '13:00:00', [6]);
  addWeekdays(nurseIds.leila, '08:00:00', '16:00:00');
  addWeekdays(nurseIds.marcus, '12:00:00', '20:00:00');
  addWeekdays(nurseIds.hana, '09:00:00', '17:00:00');

  const nurse_time_off: NurseTimeOffRow[] = [
    {
      id: uuid(),
      nurse_id: nurseIds.amara,
      starts_on: nextWeekMonday,
      ends_on: nextWeekWed,
      reason: 'Approved annual leave',
    },
  ];

  const appointments: AppointmentRow[] = [
    {
      id: '33333333-3333-4333-8333-333333333301',
      nurse_id: nurseIds.david,
      service_id: svcIds.wound,
      booking_request_id: null,
      scheduled_start: makeLocalIso(tomorrow, '10:00'),
      scheduled_end: makeLocalIso(tomorrow, '10:45'),
      location: 'Central',
      address: '24 Maple Street',
      status: 'confirmed',
      notes: 'Existing scheduled visit',
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: '33333333-3333-4333-8333-333333333302',
      nurse_id: nurseIds.david,
      service_id: svcIds.postOp,
      booking_request_id: null,
      scheduled_start: makeLocalIso(tomorrow, '13:00'),
      scheduled_end: makeLocalIso(tomorrow, '14:00'),
      location: 'Central',
      address: '88 Oak Avenue',
      status: 'confirmed',
      notes: 'Existing scheduled visit',
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const announcements: AnnouncementRow[] = [
    {
      id: '44444444-4444-4444-8444-444444444401',
      title: 'Welcome to CareSync Home Health',
      body: 'Book home nursing visits online, review your medications and diet plan in My Bookings, and reach your nurse immediately via Emergency.',
      active: true,
      created_at: nowIso,
    },
  ];

  return {
    services,
    nurses,
    nurse_services,
    nurse_schedules,
    nurse_time_off,
    appointments,
    booking_requests: [],
    medications: [],
    diet_plan_items: [],
    audit_log: [],
    announcements,
    emergency_alerts: [],
    accounts: [],
    currentUserId: null,
    adminAccessCode: 'CARESYNC-DOCTOR',
  };
}

function loadDb(): MockDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as MockDb;
    }
  } catch {
    // ignore storage errors
  }
  const seed = createSeedDb();
  saveDb(seed);
  return seed;
}

function saveDb(db: MockDb): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage errors
  }
}

export function createMockSupabaseClient(): SupabaseClient {
  let db = loadDb();
  const authListeners = new Set<(event: string, session: Session | null) => void>();

  function getCurrentAccount(): StoredAccount | null {
    if (!db.currentUserId) return null;
    return db.accounts.find((a) => a.id === db.currentUserId) ?? null;
  }

  function makeSession(account: StoredAccount | null): Session | null {
    if (!account) return null;
    const user: User = {
      id: account.id,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: account.email,
      role: 'authenticated',
    };
    return {
      access_token: `mock-token-${account.id}`,
      refresh_token: `mock-refresh-${account.id}`,
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
      user,
    };
  }

  function notifyAuth(event: string) {
    const session = makeSession(getCurrentAccount());
    authListeners.forEach((cb) => cb(event, session));
  }

  function findAvailableSlots(params: {
    p_service_id: string;
    p_location: string;
    p_date: string;
    p_start: string;
    p_end: string;
    excludeBookingRequestId?: string;
  }) {
    const svc = db.services.find((s) => s.id === params.p_service_id && s.active);
    if (!svc) return [];

    const dur = svc.duration_minutes;
    const buf = svc.buffer_minutes;
    const startMin = toMinutes(params.p_start);
    const endMin = toMinutes(params.p_end);
    const weekday = new Date(`${params.p_date}T00:00:00`).getDay();

    const qualifiedNurseIds = new Set(
      db.nurse_services.filter((ns) => ns.service_id === params.p_service_id).map((ns) => ns.nurse_id),
    );
    const eligibleNurses = db.nurses.filter(
      (n) => n.active && n.on_duty && qualifiedNurseIds.has(n.id),
    );

    const results: { nurse_id: string; nurse_name: string; slot_start: string; slot_end: string }[] = [];

    for (let candMin = startMin; candMin + dur <= endMin; candMin += 30) {
      const candStartStr = fromMinutes(candMin);
      const candEndStr = fromMinutes(candMin + dur);
      const candStartIso = makeLocalIso(params.p_date, candStartStr);
      const candEndIso = makeLocalIso(params.p_date, candEndStr);
      const candStartMs = parseMs(candStartIso);
      const candEndMs = parseMs(candEndIso);

      for (const n of eligibleNurses) {
        const hasSchedule = db.nurse_schedules.some(
          (s) =>
            s.nurse_id === n.id &&
            s.weekday === weekday &&
            toMinutes(s.start_time) <= candMin &&
            toMinutes(s.end_time) >= candMin + dur,
        );
        if (!hasSchedule) continue;

        const onLeave = db.nurse_time_off.some(
          (t) => t.nurse_id === n.id && params.p_date >= t.starts_on && params.p_date <= t.ends_on,
        );
        if (onLeave) continue;

        const travelMs = n.default_travel_minutes * 60_000;
        const bufMs = buf * 60_000;
        const candWinStart = candStartMs - travelMs;
        const candWinEnd = candEndMs + bufMs;

        const hasApptConflict = db.appointments.some((a) => {
          if (a.nurse_id !== n.id) return false;
          if (a.status !== 'confirmed' && a.status !== 'completed') return false;
          if (params.excludeBookingRequestId && a.booking_request_id === params.excludeBookingRequestId) {
            return false;
          }
          const aStart = parseMs(a.scheduled_start) - travelMs;
          const aEnd = parseMs(a.scheduled_end) + bufMs + travelMs;
          return aStart < candWinEnd && aEnd > candWinStart;
        });
        if (hasApptConflict) continue;

        const hasBookingConflict = db.booking_requests.some((br) => {
          if (br.assigned_nurse_id !== n.id || br.status !== 'booked') return false;
          if (!br.scheduled_start || !br.scheduled_end) return false;
          if (params.excludeBookingRequestId && br.id === params.excludeBookingRequestId) return false;
          const bStart = parseMs(br.scheduled_start) - travelMs;
          const bEnd = parseMs(br.scheduled_end) + bufMs + travelMs;
          return bStart < candWinEnd && bEnd > candWinStart;
        });
        if (hasBookingConflict) continue;

        results.push({
          nurse_id: n.id,
          nurse_name: n.full_name,
          slot_start: candStartIso,
          slot_end: candEndIso,
        });
      }
    }

    results.sort((a, b) => {
      if (a.slot_start !== b.slot_start) return a.slot_start.localeCompare(b.slot_start);
      return a.nurse_name.localeCompare(b.nurse_name);
    });

    return results;
  }

  function countNurseAvailability(params: {
    p_service_id: string;
    p_location: string;
    p_date: string;
    p_start: string;
    p_end: string;
  }) {
    const qualifiedNurseIds = new Set(
      db.nurse_services.filter((ns) => ns.service_id === params.p_service_id).map((ns) => ns.nurse_id),
    );
    const qualifiedNurses = db.nurses.filter((n) => n.active && qualifiedNurseIds.has(n.id));
    const total_count = qualifiedNurses.length;
    const weekday = new Date(`${params.p_date}T00:00:00`).getDay();
    const pStartMin = toMinutes(params.p_start);
    const pEndMin = toMinutes(params.p_end);
    const winStartMs = parseMs(makeLocalIso(params.p_date, params.p_start));
    const winEndMs = parseMs(makeLocalIso(params.p_date, params.p_end));

    let available_count = 0;
    let busy_count = 0;
    let off_duty_count = 0;

    for (const n of qualifiedNurses) {
      if (!n.on_duty) {
        off_duty_count++;
        continue;
      }
      const onLeave = db.nurse_time_off.some(
        (t) => t.nurse_id === n.id && params.p_date >= t.starts_on && params.p_date <= t.ends_on,
      );
      if (onLeave) {
        off_duty_count++;
        continue;
      }
      const hasSched = db.nurse_schedules.some(
        (s) =>
          s.nurse_id === n.id &&
          s.weekday === weekday &&
          toMinutes(s.start_time) <= pStartMin &&
          toMinutes(s.end_time) >= pEndMin,
      );
      if (!hasSched) {
        off_duty_count++;
        continue;
      }
      const isBusy =
        db.appointments.some(
          (a) =>
            a.nurse_id === n.id &&
            (a.status === 'confirmed' || a.status === 'completed') &&
            parseMs(a.scheduled_start) < winEndMs &&
            parseMs(a.scheduled_end) > winStartMs,
        ) ||
        db.booking_requests.some(
          (br) =>
            br.assigned_nurse_id === n.id &&
            br.status === 'booked' &&
            br.scheduled_start &&
            br.scheduled_end &&
            parseMs(br.scheduled_start) < winEndMs &&
            parseMs(br.scheduled_end) > winStartMs,
        );

      if (isBusy) busy_count++;
      else available_count++;
    }

    return [{ available_count, busy_count, off_duty_count, total_count }];
  }

  function suggestAlternatives(params: {
    p_service_id: string;
    p_location: string;
    p_date: string;
    p_start: string;
    p_end: string;
  }) {
    const svc = db.services.find((s) => s.id === params.p_service_id);
    if (!svc) return [];

    const out: {
      suggest_date: string;
      suggest_start: string;
      suggest_end: string;
      nurse_count: number;
      available_nurses: string[] | null;
    }[] = [];

    for (let offset = 1; offset <= 7 && out.length < 5; offset++) {
      const d = addDays(params.p_date, offset);
      const daySlots = findAvailableSlots({
        p_service_id: params.p_service_id,
        p_location: params.p_location,
        p_date: d,
        p_start: '08:00',
        p_end: '18:00',
      });
      if (daySlots.length === 0) continue;

      const matchingStart = daySlots.filter((s) => s.slot_start.slice(11, 16) >= params.p_start.slice(0, 5));
      const picked = matchingStart.length > 0 ? matchingStart : daySlots;
      const minTs = picked[0].slot_start;
      const startTime = minTs.slice(11, 16);
      const endTime = fromMinutes(toMinutes(startTime) + svc.duration_minutes);
      const nursesAtMin = Array.from(
        new Set(daySlots.filter((s) => s.slot_start === minTs).map((s) => s.nurse_name)),
      ).slice(0, 3);

      out.push({
        suggest_date: d,
        suggest_start: `${startTime}:00`,
        suggest_end: `${endTime}:00`,
        nurse_count: nursesAtMin.length,
        available_nurses: nursesAtMin,
      });
    }

    return out;
  }

  function appendAudit(actor: string, action: string, entity_type: string, entity_id: string | null, details: Record<string, unknown> | null) {
    db.audit_log.push({
      id: uuid(),
      actor,
      action,
      entity_type,
      entity_id,
      details,
      created_at: new Date().toISOString(),
    });
  }

  function createQueryBuilder<T extends TableName>(table: T) {
    type Row = TableRowMap[T];
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: unknown = null;
    let returnInserted = false;
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let orderBy: { col: string; ascending: boolean } | null = null;
    let limitCount: number | null = null;
    let singleMode: 'none' | 'maybeSingle' | 'single' = 'none';

    function applyFilters(rows: Row[]): Row[] {
      let res = rows.filter((r) => filters.every((fn) => fn(r as unknown as Record<string, unknown>)));
      if (orderBy) {
        const { col, ascending } = orderBy;
        res = [...res].sort((a, b) => {
          const av = (a as unknown as Record<string, unknown>)[col];
          const bv = (b as unknown as Record<string, unknown>)[col];
          if (av === bv) return 0;
          if (av == null) return ascending ? 1 : -1;
          if (bv == null) return ascending ? -1 : 1;
          const cmp = String(av).localeCompare(String(bv));
          return ascending ? cmp : -cmp;
        });
      }
      if (limitCount !== null) {
        res = res.slice(0, limitCount);
      }
      return res;
    }

    function execute(): { data: unknown; error: { message: string } | null } {
      const tableData = db[table] as unknown as Row[];

      if (op === 'select') {
        const rows = applyFilters(tableData);
        if (singleMode === 'maybeSingle') return { data: rows[0] ?? null, error: null };
        if (singleMode === 'single') {
          return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: 'Row not found' } };
        }
        return { data: rows, error: null };
      }

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Record<string, unknown>[] = items.map((item) => {
          const obj = { ...(item as Record<string, unknown>) };
          if (table !== 'nurse_services' && !obj.id) obj.id = uuid();
          if (!obj.created_at && table !== 'nurse_services' && table !== 'nurse_schedules' && table !== 'nurse_time_off') {
            obj.created_at = new Date().toISOString();
          }
          if (table === 'nurses') {
            if (obj.on_duty === undefined) obj.on_duty = true;
            if (obj.active === undefined) obj.active = true;
            if (obj.default_travel_minutes === undefined) obj.default_travel_minutes = 15;
            if (obj.email === undefined) obj.email = null;
            if (obj.phone === undefined) obj.phone = null;
          }
          if (table === 'announcements' && obj.active === undefined) {
            obj.active = true;
          }
          return obj;
        });

        if (table === 'nurse_schedules') {
          for (const item of inserted) {
            const dup = db.nurse_schedules.some(
              (s) =>
                s.nurse_id === item.nurse_id &&
                s.weekday === item.weekday &&
                s.start_time.slice(0, 5) === String(item.start_time).slice(0, 5),
            );
            if (dup) {
              return { data: null, error: { message: 'Duplicate working hours entry' } };
            }
          }
        }

        (db[table] as unknown as Record<string, unknown>[]).push(...inserted);
        saveDb(db);
        if (!returnInserted) return { data: null, error: null };
        if (singleMode === 'maybeSingle' || singleMode === 'single') {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (op === 'update') {
        const patch = payload as Record<string, unknown>;
        const updated: Record<string, unknown>[] = [];
        db[table] = (tableData as unknown as Record<string, unknown>[]).map((row) => {
          if (filters.every((fn) => fn(row))) {
            const next = { ...row, ...patch };
            updated.push(next);
            return next;
          }
          return row;
        }) as unknown as MockDb[T];
        saveDb(db);
        return { data: returnInserted ? updated : null, error: null };
      }

      if (op === 'delete') {
        const remaining = (tableData as unknown as Record<string, unknown>[]).filter(
          (row) => !filters.every((fn) => fn(row)),
        );
        db[table] = remaining as unknown as MockDb[T];
        saveDb(db);
        return { data: null, error: null };
      }

      return { data: null, error: null };
    }

    const builder = {
      select(_cols?: string) {
        void _cols;
        if (op === 'insert' || op === 'update') {
          returnInserted = true;
        } else {
          op = 'select';
        }
        return builder;
      },
      insert(rows: unknown) {
        op = 'insert';
        payload = rows;
        return builder;
      },
      update(patch: unknown) {
        op = 'update';
        payload = patch;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => {
          if (table === 'nurse_schedules' && (col === 'start_time' || col === 'end_time')) {
            return String(r[col] ?? '').slice(0, 5) === String(val ?? '').slice(0, 5);
          }
          return r[col] === val;
        });
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      ilike(col: string, pattern: string) {
        const cleaned = pattern.replace(/%/g, '').toLowerCase();
        filters.push((r) => String(r[col] ?? '').toLowerCase().includes(cleaned));
        return builder;
      },
      gte(col: string, val: string) {
        filters.push((r) => String(r[col] ?? '') >= val);
        return builder;
      },
      lt(col: string, val: string) {
        filters.push((r) => String(r[col] ?? '') < val);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderBy = { col, ascending: opts?.ascending ?? true };
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return builder;
      },
      single() {
        singleMode = 'single';
        return builder;
      },
      then<TResult1 = { data: unknown; error: { message: string } | null }, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ): Promise<TResult1 | TResult2> {
        return Promise.resolve(execute()).then(onfulfilled, onrejected);
      },
    };

    return builder;
  }

  async function runRpc(fn: string, params: Record<string, unknown> = {}) {
    const account = getCurrentAccount();

    switch (fn) {
      case 'get_my_role': {
        return { data: account?.role ?? 'patient', error: null };
      }

      case 'claim_role_with_code': {
        if (!account) return { data: 'error: sign in first', error: null };
        const code = String(params.p_code ?? '');
        if (code !== db.adminAccessCode) {
          appendAudit(account.id, 'doctor_claim_failed', 'user_roles', account.id, null);
          saveDb(db);
          return { data: 'error: invalid access code', error: null };
        }
        account.role = 'doctor';
        appendAudit(account.id, 'doctor_role_granted', 'user_roles', account.id, null);
        saveDb(db);
        return { data: 'doctor', error: null };
      }

      case 'set_admin_access_code': {
        if (account?.role !== 'doctor') return { data: 'error: doctors only', error: null };
        const nextCode = String(params.p_code ?? '').trim();
        if (nextCode.length < 6) return { data: 'error: code must be at least 6 characters', error: null };
        db.adminAccessCode = nextCode;
        saveDb(db);
        return { data: 'ok', error: null };
      }

      case 'admin_set_nurse_duty': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const nurse = db.nurses.find((n) => n.id === params.p_nurse_id);
        if (!nurse) return { data: [{ status: 'error', message: 'Nurse not found' }], error: null };
        const onDuty = Boolean(params.p_on_duty);
        nurse.on_duty = onDuty;
        appendAudit(account.id, onDuty ? 'nurse_set_on_duty' : 'nurse_set_off_duty', 'nurse', nurse.id, null);
        saveDb(db);
        return { data: [{ status: 'ok', message: onDuty ? 'Nurse is on duty' : 'Nurse is off duty' }], error: null };
      }

      case 'find_available_slots': {
        const slots = findAvailableSlots({
          p_service_id: String(params.p_service_id),
          p_location: String(params.p_location ?? ''),
          p_date: String(params.p_date),
          p_start: String(params.p_start),
          p_end: String(params.p_end),
        });
        return { data: slots, error: null };
      }

      case 'count_nurse_availability': {
        const counts = countNurseAvailability({
          p_service_id: String(params.p_service_id),
          p_location: String(params.p_location ?? ''),
          p_date: String(params.p_date),
          p_start: String(params.p_start),
          p_end: String(params.p_end),
        });
        return { data: counts, error: null };
      }

      case 'suggest_alternatives': {
        const alts = suggestAlternatives({
          p_service_id: String(params.p_service_id),
          p_location: String(params.p_location ?? ''),
          p_date: String(params.p_date),
          p_start: String(params.p_start),
          p_end: String(params.p_end),
        });
        return { data: alts, error: null };
      }

      case 'create_booking_with_hold': {
        const svc = db.services.find((s) => s.id === params.p_service_id && s.active);
        if (!svc) {
          return { data: [{ status: 'error', booking_request_id: null, message: 'Unknown or inactive service' }], error: null };
        }
        const slotStart = String(params.p_slot_start);
        const slotDate = slotStart.slice(0, 10);
        const slotTime = slotStart.slice(11, 16);
        const slotEndTime = fromMinutes(toMinutes(slotTime) + svc.duration_minutes);
        const slotEnd = makeLocalIso(slotDate, slotEndTime);

        const available = findAvailableSlots({
          p_service_id: svc.id,
          p_location: String(params.p_location ?? ''),
          p_date: slotDate,
          p_start: slotTime,
          p_end: slotEndTime,
        });
        const stillFree = available.some(
          (s) => s.nurse_id === params.p_nurse_id && s.slot_start === slotStart,
        );
        if (!stillFree) {
          return {
            data: [{
              status: 'conflict',
              booking_request_id: null,
              message: 'This slot was just taken by another booking. Please choose an alternative.',
            }],
            error: null,
          };
        }

        const nowIso = new Date().toISOString();
        const reqId = uuid();
        const apptId = uuid();

        db.booking_requests.push({
          id: reqId,
          service_id: svc.id,
          location: String(params.p_location ?? ''),
          address: (params.p_address as string | null) ?? null,
          preferred_date: String(params.p_date),
          preferred_start: String(params.p_start),
          preferred_end: String(params.p_end),
          patient_name: String(params.p_patient_name),
          patient_phone: (params.p_patient_phone as string | null) ?? null,
          patient_email: (params.p_patient_email as string | null) ?? account?.email ?? null,
          patient_user_id: account?.id ?? null,
          notes: (params.p_notes as string | null) ?? null,
          status: 'booked',
          assigned_nurse_id: String(params.p_nurse_id),
          scheduled_start: slotStart,
          scheduled_end: slotEnd,
          created_at: nowIso,
          updated_at: nowIso,
        });

        db.appointments.push({
          id: apptId,
          nurse_id: String(params.p_nurse_id),
          service_id: svc.id,
          booking_request_id: reqId,
          scheduled_start: slotStart,
          scheduled_end: slotEnd,
          location: String(params.p_location ?? ''),
          address: (params.p_address as string | null) ?? null,
          status: 'confirmed',
          notes: (params.p_notes as string | null) ?? null,
          created_at: nowIso,
          updated_at: nowIso,
        });

        appendAudit('patient', 'booking_created', 'appointment', apptId, {
          request_id: reqId,
          nurse_id: params.p_nurse_id,
          slot_start: slotStart,
        });
        saveDb(db);
        return { data: [{ status: 'booked', booking_request_id: reqId, message: 'Booking confirmed' }], error: null };
      }

      case 'patient_reschedule_booking': {
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking not found' }], error: null };
        if (!account || req.patient_user_id !== account.id) {
          return { data: [{ status: 'error', message: 'You can only reschedule your own bookings' }], error: null };
        }
        if (req.status !== 'booked' || !req.assigned_nurse_id) {
          return { data: [{ status: 'error', message: 'This visit cannot be rescheduled' }], error: null };
        }
        const svc = db.services.find((s) => s.id === req.service_id);
        if (!svc) return { data: [{ status: 'error', message: 'Service not found' }], error: null };

        const newDate = String(params.p_new_date);
        const newStart = String(params.p_new_start).slice(0, 5);
        const newStartIso = makeLocalIso(newDate, newStart);
        if (parseMs(newStartIso) < Date.now()) {
          return { data: [{ status: 'error', message: 'Please choose a time in the future' }], error: null };
        }
        const endTime = fromMinutes(toMinutes(newStart) + svc.duration_minutes);
        const newEndIso = makeLocalIso(newDate, endTime);

        const slots = findAvailableSlots({
          p_service_id: req.service_id,
          p_location: req.location,
          p_date: newDate,
          p_start: newStart,
          p_end: endTime,
          excludeBookingRequestId: req.id,
        });
        const ok = slots.some((s) => s.nurse_id === req.assigned_nurse_id && s.slot_start === newStartIso);
        if (!ok) {
          return {
            data: [{
              status: 'conflict',
              message: 'Your nurse is not available at that time. Please pick another slot or contact your care team.',
            }],
            error: null,
          };
        }

        const nowIso = new Date().toISOString();
        req.scheduled_start = newStartIso;
        req.scheduled_end = newEndIso;
        req.updated_at = nowIso;

        db.appointments.forEach((a) => {
          if (a.booking_request_id === req.id) {
            a.scheduled_start = newStartIso;
            a.scheduled_end = newEndIso;
            a.status = 'confirmed';
            a.updated_at = nowIso;
          }
        });

        appendAudit('patient', 'booking_rescheduled', 'booking_request', req.id, { new_start: newStartIso, by: 'patient' });
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Visit rescheduled' }], error: null };
      }

      case 'patient_cancel_booking': {
        if (!account) return { data: [{ status: 'error', message: 'Sign in first' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req || req.patient_user_id !== account.id) {
          return { data: [{ status: 'error', message: 'You can only cancel your own bookings' }], error: null };
        }
        if (req.status !== 'pending' && req.status !== 'booked') {
          return { data: [{ status: 'error', message: 'This booking can no longer be cancelled' }], error: null };
        }
        const nowIso = new Date().toISOString();
        req.status = 'cancelled';
        req.updated_at = nowIso;
        db.appointments.forEach((a) => {
          if (a.booking_request_id === req.id && a.status === 'confirmed') {
            a.status = 'cancelled';
            a.updated_at = nowIso;
          }
        });
        appendAudit(account.id, 'booking_cancelled_by_patient', 'booking_request', req.id, null);
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Visit cancelled' }], error: null };
      }

      case 'admin_get_nurse_status': {
        if (account?.role !== 'doctor') return { data: [], error: null };
        const svc = db.services.find((s) => s.id === params.p_service_id);
        if (!svc) return { data: [], error: null };

        const atStr = String(params.p_at);
        const atDate = atStr.slice(0, 10);
        const atTime = atStr.slice(11, 16);
        const atMin = toMinutes(atTime);
        const weekday = new Date(`${atDate}T00:00:00`).getDay();
        const atMs = parseMs(atStr);
        const atEndMs = atMs + (svc.duration_minutes + svc.buffer_minutes) * 60_000;

        const qualifiedNurseIds = new Set(
          db.nurse_services.filter((ns) => ns.service_id === svc.id).map((ns) => ns.nurse_id),
        );

        const rows = db.nurses
          .filter((n) => n.active && qualifiedNurseIds.has(n.id))
          .sort((a, b) => a.full_name.localeCompare(b.full_name))
          .map((n) => {
            let status: 'available' | 'busy' | 'off_duty' = 'available';
            if (!n.on_duty) {
              status = 'off_duty';
            } else if (
              db.nurse_time_off.some((t) => t.nurse_id === n.id && atDate >= t.starts_on && atDate <= t.ends_on)
            ) {
              status = 'off_duty';
            } else if (
              !db.nurse_schedules.some(
                (s) =>
                  s.nurse_id === n.id &&
                  s.weekday === weekday &&
                  toMinutes(s.start_time) <= atMin &&
                  toMinutes(s.end_time) >= atMin + svc.duration_minutes,
              )
            ) {
              status = 'off_duty';
            } else {
              const travelMs = n.default_travel_minutes * 60_000;
              const bufMs = svc.buffer_minutes * 60_000;
              const busy = db.appointments.some((a) => {
                if (a.nurse_id !== n.id || (a.status !== 'confirmed' && a.status !== 'completed')) return false;
                const aStart = parseMs(a.scheduled_start) - travelMs;
                const aEnd = parseMs(a.scheduled_end) + bufMs + travelMs;
                return aStart < atEndMs && aEnd > atMs;
              });
              if (busy) status = 'busy';
            }
            return { nurse_id: n.id, nurse_name: n.full_name, status, next_free: null };
          });

        return { data: rows, error: null };
      }

      case 'admin_assign_nurse': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking request not found' }], error: null };
        const nurse = db.nurses.find((n) => n.id === params.p_nurse_id && n.active);
        if (!nurse) return { data: [{ status: 'error', message: 'Nurse not found or inactive' }], error: null };

        const valid = db.nurse_services.some(
          (ns) => ns.nurse_id === nurse.id && ns.service_id === req.service_id,
        );
        if (!valid && !params.p_override) {
          return {
            data: [{ status: 'invalid', message: 'Nurse is not qualified for this service. Use override to assign anyway.' }],
            error: null,
          };
        }

        req.assigned_nurse_id = nurse.id;
        if (!req.scheduled_start) {
          const svc = db.services.find((s) => s.id === req.service_id);
          const startIso = makeLocalIso(req.preferred_date, req.preferred_start);
          const endTime = fromMinutes(toMinutes(req.preferred_start) + (svc?.duration_minutes ?? 45));
          req.scheduled_start = startIso;
          req.scheduled_end = makeLocalIso(req.preferred_date, endTime);
        }
        req.updated_at = new Date().toISOString();
        appendAudit('admin', params.p_override ? 'nurse_assigned_override' : 'nurse_assigned', 'booking_request', req.id, {
          nurse_id: nurse.id,
          override: Boolean(params.p_override),
          was_eligible: valid,
        });
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Nurse assigned' }], error: null };
      }

      case 'admin_confirm_booking': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking request not found' }], error: null };
        if (req.status !== 'pending') return { data: [{ status: 'error', message: 'Only pending requests can be confirmed' }], error: null };
        if (!req.assigned_nurse_id || !req.scheduled_start || !req.scheduled_end) {
          return { data: [{ status: 'error', message: 'Assign a nurse and time before confirming' }], error: null };
        }
        const nowIso = new Date().toISOString();
        req.status = 'booked';
        req.updated_at = nowIso;

        const existingAppt = db.appointments.find((a) => a.booking_request_id === req.id);
        if (existingAppt) {
          existingAppt.nurse_id = req.assigned_nurse_id;
          existingAppt.scheduled_start = req.scheduled_start;
          existingAppt.scheduled_end = req.scheduled_end;
          existingAppt.status = 'confirmed';
          existingAppt.updated_at = nowIso;
        } else {
          db.appointments.push({
            id: uuid(),
            nurse_id: req.assigned_nurse_id,
            service_id: req.service_id,
            booking_request_id: req.id,
            scheduled_start: req.scheduled_start,
            scheduled_end: req.scheduled_end,
            location: req.location,
            address: req.address,
            status: 'confirmed',
            notes: req.notes,
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
        appendAudit('admin', 'booking_confirmed', 'booking_request', req.id, {
          nurse_id: req.assigned_nurse_id,
          scheduled_start: req.scheduled_start,
        });
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Booking confirmed' }], error: null };
      }

      case 'admin_reject_booking': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking request not found' }], error: null };
        const nowIso = new Date().toISOString();
        req.status = 'rejected';
        if (params.p_reason) req.notes = String(params.p_reason);
        req.updated_at = nowIso;
        db.appointments.forEach((a) => {
          if (a.booking_request_id === req.id && a.status === 'confirmed') {
            a.status = 'cancelled';
            a.updated_at = nowIso;
          }
        });
        appendAudit('admin', 'booking_rejected', 'booking_request', req.id, { reason: params.p_reason ?? null });
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Booking rejected' }], error: null };
      }

      case 'admin_complete_booking': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking request not found' }], error: null };
        const nowIso = new Date().toISOString();
        req.status = 'completed';
        req.updated_at = nowIso;
        db.appointments.forEach((a) => {
          if (a.booking_request_id === req.id && a.status === 'confirmed') {
            a.status = 'completed';
            a.updated_at = nowIso;
          }
        });
        appendAudit('admin', 'booking_completed', 'booking_request', req.id, null);
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Visit marked as completed' }], error: null };
      }

      case 'admin_reschedule_booking': {
        if (account?.role !== 'doctor') return { data: [{ status: 'error', message: 'Doctors only' }], error: null };
        const req = db.booking_requests.find((r) => r.id === params.p_request_id);
        if (!req) return { data: [{ status: 'error', message: 'Booking request not found' }], error: null };
        const svc = db.services.find((s) => s.id === req.service_id);
        const nurse = db.nurses.find((n) => n.id === params.p_nurse_id);
        if (!svc || !nurse) return { data: [{ status: 'error', message: 'Nurse or service not found' }], error: null };

        const newDate = String(params.p_new_date);
        const newStart = String(params.p_new_start).slice(0, 5);
        const newStartIso = makeLocalIso(newDate, newStart);
        const newEndTime = fromMinutes(toMinutes(newStart) + svc.duration_minutes);
        const newEndIso = makeLocalIso(newDate, newEndTime);

        const travelMs = nurse.default_travel_minutes * 60_000;
        const bufMs = svc.buffer_minutes * 60_000;
        const winStart = parseMs(newStartIso) - travelMs;
        const winEnd = parseMs(newEndIso) + bufMs + travelMs;

        const conflict = db.appointments.some((a) => {
          if (a.nurse_id !== nurse.id || (a.status !== 'confirmed' && a.status !== 'completed')) return false;
          if (a.booking_request_id === req.id) return false;
          const aStart = parseMs(a.scheduled_start) - travelMs;
          const aEnd = parseMs(a.scheduled_end) + bufMs + travelMs;
          return aStart < winEnd && aEnd > winStart;
        });

        if (conflict) {
          return {
            data: [{ status: 'conflict', message: 'Nurse is already booked at the new time (including travel and buffer).' }],
            error: null,
          };
        }

        const nowIso = new Date().toISOString();
        req.assigned_nurse_id = nurse.id;
        req.scheduled_start = newStartIso;
        req.scheduled_end = newEndIso;
        req.updated_at = nowIso;

        db.appointments.forEach((a) => {
          if (a.booking_request_id === req.id) {
            a.nurse_id = nurse.id;
            a.scheduled_start = newStartIso;
            a.scheduled_end = newEndIso;
            a.status = 'confirmed';
            a.updated_at = nowIso;
          }
        });

        appendAudit('admin', 'booking_rescheduled', 'booking_request', req.id, {
          nurse_id: nurse.id,
          new_start: newStartIso,
        });
        saveDb(db);
        return { data: [{ status: 'ok', message: 'Booking rescheduled' }], error: null };
      }

      case 'send_emergency_alert': {
        if (!account) return { data: [{ status: 'error', message: 'Sign in first', nurse_name: null }], error: null };
        const oneMinuteAgo = Date.now() - 60_000;
        const recent = db.emergency_alerts.some(
          (e) => e.patient_user_id === account.id && parseMs(e.created_at) > oneMinuteAgo,
        );
        if (recent) {
          return { data: [{ status: 'error', message: 'Emergency already sent just now', nurse_name: null }], error: null };
        }

        const latestBooking = [...db.booking_requests]
          .filter((br) => br.patient_user_id === account.id && br.status === 'booked' && br.assigned_nurse_id)
          .sort((a, b) => (b.scheduled_start ?? '').localeCompare(a.scheduled_start ?? ''))[0];

        const nurse = latestBooking?.assigned_nurse_id
          ? db.nurses.find((n) => n.id === latestBooking.assigned_nurse_id) ?? null
          : null;

        db.emergency_alerts.push({
          id: uuid(),
          patient_user_id: account.id,
          patient_email: account.email,
          patient_name: account.email,
          address: String(params.p_address ?? '').trim() || null,
          message: String(params.p_message ?? '').trim() || null,
          nurse_id: nurse?.id ?? null,
          status: 'open',
          created_at: new Date().toISOString(),
        });

        appendAudit(account.id, 'emergency_alert_sent', 'emergency_alert', account.id, {
          nurse_id: nurse?.id ?? null,
        });
        saveDb(db);

        return {
          data: [{
            status: 'ok',
            message: nurse
              ? 'Emergency sent to your nurse'
              : 'Emergency recorded — your care team will see it',
            nurse_name: nurse?.full_name ?? null,
          }],
          error: null,
        };
      }

      default:
        return { data: null, error: { message: `Unknown RPC: ${fn}` } };
    }
  }

  const mockClient = {
    auth: {
      async getSession() {
        db = loadDb();
        return { data: { session: makeSession(getCurrentAccount()) }, error: null };
      },
      onAuthStateChange(cb: (event: string, session: Session | null) => void) {
        authListeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                authListeners.delete(cb);
              },
            },
          },
        };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const cleanEmail = email.trim().toLowerCase();
        let account = db.accounts.find((a) => a.email.toLowerCase() === cleanEmail);
        if (account) {
          if (account.password !== password) {
            return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
          }
        } else {
          account = { id: uuid(), email: email.trim(), password, role: 'patient' };
          db.accounts.push(account);
        }
        db.currentUserId = account.id;
        saveDb(db);
        const session = makeSession(account);
        notifyAuth('SIGNED_IN');
        return { data: { user: session?.user ?? null, session }, error: null };
      },
      async signUp({ email, password }: { email: string; password: string }) {
        const cleanEmail = email.trim().toLowerCase();
        if (db.accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
          return { data: { user: null, session: null }, error: { message: 'User already registered' } };
        }
        if (password.length < 8) {
          return { data: { user: null, session: null }, error: { message: 'Password should be at least 8 characters' } };
        }
        const account: StoredAccount = { id: uuid(), email: email.trim(), password, role: 'patient' };
        db.accounts.push(account);
        db.currentUserId = account.id;
        saveDb(db);
        const session = makeSession(account);
        notifyAuth('SIGNED_IN');
        return { data: { user: session?.user ?? null, session }, error: null };
      },
      async signOut() {
        db.currentUserId = null;
        saveDb(db);
        notifyAuth('SIGNED_OUT');
        return { error: null };
      },
    },
    from(table: TableName) {
      return createQueryBuilder(table);
    },
    rpc(fn: string, params?: Record<string, unknown>) {
      return runRpc(fn, params);
    },
  };

  return mockClient as unknown as SupabaseClient;
}
