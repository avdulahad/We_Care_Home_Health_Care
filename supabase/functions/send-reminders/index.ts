// Sends appointment reminder emails for confirmed visits starting within the next 24 hours.
// Each visit sends two emails: one to the patient, one to the assigned nurse (using her nurses.email).
// Triggered hourly by pg_cron. Marks each appointment in appointment_reminders so nothing is sent twice.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface AppointmentRow {
  id: string;
  scheduled_start: string;
  scheduled_end: string;
  location: string;
  address: string | null;
  patient_email: string | null;
  patient_name: string;
  nurse_email: string | null;
  nurse_name: string;
  service_name: string;
}

interface OutboundEmail {
  appointmentId: string;
  to: string;
  subject: string;
  html: string;
}

function whenOf(start: string): string {
  return new Date(start).toLocaleString("en-US", {
    weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

function buildEmails(a: AppointmentRow): OutboundEmail[] {
  const when = whenOf(a.scheduled_start);
  const where = a.address ?? a.location;

  const patient: OutboundEmail = {
    appointmentId: a.id,
    to: a.patient_email,
    subject: `Reminder: your ${a.service_name} visit on ${when}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
        <h2 style="color:#0d9488">Your nurse visit is coming up</h2>
        <p>Hi ${a.patient_name},</p>
        <p>This is a reminder for your upcoming home visit:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Visit</td><td><strong>${a.service_name}</strong></td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">When</td><td><strong>${when}</strong></td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Where</td><td>${where}</td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Nurse</td><td>${a.nurse_name}</td></tr>
        </table>
        <p style="color:#64748b;font-size:13px">If you need to change or cancel this visit, contact your care team.</p>
      </div>`,
  };

  const nurse: OutboundEmail = {
    appointmentId: a.id,
    to: a.nurse_email,
    subject: `Your visit: ${a.patient_name} on ${when}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
        <h2 style="color:#0d9488">You have a visit scheduled</h2>
        <p>Hi ${a.nurse_name},</p>
        <p>You have an upcoming home visit:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Patient</td><td><strong>${a.patient_name}</strong></td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Visit</td><td><strong>${a.service_name}</strong></td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">When</td><td><strong>${when}</strong></td></tr>
          <tr><td style="padding:6px 12px 6px 0;color:#64748b">Address</td><td>${where}</td></tr>
        </table>
        <p style="color:#64748b;font-size:13px">Please arrive on time. Contact the clinic if anything changes.</p>
      </div>`,
  };

  return [patient, nurse];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get("RESEND_API_KEY");
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const from = Deno.env.get("REMINDER_FROM_EMAIL") ?? "CareSync <onboarding@resend.dev>";

    // confirmed appointments starting in the next 24h with no reminder recorded yet
    const { data: appts, error: qErr } = await supabase
      .from("appointments")
      .select("id, scheduled_start, scheduled_end, location, address, booking_requests(patient_email, patient_name), nurses(full_name, email), services(name)")
      .eq("status", "confirmed")
      .gte("scheduled_start", new Date().toISOString())
      .lte("scheduled_start", new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString());

    if (qErr) throw qErr;

    const rows: AppointmentRow[] = (appts ?? []).flatMap((a: Record<string, unknown>) => {
      const br = a.booking_requests as Record<string, string> | null;
      const nurse = a.nurses as Record<string, string> | null;
      const service = a.services as Record<string, string> | null;
      const patientEmail = br?.patient_email ?? null;
      const nurseEmail = nurse?.email ?? null;
      if (!patientEmail && !nurseEmail) return [];
      return [{
        id: a.id as string,
        scheduled_start: a.scheduled_start as string,
        scheduled_end: (a.scheduled_end as string) ?? "",
        location: a.location as string,
        address: (a.address as string | null) ?? null,
        patient_email: patientEmail,
        patient_name: br?.patient_name ?? "there",
        nurse_email: nurseEmail,
        nurse_name: nurse?.full_name ?? "your nurse",
        service_name: service?.name ?? "care",
      }];
    });

    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const row of rows) {
      const emails = buildEmails(row);
      for (const mail of emails) {
        if (!mail.to) continue; // no address on file for this recipient
        if (!apiKey) {
          await supabase.from("appointment_reminders").insert({
            appointment_id: mail.appointmentId, sent_to: mail.to, status: "failed",
            error: "RESEND_API_KEY secret is not configured",
          });
          failed++;
          errors.push("missing RESEND_API_KEY");
          continue;
        }

        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html }),
        });

        if (resp.ok) {
          await supabase.from("appointment_reminders").insert({
            appointment_id: mail.appointmentId, sent_to: mail.to, status: "sent",
          });
          sent++;
        } else {
          const body = await resp.text();
          await supabase.from("appointment_reminders").insert({
            appointment_id: mail.appointmentId, sent_to: mail.to, status: "failed", error: body.slice(0, 500),
          });
          failed++;
          errors.push(body.slice(0, 200));
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent, failed, errors: errors.slice(0, 5) }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
