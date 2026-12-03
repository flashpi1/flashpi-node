import type { APIPromise } from '../core/api-promise'
import { pathOf, type RequestOptions } from '../core/http'
import type { PagePromise } from '../core/pagination'
import { APIResource } from '../core/resource'
import type { CreateExport, Export, ExportDownload, ExportListParams } from '../types'

/**
 * Bulk exports: one issuer's documents of a range of issue dates in a ZIP, with the authorized
 * XML and the RIDE (PDF) of each authorized document and an `index.csv` of every document in
 * any status. Exports are free: they use no credits. A test key exports test documents and a
 * live key live ones; an issuer-scoped key only its issuer's.
 */
export class Exports extends APIResource {
  /**
   * Queues an export of one issuer's documents whose issue date falls between `issueDateFrom`
   * and `issueDateTo` (`YYYY-MM-DD`, calendar dates in Ecuador, both included): at most one
   * year, and none after today. Needs a read_write API key. Each issuer has at most one export
   * of each mode queued or being built at a time (409 `export_in_progress`).
   *
   * Flashpi builds it in the background: it starts `queued`, then `processing`, and ends
   * `completed` or `failed`. Follow it with the `export.completed` and `export.failed` webhook
   * events, or read it with `get()`; then ask for its link with `downloadLink()`.
   */
  create(body: CreateExport, options?: RequestOptions): APIPromise<Export> {
    return this._post('/v1/exports', body, options)
  }

  /** Lists the exports of the API key's mode, newest first, optionally by issuer or status. */
  list(params?: ExportListParams, options?: RequestOptions): PagePromise<Export> {
    return this._list('/v1/exports', params, options)
  }

  /** Retrieves an export: its status and, while `processing`, how far the build went. */
  get(exportId: string, options?: RequestOptions): APIPromise<Export> {
    return this._get(pathOf`/v1/exports/${exportId}`, options)
  }

  /**
   * A link to the ZIP of a `completed` export (`url`), the name it downloads as (`filename`) and
   * when the link stops working (`expiresAt`): it works for 5 minutes, so ask for a new one
   * whenever you need it, until the export expires 7 days after it was built. Fetch `url` with a
   * plain request and **no** Authorization header: the link carries its own signature, and the
   * API key must never go to the storage.
   *
   * Before the export is `completed`, or after it `failed`, a `ConflictError` with
   * `export_not_ready`; once its ZIP is deleted, an `APIError` with status 410 and
   * `export_expired`.
   */
  downloadLink(exportId: string, options?: RequestOptions): APIPromise<ExportDownload> {
    return this._get(pathOf`/v1/exports/${exportId}/download`, options)
  }
}
