import type { APIPromise } from '../core/api-promise'
import { pathOf, type RequestOptions } from '../core/http'
import type { PagePromise } from '../core/pagination'
import { APIResource } from '../core/resource'
import type {
  Certificate,
  CertificateListParams,
  CertificateUpload,
  CertificateUploadLink,
  CertificateUploadLinkListParams,
  CreateEmissionPoint,
  CreateEstablishment,
  CreateIssuer,
  EmissionPoint,
  EmissionPointListParams,
  Establishment,
  EstablishmentListParams,
  Issuer,
  IssuerListParams,
  UpdateEstablishment,
  UpdateIssuer,
} from '../types'
import { certificateForm } from './uploads'

/**
 * The issuers (RUCs) of the account, with their establishments, emission points and .p12
 * certificates. Needs an account-scoped API key with read_write access, also to read. Once an
 * issuer has live documents, a test key can no longer change it, its establishments or its
 * emission points, nor renew its certificate (403 `live_key_required`): use a live key.
 */
export class Issuers extends APIResource {
  /** Establishments of an issuer, with their emission points. */
  readonly establishments: Establishments = new Establishments(this.http)
  /** The .p12 certificates of an issuer. */
  readonly certificates: Certificates = new Certificates(this.http)
  /** Links that let the holder of an issuer's signature upload it on a Flashpi page. */
  readonly certificateUploadLinks: CertificateUploadLinks = new CertificateUploadLinks(this.http)

  /** Creates an issuer. To start from its .p12 instead, see `issuerOnboardings`. */
  create(body: CreateIssuer, options?: RequestOptions): APIPromise<Issuer> {
    return this._post('/v1/issuers', body, options)
  }

  /** Lists the issuers, newest first. */
  list(params?: IssuerListParams, options?: RequestOptions): PagePromise<Issuer> {
    return this._list('/v1/issuers', params, options)
  }

  /** Retrieves an issuer. */
  get(issuerId: string, options?: RequestOptions): APIPromise<Issuer> {
    return this._get(pathOf`/v1/issuers/${issuerId}`, options)
  }

  /** Updates an issuer's name, tax profile, branding or defaults (only the fields sent). */
  update(issuerId: string, body: UpdateIssuer, options?: RequestOptions): APIPromise<Issuer> {
    return this._patch(pathOf`/v1/issuers/${issuerId}`, body, options)
  }

  /**
   * Deletes an issuer that has no documents and no certificates, with its establishments,
   * emission points and issuer-scoped API keys. Otherwise 409 `resource_in_use`: a deleted
   * certificate still counts, since it keeps its public data, so an issuer that ever had a .p12
   * (one from `issuerOnboardings` too) stays.
   */
  delete(issuerId: string, options?: RequestOptions): APIPromise<void> {
    return this._delete(pathOf`/v1/issuers/${issuerId}`, options)
  }
}

/** Establishments (the 3-digit series codes such as `001`) of an issuer. */
export class Establishments extends APIResource {
  /** Emission points of an establishment. */
  readonly emissionPoints: EmissionPoints = new EmissionPoints(this.http)

  create(
    issuerId: string,
    body: CreateEstablishment,
    options?: RequestOptions,
  ): APIPromise<Establishment> {
    return this._post(pathOf`/v1/issuers/${issuerId}/establishments`, body, options)
  }

  /** Lists the establishments of an issuer, by code. */
  list(
    issuerId: string,
    params?: EstablishmentListParams,
    options?: RequestOptions,
  ): PagePromise<Establishment> {
    return this._list(pathOf`/v1/issuers/${issuerId}/establishments`, params, options)
  }

  get(
    issuerId: string,
    establishmentId: string,
    options?: RequestOptions,
  ): APIPromise<Establishment> {
    return this._get(pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}`, options)
  }

  update(
    issuerId: string,
    establishmentId: string,
    body: UpdateEstablishment,
    options?: RequestOptions,
  ): APIPromise<Establishment> {
    return this._patch(
      pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}`,
      body,
      options,
    )
  }

  delete(issuerId: string, establishmentId: string, options?: RequestOptions): APIPromise<void> {
    return this._delete(pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}`, options)
  }
}

/** Emission points (the second 3-digit series code) of an establishment. */
export class EmissionPoints extends APIResource {
  create(
    issuerId: string,
    establishmentId: string,
    body: CreateEmissionPoint,
    options?: RequestOptions,
  ): APIPromise<EmissionPoint> {
    return this._post(
      pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}/emission-points`,
      body,
      options,
    )
  }

  /** Lists the emission points of an establishment, by code. */
  list(
    issuerId: string,
    establishmentId: string,
    params?: EmissionPointListParams,
    options?: RequestOptions,
  ): PagePromise<EmissionPoint> {
    return this._list(
      pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}/emission-points`,
      params,
      options,
    )
  }

  get(
    issuerId: string,
    establishmentId: string,
    emissionPointId: string,
    options?: RequestOptions,
  ): APIPromise<EmissionPoint> {
    return this._get(
      pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}/emission-points/${emissionPointId}`,
      options,
    )
  }

  delete(
    issuerId: string,
    establishmentId: string,
    emissionPointId: string,
    options?: RequestOptions,
  ): APIPromise<void> {
    return this._delete(
      pathOf`/v1/issuers/${issuerId}/establishments/${establishmentId}/emission-points/${emissionPointId}`,
      options,
    )
  }
}

/** The .p12 certificates (firmas electrónicas) of an issuer. */
export class Certificates extends APIResource {
  /**
   * Uploads a .p12 for the issuer, for the mode of the API key only (test or live). To renew
   * the certificate of both modes, start an `issuerOnboardings` with it instead.
   *
   * Flashpi checks it in the background: the certificate starts `processing`, then becomes
   * `accepted` (event `certificate.verified`, or `certificate.pending` while its revocation
   * status cannot be checked) or `rejected` (no event: follow it with `get()` and read
   * `rejection`). An accepted certificate may carry `warnings`: `ruc_mismatch` is a test
   * certificate that is not for the issuer's RUC, which signs test documents only.
   */
  upload(
    issuerId: string,
    upload: CertificateUpload,
    options?: RequestOptions,
  ): APIPromise<Certificate> {
    return this._call({
      method: 'POST',
      path: pathOf`/v1/issuers/${issuerId}/certificates`,
      multipart: certificateForm(upload),
      options,
    })
  }

  /** Lists the certificates of an issuer, newest first. */
  list(
    issuerId: string,
    params?: CertificateListParams,
    options?: RequestOptions,
  ): PagePromise<Certificate> {
    return this._list(pathOf`/v1/issuers/${issuerId}/certificates`, params, options)
  }

  get(issuerId: string, certificateId: string, options?: RequestOptions): APIPromise<Certificate> {
    return this._get(pathOf`/v1/issuers/${issuerId}/certificates/${certificateId}`, options)
  }

  /**
   * Deletes a certificate and returns it with status `deleted` and its `deletedAt`. Its .p12 and
   * password are erased at once, every stored copy; it never signs again and its revocation is
   * no longer checked. Its public data (subject, serial number, fingerprint, validity) stays, so
   * the documents it signed stay explainable. Until another certificate is accepted, the issuer
   * cannot sign: issuing is refused with a `ConflictError` `certificate_required` (and documents
   * created before and not signed yet end `failed` with that code), so upload the new
   * certificate first when you replace one. Raises `certificate.deleted`.
   *
   * Refused with a `ConflictError` `certificate_in_use` while documents are being signed with it
   * or while it is still `processing`: try again in a few minutes. A certificate of both modes
   * (`allModes`, from `issuerOnboardings`) of an issuer with live documents needs a live key
   * (`PermissionDeniedError` `live_key_required`). A 503 `service_unavailable` means it is
   * deleted but its .p12 could not be erased yet: the SDK retries it, and calling `delete()`
   * again finishes it. Deleting a deleted certificate changes nothing.
   */
  delete(
    issuerId: string,
    certificateId: string,
    options?: RequestOptions,
  ): APIPromise<Certificate> {
    return this._call({
      method: 'DELETE',
      path: pathOf`/v1/issuers/${issuerId}/certificates/${certificateId}`,
      options,
    })
  }
}

/**
 * Links you share with the holder of an issuer's signature, who uploads the .p12 and its password
 * on a Flashpi page, with no user: neither goes through your servers.
 */
export class CertificateUploadLinks extends APIResource {
  /**
   * Creates a link for the issuer, for the mode of the API key (test or live), and revokes the
   * one that was open for the same issuer and mode. It works 7 days and until a certificate
   * uploaded with it is accepted, which must be for the issuer's RUC; the holder has 10 uploads.
   *
   * Share its `url` yourself: Flashpi writes to nobody. Only this response has it, and Flashpi
   * does not keep it. So `url` is null when the SDK retried because the first response was lost
   * (the retry sends the same `Idempotency-Key`), and in `get()` and `list()`: create another
   * link then.
   */
  create(issuerId: string, options?: RequestOptions): APIPromise<CertificateUploadLink> {
    return this._post(pathOf`/v1/issuers/${issuerId}/certificate-upload-links`, undefined, options)
  }

  /** Lists the links of an issuer, newest first. */
  list(
    issuerId: string,
    params?: CertificateUploadLinkListParams,
    options?: RequestOptions,
  ): PagePromise<CertificateUploadLink> {
    return this._list(pathOf`/v1/issuers/${issuerId}/certificate-upload-links`, params, options)
  }

  /**
   * Retrieves a link: its `status`, the certificate of its last upload (`certificateId`) and the
   * authorization the holder accepted (`authorization`). To follow it without asking, listen to
   * `certificate.verified` and `certificate.pending`.
   */
  get(
    issuerId: string,
    linkId: string,
    options?: RequestOptions,
  ): APIPromise<CertificateUploadLink> {
    return this._get(pathOf`/v1/issuers/${issuerId}/certificate-upload-links/${linkId}`, options)
  }

  /**
   * Revokes a link at once and returns it. A certificate that is already being verified goes on.
   */
  revoke(
    issuerId: string,
    linkId: string,
    options?: RequestOptions,
  ): APIPromise<CertificateUploadLink> {
    return this._call({
      method: 'DELETE',
      path: pathOf`/v1/issuers/${issuerId}/certificate-upload-links/${linkId}`,
      options,
    })
  }
}
