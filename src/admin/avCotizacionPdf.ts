import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatCop } from '../api/administradores'
import type { AvCotizacion, AvEmpresaGenio } from '../api/audiovisual'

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
}

function formatFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'long',
  }).format(new Date(iso))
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

export type AvCotizacionPdfBuilt = {
  fileName: string
  blob: Blob
  base64: string
}

async function buildAvCotizacionPdfDoc(
  cotizacion: AvCotizacion,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<{ doc: jsPDF; fileName: string }> {
  const empresa = cotizacion.empresaSnapshot || empresaFallback || null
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

  // Wordmark blanco sobre azul (placa opaca, se funde con el header)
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
  doc.setFontSize(17)
  doc.setTextColor(...GENIO.orangeSoft)
  doc.text('COTIZACIÓN', pageW - marginX, 42, { align: 'right' })

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...GENIO.white)
  doc.text(cotizacion.numero || '—', pageW - marginX, 60, { align: 'right' })

  if (iconWhite) {
    // gafas blancas sobre azul (mismo fondo que el header)
    doc.addImage(iconWhite, 'PNG', pageW - marginX - 52, 68, 52, 26)
  }

  let y = 10 + headerH + 18

  // Bloque empresa
  doc.setFillColor(...GENIO.wash)
  doc.roundedRect(marginX, y, pageW - marginX * 2, 78, 8, 8, 'F')
  doc.setDrawColor(...GENIO.orange)
  doc.setLineWidth(2.5)
  doc.line(marginX, y, marginX, y + 78)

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
    empresa?.razonSocial && empresa.razonSocial !== empresa.nombreComercial
      ? empresa.razonSocial
      : null,
    empresa?.nit ? `NIT ${empresa.nit}` : null,
    [empresa?.correo, empresa?.telefono].filter(Boolean).join('  ·  ') || null,
    [empresa?.direccion, empresa?.ciudad].filter(Boolean).join(', ') || null,
    empresa?.sitioWeb || null,
  ].filter(Boolean) as string[]

  let ey = y + 34
  for (const line of empresaLines.slice(0, 3)) {
    doc.text(line, marginX + 12, ey)
    ey += 12
  }

  y += 96

  const mostrarCliente = cotizacion.mostrarDatosCliente !== false

  // Datos cliente / fecha
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...GENIO.orange)
  if (mostrarCliente) {
    doc.text('CLIENTE', marginX, y)
  }
  doc.text('FECHA', mostrarCliente ? pageW / 2 + 10 : marginX, y)
  y += 14

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...GENIO.ink)
  if (mostrarCliente) {
    doc.text(cotizacion.clienteNombre || '—', marginX, y)
  }
  doc.text(formatFecha(cotizacion.creadoEn), mostrarCliente ? pageW / 2 + 10 : marginX, y)
  y += 14

  if (mostrarCliente) {
    doc.setFontSize(9)
    doc.setTextColor(...GENIO.muted)
    const clienteMeta = [
      cotizacion.clienteDocumento ? `Doc. ${cotizacion.clienteDocumento}` : null,
      cotizacion.clienteCorreo || null,
      cotizacion.clienteTelefono || null,
    ].filter(Boolean) as string[]
    if (clienteMeta.length) {
      doc.text(clienteMeta.join('  ·  '), marginX, y)
      y += 16
    } else {
      y += 6
    }
  } else {
    y += 6
  }

  const tableBody = cotizacion.items.map((item) => {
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
    head: [['Código', 'Concepto', 'Cant.', 'V. unitario', 'V. total']],
    body: tableBody,
    foot: [['', '', '', 'Subtotal', formatCop(cotizacion.subtotal)]],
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
      3: { cellWidth: 82, halign: 'right' },
      4: { cellWidth: 82, halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: marginX, right: marginX },
    tableLineColor: GENIO.line,
    tableLineWidth: 0.3,
  })

  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40

  let cursor = finalY + 24
  const anotaciones = (cotizacion.resumen || '—').trim() || '—'
  const anotacionesFontSize = 12
  const anotacionesLineH = 17
  const anotacionesPadX = 14
  const anotacionesPadY = 14
  const anotacionesInnerW = pageW - marginX * 2 - anotacionesPadX * 2
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(anotacionesFontSize)
  const resumenLines = doc.splitTextToSize(anotaciones, anotacionesInnerW) as string[]
  const titleH = 22
  const boxH = titleH + anotacionesPadY + resumenLines.length * anotacionesLineH + 8

  // Si no cabe en la página, saltar a la siguiente
  if (cursor + boxH > pageH - 50) {
    doc.addPage()
    cursor = 48
  }

  doc.setFillColor(...GENIO.wash)
  doc.setDrawColor(...GENIO.blue)
  doc.setLineWidth(1.2)
  doc.roundedRect(marginX, cursor, pageW - marginX * 2, boxH, 8, 8, 'FD')
  doc.setFillColor(...GENIO.orange)
  doc.rect(marginX, cursor, 4.5, boxH, 'F')

  if (iconBlue) {
    doc.addImage(iconBlue, 'PNG', marginX + 12, cursor + 8, 26, 13)
  } else {
    doc.setFillColor(...GENIO.blue)
    doc.circle(marginX + 18, cursor + 14, 3.5, 'F')
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...GENIO.blue)
  doc.text('Anotaciones', marginX + 44, cursor + 18)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(anotacionesFontSize)
  doc.setTextColor(...GENIO.ink)
  doc.text(resumenLines, marginX + anotacionesPadX, cursor + titleH + anotacionesPadY, {
    lineHeightFactor: 1.35,
  })
  cursor += boxH + 18

  // Caja cierre marca
  if (cursor < pageH - 90) {
    doc.setFillColor(...GENIO.blue)
    doc.roundedRect(marginX, cursor, pageW - marginX * 2, 42, 8, 8, 'F')
    doc.setTextColor(...GENIO.white)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text('Tú sabes lo que deseas', marginX + 14, cursor + 18)
    doc.setTextColor(...GENIO.orangeSoft)
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(10)
    doc.text('y El Genio pone la magia', marginX + 14, cursor + 32)
  }

  // Footer naranja
  doc.setFillColor(...GENIO.orange)
  doc.rect(0, pageH - 28, pageW, 28, 'F')
  doc.setTextColor(...GENIO.white)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  const footerBits = [
    empresa?.sitioWeb || 'elgenio.co',
    empresa?.correo || null,
    empresa?.telefono || null,
    '@elgenio',
  ].filter(Boolean)
  doc.text(footerBits.join('   ·   '), pageW / 2, pageH - 12, { align: 'center' })

  const safeClient =
    cotizacion.mostrarDatosCliente === false
      ? 'cotizacion'
      : (cotizacion.clienteNombre || 'cliente').replace(/[^\w\-]+/g, '_').slice(0, 40)
  const fileName = `${cotizacion.numero || 'COT'}_${safeClient}.pdf`
  return { doc, fileName }
}

export async function buildAvCotizacionPdf(
  cotizacion: AvCotizacion,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<AvCotizacionPdfBuilt> {
  const { doc, fileName } = await buildAvCotizacionPdfDoc(cotizacion, empresaFallback)
  const dataUri = doc.output('datauristring') as string
  const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri
  const ab = doc.output('arraybuffer') as ArrayBuffer
  const blob = new Blob([ab], { type: 'application/pdf' })
  return { fileName, blob, base64 }
}

export async function downloadAvCotizacionPdf(
  cotizacion: AvCotizacion,
  empresaFallback?: AvEmpresaGenio | null,
): Promise<void> {
  const { doc, fileName } = await buildAvCotizacionPdfDoc(cotizacion, empresaFallback)
  doc.save(fileName)
}
