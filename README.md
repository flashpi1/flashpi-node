# Flashpi para Node.js

SDK oficial de [Flashpi](https://flashpi.com.ec), la API de facturación electrónica del SRI de
Ecuador, para Node.js y TypeScript.

[English](README.en.md)

- Las 54 operaciones de la API: los seis comprobantes, documentos (XML, RIDE en PDF, correo),
  exportaciones en ZIP, emisores con establecimientos, puntos de emisión y certificados .p12,
  webhooks y eventos.
- Tipos de TypeScript generados del documento OpenAPI de la API.
- Reintentos seguros: cada emisión lleva un `Idempotency-Key`, así un reintento nunca emite dos
  veces.
- Errores tipados (RFC 9457) con su `code`, los errores por campo y el `requestId`.
- Paginación automática con `for await`.
- Verificación de firmas de webhooks (Standard Webhooks).
- Sin dependencias. Funciona en Node.js 22 o superior, Bun, Deno y Cloudflare Workers, con
  `import` o `require`.

## Instalación

```bash
npm install @flashpi/node
```

También con `pnpm add @flashpi/node`, `yarn add @flashpi/node` o `bun add @flashpi/node`.

## Primeros pasos

Crea una clave de API en la [consola](https://flashpi.com.ec/app/) y guárdala en la variable de
entorno `FLASHPI_API_KEY`. Una clave `fp_test_` emite en el ambiente de pruebas del SRI; una
`fp_live_` emite comprobantes reales en producción.

```ts
import { Flashpi } from '@flashpi/node'

// Lee FLASHPI_API_KEY; también puedes pasarla: new Flashpi('fp_test_...')
const flashpi = new Flashpi()

const invoice = await flashpi.invoices.create({
  issuerId: '<id del emisor demo o del tuyo>',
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
      description: 'Servicio de prueba',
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

Los montos y cantidades son **textos** (`'1.15'`), nunca números, para no perder decimales.

El último pago puede ir sin `amount`: Flashpi le pone lo que los demás pagos dejan del total, así
que aquí `payments: [{ method: 'cash' }]` paga los 1.15. Con varios pagos, ninguno puede ser 0
(`zero_payment`). Más en las [reglas](https://flashpi.com.ec/docs/documents/#totales).

Con el **emisor demo** puedes emitir en pruebas sin subir un certificado: su id está en el
Resumen de la consola (hasta 50 comprobantes al día). Más en
[Sandbox y emisor demo](https://flashpi.com.ec/docs/sandbox/).

## Emitir comprobantes

| Comprobante           | Método                                     |
| --------------------- | ------------------------------------------ |
| Factura               | `flashpi.invoices.create(body)`            |
| Nota de crédito       | `flashpi.creditNotes.create(body)`         |
| Nota de débito        | `flashpi.debitNotes.create(body)`          |
| Liquidación de compra | `flashpi.purchaseSettlements.create(body)` |
| Guía de remisión      | `flashpi.waybills.create(body)`            |
| Retención             | `flashpi.withholdings.create(body)`        |

Todos devuelven el documento. Por defecto la respuesta llega enseguida con el estado
`processing` y el resultado del SRI llega por webhook. Con
`options: { waitForAuthorization: true }` la API espera la respuesta del SRI (15 s por defecto,
hasta 30 s con `waitTimeoutSeconds`) y devuelve `authorized`, `rejected` o `failed`; si el SRI
tarda más, devuelve `processing` o `pending_sri` y el documento sigue su curso.

`flashpi.status.get()`, que no necesita clave, dice si la API responde y, en `sri`, cómo están los
servicios web del SRI en pruebas (`test`) y en producción (`production`), que Flashpi revisa cada
minuto: `operational`, `degraded`, `outage` o `unknown`. Mientras el SRI no responde, Flashpi
guarda los documentos y los reintenta.

```ts
const { sri } = await flashpi.status.get()
if (sri.production.status === 'outage') {
  console.log('El SRI de producción no responde desde', sri.production.since)
}
```

## Documentos

```ts
const document = await flashpi.documents.get(invoice.id)

const { xml, kind } = await flashpi.documents.xml(invoice.id) // kind: 'authorized' cuando ya lo autorizó el SRI
const pdf = await flashpi.documents.pdf(invoice.id) // el RIDE, como Uint8Array
await writeFile(`${invoice.accessKey}.pdf`, pdf)

await flashpi.documents.sendEmail(invoice.id) // reenvía RIDE y XML al correo del comprador
```

## Listas y paginación

Una lista devuelve una página. Con `for await` recorres todas las páginas, que se piden a medida
que avanzas:

```ts
for await (const document of flashpi.documents.list({
  status: 'authorized',
  issueDateFrom: '2026-11-01',
})) {
  console.log(document.accessKey)
}

const page = await flashpi.documents.list({ limit: 50 })
page.data // los documentos de esta página
if (page.hasNextPage()) await page.nextPage()
```

## Errores

Cada error de la API es una subclase de `APIError` según su estado HTTP. Decide según `code`,
que es estable y en inglés; `message` sigue el idioma pedido.

```ts
import { APIError, UnprocessableEntityError } from '@flashpi/node'

try {
  await flashpi.invoices.create(body)
} catch (error) {
  if (error instanceof UnprocessableEntityError) {
    console.log(error.code) // 'validation_failed', 'total_mismatch', ...
    for (const field of error.errors) console.log(field.field, field.message)
  } else if (error instanceof APIError) {
    console.log(error.status, error.code, error.requestId) // comparte requestId con soporte
  }
  throw error
}
```

| Clase                      | Estado | Ejemplos de `code`                                                                                        |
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
| `ConnectionError`          | —      | sin respuesta (red); `TimeoutError` si se agotó el tiempo                                                 |

Algunos errores traen datos extra en `error.problem`, por ejemplo `documentId`, `limit`,
`resetsAt` o `rideStatus`. Para recibir los mensajes en español:
`new Flashpi({ language: 'es' })`.

Al emitir, un `ConflictError` con `certificate_required`, `certificate_expired`,
`certificate_not_yet_valid`, `certificate_blocked` o `certificate_revoked` quiere decir que el
emisor no tiene un certificado que pueda firmar en el modo de tu clave (ninguno aceptado, o el
motivo del más reciente). No se creó nada ni se usó un secuencial, y el SDK no lo reintenta: sube un
certificado vigente (o espera a que Flashpi acepte el que está verificando; uno bloqueado se vuelve
a verificar cada hora) y emite de nuevo.

Un `validation_failed` trae en `error.errors` cada campo que no cumple una regla del SRI, todos
juntos; el `message` de cada uno dice el valor que aplica:

| `code`                             | Campo                        | Qué hacer                                                                                                            |
| ---------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `final_consumer_limit_exceeded`    | `customer.idType`            | Una factura a consumidor final suma como máximo USD 50,00 (IVA incluido): identifica al comprador.                   |
| `modified_document_not_authorized` | `modifiedDocument.number`    | La factura no está autorizada (el mensaje dice su estado): una nota de crédito solo modifica una factura autorizada. |
| `date_mismatch`                    | `modifiedDocument.issueDate` | Envía la fecha de emisión de la factura, la que dice el mensaje.                                                     |
| `final_consumer_invoice`           | `modifiedDocument.number`    | Desde el 1 de enero de 2026, una factura a consumidor final no se corrige con una nota de crédito.                   |
| `credit_exceeds_invoice`           | `modifiedDocument.number`    | Las notas de crédito superarían el total de la factura: acredita como máximo lo que dice el mensaje.                 |

Los cuatro últimos son de una nota de crédito sobre una factura que Flashpi emitió (el mismo emisor,
modo y número, en tu cuenta); una factura emitida en otro sistema no se revisa.

## Reintentos e idempotencia

El SDK reintenta hasta 2 veces, con espera creciente, los errores de red, los tiempos agotados,
las respuestas 408, 429 (si piden esperar 60 s o menos) y 5xx. Cada POST lleva un
`Idempotency-Key` que se repite en sus reintentos, así que la API nunca emite dos veces:

- Si un reintento descubre que el primer intento sí creó el documento, el SDK devuelve ese
  documento.
- Si el primer intento sigue en curso en la API (por ejemplo, se cortó la conexión mientras
  esperaba al SRI), el SDK espera a que termine con la misma clave, hasta el tiempo límite de la
  llamada, sin gastar reintentos.

Para usar tu propia clave (por ejemplo el id de tu pedido), pásala en las opciones:

```ts
await flashpi.invoices.create(body, { idempotencyKey: `pedido-${order.id}` })
```

Si una emisión falla igual, el error (un `FlashpiError`) trae la clave que usó en
`error.idempotencyKey`. Reintentar con `{ idempotencyKey: error.idempotencyKey }` nunca emite un
segundo documento: dentro de 24 horas la API devuelve la primera respuesta; después (o si la API
perdió el primer intento), la llamada falla con un 422 `idempotency_key_reused` cuyo
`error.problem.documentId` es el documento que ya existe (léelo con `flashpi.documents.get`).

```ts
try {
  await flashpi.invoices.create(body)
} catch (error) {
  if (error instanceof FlashpiError && error.idempotencyKey) {
    await saveForRetry(body, error.idempotencyKey) // tu cola de reintentos
  }
  throw error
}
```

Una llamada cancelada con `signal` rechaza con el motivo de la señal, que no es un
`FlashpiError` ni trae clave: si cancelas emisiones con `signal`, pasa tu propio `idempotencyKey`.

Los límites diarios (como la cuota del emisor demo) no se reintentan: se lanzan como
`RateLimitError` con `retryAfter` en segundos.

Tampoco se reintentan un 402 `insufficient_credits` (la cuenta no tiene créditos para un
documento live; los documentos de prueba siguen gratis) ni un 403 `credits_frozen` (los créditos de
la cuenta están retenidos mientras Flashpi revisa un pago; escribe a soporte@flashpi.com.ec).

## Webhooks

Verifica cada webhook con el cuerpo **tal cual llegó** (sin parsear) y el secreto `whsec_` del
endpoint. `unwrapWebhook` no necesita clave de API.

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
      // La activación del endpoint: responde el desafío.
      return res.json({ challenge: event.data.challenge })
    case 'invoice.authorized':
      console.log('Autorizada', event.data.accessKey) // event.data es el documento
      break
    case 'invoice.rejected':
      console.log('Rechazada', event.data.sriMessages)
      break
  }
  res.status(204).end()
})
```

En Next.js, Hono, Cloudflare Workers o cualquier entorno con `Request`:

```ts
const event = await unwrapWebhook(await request.text(), request.headers, env.FLASHPI_WEBHOOK_SECRET)
```

Guarda el `event.id` y descarta los repetidos: un evento puede llegar más de una vez. Durante
una rotación del secreto, Flashpi firma con el nuevo y el anterior, así que cualquiera de los dos
sirve. Si el endpoint usa el modo `thin` (sin `data`), usa `unwrapWebhook<ThinWebhookEvent>(...)`
y pide el evento con `flashpi.events.get(event.id)`.

## Exportar documentos

Una exportación junta en un ZIP los documentos de un emisor emitidos entre dos fechas: el XML
autorizado y el RIDE (PDF) de cada documento autorizado, más un `index.csv` con todos los
documentos de esas fechas en cualquier estado. Las fechas son días calendario en Ecuador
(`YYYY-MM-DD`), ambas incluidas, de hasta un año y ninguna después de hoy. Una clave de pruebas
exporta los documentos de prueba y una de producción los reales. Las exportaciones son gratis: no
usan créditos.

```ts
const created = await flashpi.exports.create({
  issuerId: '<id del emisor>',
  issueDateFrom: '2026-11-01',
  issueDateTo: '2026-11-30',
})
console.log(created.status) // 'queued'
```

Flashpi arma el ZIP en segundo plano (`queued`, luego `processing`) y termina en `completed` o
`failed`. Para saber cuándo está listo, suscribe tu endpoint a los eventos `export.completed` y
`export.failed`, cuyo `event.data` es la exportación, o consúltala con
`flashpi.exports.get(created.id)`. Cada emisor tiene una sola exportación en curso por modo
(`ConflictError` con `export_in_progress`). `flashpi.exports.list({ issuerId, status })` las
lista, de la más nueva a la más antigua.

Cuando está `completed`, pide el enlace y descarga el ZIP con una petición aparte **sin** el
header `Authorization`: el enlace lleva su propia firma, y tu clave de API nunca debe llegar al
almacenamiento.

```ts
import { writeFile } from 'node:fs/promises'

const link = await flashpi.exports.downloadLink(created.id) // { url, expiresAt, filename }
const response = await fetch(link.url) // sin Authorization
if (!response.ok || !response.body) throw new Error(`Descarga fallida: ${response.status}`)
await writeFile(link.filename, response.body) // guarda el ZIP a medida que llega
```

El enlace dura 5 minutos (una descarga que ya empezó termina): no lo guardes; pide otro con
`downloadLink()` cada vez que lo necesites. El ZIP se guarda 7 días. Antes de que la exportación
esté `completed`, o si falló, la respuesta es un `ConflictError` con `export_not_ready`; cuando el
ZIP ya se borró, un `APIError` 410 con `export_expired`: crea otra exportación.

## Emisores y certificados

Estas operaciones necesitan una clave de toda la cuenta con acceso de lectura y escritura.

Un emisor nace de su firma electrónica (.p12): Flashpi la verifica, lee el RUC y consulta al SRI,
y te devuelve un `prefill` con lo que encontró para que armes el emisor.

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
  ? // Ya tienes ese RUC: el certificado se agrega a ese emisor (una renovación).
    await flashpi.issuerOnboardings.complete(onboarding.id)
  : // Un RUC nuevo: tú confirmas los datos del emisor, partiendo del prefill.
    await flashpi.issuerOnboardings.complete(onboarding.id, {
      legalName: prefill?.legalName ?? 'MI EMPRESA S.A.',
      headOfficeAddress: prefill?.headOfficeAddress ?? 'Av. Amazonas N24-100, Quito',
      taxProfile: {
        keepsAccounting: prefill?.taxProfile.keepsAccounting ?? false,
        rimpeRegime:
          prefill?.taxProfile.rimpeRegime === 'general'
            ? null
            : (prefill?.taxProfile.rimpeRegime ?? null),
        // Si es contribuyente especial o agente de retención, agrega sus números de resolución.
      },
      // Si onboarding.rucNeedsConfirmation es true, envía también { ruc }.
    })

for await (const establishment of flashpi.issuers.establishments.list(issuer.id)) {
  console.log(establishment.code)
}
```

Para **renovar la firma** de un emisor, para pruebas y producción a la vez, repite el mismo
flujo con el .p12 nuevo: Flashpi reconoce el RUC (`existingIssuer`) y `complete()` sin datos
agrega el certificado. `flashpi.issuers.certificates.upload(issuerId, { file, password })`, en
cambio, sube un certificado solo para el modo de la clave que usas (pruebas o producción).

Para **pedirle la firma a su titular** (un trabajador, un cliente) sin que el .p12 ni la contraseña
pasen por tus servidores, crea un enlace del emisor y compártelo:

```ts
const link = await flashpi.issuers.certificateUploadLinks.create(issuer.id)
console.log(link.url) // compártelo: solo viene en esta respuesta
```

Esa persona sube su firma en una página de Flashpi, sin crear un usuario, y acepta una autorización
que puedes leer después en `authorization`. El enlace dura 7 días, sirve para una firma del RUC de
ese emisor, en el modo de tu clave, y crear otro anula el anterior. Flashpi no guarda `url`: es
`null` en `get()` y `list()`, y también si se perdió la respuesta y el SDK reintentó. En ese caso,
crea otro enlace. `certificateUploadLinks.get()` te dice en qué estado va, y `revoke()` lo anula.
Cuando se acepta la firma recibes `certificate.verified` o `certificate.pending`.

Flashpi te avisa antes de que **venza una firma**: el evento `certificate.expiring` llega 30 y 7
días antes, y `certificate.expired` cuando vence. `data.validUntil` es la fecha. No hay aviso si el
emisor ya tiene otra firma que dura más.

Cuando un emisor ya tiene documentos de producción, una clave de pruebas ya no puede modificarlo,
ni a sus establecimientos o puntos de emisión, ni renovar su firma: la API responde 403
`live_key_required` y hace falta una clave de producción. Un certificado aceptado puede traer
`warnings`: con `ruc_mismatch`, es un certificado de pruebas que no es del RUC del emisor y solo
firma documentos de prueba.

Para **eliminar un certificado** que Flashpi ya no debe guardar (una firma que reemplazaste o una
que subiste por error):

```ts
const certificate = await flashpi.issuers.certificates.delete(issuer.id, certificateId)
console.log(certificate.status, certificate.deletedAt) // 'deleted' y desde cuándo
```

Su .p12 y su contraseña se borran al instante y nunca vuelve a firmar; sus datos públicos se
quedan, para explicar los documentos que firmó. Hasta que otro certificado sea aceptado, el emisor
no puede firmar y emitir responde un `ConflictError` con `certificate_required`: si reemplazas una
firma, sube la nueva primero. Mientras se firman documentos con él, o mientras sigue `processing`,
la respuesta es un `ConflictError` con `certificate_in_use` (prueba de nuevo en unos minutos). Un certificado de pruebas y producción a la vez (`allModes`) de
un emisor con documentos de producción solo se elimina con una clave de producción
(`live_key_required`). Un 503 `service_unavailable` quiere decir que el certificado ya está
eliminado pero falta borrar su .p12: el SDK lo reintenta, y llamar otra vez a `delete()` lo
termina. Eliminar uno ya eliminado no cambia nada. Flashpi envía el evento `certificate.deleted`.

El titular de la firma está en `onboarding.certificate.holder`: muestra su `companyName` como la
empresa (la razón social; `null` para una persona natural) y `jobTitle` como su cargo.
`organization` es el campo O del certificado tal cual, y algunas entidades de certificación
ponen ahí su propio nombre.

## Opciones

```ts
const flashpi = new Flashpi({
  apiKey: process.env.FLASHPI_API_KEY, // por defecto, la variable FLASHPI_API_KEY
  language: 'es', // idioma de los mensajes: 'en' (por defecto) o 'es'
  timeout: 60_000, // milisegundos por intento (se amplía solo en el modo síncrono)
  maxRetries: 2, // 0 desactiva los reintentos
})
```

Cada método acepta al final opciones de esa petición: `idempotencyKey`, `timeout`, `maxRetries`,
`signal` (un `AbortSignal` para cancelar), `language`, `correlationId` (tu propio id, que
Flashpi registra) y `headers`.

Para ver la respuesta HTTP y el id de la petición:

```ts
const { data, response, requestId } = await flashpi.documents.get(id).withResponse()
```

## Solo en el servidor

Tu clave de API es secreta. El SDK se niega a correr en un navegador; llama a Flashpi desde tu
backend. Con un DOM simulado (jsdom o happy-dom) sobre Node.js el cliente sí se crea: en esas
pruebas pasa un `fetch` simulado con la opción `fetch`. Las pruebas que llaman a un servidor
real deben correr en el entorno `node` (por ejemplo con `// @vitest-environment node`).

En Deno, el SDK lee `FLASHPI_API_KEY` solo con permiso: `deno run --allow-env=FLASHPI_API_KEY`.

## Licencia

[MIT](LICENSE) © 2026 SIGNIADIGITAL S.A.
