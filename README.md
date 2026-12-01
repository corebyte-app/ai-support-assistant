# Harbour Cafe AI Assistant

An AI support chat for a small cafe website in Auckland. It answers questions, checks opening hours and makes table bookings.

**Live demo:** https://ai-support-assistant-zeta.vercel.app/

![Chat screenshot](docs/screenshot.png)

## Features

- Streaming chat (Vercel AI SDK, `useChat`)
- Tool calling: `getOpeningHours`, `createBooking` (server-side checks with Zod)
- Booking card UI in the chat
- System prompt with guardrails (stays on topic, never invents bookings)
- Rate limit with Upstash Redis (10 messages/min per IP), input and output size limits
- 15 eval cases in evals/cases.ts (see docs/test-questions.md

## Tech

Next.js (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK · Vercel AI Gateway · Upstash Redis · Vercel

## Run locally

    pnpm install
    cp .env.example .env.local   # then add your keys
    pnpm dev

## Evals

Automated checks live in `evals/cases.ts`. Run them with:

    pnpm eval              # 3 runs per case, pass if 2 of 3 succeed
    EVAL_RUNS=1 pnpm eval  # quick single run
    pnpm eval pizza     # only cases whose question matches

Latest score: 1 Dec 2026, 15/15 (2-of-3). See docs/test-questions.md for the log.
