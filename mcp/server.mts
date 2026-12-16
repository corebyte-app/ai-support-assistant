import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { findBookings, formatHours, hours } from "@/lib/booking";

function createServer(): McpServer {
  const server = new McpServer({ name: "harbour-cafe", version: "1.0.0" });

  server.registerTool(
    "getOpeningHours",
    {
      description:
        "Get Harbour Cafe's REGULAR weekly opening hours for a day of the week. Does not include holidays or special dates.",
      inputSchema: z.object({
        day: z.string().describe("Day of the week, e.g. monday"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ day }) => {
      const key = day.toLowerCase();
      const text = key in hours ? formatHours(hours[key]) : "Unknown day";
      console.error(`[mcp] getOpeningHours(${key})`);
      return { content: [{ type: "text", text: `${key}: ${text}` }] };
    },
  );

  server.registerTool(
    "findBookings",
    {
      description:
        "Find all active bookings for a given name and date. Only call this when name and date are known.",
      inputSchema: z.object({
        name: z.string().describe("Guest name exactly as given"),
        date: z.string().describe("Booking date as YYYY-MM-DD"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ name, date }) => {
      const start = performance.now();
      try {
        const result = await findBookings(name, date);
        console.error(
          `[mcp] findBookings ${Math.round(performance.now() - start)} ms`,
        );
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("findBookings failed: " + message);
        return {
          content: [
            {
              type: "text",
              text: "The booking system is not working right now.",
            },
          ],
          isError: true,
        };
      }
    },
  );

  return server;
}

serveStdio(createServer);
console.error("Harbour Cafe MCP server running on stdio");
