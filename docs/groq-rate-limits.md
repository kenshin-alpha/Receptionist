# Groq rate limits — review and options

## What the logs will show

Every `/chat` call now logs, for each model call and each tool call:

```
groq.chat ok iter=N dur=XXXms budget_left=YYYms
groq.chat err iter=N status=S code=C dur=XXXms budget_left=YYYms
tool.NAME ok=true dur=XXXms budget_left=YYYms
```

To check whether the free-plan limits are being hit, in Vercel → the
backend project → Logs, filter by:

- `groq.chat err` — any non-200 from Groq
- `status=429` — rate-limited specifically
- `status=408` or `status=504` — our own per-call timeout tripped

If any lines show `status=429`, you are hitting Groq rate limits. If
you see `status=5xx` without 429, it's Groq instability, not a limit.

## Free plan limits (as of this change)

Groq's free tier for the model we use (`openai/gpt-oss-20b`) has, per
their published docs:

- **RPM**: ~30 requests per minute, per model, per account
- **RPD**: ~14,400 requests per day
- **TPM**: ~6,000 tokens per minute, per model

The 30-RPM cap is the most likely to trip during a conversation: a
single patient message can issue up to six model calls today (one per
tool round-trip in our loop), so a single-user demo session of 5
back-and-forth messages can burn ~30 requests in under a minute.

## What this branch reduces without changing the plan

Prompt-size reductions landed in this branch (items 2–6):

1. `check_availability` now returns at most 3 slots (was 20). Each
   returned slot is a small JSON object, and we drop the duplicate
   "same instant, different practitioner" rows before the model sees
   them — so each tool result is ~85% smaller.
2. The system prompt no longer asks the model to compute UTC or
   weekdays — removing "think-through" steps that bloat output tokens.
3. `confirm_pending_action` and `discard_pending_action` take no
   arguments, so a confirmation turn no longer re-ships IDs and
   timestamps through the model.
4. The 20-second total budget plus `MIN_MODEL_CALL_MS=2_000` guard
   stops a call from being started with less than 2s remaining,
   eliminating the retries that used to pile on top of a 429.
5. `maxRetries: 0` on the Groq SDK was set earlier in this branch.
   The SDK no longer silently retries 429s with exponential backoff.

Net effect: per message, expect ~2 model calls instead of ~6, each
with ~200 fewer input tokens. Rough estimate: throughput headroom
goes up by roughly 3×.

## Options before changing model or plan

Prefer these in order:

1. **Watch the logs for a day** after this deploy. If `429` doesn't
   show up in normal use, do nothing.
2. **Trim the system prompt**: drop the 14-day calendar for
   conversations that don't involve dates further than 7 days out
   (gated by the model's first tool call). Saves ~150 tokens.
3. **Switch to a smaller Groq model** (`llama-3.1-8b-instant`) only
   for the final "narrate the result" call — tool-calling stays on
   the current model. Keeps quality for the hard step and lifts TPM.
4. **Move to a paid Groq tier**. Dev tier unlocks ~1,000 RPM and
   ~60k TPM; cost is pay-as-you-go. This is the first change that
   actually spends money.
5. **Swap provider** (Anthropic, OpenAI) — the biggest change, and
   only worth it if Groq-specific limits are the blocker rather than
   spend.

Items 1 and 2 are free. Item 3 is free and model-compat-tested
inside this repo (we already use `openai/gpt-oss-20b`; swapping just
the narrating call is a one-line config split). Items 4 and 5 are
spend decisions — please read the logs first and then pick.

## One-liners to pull the numbers

Vercel CLI, if preferred over the dashboard:

```powershell
vercel logs --project receptionist-tau-nine --since 24h `
  | Select-String "groq.chat err"
```

Count 429s only:

```powershell
vercel logs --project receptionist-tau-nine --since 24h `
  | Select-String "status=429"
```
