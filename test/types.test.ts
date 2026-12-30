/**
 * Type checks of the public types (`pnpm typecheck` compiles this file; the runtime test only
 * confirms it loads).
 */
import { describe, expect, expectTypeOf, it } from 'vitest'

import type {
  AccountEmailSending,
  APIError,
  ApiErrorCode,
  ApiFieldErrorCode,
  Certificate,
  CertificateEventType,
  CertificateUploadAuthorization,
  CertificateUploadLink,
  CertificateUploadLinkListParams,
  CertificateWarning,
  ClientOptions,
  CreateExport,
  CreateWebhookEndpoint,
  Document,
  DocumentFailure,
  DocumentPayment,
  ErrorCode,
  Event,
  EventListParams,
  EventType,
  Export,
  ExportDownload,
  ExportEvent,
  ExportEventType,
  ExportListParams,
  FieldErrorCode,
  HeadersLike,
  IssuerOnboarding,
  IssuerOnboardingHolder,
  Problem,
  RequestOptions,
  SriEnvironmentStatus,
  SriStatus,
  Status,
  ThinEvent,
  WebhookDeliveryListParams,
  WebhookEndpoint,
  WebhookEvent,
  Withholding,
  WithholdingPayment,
} from '../src'

describe('public types', () => {
  it('keeps field error codes open, like error codes', () => {
    type Code = APIError['errors'][number]['code']
    expectTypeOf<Code>().toEqualTypeOf<ApiFieldErrorCode>()
    expectTypeOf<'a_code_added_later'>().toExtend<Code>()
    expectTypeOf<FieldErrorCode>().toExtend<Code>()
    expect(true).toBe(true)
  })

  it('lets a payment leave out its amount, and knows zero_payment', () => {
    expectTypeOf<DocumentPayment['amount']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<WithholdingPayment['amount']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<{ method: 'cash' }>().toExtend<DocumentPayment>()
    expectTypeOf<{ method: 'cash' }>().toExtend<WithholdingPayment>()
    expectTypeOf<'zero_payment'>().toExtend<FieldErrorCode>()
  })

  it('types the warnings of a certificate', () => {
    expectTypeOf<Certificate['warnings']>().toEqualTypeOf<CertificateWarning[]>()
    expectTypeOf<'ruc_mismatch'>().toExtend<CertificateWarning['code']>()
    expectTypeOf<CertificateWarning['message']>().toEqualTypeOf<string>()
  })

  it('knows the error, field and failure codes the API added', () => {
    expectTypeOf<'live_key_required' | 'webhook_endpoint_limit_reached'>().toExtend<ErrorCode>()
    expectTypeOf<ErrorCode>().toExtend<ApiErrorCode>()
    expectTypeOf<
      | 'certificate_ruc_missing'
      | 'demo_issuer_description_too_long'
      | 'demo_issuer_free_text_not_allowed'
    >().toExtend<FieldErrorCode>()
    expectTypeOf<'certificate_ruc_mismatch' | 'sri_authorization_mismatch'>().toExtend<
      DocumentFailure['code']
    >()
  })

  it('knows the error codes of exports and of deleting a certificate', () => {
    expectTypeOf<
      'certificate_in_use' | 'export_in_progress' | 'export_not_ready' | 'export_expired'
    >().toExtend<ErrorCode>()
  })

  it('knows the codes of the certificate check at issue and of the SRI rules', () => {
    expectTypeOf<
      | 'certificate_required'
      | 'certificate_expired'
      | 'certificate_not_yet_valid'
      | 'certificate_blocked'
      | 'certificate_revoked'
    >().toExtend<ErrorCode>()
    expectTypeOf<
      | 'final_consumer_limit_exceeded'
      | 'date_mismatch'
      | 'modified_document_not_authorized'
      | 'final_consumer_invoice'
      | 'credit_exceeds_invoice'
    >().toExtend<FieldErrorCode>()
  })

  it('lets an income tax withholding leave out its rate', () => {
    expectTypeOf<Withholding['rate']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<{
      tax: 'income_tax'
      code: '312'
      taxableBase: '1000.00'
    }>().toExtend<Withholding>()
  })

  it('types a deleted certificate', () => {
    expectTypeOf<'deleted'>().toExtend<Certificate['status']>()
    expectTypeOf<Certificate['deletedAt']>().toEqualTypeOf<string | null>()
  })

  it('types a certificate upload link and its authorization', () => {
    expectTypeOf<CertificateUploadLink['status']>().toEqualTypeOf<
      'active' | 'verifying' | 'used' | 'expired' | 'revoked' | 'attempts_exhausted'
    >()
    expectTypeOf<CertificateUploadLink['url']>().toEqualTypeOf<string | null>()
    expectTypeOf<
      CertificateUploadLink['authorization']
    >().toEqualTypeOf<CertificateUploadAuthorization | null>()
    expectTypeOf<CertificateUploadLinkListParams>().toEqualTypeOf<{
      cursor?: string
      limit?: number
    }>()
  })

  it('knows the events of a certificate that expires everywhere events are named', () => {
    type Added = 'certificate.expiring' | 'certificate.expired'
    expectTypeOf<Added>().toExtend<CertificateEventType>()
    expectTypeOf<Added>().toExtend<ThinEvent['type']>()
    expectTypeOf<Added>().toExtend<WebhookEvent['type']>()
    expectTypeOf<Added>().toExtend<NonNullable<EventListParams['type']>>()
    expectTypeOf<Added>().toExtend<NonNullable<CreateWebhookEndpoint['enabledEvents']>[number]>()
  })

  it('types an export, its download link and its filters', () => {
    expectTypeOf<CreateExport>().toEqualTypeOf<{
      issuerId: string
      issueDateFrom: string
      issueDateTo: string
    }>()
    expectTypeOf<Export['status']>().toEqualTypeOf<
      'queued' | 'processing' | 'completed' | 'failed' | 'expired'
    >()
    expectTypeOf<Export['environment']>().toEqualTypeOf<'test' | 'live'>()
    expectTypeOf<Export['processedCount']>().toEqualTypeOf<number>()
    expectTypeOf<Export['documentCount']>().toEqualTypeOf<number | null>()
    expectTypeOf<Export['sizeBytes']>().toEqualTypeOf<number | null>()
    expectTypeOf<Export['failureCode']>().toEqualTypeOf<string | null>()
    expectTypeOf<Export['expiresAt']>().toEqualTypeOf<string | null>()
    expectTypeOf<ExportDownload>().toEqualTypeOf<{
      url: string
      expiresAt: string
      filename: string
    }>()
    expectTypeOf<ExportListParams>().toEqualTypeOf<{
      cursor?: string
      issuerId?: string
      limit?: number
      status?: Export['status']
    }>()
  })

  it('knows the export events and certificate.deleted everywhere events are named', () => {
    expectTypeOf<ExportEventType>().toEqualTypeOf<'export.completed' | 'export.failed'>()
    expectTypeOf<ExportEvent['data']>().toEqualTypeOf<Export>()
    expectTypeOf<ExportEvent>().toExtend<Event>()
    expectTypeOf<'certificate.deleted'>().toExtend<CertificateEventType>()
    type Added = 'certificate.deleted' | 'export.completed' | 'export.failed'
    expectTypeOf<Added>().toExtend<EventType>()
    expectTypeOf<Added>().toExtend<ThinEvent['type']>()
    expectTypeOf<Added>().toExtend<WebhookEvent['type']>()
    expectTypeOf<Added>().toExtend<NonNullable<EventListParams['type']>>()
    expectTypeOf<Added>().toExtend<NonNullable<WebhookDeliveryListParams['eventType']>>()
    expectTypeOf<Added>().toExtend<WebhookEndpoint['enabledEvents'][number]>()
    expectTypeOf<Added>().toExtend<NonNullable<CreateWebhookEndpoint['enabledEvents']>[number]>()
  })

  it("types the certificate holder's company and job title", () => {
    type Holder = NonNullable<IssuerOnboarding['certificate']>['holder']
    expectTypeOf<Holder>().toEqualTypeOf<IssuerOnboardingHolder>()
    expectTypeOf<IssuerOnboardingHolder['companyName']>().toEqualTypeOf<string | null>()
    expectTypeOf<IssuerOnboardingHolder['jobTitle']>().toEqualTypeOf<string | null>()
    expectTypeOf<IssuerOnboardingHolder['organization']>().toEqualTypeOf<string | null>()
  })

  it('types the availability of the SRI per environment', () => {
    expectTypeOf<Status['sri']>().toEqualTypeOf<SriStatus>()
    expectTypeOf<SriStatus['test']>().toEqualTypeOf<SriEnvironmentStatus>()
    expectTypeOf<SriStatus['production']>().toEqualTypeOf<SriEnvironmentStatus>()
    expectTypeOf<SriEnvironmentStatus['status']>().toEqualTypeOf<
      'operational' | 'degraded' | 'outage' | 'unknown'
    >()
    expectTypeOf<SriEnvironmentStatus['since']>().toEqualTypeOf<string | null>()
    expectTypeOf<SriEnvironmentStatus['checkedAt']>().toEqualTypeOf<string | null>()
    expectTypeOf<SriEnvironmentStatus['latencyMs']>().toEqualTypeOf<number | null>()
  })

  it('types the documented problem extension members and allows others', () => {
    expectTypeOf<Problem['documentId']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<Problem['limit']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<Problem['somethingNew']>().toEqualTypeOf<unknown>()
  })

  it('narrows an event to its data by type', () => {
    const _narrows = (event: Event): void => {
      if (event.type === 'withholding.rejected') expectTypeOf(event.data).toEqualTypeOf<Document>()
      if (event.type === 'certificate.pending')
        expectTypeOf(event.data).toEqualTypeOf<Certificate>()
      if (event.type === 'account.email_resumed') {
        expectTypeOf(event.data).toEqualTypeOf<AccountEmailSending>()
      }
      if (event.type === 'certificate.deleted') {
        expectTypeOf(event.data).toEqualTypeOf<Certificate>()
      }
      if (event.type === 'export.failed') expectTypeOf(event.data).toEqualTypeOf<Export>()
    }
    expectTypeOf<ThinEvent>().not.toHaveProperty('data')
  })

  it('exports the type of headers and defaultHeaders, so declarations can name it', () => {
    expectTypeOf<RequestOptions['headers']>().toEqualTypeOf<HeadersLike | undefined>()
    expectTypeOf<ClientOptions['defaultHeaders']>().toEqualTypeOf<HeadersLike | undefined>()
  })
})
