import { ingest } from "@/lib/ingest";

export async function POST(req: Request) {
  if (!process.env.ADMIN_PASSWORD) {
    return Response.json({ error: "Admin is not set up." }, { status: 500 });
  }

  if (req.headers.get("x-admin-password") !== process.env.ADMIN_PASSWORD) {
    return Response.json({ error: "Wrong password." }, { status: 401 });
  }

  const { name, text } = await req.json();
  if (!name?.trim() || !text?.includes("## ")) {
    return Response.json(
      {
        error: "Add a name and at least one ## heading.",
      },
      { status: 400 },
    );
  }

  // "admin/" so it can never replace docs/knowledge/harbour-cafe.md
  const source =
    "admin/" +
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");

  const result = await ingest(source, text);
  if (result.chunks === 0) {
    return Response.json(
      { error: "No ## heading found. Use ## (two #), not ### or #." },
      { status: 400 },
    );
  }
  return Response.json({ source, ...result });
}
