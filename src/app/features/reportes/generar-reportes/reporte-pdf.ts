import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/** Datos que necesita el PDF. Todo lo calcula/arma el componente GenerarReportes. */
export interface DatosPdf {
  /** Nombre del reporte (sale en mayúsculas como título). */
  titulo: string;
  /** 'inventario' = una fila por activo (rep1..rep5, rep10). 'resumen' = filas agrupadas (rep6, rep7, rep15). */
  tipo: 'inventario' | 'resumen';
  filas: Record<string, unknown>[];
  /** Fecha "AL ... DE ... DE ..." (la de "Calculados A"). */
  corte: { dia: number; mes: number; anio: number };
  entidadCodigo: string;
  entidadNombre: string;
  unidadCodigo: string;
  unidadNombre: string;
  /** Ej: "1 - CARRERA DE SISTEMAS" o "TODAS". */
  oficina: string;
  responsable: string;
  indiceUfv: number;
  /** Responsable de impresión (usuario de la sesión). */
  usuario: string;
  /** Ruta del logo. Si el archivo no existe, el espacio del logo queda en blanco. */
  logoUrl?: string;
}

export interface ResultadoPdf {
  blob: Blob;
  paginas: number;
}

const MESES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE',
];

// Hoja carta horizontal (mm)
const W = 279.4;
const H = 215.9;
const X0 = 12;
const X1 = W - 12;
const ANCHO = X1 - X0;
const INICIO_TABLA = 62;
const MARGEN_INFERIOR = 24;

type Alinear = 'left' | 'right' | 'center';

interface Columna {
  titulo: string;
  ancho: number;
  alinear: Alinear;
}

interface Plan {
  columnas: Columna[];
  cuerpo: string[][];
  /** Una celda por columna para la fila "CANT / TOTAL DE GRUPO". */
  sumas: string[];
  cantidad: number;
  /** Índices de las 3 columnas que van en el pie: costo total, depreciación y valor neto. */
  indicesTotales: number[];
  totales: string[];
}

interface Logo {
  data: string;
  formato: 'PNG' | 'JPEG';
  w: number;
  h: number;
}

// ---------- utilidades ----------
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const txt = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const fmt = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const suma = (filas: Record<string, unknown>[], clave: string): number =>
  filas.reduce((acc, f) => acc + num(f[clave]), 0);
const fechaHisto = (iso: unknown): string => {
  const [a, m, d] = txt(iso).split('-');
  return a && m && d ? `${d}/ ${m}/ ${a}` : '';
};
const hoy = (): string => {
  const h = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(h.getDate())}/${p(h.getMonth() + 1)}/${h.getFullYear()}`;
};

// ---------- planes de tabla ----------
function planInventario(filas: Record<string, unknown>[]): Plan {
  // Proporciones tomadas del diseño original (en píxeles) y escaladas al ancho de la hoja.
  const px = [80, 110, 85, 80, 65, 65, 100, 70, 90, 85, 87];
  const k = ANCHO / px.reduce((a, b) => a + b, 0);
  const titulos = [
    'CODIGO',
    'DESCRIPCION',
    'COSTO\nHISTORICO',
    'COSTO\nMIGRADO',
    'FECHA MIGRA\nFECHA HISTO',
    'COSTO TOTAL\nACTUALIZADO',
    'DEPRECIACION\nACUMULADA TOTAL',
    'VALOR\nNETO',
    'GRUPO\nCONTABLE',
    'AUXILIAR\nDE GRUPO',
    'OBSERVACIONES',
  ];
  const alinear: Alinear[] = [
    'left', 'left', 'right', 'right', 'center', 'right', 'right', 'right', 'left', 'left', 'left',
  ];
  const columnas = titulos.map((t, i) => ({ titulo: t, ancho: px[i] * k, alinear: alinear[i] }));

  const cuerpo = filas.map((f) => [
    txt(f['codActivo']),
    txt(f['descripcion']),
    fmt(num(f['costo'])),
    fmt(0), // costo migrado: la API aún no lo maneja
    `00/ 00/ 0000\n${fechaHisto(f['fechaIncorporacion'])}`,
    fmt(num(f['costo'])), // costo total actualizado (factor 1)
    fmt(num(f['depreciacionAcumulada'])),
    fmt(num(f['valorNeto'])),
    `${txt(f['codGrupo'])} - ${txt(f['grupo'])}`,
    txt(f['auxiliar']),
    txt(f['observaciones']),
  ]);

  const costo = fmt(suma(filas, 'costo'));
  const dep = fmt(suma(filas, 'depreciacionAcumulada'));
  const neto = fmt(suma(filas, 'valorNeto'));

  return {
    columnas,
    cuerpo,
    sumas: ['', '', costo, fmt(0), '', costo, dep, neto, '', '', ''],
    cantidad: filas.length,
    indicesTotales: [5, 6, 7],
    totales: [costo, dep, neto],
  };
}

function planResumen(filas: Record<string, unknown>[]): Plan {
  const base: [string, number, Alinear][] = [
    ['CODIGO', 25, 'left'],
    ['DESCRIPCION', 95, 'left'],
    ['CANTIDAD', 25, 'right'],
    ['COSTO TOTAL', 35, 'right'],
    ['DEPRECIACION\nACUMULADA', 35, 'right'],
    ['VALOR NETO', 35, 'right'],
  ];
  const k = ANCHO / base.reduce((a, c) => a + c[1], 0);
  const columnas = base.map(([titulo, ancho, alinear]) => ({ titulo, ancho: ancho * k, alinear }));

  const cuerpo = filas.map((f) => [
    txt(f['codigo']),
    txt(f['nombre']),
    String(num(f['cantidad'])),
    fmt(num(f['costoTotal'])),
    fmt(num(f['depreciacionAcumulada'])),
    fmt(num(f['valorNeto'])),
  ]);

  const cant = suma(filas, 'cantidad');
  const costo = fmt(suma(filas, 'costoTotal'));
  const dep = fmt(suma(filas, 'depreciacionAcumulada'));
  const neto = fmt(suma(filas, 'valorNeto'));

  return {
    columnas,
    cuerpo,
    sumas: ['', '', String(cant), costo, dep, neto],
    cantidad: cant,
    indicesTotales: [3, 4, 5],
    totales: [costo, dep, neto],
  };
}

// ---------- logo (opcional) ----------
async function cargarLogo(url: string): Promise<Logo | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();
    if (!blob.type.startsWith('image/') || blob.type.includes('svg')) return null;
    const data = await new Promise<string>((ok, mal) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.onerror = () => mal(new Error('logo'));
      fr.readAsDataURL(blob);
    });
    const dim = await new Promise<{ w: number; h: number }>((ok, mal) => {
      const im = new Image();
      im.onload = () => ok({ w: im.naturalWidth, h: im.naturalHeight });
      im.onerror = () => mal(new Error('logo'));
      im.src = data;
    });
    return { data, formato: blob.type.includes('png') ? 'PNG' : 'JPEG', ...dim };
  } catch {
    return null;
  }
}

// ---------- dibujo ----------
function marcaDeAgua(doc: jsPDF): void {
  const texto = 'NO DEFINITIVO';
  const grados = 18;
  const rad = (grados * Math.PI) / 180;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(62);
  doc.setTextColor(232, 232, 232);
  const ancho = doc.getTextWidth(texto);
  const cx = W / 2;
  const cy = H / 2 + 12;
  doc.text(texto, cx - (ancho / 2) * Math.cos(rad), cy + (ancho / 2) * Math.sin(rad), { angle: grados });
  doc.setTextColor(0, 0, 0);
}

function cabecera(doc: jsPDF, d: DatosPdf, pagina: number, logo: Logo | null): void {
  doc.setTextColor(0, 0, 0);

  // Logo (espacio reservado a la izquierda del título)
  if (logo) {
    const maxW = 40;
    const maxH = 18;
    const esc = Math.min(maxW / logo.w, maxH / logo.h);
    doc.addImage(logo.data, logo.formato, X0, 23, logo.w * esc, logo.h * esc);
  }

  // Título y fecha
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(d.titulo.toUpperCase(), W / 2, 30, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  const mes = MESES[d.corte.mes - 1] ?? '';
  doc.text(`AL ${d.corte.dia}  DE  ${mes}        DE  ${d.corte.anio}`, W / 2, 36, { align: 'center' });

  // Bloque derecho: página / impresión
  doc.setFontSize(6);
  doc.text(`Página:      ${pagina}`, X1, 30, { align: 'right' });
  doc.text(`Fecha de impresión:   ${hoy()}`, X1, 34, { align: 'right' });
  doc.text(`Responsable de impresión:   ${d.usuario}`, X1, 38.5, { align: 'right' });

  // Entidad / Unidad
  doc.setFontSize(6);
  doc.text('ENTIDAD:', X0, 47.5);
  doc.text(d.entidadCodigo, X0 + 13, 47.5);
  doc.text(d.entidadNombre, X0 + 25, 47.5);
  doc.text('UNIDAD:', 112, 47.5);
  doc.text(d.unidadCodigo, 124, 47.5);
  doc.text(d.unidadNombre.toUpperCase(), 133, 47.5);

  // Oficina / Responsable / Índice UFV
  doc.text('OFICINA:', X0, 52.8);
  doc.text(d.oficina, X0 + 25, 52.8);
  doc.text('RESPONSABLE:', X0, 58);
  doc.text(d.responsable, X0 + 25, 58);
  doc.text('INDICE UFV:', X1 - 48, 58);
  doc.text(d.indiceUfv.toFixed(5), X1 - 24, 58);
  doc.text('Bs.', X1 - 8, 58);

  // Versión (abajo a la izquierda, todas las páginas)
  doc.setFontSize(5);
  doc.text('VSIAF 3.2', X0 + 3, H - 5);
}

function pie(doc: jsPDF, plan: Plan, bordesDer: number[]): void {
  const y = H - 17;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.line(X0, y, X1, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('CANTIDAD DE ACTIVOS:', X0 + 2, y + 4);
  doc.text(String(plan.cantidad), X0 + 32, y + 4);
  doc.text('TOTALES:', X0 + 51, y + 4);
  plan.indicesTotales.forEach((idx, i) => {
    doc.text(plan.totales[i], bordesDer[idx] - 1, y + 4, { align: 'right' });
  });
  doc.line(X0, y + 6.5, X1, y + 6.5);
}

// ---------- principal ----------
export async function construirPdf(d: DatosPdf): Promise<ResultadoPdf> {
  const logo = await cargarLogo(d.logoUrl ?? 'assets/images/logo-reporte.png');
  const plan = d.tipo === 'inventario' ? planInventario(d.filas) : planResumen(d.filas);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });

  const bordesDer: number[] = [];
  plan.columnas.reduce((acc, c) => {
    const fin = acc + c.ancho;
    bordesDer.push(fin);
    return fin;
  }, X0);

  const columnStyles: Record<number, { cellWidth: number; halign: Alinear }> = {};
  plan.columnas.forEach((c, i) => {
    columnStyles[i] = { cellWidth: c.ancho, halign: c.alinear };
  });

  const spanPie = 2;

  autoTable(doc, {
    head: [plan.columnas.map((c) => c.titulo)],
    body: plan.cuerpo,
    foot: [
      [
        {
          content: `CANT:   ${plan.cantidad}        TOTAL DE GRUPO:`,
          colSpan: spanPie,
          styles: { halign: 'left' },
        },
        ...plan.sumas.slice(spanPie),
      ],
    ],
    showFoot: 'lastPage',
    theme: 'plain',
    startY: INICIO_TABLA,
    margin: { top: INICIO_TABLA, bottom: MARGEN_INFERIOR, left: X0, right: W - X1 },
    tableWidth: ANCHO,
    styles: {
      font: 'helvetica',
      fontSize: 6.5,
      cellPadding: { top: 1, bottom: 1, left: 1, right: 1 },
      textColor: 0,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [208, 208, 208],
      textColor: 0,
      fontStyle: 'bold',
      fontSize: 5.5,
      cellPadding: 2,
    },
    footStyles: { fillColor: false, textColor: 0, fontStyle: 'bold', fontSize: 6.5 },
    columnStyles,
    didParseCell: (h: {
      section: string;
      column: { index: number };
      cell: { styles: { halign?: string } };
    }) => {
      if (h.section === 'head') h.cell.styles.halign = 'center';
      if (h.section === 'foot' && h.column.index >= spanPie) h.cell.styles.halign = 'right';
    },
    // Marca de agua antes de dibujar la tabla para que quede detrás del texto
    willDrawPage: () => marcaDeAgua(doc),
    didDrawPage: (h: { pageNumber: number }) => cabecera(doc, d, h.pageNumber, logo),
    // Líneas arriba y abajo de la fila "CANT / TOTAL DE GRUPO"
    didDrawCell: (h: {
      section: string;
      cell: { x: number; y: number; width: number; height: number };
    }) => {
      if (h.section !== 'foot') return;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);
      doc.line(h.cell.x, h.cell.y, h.cell.x + h.cell.width, h.cell.y);
      doc.line(
        h.cell.x,
        h.cell.y + h.cell.height,
        h.cell.x + h.cell.width,
        h.cell.y + h.cell.height,
      );
    },
  });

  // Pie fijo con "CANTIDAD DE ACTIVOS / TOTALES" en la última página
  doc.setPage(doc.getNumberOfPages());
  pie(doc, plan, bordesDer);

  return { blob: doc.output('blob'), paginas: doc.getNumberOfPages() };
}
