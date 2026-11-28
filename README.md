# Regie

Every AI action recorded in a ledger, and carried out only after your approval.

Live demo: https://regie-five.vercel.app/demo · How it works: https://skyhan.app/en/projects/regie

Regie is a control room for a business's AI employees. The AI proposes replies and actions, and everything it sees,
proposes and does goes, with a reason in plain language, into a log. Try it yourself: send a message as a customer,
then approve the draft reply as the business owner.

## How it works

1. **Receive.** Every message arrives in one place, whatever the channel.
2. **Propose.** The AI proposes a reply and says why and how sure it is.
3. **Approve.** If the system is in doubt, it waits for you: visible, not hidden.
4. **Execute.** Only after your approval does it really happen, and it is recorded as evidence.

## Under the hood

- A hash-chained Action Ledger records every observation, every proposal and every action; each entry holds the hash
  of the previous one, and the database refuses to change or delete entries.
- Each action type has an autonomy level. If that level or the confidence is too low, the system waits for human
  approval; in the demo, every proposal waits.
- A proposal that waits too long expires.
- You mark a carried-out action as reverted, with a reason; the original stays.
- A halt button immediately stops new follow-ups, scheduled actions and the approval of proposals that were already
  waiting, and records the halt in the ledger.
- A changed entry shows up on verification, and anyone who keeps a signed checkpoint of the demo will also see it if
  the log is fully rewritten later. The public key is in `docs/checkpoint-public-key.pem`.

## Stack

Next.js 16 and TypeScript, Supabase (Postgres with row-level security), OpenAI or Anthropic for the model
(`REGIE_LLM_PROVIDER`), n8n for outgoing actions, Vitest for the tests.

## Run it

```bash
npm ci
npm test          # unit tests, no external services needed
cp .env.example .env.local
npm run dev
```

The app itself needs a Supabase project with the migrations in `supabase/migrations` applied, and the keys listed in
`.env.example`.

## License

© Salih Kayhan. Code shown as portfolio; all rights reserved.
