import type { APIPromise } from '../core/api-promise'
import type { RequestOptions } from '../core/http'
import { APIResource } from '../core/resource'
import type { Status as ApiStatus } from '../types'

/** The API's own status and the SRI's availability. It needs no API key. */
export class Status extends APIResource {
  /**
   * Retrieves the API's status (`operational` whenever it answers) and, in `sri`, the
   * availability of the SRI's web services in its `test` (pruebas) and `production`
   * environments, which Flashpi checks every minute: `operational`, `degraded`, `outage` or
   * `unknown`. While the SRI does not answer, Flashpi keeps the documents and retries them.
   */
  get(options?: RequestOptions): APIPromise<ApiStatus> {
    return this._get('/v1/status', options)
  }
}
