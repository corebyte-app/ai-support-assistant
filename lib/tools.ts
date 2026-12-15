import { tool } from "ai";
import z from "zod";
import {
  type BookingResult,
  cancelBooking,
  type CancelResult,
  checkBooking,
  type FindBookingResult,
  findBookings,
  formatHours,
  hours,
  saveNewBooking,
} from "./booking";
import { searchKnowledge, type KnowledgeResult } from "./knowledge";
import { saveHandoff, type HandoffResult } from "./handoff";

export const cafeTools = {
  getOpeningHours: tool({
    description:
      "Get Harbour Cafe's REGULAR weekly opening hours for a day of the week. Does not include holidays or special dates.",
    inputSchema: z.object({
      day: z.string().describe("Day of the week, e.g. monday"),
    }),
    execute: async ({ day }) => {
      const key = day.toLowerCase();
      return {
        day,
        hours: key in hours ? formatHours(hours[key]) : "Unknown day",
      };
    },
  }),
  searchKnowledge: tool({
    description:
      "Search Harbour Cafe's info: holiday and special hours, menu, drinks, dietary options, kids, dogs, parking, payment, Wi-Fi, groups.",
    inputSchema: z.object({
      query: z.string().describe("The guest's question in short words"),
    }),
    execute: async ({ query }): Promise<KnowledgeResult> => {
      const results = await searchKnowledge(query);
      return results.length
        ? {
            found: true,
            results: results.map(({ title, content }) => ({
              title,
              content,
            })),
          }
        : { found: false };
    },
  }),
  requestHandoff: tool({
    description:
      "Pass the guest's question to Harbour Cafe staff, who will contact them. Only call after the guest agrees and gives name and contact.",
    inputSchema: z.object({
      name: z.string().describe("Guest name exactly as given"),
      contact: z
        .string()
        .describe("Guest contact, e.g. phone or email exactly as given"),
      question: z.string().describe("short summary of what they need"),
    }),
    execute: async ({ name, contact, question }): Promise<HandoffResult> => {
      return saveHandoff({ name, contact, question });
    },
  }),
  createBooking: tool({
    description:
      "Book a table at Harbour Cafe.  Only call this when name, date, time and party size are all known.",
    inputSchema: z.object({
      name: z.string().describe("Guest name exactly as given"),
      date: z.string().describe("Booking date as YYYY-MM-DD"),
      time: z.string().describe("Booking time as 24h HH:mm, e.g. 11:00"),
      partySize: z.number().describe("Number of guests"),
      notes: z.string().optional().describe("Extra requests, e.g. high chair"),
    }),
    execute: async (booking): Promise<BookingResult> => {
      const problems = checkBooking(booking);
      if (problems.length > 0) {
        return {
          ok: false,
          problems: problems,
        };
      }
      try {
        const confirmationId = await saveNewBooking(booking);
        return { ok: true, confirmationId, booking };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("createBooking failed: " + message);
        return {
          ok: false,
          problems: [
            "The booking system has a problem right now. Please try again later or call the cafe.",
          ],
        };
      }
    },
  }),
  findBookings: tool({
    description:
      "Find all bookings for a given name and date. Only call this when name and date are known.",
    inputSchema: z.object({
      name: z.string().describe("Guest name exactly as given"),
      date: z.string().describe("Booking date as YYYY-MM-DD"),
    }),
    execute: async ({ name, date }): Promise<FindBookingResult> => {
      try {
        const bookings = await findBookings(name, date);
        return bookings;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("findBookings failed: " + message);
        return {
          found: false,
          error: "The booking system is not working right now.",
        };
      }
    },
  }),
  cancelBooking: tool({
    description:
      "Cancel one booking. Only call this after findBookings returned that booking and the guest clearly said they want to cancel it. Needs the confirmation id and the guest's name exactly as in the booking.",
    inputSchema: z.object({
      confirmationId: z.string().describe("Confirmation id, e.g. HC-1234"),
      name: z.string().describe("Guest name exactly as in the booking"),
    }),
    execute: async ({ confirmationId, name }): Promise<CancelResult> => {
      try {
        return await cancelBooking(confirmationId, name);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("Database error: " + message);
        return { ok: false, reason: "Something went wrong. Please try again." };
      }
    },
  }),
};
