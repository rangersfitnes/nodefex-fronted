import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatCop } from '../api/administradores'
import type { AvCuentaCobro, AvEmpresaGenio, AvMetodoPago } from '../api/audiovisual'

/** Paleta oficial Genio (manual creativo) */
const GENIO = {
  blue: [0, 3, 255] as [number, number, number],
  blueMid: [4, 89, 255] as [number, number, number],
  orange: [255, 106, 0] as [number, number, number],
  orangeSoft: [255, 166, 93] as [number, number, number],
  ink: [20, 24, 40] as [number, number, number],
  muted: [90, 98, 120] as [number, number, number],
  line: [220, 226, 240] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  wash: [248, 250, 255] as [number, number, number],
  cardBg: [243, 246, 254] as [number, number, number],
}

function formatFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`)
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      dateStyle: 'long',
    }).format(d)
  } catch {
    return iso
  }
}

async function loadBrandImage(path: string): Promise<string | null> {
  try {
    const response = await fetch(path)
    if (!response.ok) return null
    const blob = await response.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'))
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/** Conversión de valores numéricos a palabras en español para pesos colombianos */
export function numeroEnLetrasCop(amount: number): string {
  const n = Math.round(Math.abs(amount))
  if (n === 0) return 'CERO PESOS M/CTE'

  const UNIDADES = [
    '',
    'UN',
    'DOS',
    'TRES',
    'CUATRO',
    'CINCO',
    'SEIS',
    'SIETE',
    'OCHO',
    'NUEVE',
    'DIEZ',
    'ONCE',
    'DOCE',
    'TRECE',
    'CATORCE',
    'QUINCE',
    'DIECISÉIS',
    'DIECISIETE',
    'DIECIOCHO',
    'DIECINUEVE',
    'VEINTE',
    'VEINTIÚN',
    'VEINTIDÓS',
    'VEINTITRÉS',
    'VEINTICUATRO',
    'VEINTICINCO',
    'VEINTISÉIS',
    'VEINTISIETE',
    'VEINTIOCHO',
    'VEINTINUEVE',
  ]

  const DECENAS = [
    '',
    '',
    '',
    'TREINTA',
    'CUARENTA',
    'CINCUENTA',
    'SESENTA',
    'SETENTA',
    'OCHENTA',
    'NOVENTA',
  ]

  const CENTENAS = [
    '',
    'CIENTO',
    'DOSCIENTOS',
    'TRESCIENTOS',
    'CUATROCIENTOS',
    'QUINIENTOS',
    'SEISCIENTOS',
    'SETECIENTOS',
    'OCHOCIENTOS',
    'NOVECIENTOS',
  ]

  function seccionMenorMil(val: number): string {
    if (val === 0) return ''
    if (val === 100) return 'CIEN'
    let res = ''
    const c = Math.floor(val / 100)
    const resto = val % 100
    if (c > 0) res += CENTENAS[c] + ' '

    if (resto <= 29) {
      res += UNIDADES[resto]
    } else {
      const d = Math.floor(resto / 10)
      const u = resto % 10
      res += DECENAS[d] + (u > 0 ? ' Y ' + UNIDADES[u] : '')
    }
    return res.trim()
  }

  function convertirGrupo(val: number): string {
    if (val === 0) return ''
    const millones = Math.floor(val / 1000000)
    const restoMillones = val % 1000000
    const miles = Math.floor(restoMillones / 1000)
    const unidades = restoMillones % 1000

    let texto = ''

    if (millones > 0) {
      if (millones === 1) {
        texto += 'UN MILLÓN '
      } else {
        texto += seccionMenorMil(millones) + ' MILLONES '
      }
    }

    if (miles > 0) {
      if (miles === 1) {
        texto += 'MIL '
      } else {
        texto += seccionMenorMil(miles) + ' MIL '
      }
    }

    if (unidades > 0) {
      texto += seccionMenorMil(unidades)
    }

    return texto.trim()
  }

  const textoNumero = convertirGrupo(n)
  const esMillonExacto = n >= 1000000 && n % 1000000 === 0
  const conector = esMillonExacto ? 'DE PESOS M/CTE' : 'PESOS M/CTE'
  return `${textoNumero} ${conector}`.replace(/\s+/g, ' ').trim()
}

export type AvCuentaCobroPdfBuilt = {
  fileName: string
  blob: Blob
  base64: string
}

async function buildAvCuentaCobroPdfDoc(
  cuentaCobro: AvCuentaCobro,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<{ doc: jsPDF; fileName: string }> {
  const empresa = cuentaCobro.empresaSnapshot || empresaFallback || null
  const [logoData, iconWhite, iconBlue] = await Promise.all([
    loadBrandImage('/genio/logo-elgenio.png'),
    loadBrandImage('/genio/logo-icon-white.png'),
    loadBrandImage('/genio/logo-icon.png'),
  ])

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const marginX = 42

  // Barra superior naranja marca
  doc.setFillColor(...GENIO.orange)
  doc.rect(0, 0, pageW, 10, 'F')

  // Header azul Genio
  const headerH = 108
  doc.setFillColor(...GENIO.blue)
  doc.rect(0, 10, pageW, headerH, 'F')

  // Acento azul medio
  doc.setFillColor(...GENIO.blueMid)
  doc.rect(0, 10 + headerH, pageW, 5, 'F')

  // Logo / marca
  const logoH = 76
  const logoW = logoData ? Math.round(logoH * (279 / 300)) : 0
  if (logoData) {
    doc.addImage(logoData, 'PNG', marginX - 4, 24, logoW, logoH)
  } else {
    doc.setTextColor(...GENIO.white)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(20)
    doc.text('EL GENIO', marginX, 70)
  }

  const textLeft = marginX + (logoData ? logoW + 10 : 0)
  doc.setTextColor(...GENIO.white)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text('Agencia creativa  |  Marketing de contenidos', textLeft, 58)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...GENIO.orangeSoft)
  doc.text('CUENTA DE COBRO', pageW - marginX, 42, { align: 'right' })

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...GENIO.white)
  doc.text(cuentaCobro.numero || '—', pageW - marginX, 60, { align: 'right' })

  if (iconWhite) {
    doc.addImage(iconWhite, 'PNG', pageW - marginX - 52, 68, 52, 26)
  }

  let y = 10 + headerH + 18

  // Bloque datos del emisor
  doc.setFillColor(...GENIO.wash)
  doc.roundedRect(marginX, y, pageW - marginX * 2, 74, 8, 8, 'F')
  doc.setDrawColor(...GENIO.orange)
  doc.setLineWidth(2.5)
  doc.line(marginX, y, marginX, y + 74)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...GENIO.blue)
  doc.text(
    empresa?.nombreComercial || empresa?.razonSocial || 'El Genio',
    marginX + 12,
    y + 18,
  )

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.muted)
  const empresaLines = [
    empresa?.nit ? `NIT / Documento: ${empresa.nit}` : null,
    [empresa?.correo, empresa?.telefono].filter(Boolean).join('  ·  ') || null,
    [empresa?.direccion, empresa?.ciudad].filter(Boolean).join(', ') || null,
  ].filter(Boolean) as string[]

  let ey = y + 33
  for (const line of empresaLines.slice(0, 3)) {
    doc.text(line, marginX + 12, ey)
    ey += 12
  }

  y += 90

  // Bloque Cliente / Deudor y Fechas
  const colW = (pageW - marginX * 2 - 16) / 2

  // Tarjeta Cliente
  doc.setFillColor(...GENIO.wash)
  doc.roundedRect(marginX, y, colW, 82, 6, 6, 'F')
  doc.setDrawColor(...GENIO.blueMid)
  doc.setLineWidth(1)
  doc.roundedRect(marginX, y, colW, 82, 6, 6, 'S')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.orange)
  doc.text('DEUDOR / COBRADO A:', marginX + 10, y + 16)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...GENIO.ink)
  doc.text(cuentaCobro.clienteNombre || 'Cliente', marginX + 10, y + 32)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.muted)
  let cy = y + 46
  if (cuentaCobro.clienteDocumento) {
    doc.text(`Doc. ${cuentaCobro.clienteDocumento}`, marginX + 10, cy)
    cy += 12
  }
  const clienteContacto = [cuentaCobro.clienteTelefono, cuentaCobro.clienteCorreo]
    .filter(Boolean)
    .join(' · ')
  if (clienteContacto) {
    doc.text(clienteContacto, marginX + 10, cy)
  }

  // Tarjeta Fechas y Referencia
  const colRightX = marginX + colW + 16
  doc.setFillColor(...GENIO.wash)
  doc.roundedRect(colRightX, y, colW, 82, 6, 6, 'F')
  doc.setDrawColor(...GENIO.line)
  doc.setLineWidth(1)
  doc.roundedRect(colRightX, y, colW, 82, 6, 6, 'S')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.blue)
  doc.text('DETALLES DEL DOCUMENTO', colRightX + 10, y + 16)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.ink)

  doc.text('Fecha de emisión:', colRightX + 10, y + 32)
  doc.setFont('helvetica', 'bold')
  doc.text(formatFecha(cuentaCobro.fecha || cuentaCobro.creadoEn), colRightX + 96, y + 32)

  doc.setFont('helvetica', 'normal')
  doc.text('Vencimiento:', colRightX + 10, y + 46)
  doc.text(
    cuentaCobro.fechaVencimiento ? formatFecha(cuentaCobro.fechaVencimiento) : 'Inmediato / Contado',
    colRightX + 96,
    y + 46,
  )

  doc.text('Cotización base:', colRightX + 10, y + 60)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...GENIO.orange)
  doc.text(cuentaCobro.cotizacionNumero || '—', colRightX + 96, y + 60)

  y += 96

  // Bloque declaración formal: DEBE A ... LA CANTIDAD DE ... POR CONCEPTO DE ...
  const conceptoTexto = (
    cuentaCobro.concepto ||
    `Prestación de servicios de producción y realización audiovisual según cotización ${cuentaCobro.cotizacionNumero || ''}.`
  ).trim()

  doc.setFillColor(...GENIO.cardBg)
  doc.setDrawColor(...GENIO.blueMid)
  doc.setLineWidth(1.2)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  const conceptoLines = doc.splitTextToSize(conceptoTexto, pageW - marginX * 2 - 24) as string[]
  const formalBoxH = 34 + conceptoLines.length * 13

  doc.roundedRect(marginX, y, pageW - marginX * 2, formalBoxH, 6, 6, 'FD')
  doc.setFillColor(...GENIO.orange)
  doc.rect(marginX, y, 4, formalBoxH, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.blue)
  doc.text('CONCEPTO DEL COBRO:', marginX + 12, y + 16)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GENIO.ink)
  doc.text(conceptoLines, marginX + 12, y + 30)

  y += formalBoxH + 16

  // Tabla de Servicios
  const tableBody = (cuentaCobro.items || []).map((item) => {
    const unidades =
      item.unidades != null && Number.isFinite(item.unidades) && item.unidades > 0
        ? item.unidades
        : 1
    const valorTotal = Number.isFinite(item.valor) ? item.valor : 0
    const valorUnitario =
      item.costoUnitario != null && Number.isFinite(item.costoUnitario) && item.costoUnitario > 0
        ? item.costoUnitario
        : valorTotal / unidades
    return [
      item.referencia || '—',
      item.concepto,
      String(unidades),
      formatCop(valorUnitario),
      formatCop(valorTotal),
    ]
  })

  autoTable(doc, {
    startY: y,
    head: [['Código', 'Concepto / Servicio', 'Cant.', 'V. unitario', 'V. total']],
    body: tableBody,
    foot: [['', '', '', 'Total a pagar', formatCop(cuentaCobro.total || cuentaCobro.subtotal)]],
    theme: 'plain',
    headStyles: {
      fillColor: GENIO.blue,
      textColor: GENIO.white,
      fontStyle: 'bold',
      fontSize: 9,
      cellPadding: 7,
    },
    bodyStyles: {
      textColor: GENIO.ink,
      fontSize: 9,
      cellPadding: 6,
      lineColor: GENIO.line,
      lineWidth: 0.4,
    },
    alternateRowStyles: {
      fillColor: GENIO.wash,
    },
    footStyles: {
      fillColor: GENIO.orange,
      textColor: GENIO.white,
      fontStyle: 'bold',
      fontSize: 10,
      cellPadding: 7,
    },
    columnStyles: {
      0: { cellWidth: 48 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 36, halign: 'center' },
      3: { cellWidth: 84, halign: 'right' },
      4: { cellWidth: 84, halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: marginX, right: marginX },
    tableLineColor: GENIO.line,
    tableLineWidth: 0.3,
  })

  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 50

  let cursor = finalY + 14

  // Valor en letras
  const totalEnLetras = numeroEnLetrasCop(cuentaCobro.total || cuentaCobro.subtotal)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(...GENIO.blue)
  doc.text('VALOR EN LETRAS:', marginX, cursor)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...GENIO.ink)
  doc.text(totalEnLetras, marginX + 90, cursor)
  cursor += 16

  // Bloque: Métodos de Pago
  const metodos: AvMetodoPago[] = Array.isArray(cuentaCobro.metodosPago)
    ? cuentaCobro.metodosPago.filter((mp) => mp && mp.activo !== false)
    : []

  const metodosCardH = Math.max(54, 26 + metodos.length * 28)
  if (cursor + metodosCardH > pageH - 90) {
    doc.addPage()
    cursor = 48
  }

  doc.setFillColor(...GENIO.wash)
  doc.setDrawColor(...GENIO.orange)
  doc.setLineWidth(1.4)
  doc.roundedRect(marginX, cursor, pageW - marginX * 2, metodosCardH, 8, 8, 'FD')

  if (iconBlue) {
    doc.addImage(iconBlue, 'PNG', marginX + 10, cursor + 8, 22, 11)
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...GENIO.blue)
  doc.text('FORMAS DE PAGO / TRANSFERENCIA BANCARIA', marginX + 38, cursor + 17)

  let my = cursor + 34
  if (metodos.length === 0) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(9)
    doc.setTextColor(...GENIO.muted)
    doc.text('Transferencia bancaria o consignación directa a convenir con el cliente.', marginX + 14, my)
    cursor += metodosCardH + 16
  } else {
    for (const mp of metodos) {
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(...GENIO.ink)
      doc.text(`${mp.banco.toUpperCase()} · ${mp.tipoCuenta}`, marginX + 14, my)

      doc.setFont('helvetica', 'bold')
      doc.setTextColor(...GENIO.orange)
      doc.text(`N° ${mp.numero}`, marginX + 230, my)

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(...GENIO.muted)
      const titularDoc = [
        mp.titular ? `Titular: ${mp.titular}` : null,
        mp.documento ? `Doc. ${mp.documento}` : null,
      ]
        .filter(Boolean)
        .join('  |  ')
      if (titularDoc) {
        doc.text(titularDoc, marginX + 14, my + 11)
      }
      if (mp.instrucciones) {
        doc.text(`· ${mp.instrucciones}`, marginX + 230, my + 11)
      }
      my += 26
    }
    cursor += metodosCardH + 14
  }

  // Notas / Declaración legal
  const notaLegal =
    'Documento equivalente a cuenta de cobro para personas o entidades autorizadas según la legislación colombiana vigente. No responsable de IVA.'
  const userNotas = (cuentaCobro.notas || '').trim()
  const todasNotas = [userNotas, notaLegal].filter(Boolean).join('\n')

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(...GENIO.muted)
  const notasLines = doc.splitTextToSize(todasNotas, pageW - marginX * 2) as string[]

  if (cursor + notasLines.length * 10 + 60 > pageH - 40) {
    doc.addPage()
    cursor = 48
  }

  doc.text(notasLines, marginX, cursor)
  cursor += notasLines.length * 10 + 26

  // Firma
  if (cursor < pageH - 70) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...GENIO.ink)
    doc.text('Cordialmente,', marginX, cursor)
    cursor += 30

    doc.setDrawColor(...GENIO.line)
    doc.setLineWidth(1)
    doc.line(marginX, cursor, marginX + 160, cursor)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...GENIO.blue)
    doc.text(empresa?.nombreComercial || empresa?.razonSocial || 'El Genio', marginX, cursor + 12)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...GENIO.muted)
    if (empresa?.nit) {
      doc.text(`NIT / C.C. ${empresa.nit}`, marginX, cursor + 23)
    }
  }

  // Footer naranja
  doc.setFillColor(...GENIO.orange)
  doc.rect(0, pageH - 26, pageW, 26, 'F')
  doc.setTextColor(...GENIO.white)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  const footerBits = [
    empresa?.sitioWeb || 'elgenio.co',
    empresa?.correo || null,
    empresa?.telefono || null,
    '@elgenio',
  ].filter(Boolean)
  doc.text(footerBits.join('   ·   '), pageW / 2, pageH - 11, { align: 'center' })

  const safeClient = (cuentaCobro.clienteNombre || 'cliente')
    .replace(/[^\w\-]+/g, '_')
    .slice(0, 35)
  const fileName = `${cuentaCobro.numero || 'CC'}_${safeClient}.pdf`
  return { doc, fileName }
}

export async function buildAvCuentaCobroPdf(
  cuentaCobro: AvCuentaCobro,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<AvCuentaCobroPdfBuilt> {
  const { doc, fileName } = await buildAvCuentaCobroPdfDoc(cuentaCobro, empresaFallback)
  const dataUri = doc.output('datauristring') as string
  const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri
  const ab = doc.output('arraybuffer') as ArrayBuffer
  const blob = new Blob([ab], { type: 'application/pdf' })
  return { fileName, blob, base64 }
}

export async function downloadAvCuentaCobroPdf(
  cuentaCobro: AvCuentaCobro,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<void> {
  const { doc, fileName } = await buildAvCuentaCobroPdfDoc(cuentaCobro, empresaFallback)
  doc.save(fileName)
}
