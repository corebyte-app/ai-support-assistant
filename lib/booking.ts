import { sql } from "@/lib/db";
import postgres from "postgres";

export type DayHours = { open: string; close: string } | null;

// Single source of truth for opening hours (HH:mm, 24h). null = closed.
export const hours: Record<string, DayHours> = {
  monday: { open: "07:00", close: "15:00" },
  tuesday: { open: "07:00", close: "15:00" },
  wednesday: { open: "07:00", close: "15:00" },
  thursday: { open: "07:00", close: "15:00" },
  friday: { open: "07:00", close: "15:00" },
  saturday: { open: "08:00", close: "14:00" },
  sunday: null,
};

const weekdays = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export const MAX_PARTY_SIZE = 8;
const FULLY_BOOKED_TIMES = ["12:00"]; // mock: lunch is always full

export function formatHours(dayHours: DayHours): string {
  return dayHours ? `${dayHours.open}-${dayHours.close}` : "Closed";
}

// Today's date in Auckland, e.g. { date: "2026-11-10", weekday: "tuesday" }
export function aucklandToday() {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
  }).format(now);
  return { date, weekday: weekdayOf(date) };
}

// "2026-11-10" -> "tuesday". UTC avoids server time zone bugs.
export function weekdayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export type BookingRequest = {
  name: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  partySize: number;
  notes?: string;
};

export type BookingResult =
  | { ok: true; confirmationId: string; booking: BookingRequest }
  | { ok: false; problems: string[] };

export function checkBooking(b: BookingRequest): string[] {
  const problems: string[] = [];

  if (b.name.trim() === "") problems.push("Name is missing.");

  if (
    !Number.isInteger(b.partySize) ||
    b.partySize < 1 ||
    b.partySize > MAX_PARTY_SIZE
  ) {
    problems.push(
      `Party size must be a whole number from 1 to ${MAX_PARTY_SIZE}.`,
    );
  }

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(b.date);
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time);
  if (!dateOk) problems.push("Date must be YYYY-MM-DD.");
  if (!timeOk) problems.push("Time must be HH:mm (24h), for example 11:00.");

  if (dateOk && b.date < aucklandToday().date) {
    problems.push("That date is in the past.");
  }

  if (dateOk && timeOk) {
    const day = weekdayOf(b.date);
    const dayHours = hours[day];
    if (!dayHours) {
      problems.push(`The cafe is closed on ${day}s.`);
    } else if (b.time < dayHours.open || b.time >= dayHours.close) {
      // "HH:mm" strings compare correctly as text
      problems.push(`On ${day}s we are open ${formatHours(dayHours)}.`);
    } else if (FULLY_BOOKED_TIMES.includes(b.time)) {
      problems.push(`${b.time} is fully booked. Please choose another time.`);
    }
  }

  return problems;
}

export function makeConfirmationId(): string {
  return `HC-${Math.floor(1000 + Math.random() * 9000)}`;
}

export type StoredBooking = {
  confirmationId: string;
  name: string;
  date: string;
  time: string;
  partySize: number;
  notes?: string;
};

export type FindBookingResult =
  | { found: true; bookings: StoredBooking[] }
  | { found: false; error?: string };

export async function saveBooking(
  confirmationId: string,
  booking: BookingRequest,
) {
  await sql`
      insert into bookings (confirmation_id, name, date, time, party_size, notes)
      values (
        ${confirmationId},
        ${booking.name},
        ${booking.date},
        ${booking.time},
        ${booking.partySize},
        ${booking.notes ?? null}
      )
    `;
}

// Postgres error 23505 = unique_violation (this id is already used)
function isDuplicateId(error: unknown): boolean {
  return error instanceof postgres.PostgresError && error.code === "23505";
}

// Ids are random (HC-1000 to HC-9999), so two bookings can get the same one.
// The unique index stops that, and here we try a new id (3 tries max).
export async function saveNewBooking(booking: BookingRequest): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const confirmationId = makeConfirmationId();
    try {
      await saveBooking(confirmationId, booking);
      return confirmationId;
    } catch (error) {
      if (!isDuplicateId(error) || attempt >= 3) throw error;
      console.warn(
        "Confirmation id already used, trying again:",
        confirmationId,
      );
    }
  }
}

export async function findBookings(
  name: string,
  date: string,
): Promise<FindBookingResult> {
  const rows = await sql`
    select confirmation_id, name, date, time, party_size, notes
    from bookings
    where lower(name) = lower(${name.trim()})
      and date = ${date}
      and status = 'confirmed'
    order by time
  `;
  if (rows.length === 0) return { found: false };
  return {
    found: true,
    bookings: rows.map((r) => ({
      confirmationId: r.confirmation_id,
      name: r.name,
      date: r.date,
      time: r.time,
      partySize: r.party_size,
      notes: r.notes ?? undefined,
    })),
  };
}

export type CancelResult =
  | { ok: true; confirmationId: string }
  | { ok: false; reason: string };

export async function cancelBooking(
  confirmationId: string,
  name: string,
): Promise<CancelResult> {
  const rows = await sql`
    update bookings
    set status = 'cancelled'
    where confirmation_id = ${confirmationId.trim().toUpperCase()}
      and lower(name) = lower(${name.trim()})
      and status = 'confirmed'
    returning confirmation_id
  `;
  if (rows.length === 0) {
    return { ok: false, reason: "No active booking matches that id and name." };
  }
  return { ok: true, confirmationId: rows[0].confirmation_id };
}
