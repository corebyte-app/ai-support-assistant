import { embedMany } from "ai";
import { sql } from "@/lib/db";

export async function ingest(source: string, text: string) {
  const chunks = text
    .split(/^## /m)
    .slice(1)
    .map((part) => "## " + part.trim());
  if (chunks.length === 0) return { chunks: 0 };

  const { embeddings } = await embedMany({
    model: "voyage/voyage-4-lite",
    values: chunks,
  });

  // Saving the same source again replaces it (same as the seed script)
  await sql`delete from documents where source = ${source}`;
  for (const [i, content] of chunks.entries()) {
    await sql`
      insert into documents (source, content, embedding)
      values (${source}, ${content}, ${JSON.stringify(embeddings[i])}::extensions.vector)
    `;
  }
  return { chunks: chunks.length };
}
