export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  buffer_minutes: number;
  active: boolean;
}

export interface Nurse {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  location: string;
  active: boolean;
  on_duty: boolean;
  default_travel_minutes: number;
}

export interface Slot {
  nurse_id: string;
  nurse_name: string;
  slot_start: string;
  slot_end: string;
}

export interface AvailabilityCounts {
  available_count: number;
  busy_count: number;
  off_duty_count: number;
  total_count: number;
}

export interface Alternative {
  suggest_date: string;
  suggest_start: string;
  suggest_end: string;
  nurse_count: number;
  available_nurses: string[] | null;
}

export interface DietPlanItem {
  id: string;
  booking_request_id: string;
  category: 'include' | 'avoid';
  food_name: string;
  meal_time: string | null;
  reason: string | null;
  created_at: string;
}

export interface Medication {
  id: string;
  booking_request_id: string;
  medicine_name: string;
  dosage: string;
  intake_time: string;
  instructions: string | null;
  created_at: string;
}

export interface BookingRequest {
  id: string;
  service_id: string;
  location: string;
  address: string | null;
  preferred_date: string;
  preferred_start: string;
  preferred_end: string;
  patient_name: string;
  patient_phone: string | null;
  patient_email?: string | null;
  patient_user_id?: string | null;
  notes: string | null;
  status: 'pending' | 'booked' | 'no_availability' | 'rejected' | 'cancelled' | 'completed';
  assigned_nurse_id: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  created_at: string;
  updated_at: string;
}

export interface Appointment {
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
}

export interface NurseStatusRow {
  nurse_id: string;
  nurse_name: string;
  status: 'available' | 'busy' | 'off_duty';
  next_free: string | null;
}

export interface BookingResult {
  status: 'booked' | 'conflict' | 'error';
  booking_request_id: string | null;
  message: string;
}

export interface ActionResult {
  status: string;
  message: string;
}

export type EmailEventType =
  | 'booking_created'
  | 'confirmed'
  | 'rejected'
  | 'cancelled'
  | 'rescheduled'
  | 'completed';

export interface EmailNotificationRecord {
  id: string;
  bookingRequestId: string;
  appointmentRef: string;
  eventType: EmailEventType;
  recipientRole: 'nurse' | 'patient';
  recipientEmail: string;
  recipientName: string;
  subject: string;
  bodyText: string;
  status: 'sent' | 'logged_dev' | 'failed';
  provider: 'smtp' | 'console_preview';
  errorMessage: string | null;
  createdAt: string;
}

export interface BookingPrefill {
  serviceName?: string;
  preferredDate?: string;
  notes?: string;
}

export interface ExtractedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  clarity: 'clear' | 'uncertain';
  uncertaintyNote?: string;
  reminderEnabled?: boolean;
  reminderTime?: string;
}

export interface TestFinding {
  testName: string;
  result: string;
  referenceRange?: string;
  date?: string;
  plainNote: string;
}

export interface TermExplanation {
  term: string;
  explanation: string;
}

export interface SharedMedicalDocument {
  id: string;
  patientUserId: string;
  patientEmail?: string;
  fileName: string;
  mimeType: string;
  analyzedAt: string;
  documentType: string;
  documentDate: string;
  doctorName: string;
  facilityName: string;
  followUpDate: string;
  followUpNote: string;
  suggestedService: string;
  visitBrief: string;
  extractedText: string;
  plainSummary: string;
  terminologyExplained: TermExplanation[];
  medicines: ExtractedMedicine[];
  testsAndFindings: TestFinding[];
  doctorInstructions: string[];
  uncertainItems: string[];
  safetyNote: string;
  shareWithAssignedNurse: boolean;
}

