import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseInvoiceDataLines } from '@/lib/nav/osa-client'

/** Forest-szerű NAV line: OWN kategória + productCodeOwnValue (nem productCodeValue). */
const FOREST_SLIM_LINE_XML = `<?xml version="1.0"?>
<InvoiceData>
  <invoiceMain>
    <invoice>
      <invoiceLines>
        <line>
          <lineNumber>53</lineNumber>
          <productCodes>
            <productCode>
              <productCodeCategory>OWN</productCodeCategory>
              <productCodeOwnValue>10006634080</productCodeOwnValue>
            </productCode>
          </productCodes>
          <lineDescription>SLIM DUPLAFALÚ FIÓKOLDAL DF-A+ 500mm FEHÉR</lineDescription>
          <quantity>15</quantity>
          <unitOfMeasure>OWN</unitOfMeasure>
          <unitOfMeasureOwn>OWN</unitOfMeasureOwn>
          <unitPrice>4600</unitPrice>
          <lineAmountsNormal>
            <lineNetAmountData>
              <lineNetAmount>69000</lineNetAmount>
              <lineNetAmountHUF>69000</lineNetAmountHUF>
            </lineNetAmountData>
          </lineAmountsNormal>
        </line>
        <line>
          <lineNumber>1</lineNumber>
          <productCodes>
            <productCode>
              <productCodeCategory>VTSZ</productCodeCategory>
              <productCodeValue>94039010</productCodeValue>
            </productCode>
          </productCodes>
          <lineDescription>Egyéb tétel</lineDescription>
          <quantity>1</quantity>
          <unitOfMeasure>PIECE</unitOfMeasure>
          <unitPrice>100</unitPrice>
          <lineAmountsNormal>
            <lineNetAmountData>
              <lineNetAmountHUF>100</lineNetAmountHUF>
            </lineNetAmountData>
          </lineAmountsNormal>
        </line>
      </invoiceLines>
    </invoice>
  </invoiceMain>
</InvoiceData>`

describe('parseInvoiceDataLines product codes', () => {
  it('Forest OWN → productCodeOwnValue bekerül', () => {
    const lines = parseInvoiceDataLines(FOREST_SLIM_LINE_XML)
    const slim = lines.find((l) => l.lineIndex === 53)
    assert.ok(slim)
    assert.equal(
      slim!.description,
      'SLIM DUPLAFALÚ FIÓKOLDAL DF-A+ 500mm FEHÉR'
    )
    assert.ok(
      slim!.productCodes.includes('10006634080'),
      String(slim!.productCodes)
    )
  })

  it('VTSZ külön mezőbe kerül, nem cikkszám', () => {
    const lines = parseInvoiceDataLines(FOREST_SLIM_LINE_XML)
    const other = lines.find((l) => l.lineIndex === 1)
    assert.ok(other)
    assert.equal(other!.productCodes.includes('94039010'), false)
    assert.equal(other!.vtsz, '94039010')
  })

  it('OWN mellett álló VTSZ nem kerül a cikkszámok közé', () => {
    const xml = `<line><lineNumber>2</lineNumber><productCodes>
      <productCode><productCodeCategory>VTSZ</productCodeCategory><productCodeValue>44101130</productCodeValue></productCode>
      <productCode><productCodeCategory>OWN</productCodeCategory><productCodeOwnValue>10002345678</productCodeOwnValue></productCode>
    </productCodes><lineDescription>X</lineDescription><unitPrice>1</unitPrice></line>`
    const [line] = parseInvoiceDataLines(`<invoiceLines>${xml}</invoiceLines>`)
    assert.deepEqual(line!.productCodes, ['10002345678'])
    assert.equal(line!.vtsz, '44101130')
  })
})
