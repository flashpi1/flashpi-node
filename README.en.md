# Flashpi for Node.js

The official Node.js and TypeScript SDK for [Flashpi](https://flashpi.com.ec), the electronic
invoicing API for Ecuador's SRI.

[Español](README.md)

- The 54 operations of the API: the six document types, documents (XML, RIDE PDF, email),
  ZIP exports, issuers with establishments, emission points and .p12 certificates, webhooks and
  events.
- TypeScript types generated from the API's OpenAPI document.
- Safe retries: every issuing request carries an `Idempotency-Key`, so a retry never issues a
  document twice.
- Typed errors (RFC 9457) with their `code`, field errors and `requestId`.
- Automatic pagination with `for await`.
- Webhook signature verification (Standard Webhooks).
- No dependencies. Runs on Node.js 22 or later, Bun, Deno and Cloudflare Workers, with `import`
  or `require`.

## Install

```bash
npm install @flashpi/node
```

Or `pnpm add @flashpi/node`, `yarn add @flashpi/node`, `bun add @flashpi/node`.

## Getting started

Create an API key in the [console](https://flashpi.com.ec/app/) and keep it in the
`FLASHPI_API_KEY` environment variable. An `fp_test_` key issues in the SRI's test environment;
an `fp_live_` key issues real documents in production.

```ts
import { Flashpi } from '@flashpi/node'

// Reads FLASHPI_API_KEY; you can also pass it: new Flashpi('fp_test_...')
const flashpi = new Flashpi()

const invoice = await flashpi.invoices.create({
  issuerId: '<the demo issuer id or yours>',
  establishment: '001',
  emissionPoint: '001',
  customer: {
    idType: 'ruc',
    id: '1760013210001',
    name: 'PRUEBAS SERVICIO DE RENTAS INTERNAS',
    address: 'Av. Amazonas y Villalengua, Quito',
  },
  items: [
    {
      code: 'P-001',
      description: 'Test service',
      quantity: '1',
      unitPrice: '1.00',
      taxes: [{ type: 'vat', rate: '15' }],
    },
  ],
  payments: [{ method: 'cash', amount: '1.15' }],
  options: { waitForAuthorization: true },
})

console.log(invoice.status, invoice.accessKey)
```

Amounts and quantities are **strings** (`'1.15'`), never numbers, so no decimals are lost.

The last payment may leave out `amount`: Flashpi gives it what the other payments leave of the
total, so `payments: [{ method: 'cash' }]` pays the whole 1.15 here. With several payments none
can be zero (`zero_payment`). See the [rules](https://flashpi.com.ec/docs/en/documents/#totals).

With the **demo issuer** you can issue test documents without uploading a certificate: its id is
on the console's Overview (up to 50 documents a day). See
[Sandbox and demo issuer](https://flashpi.com.ec/docs/en/sandbox/).

## Issuing documents

| Document                                    | Method                                     |
| ------------------------------------------- | ------------------------------------------ |
| Invoice (factura)                           | `flashpi.invoices.create(body)`            |
| Credit note (nota de crédito)               | `flashpi.creditNotes.create(body)`         |
| Debit note (nota de débito)                 | `flashpi.debitNotes.create(body)`          |
| Purchase settlement (liquidación de compra) | `flashpi.purchaseSettlements.create(body)` |
| Waybill (guía de remisión)                  | `flashpi.waybills.create(body)`            |
| Withholding (comprobante de retención)      | `flashpi.withholdings.create(body)`        |

They all return the document. By default the answer comes right away with the status
`processing`, and the SRI's outcome arrives by webhook. With
`options: { waitForAuthorization: true }` the API waits for the SRI (15 s by default, up to 30 s
with `waitTimeoutSeconds`) and returns `authorized`, `rejected` or `failed`; if the SRI takes
longer, it returns `processing` or `pending_sri` and the document carries on.

`flashpi.status.get()`, which needs no key, tells whether the API answers and, in `sri`, how the
SRI's web services are doing in its test (`test`) and production (`production`) environments,
which Flashpi checks every minute: `operational`, `degraded`, `outage` or `unknown`. While the
SRI does not answer, Flashpi keeps the documents and retries them.

```ts
const { sri } = await flashpi.status.get()
if (sri.production.status === 'outage') {
  console.log("The SRI's production environment has not answered since", sri.production.since)
}
```

## Documents

```ts
const document = await flashpi.documents.get(invoice.id)

const { xml, kind } = await flashpi.documents.xml(invoice.id) // kind: 'authorized' once the SRI authorized it
const pdf = await flashpi.documents.pdf(invoice.id) // the RIDE, as a Uint8Array
await writeFile(`${invoice.accessKey}.pdf`, pdf)

await flashpi.documents.sendEmail(invoice.id) // emails the RIDE and XML to the buyer again
```

## Lists and pagination

A list call returns a page. `for await` walks every page, fetching them as you go:

```ts
for await (const document of flashpi.documents.list({
  status: 'authorized',
  issueDateFrom: '2026-11-01',
})) {
  console.log(document.accessKey)
}

const page = await flashpi.documents.list({ limit: 50 })
page.data // the documents of this page
if (page.hasNextPage()) await page.nextPage()
```

## Errors

Every API error is an `APIError` subclass chosen by its HTTP status. Branch on `code`, which is
stable and in English; `message` follows the requested language.

```ts
import { APIError, UnprocessableEntityError } from '@flashpi/node'

try {
  await flashpi.invoices.create(body)
} catch (error) {
  if (error instanceof UnprocessableEntityError) {
    console.log(error.code) // 'validation_failed', 'total_mismatch', ...
    for (const field of error.errors) console.log(field.field, field.message)
  } else if (error instanceof APIError) {
    console.log(error.status, error.code, error.requestId) // share requestId with support
  }
  throw error
}
```

| Class                      | Status | Example `code`s                                                                                           |
| -------------------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `BadRequestError`          | 400    | `malformed_json`, `invalid_idempotency_key`                                                               |
| `AuthenticationError`      | 401    | `authentication_required`, `invalid_api_key`                                                              |
| `APIError`                 | 402    | `insufficient_credits`                                                                                    |
| `PermissionDeniedError`    | 403    | `key_read_only`, `key_scope_mismatch`, `ip_not_allowed`, `live_key_required`, `credits_frozen`            |
| `NotFoundError`            | 404    | `not_found`                                                                                               |
| `ConflictError`            | 409    | `sequential_already_used`, `certificate_required`, `ride_not_available`, `webhook_endpoint_limit_reached` |
| `APIError`                 | 410    | `export_expired`                                                                                          |
| `UnprocessableEntityError` | 422    | `validation_failed`, `total_mismatch`                                                                     |
| `RateLimitError`           | 429    | `demo_issuer_quota_exceeded`, `account_email_limit_reached`                                               |
| `InternalServerError`      | 5xx    | `internal_error`                                                                                          |
| `ConnectionError`          | —      | no answer (network); `TimeoutError` when it timed out                                                     |

Some errors carry extra members in `error.problem`, such as `documentId`, `limit`, `resetsAt` or
`rideStatus`. For Spanish messages: `new Flashpi({ language: 'es' })`.

When issuing, a `ConflictError` with `certificate_required`, `certificate_expired`,
`certificate_not_yet_valid`, `certificate_blocked` or `certificate_revoked` means the issuer has no
certificate that can sign in your key's mode (none accepted, or the reason of the newest one).
Nothing was created and no sequential was used, and the SDK does not retry it: upload a valid
certificate (or wait until Flashpi accepts the one it is verifying; a blocked one is checked again
every hour), then issue again.

A `validation_failed` lists in `error.errors` every field that breaks an SRI rule, all together;
each one's `message` gives the value that applies:

| `code`                             | Field                        | What to do                                                                                                       |
| ---------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `final_consumer_limit_exceeded`    | `customer.idType`            | An invoice to a final consumer totals at most USD 50.00 (VAT included): identify the buyer.                      |
| `modified_document_not_authorized` | `modifiedDocument.number`    | The invoice is not authorized (the message gives its status): a credit note only modifies an authorized invoice. |
| `date_mismatch`                    | `modifiedDocument.issueDate` | Send the invoice's issue date, the one in the message.                                                           |
| `final_consumer_invoice`           | `modifiedDocument.number`    | Since 1 January 2026, an invoice to a final consumer cannot be corrected with a credit note.                     |
| `credit_exceeds_invoice`           | `modifiedDocument.number`    | The credit notes would exceed the invoice's total: credit at most what the message says.                         |

The last four apply to a credit note on an invoice Flashpi issued (the same issuer, mode and
number, in your account); an invoice issued in another system is not checked.

## Retries and idempotency

The SDK retries network errors, timeouts, and 408, 429 (when asked to wait 60 s or less) and
5xx answers up to 2 times, with growing waits. Every POST carries an `Idempotency-Key` that its
retries repeat, so the API never issues twice:

- When a retry finds that the first attempt did create the document, the SDK returns that
  document.
- When the first attempt is still running on the API (for example, the connection dropped while
  it waited for the SRI), the SDK waits for it with the same key, up to the call's time limit,
  without using up retries.

To use your own key (for example your order id), pass it in the options:

```ts
await flashpi.invoices.create(body, { idempotencyKey: `order-${order.id}` })
```

If issuing still fails, the error (a `FlashpiError`) carries the key it used in
`error.idempotencyKey`. Trying again with `{ idempotencyKey: error.idempotencyKey }` never issues
a second document: within 24 hours the API returns the first answer again; after that (or if the
API lost track of the first attempt), the call fails with a 422 `idempotency_key_reused` whose
`error.problem.documentId` is the existing document (read it with `flashpi.documents.get`).

```ts
try {
  await flashpi.invoices.create(body)
} catch (error) {
  if (error instanceof FlashpiError && error.idempotencyKey) {
    await saveForRetry(body, error.idempotencyKey) // your retry queue
  }
  throw error
}
```

A call cancelled through `signal` rejects with the signal's reason, which is not a
`FlashpiError` and has no key: if you cancel issuing with `signal`, pass your own `idempotencyKey`.

Daily limits (such as the demo issuer's quota) are not retried: they are thrown as a
`RateLimitError` with `retryAfter` in seconds.

A 402 `insufficient_credits` (the account has no credits left for a live document; test
documents stay free) and a 403 `credits_frozen` (the account's credits are on hold while Flashpi
reviews a payment; contact soporte@flashpi.com.ec) are not retried either.

## Webhooks

Verify every webhook with the body **exactly as received** (not parsed) and the endpoint's
`whsec_` secret. `unwrapWebhook` needs no API key.

```ts
import express from 'express'
import { unwrapWebhook, WebhookVerificationError } from '@flashpi/node'

const app = express()

app.post('/webhooks/flashpi', express.raw({ type: 'application/json' }), async (req, res) => {
  let event
  try {
    event = await unwrapWebhook(req.body, req.headers, process.env.FLASHPI_WEBHOOK_SECRET!)
  } catch (error) {
    if (error instanceof WebhookVerificationError) return res.status(400).end()
    throw error
  }

  switch (event.type) {
    case 'webhook_endpoint.verification':
      // The endpoint's activation: answer the challenge.
      return res.json({ challenge: event.data.challenge })
    case 'invoice.authorized':
      console.log('Authorized', event.data.accessKey) // event.data is the document
      break
    case 'invoice.rejected':
      console.log('Rejected', event.data.sriMessages)
      break
  }
  res.status(204).end()
})
```

On Next.js, Hono, Cloudflare Workers or anywhere with a `Request`:

```ts
const event = await unwrapWebhook(await request.text(), request.headers, env.FLASHPI_WEBHOOK_SECRET)
```

Store `event.id` and skip repeats: an event can arrive more than once. During a secret rotation
Flashpi signs with both the new and the previous secret, so either works. If the endpoint uses
`thin` mode (no `data`), use `unwrapWebhook<ThinWebhookEvent>(...)` and fetch the event with
`flashpi.events.get(event.id)`.

## Exporting documents

An export gathers one issuer's documents issued between two dates into a ZIP: the authorized XML
and the RIDE (PDF) of each authorized document, plus an `index.csv` of every document of those
dates in any status. The dates are calendar days in Ecuador (`YYYY-MM-DD`), both included, up to
one year apart and none after today. A test key exports test documents and a live key live ones.
Exports are free: they use no credits.

```ts
const created = await flashpi.exports.create({
  issuerId: '<your issuer id>',
  issueDateFrom: '2026-11-01',
  issueDateTo: '2026-11-30',
})
console.log(created.status) // 'queued'
```

Flashpi builds the ZIP in the background (`queued`, then `processing`) and ends `completed` or
`failed`. To know when it is ready, subscribe your endpoint to the `export.completed` and
`export.failed` events, whose `event.data` is the export, or read it with
`flashpi.exports.get(created.id)`. Each issuer has one export in progress per mode at a time (a
`ConflictError` with `export_in_progress`). `flashpi.exports.list({ issuerId, status })` lists
them, newest first.

Once it is `completed`, ask for its link and download the ZIP with a separate request **without**
the `Authorization` header: the link carries its own signature, and your API key must never reach
the storage.

```ts
import { writeFile } from 'node:fs/promises'

const link = await flashpi.exports.downloadLink(created.id) // { url, expiresAt, filename }
const response = await fetch(link.url) // no Authorization
if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status}`)
await writeFile(link.filename, response.body) // writes the ZIP as it arrives
```

The link works for 5 minutes (a download that started finishes): do not store it; ask for a new
one with `downloadLink()` whenever you need it. The ZIP is kept 7 days. Before the export is
`completed`, or after it failed, the answer is a `ConflictError` with `export_not_ready`; once the
ZIP is deleted, a 410 `APIError` with `export_expired`: create another export.

## Issuers and certificates

These operations need an account-wide key with read and write access.

An issuer starts from its electronic signature (.p12): Flashpi checks it, reads the RUC and asks
the SRI, and returns a `prefill` with what it found so you can build the issuer.

```ts
import { readFile } from 'node:fs/promises'

let onboarding = await flashpi.issuerOnboardings.create({
  file: await readFile('firma.p12'),
  password: process.env.P12_PASSWORD!,
})
while (onboarding.status === 'verifying') {
  await new Promise((resolve) => setTimeout(resolve, 2000))
  onboarding = await flashpi.issuerOnboardings.get(onboarding.id)
}
if (onboarding.status !== 'ready')
  throw new Error(onboarding.rejection?.message ?? onboarding.status)

const { prefill } = onboarding
const { issuer } = onboarding.existingIssuer
  ? // You already have that RUC: the certificate is added to that issuer (a renewal).
    await flashpi.issuerOnboardings.complete(onboarding.id)
  : // A new RUC: you confirm the issuer's data, starting from the prefill.
    await flashpi.issuerOnboardings.complete(onboarding.id, {
      legalName: prefill?.legalName ?? 'MY COMPANY S.A.',
      headOfficeAddress: prefill?.headOfficeAddress ?? 'Av. Amazonas N24-100, Quito',
      taxProfile: {
        keepsAccounting: prefill?.taxProfile.keepsAccounting ?? false,
        rimpeRegime:
          prefill?.taxProfile.rimpeRegime === 'general'
            ? null
            : (prefill?.taxProfile.rimpeRegime ?? null),
        // For a special taxpayer or a withholding agent, add their resolution numbers.
      },
      // When onboarding.rucNeedsConfirmation is true, send { ruc } too.
    })

for await (const establishment of flashpi.issuers.establishments.list(issuer.id)) {
  console.log(establishment.code)
}
```

To **renew an issuer's signature** for test and live mode at once, run the same flow with the
new .p12: Flashpi recognizes the RUC (`existingIssuer`) and `complete()` with no data adds the
certificate. `flashpi.issuers.certificates.upload(issuerId, { file, password })`, instead,
uploads a certificate for the mode of the key you use only (test or live).

To **ask the holder for the signature** (a worker, a customer) without the .p12 or its password
going through your servers, create a link for the issuer and share it:

```ts
const link = await flashpi.issuers.certificateUploadLinks.create(issuer.id)
console.log(link.url) // share it: only this response has it
```

That person uploads the signature on a Flashpi page, with no user, and accepts an authorization you
can read later in `authorization`. The link works 7 days and for one signature of that issuer's
RUC, in the mode of your key, and creating another one revokes it. Flashpi does not keep `url`: it
is `null` in `get()` and `list()`, and also when the response was lost and the SDK retried. In that
case, create another link. `certificateUploadLinks.get()` tells you its status, and `revoke()`
revokes it. When the signature is accepted you receive `certificate.verified` or
`certificate.pending`.

Flashpi tells you before a **signature expires**: the `certificate.expiring` event comes 30 and 7
days before, and `certificate.expired` when it expires. `data.validUntil` is the date. There is no
notice when the issuer already has another signature that lasts longer.

Once an issuer has live documents, a test key can no longer change it, its establishments or its
emission points, nor renew its signature: the API answers 403 `live_key_required`, and a live key
is needed. An accepted certificate may carry `warnings`: with `ruc_mismatch`, it is a test
certificate that is not for the issuer's RUC, and it signs test documents only.

To **delete a certificate** Flashpi should no longer keep (a signature you replaced, or one
uploaded by mistake):

```ts
const certificate = await flashpi.issuers.certificates.delete(issuer.id, certificateId)
console.log(certificate.status, certificate.deletedAt) // 'deleted' and since when
```

Its .p12 and password are erased at once and it never signs again; its public data stays, so the
documents it signed stay explainable. Until another certificate is accepted, the issuer cannot
sign and issuing answers a `ConflictError` with `certificate_required`: when you replace a
signature, upload the new one first. While documents are being signed with it, or while it is
still `processing`, the answer is a `ConflictError` with `certificate_in_use` (try again in a few
minutes). A certificate of both test and live
(`allModes`) of an issuer with live documents can only be deleted with a live key
(`live_key_required`). A 503 `service_unavailable` means the certificate is deleted but its .p12
still has to be erased: the SDK retries it, and calling `delete()` again finishes it. Deleting a
deleted certificate changes nothing. Flashpi sends the `certificate.deleted` event.

The signature's holder is `onboarding.certificate.holder`: show its `companyName` as the company
(its razón social; `null` for a natural person) and `jobTitle` as the holder's job title.
`organization` is the certificate's O as it is, and some certification authorities put their own
name there.

## Options

```ts
const flashpi = new Flashpi({
  apiKey: process.env.FLASHPI_API_KEY, // defaults to the FLASHPI_API_KEY variable
  language: 'es', // language of the messages: 'en' (default) or 'es'
  timeout: 60_000, // milliseconds per attempt (raised by itself in sync mode)
  maxRetries: 2, // 0 turns retries off
})
```

Every method takes the options of that request last: `idempotencyKey`, `timeout`,
`maxRetries`, `signal` (an `AbortSignal` to cancel), `language`, `correlationId` (your own id,
which Flashpi logs) and `headers`.

To see the HTTP response and the request id:

```ts
const { data, response, requestId } = await flashpi.documents.get(id).withResponse()
```

## Servers only

Your API key is a secret. The SDK refuses to run in a browser; call Flashpi from your backend.
With a simulated DOM (jsdom or happy-dom) on Node.js the client is created: in those tests pass a
mocked `fetch` through the `fetch` option. Tests that call a real server should run in the `node`
environment (for example with `// @vitest-environment node`).

On Deno, the SDK reads `FLASHPI_API_KEY` only with permission: `deno run --allow-env=FLASHPI_API_KEY`.

## License

[MIT](LICENSE) © 2026 SIGNIADIGITAL S.A.
