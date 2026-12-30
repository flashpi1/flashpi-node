import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  APIError,
  type Certificate,
  type CertificateUploadLink,
  type CertificateWarning,
  ConflictError,
  type CreateExport,
  type CreateInvoice,
  type Export,
  type ExportDownload,
  type ExportListParams,
  type Flashpi,
  type IssuerOnboardingHolder,
  type SriEnvironmentStatus,
} from '../src'
import { client, documentBody, json, page, problem, sentJson } from './support'

const I = 'iss_1'
const E = 'est_1'
const P = 'pt_1'
const C = 'cert_1'
const O = 'onb_1'
const D = 'doc_1'
const W = 'whe_1'
const L = 'del_1'
const K = 'lnk_1'
const V = 'evt_1'
const X = 'exp_1'

interface Case {
  name: string
  call: (flashpi: Flashpi) => PromiseLike<unknown>
  method: string
  path: string
  body?: unknown
  reply?: Response
}

const cases: Case[] = [
  { name: 'status.get', call: (f) => f.status.get(), method: 'GET', path: '/v1/status' },
  {
    name: 'issuers.create',
    call: (f) => f.issuers.create({ ruc: '1' } as never),
    method: 'POST',
    path: '/v1/issuers',
    body: { ruc: '1' },
  },
  {
    name: 'issuers.list',
    call: (f) => f.issuers.list(),
    method: 'GET',
    path: '/v1/issuers',
    reply: page([]),
  },
  { name: 'issuers.get', call: (f) => f.issuers.get(I), method: 'GET', path: `/v1/issuers/${I}` },
  {
    name: 'issuers.update',
    call: (f) => f.issuers.update(I, { tradeName: 'X' }),
    method: 'PATCH',
    path: `/v1/issuers/${I}`,
    body: { tradeName: 'X' },
  },
  {
    name: 'issuers.delete',
    call: (f) => f.issuers.delete(I),
    method: 'DELETE',
    path: `/v1/issuers/${I}`,
    reply: new Response(null, { status: 204 }),
  },
  {
    name: 'establishments.create',
    call: (f) => f.issuers.establishments.create(I, { code: '002' } as never),
    method: 'POST',
    path: `/v1/issuers/${I}/establishments`,
    body: { code: '002' },
  },
  {
    name: 'establishments.list',
    call: (f) => f.issuers.establishments.list(I),
    method: 'GET',
    path: `/v1/issuers/${I}/establishments`,
    reply: page([]),
  },
  {
    name: 'establishments.get',
    call: (f) => f.issuers.establishments.get(I, E),
    method: 'GET',
    path: `/v1/issuers/${I}/establishments/${E}`,
  },
  {
    name: 'establishments.update',
    call: (f) => f.issuers.establishments.update(I, E, { address: 'Quito' }),
    method: 'PATCH',
    path: `/v1/issuers/${I}/establishments/${E}`,
    body: { address: 'Quito' },
  },
  {
    name: 'establishments.delete',
    call: (f) => f.issuers.establishments.delete(I, E),
    method: 'DELETE',
    path: `/v1/issuers/${I}/establishments/${E}`,
    reply: new Response(null, { status: 204 }),
  },
  {
    name: 'emissionPoints.create',
    call: (f) => f.issuers.establishments.emissionPoints.create(I, E, { code: '002' }),
    method: 'POST',
    path: `/v1/issuers/${I}/establishments/${E}/emission-points`,
    body: { code: '002' },
  },
  {
    name: 'emissionPoints.list',
    call: (f) => f.issuers.establishments.emissionPoints.list(I, E),
    method: 'GET',
    path: `/v1/issuers/${I}/establishments/${E}/emission-points`,
    reply: page([]),
  },
  {
    name: 'emissionPoints.get',
    call: (f) => f.issuers.establishments.emissionPoints.get(I, E, P),
    method: 'GET',
    path: `/v1/issuers/${I}/establishments/${E}/emission-points/${P}`,
  },
  {
    name: 'emissionPoints.delete',
    call: (f) => f.issuers.establishments.emissionPoints.delete(I, E, P),
    method: 'DELETE',
    path: `/v1/issuers/${I}/establishments/${E}/emission-points/${P}`,
    reply: new Response(null, { status: 204 }),
  },
  {
    name: 'certificates.list',
    call: (f) => f.issuers.certificates.list(I),
    method: 'GET',
    path: `/v1/issuers/${I}/certificates`,
    reply: page([]),
  },
  {
    name: 'certificates.get',
    call: (f) => f.issuers.certificates.get(I, C),
    method: 'GET',
    path: `/v1/issuers/${I}/certificates/${C}`,
  },
  {
    name: 'certificates.delete',
    call: (f) => f.issuers.certificates.delete(I, C),
    method: 'DELETE',
    path: `/v1/issuers/${I}/certificates/${C}`,
  },
  {
    name: 'certificateUploadLinks.create',
    call: (f) => f.issuers.certificateUploadLinks.create(I),
    method: 'POST',
    path: `/v1/issuers/${I}/certificate-upload-links`,
  },
  {
    name: 'certificateUploadLinks.list',
    call: (f) => f.issuers.certificateUploadLinks.list(I),
    method: 'GET',
    path: `/v1/issuers/${I}/certificate-upload-links`,
    reply: page([]),
  },
  {
    name: 'certificateUploadLinks.get',
    call: (f) => f.issuers.certificateUploadLinks.get(I, K),
    method: 'GET',
    path: `/v1/issuers/${I}/certificate-upload-links/${K}`,
  },
  {
    name: 'certificateUploadLinks.revoke',
    call: (f) => f.issuers.certificateUploadLinks.revoke(I, K),
    method: 'DELETE',
    path: `/v1/issuers/${I}/certificate-upload-links/${K}`,
  },
  {
    name: 'issuerOnboardings.get',
    call: (f) => f.issuerOnboardings.get(O),
    method: 'GET',
    path: `/v1/issuer-onboardings/${O}`,
  },
  {
    name: 'issuerOnboardings.complete (empty body by default)',
    call: (f) => f.issuerOnboardings.complete(O),
    method: 'POST',
    path: `/v1/issuer-onboardings/${O}/complete`,
    body: {},
  },
  {
    name: 'invoices.create',
    call: (f) => f.invoices.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/invoices',
    body: { a: 1 },
  },
  {
    name: 'creditNotes.create',
    call: (f) => f.creditNotes.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/credit-notes',
    body: { a: 1 },
  },
  {
    name: 'debitNotes.create',
    call: (f) => f.debitNotes.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/debit-notes',
    body: { a: 1 },
  },
  {
    name: 'purchaseSettlements.create',
    call: (f) => f.purchaseSettlements.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/purchase-settlements',
    body: { a: 1 },
  },
  {
    name: 'waybills.create',
    call: (f) => f.waybills.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/waybills',
    body: { a: 1 },
  },
  {
    name: 'withholdings.create',
    call: (f) => f.withholdings.create({ a: 1 } as never),
    method: 'POST',
    path: '/v1/withholdings',
    body: { a: 1 },
  },
  {
    name: 'documents.list',
    call: (f) => f.documents.list(),
    method: 'GET',
    path: '/v1/documents',
    reply: page([]),
  },
  {
    name: 'documents.get',
    call: (f) => f.documents.get(D),
    method: 'GET',
    path: `/v1/documents/${D}`,
  },
  {
    name: 'documents.sendEmail',
    call: (f) => f.documents.sendEmail(D),
    method: 'POST',
    path: `/v1/documents/${D}/email`,
    body: {},
  },
  {
    name: 'webhookEndpoints.create',
    call: (f) => f.webhookEndpoints.create({ url: 'https://x' } as never),
    method: 'POST',
    path: '/v1/webhook-endpoints',
    body: { url: 'https://x' },
  },
  {
    name: 'webhookEndpoints.list',
    call: (f) => f.webhookEndpoints.list(),
    method: 'GET',
    path: '/v1/webhook-endpoints',
    reply: page([]),
  },
  {
    name: 'webhookEndpoints.get',
    call: (f) => f.webhookEndpoints.get(W),
    method: 'GET',
    path: `/v1/webhook-endpoints/${W}`,
  },
  {
    name: 'webhookEndpoints.update',
    call: (f) => f.webhookEndpoints.update(W, { disabled: true }),
    method: 'PATCH',
    path: `/v1/webhook-endpoints/${W}`,
    body: { disabled: true },
  },
  {
    name: 'webhookEndpoints.delete',
    call: (f) => f.webhookEndpoints.delete(W),
    method: 'DELETE',
    path: `/v1/webhook-endpoints/${W}`,
    reply: new Response(null, { status: 204 }),
  },
  {
    name: 'webhookEndpoints.getSecret',
    call: (f) => f.webhookEndpoints.getSecret(W),
    method: 'GET',
    path: `/v1/webhook-endpoints/${W}/secret`,
  },
  {
    name: 'webhookEndpoints.rotateSecret',
    call: (f) => f.webhookEndpoints.rotateSecret(W, { previousSecretExpiresInHours: 0 }),
    method: 'POST',
    path: `/v1/webhook-endpoints/${W}/rotate-secret`,
    body: { previousSecretExpiresInHours: 0 },
  },
  {
    name: 'webhookEndpoints.rotateSecret (no body)',
    call: (f) => f.webhookEndpoints.rotateSecret(W),
    method: 'POST',
    path: `/v1/webhook-endpoints/${W}/rotate-secret`,
  },
  {
    name: 'webhookEndpoints.verify',
    call: (f) => f.webhookEndpoints.verify(W),
    method: 'POST',
    path: `/v1/webhook-endpoints/${W}/verify`,
  },
  {
    name: 'deliveries.list',
    call: (f) => f.webhookEndpoints.deliveries.list(W, { status: 'failed' }),
    method: 'GET',
    path: `/v1/webhook-endpoints/${W}/deliveries`,
    reply: page([]),
  },
  {
    name: 'deliveries.get',
    call: (f) => f.webhookEndpoints.deliveries.get(W, L),
    method: 'GET',
    path: `/v1/webhook-endpoints/${W}/deliveries/${L}`,
  },
  {
    name: 'deliveries.replay',
    call: (f) => f.webhookEndpoints.deliveries.replay(W, L),
    method: 'POST',
    path: `/v1/webhook-endpoints/${W}/deliveries/${L}/replay`,
  },
  {
    name: 'events.list',
    call: (f) => f.events.list({ documentId: D }),
    method: 'GET',
    path: '/v1/events',
    reply: page([]),
  },
  { name: 'events.get', call: (f) => f.events.get(V), method: 'GET', path: `/v1/events/${V}` },
  {
    name: 'exports.create',
    call: (f) =>
      f.exports.create({ issuerId: I, issueDateFrom: '2026-11-01', issueDateTo: '2026-11-30' }),
    method: 'POST',
    path: '/v1/exports',
    body: { issuerId: I, issueDateFrom: '2026-11-01', issueDateTo: '2026-11-30' },
    reply: json({}, 202),
  },
  {
    name: 'exports.list',
    call: (f) => f.exports.list(),
    method: 'GET',
    path: '/v1/exports',
    reply: page([]),
  },
  { name: 'exports.get', call: (f) => f.exports.get(X), method: 'GET', path: `/v1/exports/${X}` },
  {
    name: 'exports.downloadLink',
    call: (f) => f.exports.downloadLink(X),
    method: 'GET',
    path: `/v1/exports/${X}/download`,
  },
]

describe('every operation', () => {
  it.each(cases)('$name → $method $path', async ({ call, method, path, body, reply }) => {
    const { flashpi, sent } = client([reply ?? json({})])
    await call(flashpi)
    const request = sent[0]
    expect(request?.method).toBe(method)
    expect(request?.url.pathname).toBe(path)
    if (body === undefined) {
      expect(request?.body).toBeUndefined()
      expect(request?.headers.has('content-type')).toBe(false)
    } else {
      expect(sentJson(request)).toEqual(body)
    }
    expect(request?.headers.has('idempotency-key')).toBe(method === 'POST')
  })

  it('covers the 54 operations of the API', () => {
    // certificates.upload, issuerOnboardings.create, documents.xml and documents.pdf have
    // their own tests below.
    const operations = new Set(cases.map(({ method, path }) => `${method} ${path}`))
    expect(operations.size + 4).toBe(54)
  })
})

describe('issuing documents', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the document of a 200 (sync mode, settled) and of a 202', async () => {
    const { flashpi } = client([json(documentBody(D, 'authorized')), json(documentBody(D), 202)])
    await expect(flashpi.invoices.create({} as never)).resolves.toMatchObject({
      status: 'authorized',
    })
    await expect(flashpi.invoices.create({} as never)).resolves.toMatchObject({
      status: 'processing',
    })
  })

  it('waits for the SRI longer than the client timeout in sync mode', async () => {
    vi.useFakeTimers()
    const slow = (): Promise<Response> =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve(json(documentBody(D, 'authorized')))
        }, 20_000)
      })
    const { flashpi } = client([slow], { timeout: 5_000, maxRetries: 0 })
    const result = flashpi.invoices.create({
      options: { waitForAuthorization: true, waitTimeoutSeconds: 10 },
    } as never)
    const settled = Promise.resolve(result).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    )
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await settled).toMatchObject({ value: { status: 'authorized' } })
  })

  it('sends a last payment without amount, for Flashpi to give it the rest of the total', async () => {
    const { flashpi, sent } = client([json(documentBody(D), 202)])
    const body: CreateInvoice = {
      issuerId: I,
      establishment: '001',
      emissionPoint: '001',
      customer: { idType: 'final_consumer' },
      items: [
        {
          code: 'P-001',
          description: 'Test service',
          quantity: '1',
          unitPrice: '10.00',
          taxes: [{ type: 'vat', rate: '15' }],
        },
      ],
      payments: [{ method: 'credit_card', amount: '10.00' }, { method: 'cash' }],
    }
    await flashpi.invoices.create(body)
    const { payments } = sentJson(sent[0]) as CreateInvoice
    expect(payments).toEqual([{ method: 'credit_card', amount: '10.00' }, { method: 'cash' }])
    expect(payments[1]).not.toHaveProperty('amount')
  })

  it('keeps the client timeout when not waiting', async () => {
    vi.useFakeTimers()
    const slow = (request: { signal: AbortSignal | null | undefined }): Promise<Response> =>
      new Promise((resolve, reject) => {
        request.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'))
        })
        setTimeout(() => {
          resolve(json({}))
        }, 20_000)
      })
    const { flashpi } = client([slow], { timeout: 5_000, maxRetries: 0 })
    const settled = Promise.resolve(flashpi.invoices.create({} as never)).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    )
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await settled).toMatchObject({ error: { name: 'TimeoutError' } })
  })
})

describe('documents', () => {
  it('returns the XML and which stage it is', async () => {
    const { flashpi, sent } = client([
      new Response('<autorizacion/>', {
        headers: { 'content-type': 'application/xml', 'flashpi-xml-kind': 'authorized' },
      }),
      new Response('<factura/>', { headers: { 'content-type': 'application/xml' } }),
    ])
    await expect(flashpi.documents.xml(D)).resolves.toEqual({
      xml: '<autorizacion/>',
      kind: 'authorized',
    })
    expect(sent[0]?.url.pathname).toBe(`/v1/documents/${D}/xml`)
    expect(sent[0]?.headers.get('accept')).toBe('application/xml, application/problem+json')
    const { data, requestId } = await flashpi.documents.xml(D).withResponse()
    expect(data.kind).toBeNull()
    expect(requestId).toBeNull()
  })

  it('returns the RIDE as bytes', async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46])
    const { flashpi, sent } = client([
      new Response(pdf, { headers: { 'content-type': 'application/pdf' } }),
    ])
    const bytes = await flashpi.documents.pdf(D)
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect([...bytes]).toEqual([...pdf])
    expect(sent[0]?.url.pathname).toBe(`/v1/documents/${D}/pdf`)
    expect(sent[0]?.headers.get('accept')).toBe('application/pdf, application/problem+json')
  })

  it('throws ride_not_available as a ConflictError with the RIDE status', async () => {
    const { flashpi } = client([problem(409, 'ride_not_available', { rideStatus: 'pending' })])
    const error: unknown = await flashpi.documents.pdf(D).then(
      () => null,
      (reason: unknown) => reason,
    )
    expect(error).toBeInstanceOf(ConflictError)
    expect((error as ConflictError).problem?.rideStatus).toBe('pending')
  })
})

describe('certificates', () => {
  it('reads the warnings of an accepted certificate', async () => {
    const warning: CertificateWarning = {
      code: 'ruc_mismatch',
      message: "This certificate is not for the issuer's RUC: it signs test documents only.",
    }
    const { flashpi } = client([
      json({ id: C, status: 'accepted', usable: true, warnings: [warning] }),
      json({ id: C, status: 'accepted', usable: true, warnings: [] }),
    ])
    const certificate = await flashpi.issuers.certificates.get(I, C)
    expect(certificate.warnings).toEqual([warning])
    expect(certificate.warnings.map(({ code }) => code)).toEqual(['ruc_mismatch'])
    const clean = await flashpi.issuers.certificates.get(I, C)
    expect(clean.warnings).toEqual([])
  })

  it('deletes a certificate and returns it with status deleted and deletedAt', async () => {
    const deleted = {
      id: C,
      issuerId: I,
      environment: 'test',
      allModes: false,
      status: 'deleted',
      usable: false,
      serialNumber: '4f2a9c01',
      sha256Fingerprint: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      rejection: null,
      warnings: [],
      deletedAt: '2026-12-02T15:04:05.000Z',
    } satisfies Partial<Certificate>
    const { flashpi, sent } = client([json(deleted), json({ ...deleted, deletedAt: null })])
    const certificate = await flashpi.issuers.certificates.delete(I, C)
    expect(certificate).toEqual(deleted)
    expect(certificate.status).toBe('deleted')
    expect(certificate.usable).toBe(false)
    expect(certificate.deletedAt).toBe('2026-12-02T15:04:05.000Z')
    const request = sent[0]
    expect(request?.method).toBe('DELETE')
    expect(request?.url.pathname).toBe(`/v1/issuers/${I}/certificates/${C}`)
    expect(request?.body).toBeUndefined()
    expect(request?.headers.has('idempotency-key')).toBe(false)
    // A certificate that is not deleted has a null deletedAt.
    const read = await flashpi.issuers.certificates.delete(I, C)
    expect(read.deletedAt).toBeNull()
  })
})

describe('certificate upload links', () => {
  const link = {
    id: K,
    issuerId: I,
    environment: 'live',
    status: 'active',
    url: 'https://flashpi.com.ec/app/certificate-upload#token=t0k3n',
    attemptsLeft: 10,
    certificateId: null,
    authorization: null,
    expiresAt: '2027-01-06T15:00:00.000Z',
    usedAt: null,
    revokedAt: null,
    createdAt: '2026-12-30T15:00:00.000Z',
  } satisfies CertificateUploadLink

  it('creates a link with its url, which a retry after a lost response does not have', async () => {
    const { flashpi, sent } = client([
      json(link, 201),
      new Response(null, { status: 503 }),
      json({ ...link, url: null }, 201),
    ])
    const created = await flashpi.issuers.certificateUploadLinks.create(I)
    expect(created.url).toBe(link.url)
    const retried = await flashpi.issuers.certificateUploadLinks.create(I)
    expect(retried.url).toBeNull()
    expect(sent).toHaveLength(3)
    expect(sent[2]?.headers.get('idempotency-key')).toBe(sent[1]?.headers.get('idempotency-key'))
  })

  it('reads the authorization the holder accepted', async () => {
    const authorization = {
      acceptedAt: '2026-12-31T10:00:00.000Z',
      version: '2026-12-30',
      text: 'Autorizo a Ofertas S.A. a guardar esta firma.',
      ipAddress: '203.0.113.7',
    }
    const { flashpi } = client([
      json({ ...link, url: null, status: 'used', certificateId: C, authorization }),
    ])
    const used = await flashpi.issuers.certificateUploadLinks.get(I, K)
    expect(used.status).toBe('used')
    expect(used.certificateId).toBe(C)
    expect(used.authorization).toEqual(authorization)
  })
})

describe('issuer onboardings', () => {
  it("reads the holder's company and job title", async () => {
    const representative: IssuerOnboardingHolder = {
      commonName: 'JUAN CARLOS PEREZ LOPEZ',
      organization: 'ENTIDAD DE CERTIFICACION S.A.',
      companyName: 'SUPERMERCADOS LA PRADERA S.A.',
      jobTitle: 'REPRESENTANTE LEGAL',
    }
    const person: IssuerOnboardingHolder = {
      commonName: 'MARIA FERNANDA SALAZAR VEGA',
      organization: null,
      companyName: null,
      jobTitle: null,
    }
    const { flashpi } = client([
      json({ id: O, status: 'ready', certificate: { holder: representative } }),
      json({ id: O, status: 'ready', certificate: { holder: person } }),
    ])
    const onboarding = await flashpi.issuerOnboardings.get(O)
    expect(onboarding.certificate?.holder).toEqual(representative)
    expect(onboarding.certificate?.holder.companyName).toBe('SUPERMERCADOS LA PRADERA S.A.')
    expect(onboarding.certificate?.holder.jobTitle).toBe('REPRESENTANTE LEGAL')
    const natural = await flashpi.issuerOnboardings.get(O)
    expect(natural.certificate?.holder.companyName).toBeNull()
    expect(natural.certificate?.holder.jobTitle).toBeNull()
  })
})

describe('status', () => {
  it('reads the availability of the SRI per environment', async () => {
    const test: SriEnvironmentStatus = {
      status: 'operational',
      since: '2026-11-29T03:36:39.705Z',
      checkedAt: '2026-12-01T11:56:49.145Z',
      latencyMs: 498,
    }
    const production: SriEnvironmentStatus = {
      status: 'outage',
      since: '2026-12-01T11:42:03.000Z',
      checkedAt: '2026-12-01T11:56:49.488Z',
      latencyMs: null,
    }
    const unknown: SriEnvironmentStatus = {
      status: 'unknown',
      since: null,
      checkedAt: null,
      latencyMs: null,
    }
    const { flashpi } = client([
      json({ status: 'operational', sri: { test, production } }),
      json({ status: 'operational', sri: { test: unknown, production: unknown } }),
    ])
    const status = await flashpi.status.get()
    expect(status.status).toBe('operational')
    expect(status.sri).toEqual({ test, production })
    expect(status.sri.test.latencyMs).toBe(498)
    expect(status.sri.production.status).toBe('outage')
    const starting = await flashpi.status.get()
    expect(starting.sri.production).toEqual(unknown)
  })
})

describe('exports', () => {
  const queued: Export = {
    id: X,
    issuerId: I,
    environment: 'live',
    status: 'queued',
    issueDateFrom: '2026-11-01',
    issueDateTo: '2026-11-30',
    documentCount: null,
    processedCount: 0,
    xmlCount: null,
    pdfCount: null,
    sizeBytes: null,
    failureCode: null,
    createdAt: '2026-12-02T15:04:11.218Z',
    startedAt: null,
    completedAt: null,
    expiresAt: null,
  }
  const completed: Export = {
    ...queued,
    status: 'completed',
    documentCount: 152,
    processedCount: 152,
    xmlCount: 150,
    pdfCount: 149,
    sizeBytes: 4_821_337,
    startedAt: '2026-12-02T15:04:12.000Z',
    completedAt: '2026-12-02T15:05:40.000Z',
    expiresAt: '2026-12-09T15:05:40.000Z',
  }

  it('creates an export with an Idempotency-Key and returns the queued export of the 202', async () => {
    const { flashpi, sent } = client([json(queued, 202), json(queued, 202)])
    const body: CreateExport = {
      issuerId: I,
      issueDateFrom: '2026-11-01',
      issueDateTo: '2026-11-30',
    }
    const created = await flashpi.exports.create(body)
    expect(created).toEqual(queued)
    expect(created.documentCount).toBeNull()
    expect(created.expiresAt).toBeNull()
    const request = sent[0]
    expect(request?.method).toBe('POST')
    expect(request?.url.pathname).toBe('/v1/exports')
    expect(request?.headers.get('content-type')).toBe('application/json')
    expect(sentJson(request)).toEqual(body)
    expect(request?.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/)

    await flashpi.exports.create(body, { idempotencyKey: 'export-2026-11' })
    expect(sent[1]?.headers.get('idempotency-key')).toBe('export-2026-11')
  })

  it('keeps the Idempotency-Key on a retry of create', async () => {
    vi.useFakeTimers()
    const { flashpi, sent } = client([problem(500, 'internal_error'), json(queued, 202)])
    const result = Promise.resolve(
      flashpi.exports.create({
        issuerId: I,
        issueDateFrom: '2026-11-01',
        issueDateTo: '2026-11-30',
      }),
    )
    await vi.runAllTimersAsync()
    await expect(result).resolves.toEqual(queued)
    vi.useRealTimers()
    expect(sent).toHaveLength(2)
    expect(sent[0]?.headers.get('idempotency-key')).toBe(sent[1]?.headers.get('idempotency-key'))
  })

  it('lists exports by issuer and status, page after page', async () => {
    const { flashpi, sent } = client([page([completed], 'c1'), page([queued])])
    const params: ExportListParams = { issuerId: I, status: 'completed', limit: 1 }
    const statuses: string[] = []
    for await (const listed of flashpi.exports.list(params)) statuses.push(listed.status)
    expect(statuses).toEqual(['completed', 'queued'])
    expect(sent.map((request) => request.url.pathname)).toEqual(['/v1/exports', '/v1/exports'])
    expect(sent.map((request) => request.url.search)).toEqual([
      `?issuerId=${I}&status=completed&limit=1`,
      `?issuerId=${I}&status=completed&limit=1&cursor=c1`,
    ])
  })

  it('reads a completed export, a failed one and a status this version does not know', async () => {
    const failed = { ...queued, status: 'failed', failureCode: 'build_failed' }
    const { flashpi } = client([
      json(completed),
      json(failed),
      json({ ...queued, status: 'archived' }),
    ])
    const ready = await flashpi.exports.get(X)
    expect(ready).toEqual(completed)
    expect(ready.sizeBytes).toBe(4_821_337)
    expect(ready.pdfCount).toBe(149)
    const broken = await flashpi.exports.get(X)
    expect(broken.status).toBe('failed')
    expect(broken.failureCode).toBe('build_failed')
    // The API may add statuses: the SDK passes them through untouched.
    const unknown = await flashpi.exports.get(X)
    expect(unknown.status as string).toBe('archived')
  })

  it('returns the download link only, without fetching the ZIP', async () => {
    const link: ExportDownload = {
      url: 'https://flashpi-exports.s3.us-east-1.amazonaws.com/live/x.zip?X-Amz-Signature=abc',
      expiresAt: '2026-12-02T15:14:02.000Z',
      filename: 'flashpi-export-1790000000001-2026-11-01-2026-11-30.zip',
    }
    const { flashpi, sent } = client([json(link)])
    await expect(flashpi.exports.downloadLink(X)).resolves.toEqual(link)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.url.pathname).toBe(`/v1/exports/${X}/download`)
    expect(sent[0]?.url.host).toBe('api.flashpi.com.ec')
  })

  it('throws export_in_progress and export_not_ready as a ConflictError, without retrying', async () => {
    const { flashpi, sent } = client([
      problem(409, 'export_in_progress'),
      problem(409, 'export_not_ready'),
    ])
    const inProgress: unknown = await flashpi.exports
      .create({ issuerId: I, issueDateFrom: '2026-11-01', issueDateTo: '2026-11-30' })
      .then(null, (reason: unknown) => reason)
    expect(inProgress).toBeInstanceOf(ConflictError)
    expect(inProgress).toMatchObject({ status: 409, code: 'export_in_progress' })
    const notReady: unknown = await flashpi.exports
      .downloadLink(X)
      .then(null, (reason: unknown) => reason)
    expect(notReady).toBeInstanceOf(ConflictError)
    expect(notReady).toMatchObject({ status: 409, code: 'export_not_ready' })
    expect(sent).toHaveLength(2)
  })

  it('throws export_expired as an APIError with status 410, without retrying', async () => {
    const { flashpi, sent } = client([problem(410, 'export_expired')])
    const error: unknown = await flashpi.exports
      .downloadLink(X)
      .then(null, (reason: unknown) => reason)
    expect(error).toBeInstanceOf(APIError)
    expect(error).not.toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ status: 410, code: 'export_expired' })
    expect(sent).toHaveLength(1)
  })

  it('refuses an empty export id before sending', () => {
    const { flashpi, sent } = client([])
    expect(() => flashpi.exports.get('')).toThrow(/Missing id/)
    expect(() => flashpi.exports.downloadLink('..')).toThrow(/Invalid id/)
    expect(sent).toHaveLength(0)
  })
})

describe('.p12 uploads', () => {
  const p12 = new Uint8Array([0x30, 0x82, 0x01, 0x02])

  function sentForm(request: { body: unknown } | undefined): FormData {
    if (!(request?.body instanceof FormData)) throw new Error('Not a multipart body')
    return request.body
  }

  it('uploads a certificate as multipart with the file and the password', async () => {
    const { flashpi, sent } = client([json({ id: C, status: 'pending' }, 202)])
    await flashpi.issuers.certificates.upload(I, { file: p12, password: 'secret' })
    const request = sent[0]
    expect(request?.method).toBe('POST')
    expect(request?.url.pathname).toBe(`/v1/issuers/${I}/certificates`)
    expect(request?.headers.has('content-type')).toBe(false)
    expect(request?.headers.has('idempotency-key')).toBe(true)
    const form = sentForm(request)
    expect([...form.keys()]).toEqual(['file', 'password'])
    expect(form.get('password')).toBe('secret')
    const file = form.get('file') as File
    expect(file.name).toBe('certificate.p12')
    expect(file.type).toBe('application/x-pkcs12')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(p12)
  })

  it('starts an onboarding with a Blob or an ArrayBuffer and a file name', async () => {
    const { flashpi, sent } = client([json({ id: O }, 202), json({ id: O }, 202)])
    await flashpi.issuerOnboardings.create({
      file: new Blob([p12]),
      password: 'x',
      filename: 'firma.p12',
    })
    await flashpi.issuerOnboardings.create({ file: p12.buffer, password: 'x' })
    expect(sent.map((request) => request.url.pathname)).toEqual([
      '/v1/issuer-onboardings',
      '/v1/issuer-onboardings',
    ])
    expect((sentForm(sent[0]).get('file') as File).name).toBe('firma.p12')
    expect((sentForm(sent[1]).get('file') as File).size).toBe(4)
  })

  it('sends the same file again on a retry', async () => {
    vi.useFakeTimers()
    const { flashpi, sent } = client([problem(500, 'internal_error'), json({ id: C }, 202)])
    const result = Promise.resolve(
      flashpi.issuers.certificates.upload(I, { file: p12, password: 'x' }),
    )
    await vi.runAllTimersAsync()
    await result
    vi.useRealTimers()
    expect(sent).toHaveLength(2)
    expect(sent[0]?.headers.get('idempotency-key')).toBe(sent[1]?.headers.get('idempotency-key'))
    const second = sentForm(sent[1]).get('file') as File
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(p12)
  })

  it('rejects an empty file, a file over 1 MiB and a missing password before sending', () => {
    const { flashpi, sent } = client([])
    expect(() =>
      flashpi.issuers.certificates.upload(I, { file: new Uint8Array(), password: 'x' }),
    ).toThrow(/empty/)
    expect(() =>
      flashpi.issuers.certificates.upload(I, { file: new Uint8Array(1_048_577), password: 'x' }),
    ).toThrow(/1048576/)
    expect(() =>
      flashpi.issuerOnboardings.create({ file: p12, password: undefined as unknown as string }),
    ).toThrow(/password/)
    expect(sent).toHaveLength(0)
  })
})
