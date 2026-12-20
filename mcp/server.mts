import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { findBookings, formatHours, hours } from "@/lib/booking";
import { searchKnowledge } from "@/lib/knowledge";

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

  server.registerTool(
    "searchKnowledge",
    {
      description:
        "Search Harbour Cafe's info: holiday and special hours, menu, drinks, dietary options, kids, dogs, parking, payment, Wi-Fi, groups.",
      inputSchema: z.object({
        query: z.string().describe("The guest's question in short words"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      const start = performance.now();
      try {
        const results = await searchKnowledge(query);
        console.error(
          `[mcp] searchKnowledge ${Math.round(performance.now() - start)} ms, ${results.length} hits`,
        );
        const text = results.length
          ? JSON.stringify({
              found: true,
              results: results.map(({ title, content }) => ({
                title,
                content,
              })),
            })
          : JSON.stringify({ found: false });
        return { content: [{ type: "text", text }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("searchKnowledge failed: " + message);
        return {
          content: [
            {
              type: "text",
              text: "The cafe information is not available right now.",
            },
          ],
          isError: true,
        };
      }
    },
  );

  server.registerResource(
    "weekly-hours",
    "harbour-cafe://hours",
    {
      title: "Harbour Cafe regular weekly hours",
      description:
        "Regular opening hours for each day of the week. No holiday or special hours.",
      mimeType: "text/plain",
    },
    async (uri) => {
      const text = Object.entries(hours)
        .map(([day, h]) => `${day}: ${formatHours(h)}`)
        .join("\n");
      console.error("[mcp] resource weekly-hours read");
      return { contents: [{ uri: uri.href, mimeType: "text/plain", text }] };
    },
  );

  return server;
}

serveStdio(createServer);
console.error("Harbour Cafe MCP server running on stdio");
