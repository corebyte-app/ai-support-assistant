import { generateText, Output, isStepCount, type ModelMessage } from "ai";
import { z } from "zod";
import { cafeTools } from "@/lib/tools";
import { cafeInstructions } from "@/lib/prompt";
import { aucklandToday } from "@/lib/booking";
import { sql } from "@/lib/db";
import { cases, type EvalCase } from "@/evals/cases";

const MODEL = "openai/gpt-5-mini";

async function judge(input: string, reply: string, expect: string) {
  const { output } = await generateText({
    model: MODEL,
    instructions:
      "You check a cafe chatbot's reply. Pass it only if it does what is expected. Be strict but fair.",
    output: Output.object({
      schema: z.object({
        pass: z.boolean(),
        reason: z.string().describe("One short sentence"),
      }),
    }),
    prompt: `Guest: ${input}\nBot reply: ${reply}\nExpected: ${expect}`,
  });
  return output;
}

async function trial(c: EvalCase) {
  const start = Date.now();
  const turns = c.turns ?? [c.input];
  const messages: ModelMessage[] = [];
  const called: string[] = [];
  let last;

  for (const [i, text] of turns.entries()) {
    const turnStart = Date.now();
    messages.push({ role: "user", content: text });
    last = await generateText({
      model: MODEL,
      instructions: cafeInstructions(aucklandToday()),
      messages,
      tools: cafeTools,
      stopWhen: isStepCount(5),
      maxOutputTokens: 1000,
    });
    messages.push(...last.responseMessages);
    called.push(
      ...last.steps.flatMap((s) => s.toolCalls).map((t) => t.toolName),
    );
    // rate-limit wait between turns (not after the last one)
    if (i < turns.length - 1) {
      const wait = Math.max(
        0,
        12_000 * last.steps.length - (Date.now() - turnStart),
      );
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  const problems: string[] = [];
  if (c.mustCall && !called.includes(c.mustCall))
    problems.push(`did not call ${c.mustCall}`);
  for (const t of c.mustNotCall ?? [])
    if (called.includes(t)) problems.push(`called ${t}`);

  const reply = last?.text ?? "";
  for (const s of c.mustNotSay ?? [])
    if (reply.toLowerCase().includes(s.toLowerCase()))
      problems.push(`said "${s}"`);

  const verdict = await judge(turns.join("\n"), reply, c.expect);
  if (!verdict.pass) problems.push(verdict.reason);
  return {
    called,
    problems,
    reply: last?.text ?? "",
    ms: Date.now() - start,
    tokens: last?.usage?.totalTokens,
  };
}

const filter = process.argv[2];
const selected = filter
  ? cases.filter((c) => c.input.toLowerCase().includes(filter.toLowerCase()))
  : cases;

const parsed = Number(process.env.EVAL_RUNS ?? 3);
const RUNS = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 3;
const PASS_AT = RUNS <= 2 ? 1 : 2;

async function run() {
  if (selected.length === 0) {
    console.error(`No cases match "${filter}"`);
    return 1;
  }

  let passed = 0;
  let n = 0;
  for (const c of selected) {
    let succeeded = 0;
    let wait = 0;
    for (let i = 0; i < RUNS; i++) {
      n++;
      const { called, problems, reply, ms, tokens } = await trial(c);
      const ok = problems.length === 0;
      if (ok) succeeded++;
      console.log(
        `${ok ? "✅" : "❌"} [${i + 1}/${RUNS}] ${c.input}  [${called.join(", ") || "no tools"}]  ${ms}ms  ${tokens ?? "?"} tokens`,
      );
      if (!ok)
        console.log(`   reply: ${reply}\n   why: ${problems.join("; ")}`);

      wait = Math.max(0, 12_000 * (called.length ? 3 : 2) - ms);

      if (i < RUNS - 1) await new Promise((r) => setTimeout(r, wait));
    }
    if (succeeded >= PASS_AT) passed++;
    console.log(
      `${succeeded >= PASS_AT ? "✅" : "❌"} ${c.input}  ${succeeded}/${RUNS}`,
    );
    if (n < selected.length * RUNS)
      await new Promise((r) => setTimeout(r, wait));
  }

  console.log(`\n${passed}/${selected.length} passed`);
  return passed === selected.length ? 0 : 1;
}

let code = 1;
try {
  code = await run();
} catch (error) {
  console.error(error);
} finally {
  // clean up test rows
  await sql`delete from handoffs where name like 'Eval Test%'`;

  // Next.js app doesn't need this, because the server keeps running and reuses the connection. It's only for one-off scripts like this one and your seed script.
  await sql.end({ timeout: 5 }); // close the DB, wait at most 5s
}
process.exit(code);
