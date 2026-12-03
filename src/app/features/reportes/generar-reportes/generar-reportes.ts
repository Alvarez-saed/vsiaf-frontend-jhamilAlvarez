import { Component, OnDestroy, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CatalogoService, ReporteDbf } from '../../../core/services/catalogo.service';
import { ReporteService } from '../../../core/services/reporte.service';
import { FiltrosDisponibles, FiltrosReporte, Opcion } from '../models/reporte.model';

type Clave = 'grupo' | 'auxiliar' | 'oficina' | 'responsable';
type Origen = 'general' | 'grupo' | 'oficina' | 'responsable' | null;
type Destino = 'pantalla' | 'excel' | 'impresora';

interface Fila {
  codigo: number | null;
  seleccionado: number | null;
  opciones: Opcion[];
}

interface OpcionActivo {
  codigo: string;
  descripcion: string;
}

/** Reporte del catálogo. El nombre viene de la base de datos; `origen` indica qué endpoint lo atiende. */
interface ReporteDef {
  codigo: string;
  nombre: string;
  origen: Origen;
  /** Claves por las que se ordena el resultado (solo reportes tipo inventario). */
  orden?: string[];
}

/** Qué endpoint de la API atiende cada reporte (esto no está en el DBF). */
const LOGICA: Record<string, { origen: Origen; orden?: string[] }> = {
  rep1: { origen: 'general', orden: ['codActivo'] },
  rep2: { origen: 'general', orden: ['codGrupo'] },
  rep3: { origen: 'general', orden: ['codGrupo', 'codActivo'] },
  rep4: { origen: 'general', orden: ['codOfic'] },
  rep5: { origen: 'general', orden: ['codOfic', 'codResp'] },
  rep6: { origen: 'grupo' },
  rep7: { origen: 'responsable' },
  rep10: { origen: 'general', orden: ['codGrupo'] },
  rep15: { origen: 'grupo' },
};

const SIN_REPORTE: ReporteDef = { codigo: '', nombre: '', origen: null };

const MESES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
];

@Component({
  selector: 'app-generar-reportes',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './generar-reportes.html',
  styleUrl: './generar-reportes.scss',
})
export class GenerarReportes implements OnInit, OnDestroy {
  private readonly service = inject(ReporteService);
  private readonly catalogoApi = inject(CatalogoService);
  private readonly sanitizer = inject(DomSanitizer);

  /** Entidad y unidad se toman de la sesión (la misma fuente que el encabezado del layout). */
  readonly session = inject(AuthService).session;
  readonly ufv = 2.35998;

  cerrar = output<void>();

  /* ---------- estado ---------- */
  cargando = signal(false);
  error = signal('');
  errorDialogo = signal('');

  dialogoAbierto = signal(false);

  /** Lista de reportes: viene de la base de datos (GET /api/reportes/catalogo). */
  catalogo = signal<ReporteDef[]>([]);
  reporteSel = signal<ReporteDef>(SIN_REPORTE);

  /** Ventana "Base de datos": tabla completa de reports.dbf (GET /api/reportes/catalogo/dbf). */
  catalogoAbierto = signal(false);
  filasDbf = signal<ReporteDbf[]>([]);
  columnasDbf = computed(() => {
    const max = Math.max(28, ...this.filasDbf().map((f) => f.columnas.length));
    return Array.from({ length: max }, (_, i) => i);
  });

  /* ---------- visor del PDF ("Vista preliminar") ---------- */
  vistaAbierta = signal(false);
  blobUrl = signal('');
  paginas = signal(1);
  paginaActual = signal(1);
  zoom = signal(100);
  readonly zooms = [50, 75, 100, 125, 150, 200];
  urlVisor = computed<SafeResourceUrl | null>(() => {
    const url = this.blobUrl();
    if (!url) return null;
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `${url}#toolbar=0&navpanes=0&page=${this.paginaActual()}&zoom=${this.zoom()}`,
    );
  });

  /* ---------- ventana flotante: destino ---------- */
  destino: Destino = 'pantalla';
  soloIncorporaciones = false;

  /* ---------- formulario principal ---------- */
  readonly filasGrupo: { clave: Clave; label: string }[] = [
    { clave: 'grupo', label: 'Grupo:' },
    { clave: 'auxiliar', label: 'Auxiliar:' },
  ];
  readonly filasOficina: { clave: Clave; label: string }[] = [
    { clave: 'oficina', label: 'Oficina:' },
    { clave: 'responsable', label: 'Responsable:' },
  ];

  filas: Record<Clave, Fila> = {
    grupo: { codigo: 0, seleccionado: null, opciones: [] },
    auxiliar: { codigo: 0, seleccionado: null, opciones: [] },
    oficina: { codigo: 0, seleccionado: null, opciones: [] },
    responsable: { codigo: 0, seleccionado: null, opciones: [] },
  };

  activos: OpcionActivo[] = [];
  activoSel: string | null = null;

  anioInicial: number | null = new Date().getFullYear();
  anioFinal: number | null = new Date().getFullYear();

  dia = new Date().getDate();
  mes = new Date().getMonth() + 1;
  anio = new Date().getFullYear();

  ngOnInit(): void {
    this.service.filtros().subscribe({
      next: (f: FiltrosDisponibles) => {
        this.filas.grupo.opciones = f.grupos;
        this.filas.oficina.opciones = f.oficinas;
        this.filas.responsable.opciones = f.responsables;
      },
      error: () => this.error.set('No se pudieron cargar los filtros.'),
    });

    this.catalogoApi.lista().subscribe({
      next: (lista) => {
        const defs: ReporteDef[] = lista.map((r) => ({
          codigo: r.codigo,
          nombre: r.nombre,
          origen: LOGICA[r.codigo]?.origen ?? null,
          orden: LOGICA[r.codigo]?.orden,
        }));
        this.catalogo.set(defs);
        if (defs.length) this.reporteSel.set(defs[0]);
      },
      error: () => this.error.set('No se pudo cargar el catálogo de reportes.'),
    });

    // Lista de activos para el combo "Activo"
    this.service.general(this.filtrosVacios()).subscribe({
      next: (datos) => {
        this.activos = (datos as unknown as Record<string, unknown>[]).map((r) => ({
          codigo: String(r['codActivo'] ?? ''),
          descripcion: String(r['descripcion'] ?? ''),
        }));
      },
      error: () => undefined,
    });
  }

  ngOnDestroy(): void {
    this.liberarPdf();
  }

  /* ---------- filas código + combo + Todos ---------- */
  cambioCodigo(clave: Clave, codigo: number | null): void {
    const fila = this.filas[clave];
    fila.codigo = codigo;
    fila.seleccionado = fila.opciones.some((o) => o.codigo === codigo) ? codigo : null;
  }

  cambioCombo(clave: Clave, codigo: number | null): void {
    const fila = this.filas[clave];
    fila.seleccionado = codigo;
    fila.codigo = codigo ?? 0;
  }

  todos(clave: Clave): void {
    this.filas[clave].seleccionado = null;
    this.filas[clave].codigo = 0;
  }

  todosActivo(): void {
    this.activoSel = null;
  }

  todosAnios(): void {
    this.anioInicial = null;
    this.anioFinal = null;
  }

  hoy(): void {
    const h = new Date();
    this.dia = h.getDate();
    this.mes = h.getMonth() + 1;
    this.anio = h.getFullYear();
  }

  mesNombre(): string {
    return MESES[this.mes - 1] ?? '';
  }

  /* ---------- ventana flotante de reportes ---------- */
  abrirDialogo(): void {
    this.error.set('');
    this.errorDialogo.set('');
    this.dialogoAbierto.set(true);
  }

  cancelar(): void {
    this.dialogoAbierto.set(false);
  }

  seleccionar(rep: ReporteDef): void {
    this.reporteSel.set(rep);
    this.errorDialogo.set('');
  }

  /* ---------- ventana "Base de datos" (reports.dbf) ---------- */
  abrirCatalogo(): void {
    this.error.set('');
    this.catalogoAbierto.set(true);
    this.catalogoApi.tablaDbf().subscribe({
      next: (filas) => this.filasDbf.set(filas),
      error: () => this.error.set('No se pudo cargar la base de datos de reportes.'),
    });
  }

  cerrarCatalogo(): void {
    this.catalogoAbierto.set(false);
  }

  /** Botón "Configurar Impresora": abre el diálogo de impresión del navegador. */
  configurarImpresora(): void {
    window.print();
  }

  /** Botón OK: consulta la API y genera el PDF con el diseño del vSIAF. */
  aceptar(): void {
    const rep = this.reporteSel();
    const filtros = this.construirFiltros();

    if (!rep.origen) {
      this.errorDialogo.set(`El reporte ${rep.codigo} aún no está disponible en la API.`);
      return;
    }

    let consulta: Observable<unknown[]>;
    switch (rep.origen) {
      case 'grupo':
        consulta = this.service.porGrupo(filtros);
        break;
      case 'oficina':
        consulta = this.service.porOficina(filtros);
        break;
      case 'responsable':
        consulta = this.service.porResponsable(filtros);
        break;
      default:
        consulta = this.service.general(filtros);
    }

    this.cargando.set(true);
    this.errorDialogo.set('');

    consulta.subscribe({
      next: (datos) => {
        let filas = datos as Record<string, unknown>[];
        // El combo "Activo" se filtra aquí porque la API aún no recibe ese parámetro.
        if (this.activoSel && rep.origen === 'general') {
          filas = filas.filter((f) => f['codActivo'] === this.activoSel);
        }
        void this.mostrarPdf(rep, this.ordenar(filas, rep.orden));
      },
      error: () => {
        this.cargando.set(false);
        this.errorDialogo.set('No se pudo generar el reporte. Revisa que el backend esté activo.');
      },
    });
  }

  /* ---------- PDF ---------- */
  private async mostrarPdf(rep: ReporteDef, filas: Record<string, unknown>[]): Promise<void> {
    try {
      await this.crearPdf(rep, filas);
      this.cargando.set(false);
      this.dialogoAbierto.set(false);

      if (this.destino === 'excel') {
        this.descargarPdf();
        return;
      }
      this.vistaAbierta.set(true);
      if (this.destino === 'impresora') {
        setTimeout(() => this.imprimirPdf(), 800);
      }
    } catch {
      this.cargando.set(false);
      this.errorDialogo.set('No se pudo generar el PDF del reporte.');
    }
  }

  private async crearPdf(rep: ReporteDef, filas: Record<string, unknown>[]): Promise<void> {
    // Se carga bajo demanda para no engordar el paquete inicial de la app
    const { construirPdf } = await import('./reporte-pdf');
    const s = this.session();

    const seleccion = (clave: Clave): string => {
      const fila = this.filas[clave];
      const opcion = fila.opciones.find((o) => o.codigo === fila.seleccionado);
      return opcion ? `${opcion.codigo} - ${opcion.nombre.toUpperCase()}` : 'TODAS';
    };

    const resultado = await construirPdf({
      titulo: rep.nombre,
      tipo: rep.origen === 'general' ? 'inventario' : 'resumen',
      filas,
      corte: { dia: this.dia, mes: this.mes, anio: this.anio },
      entidadCodigo: String(s?.entidad?.codigo ?? ''),
      entidadNombre: String(s?.entidad?.nombre ?? ''),
      unidadCodigo: String(s?.unidad?.codigo ?? ''),
      unidadNombre: String(s?.unidad?.nombre ?? ''),
      oficina: seleccion('oficina'),
      responsable: seleccion('responsable'),
      indiceUfv: this.ufv,
      usuario: String(s?.usuario ?? ''),
    });

    this.liberarPdf();
    this.blobUrl.set(URL.createObjectURL(resultado.blob));
    this.paginas.set(resultado.paginas);
    this.paginaActual.set(1);
    this.zoom.set(100);
  }

  private liberarPdf(): void {
    const url = this.blobUrl();
    if (url) URL.revokeObjectURL(url);
    this.blobUrl.set('');
  }

  /* ---------- visor: botones de "Vista preliminar" ---------- */
  primeraPagina(): void {
    this.paginaActual.set(1);
  }

  paginaAnterior(): void {
    this.paginaActual.update((p) => Math.max(1, p - 1));
  }

  paginaSiguiente(): void {
    this.paginaActual.update((p) => Math.min(this.paginas(), p + 1));
  }

  ultimaPagina(): void {
    this.paginaActual.set(this.paginas());
  }

  cambiarZoom(valor: string | number): void {
    this.zoom.set(Number(valor));
  }

  descargarPdf(): void {
    const url = this.blobUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.reporteSel().codigo}.pdf`;
    a.click();
  }

  /** Imprime el PDF generado usando un marco oculto (no imprime la pantalla de la app). */
  imprimirPdf(): void {
    const url = this.blobUrl();
    if (!url) return;
    const marco = document.createElement('iframe');
    marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    marco.src = url;
    marco.onload = () => {
      marco.contentWindow?.focus();
      marco.contentWindow?.print();
      setTimeout(() => marco.remove(), 60000);
    };
    document.body.appendChild(marco);
  }

  cerrarVista(): void {
    this.vistaAbierta.set(false);
    this.liberarPdf();
  }

  salir(): void {
    this.cerrar.emit();
  }

  /* ---------- filtros ---------- */
  private filtrosVacios(): FiltrosReporte {
    return {
      codGrupo: null,
      codOfic: null,
      codResp: null,
      estado: null,
      desde: null,
      hasta: null,
      corte: null,
      soloIncorporaciones: null,
    };
  }

  private construirFiltros(): FiltrosReporte {
    const pad = (n: number) => String(n).padStart(2, '0');
    const fecha = new Date(this.anio, this.mes - 1, this.dia);
    const valida =
      fecha.getFullYear() === this.anio &&
      fecha.getMonth() === this.mes - 1 &&
      fecha.getDate() === this.dia;

    return {
      codGrupo: this.filas.grupo.seleccionado,
      codOfic: this.filas.oficina.seleccionado,
      codResp: this.filas.responsable.seleccionado,
      estado: null,
      desde: this.anioInicial ? `${this.anioInicial}-01-01` : null,
      hasta: this.anioFinal ? `${this.anioFinal}-12-31` : null,
      corte: valida ? `${this.anio}-${pad(this.mes)}-${pad(this.dia)}` : null,
      soloIncorporaciones: this.soloIncorporaciones ? true : null,
    };
  }

  /* ---------- orden ---------- */
  private ordenar(datos: Record<string, unknown>[], claves?: string[]): Record<string, unknown>[] {
    if (!claves?.length) return datos;
    return [...datos].sort((a, b) => {
      for (const k of claves) {
        const x = a[k];
        const y = b[k];
        if (x === y) continue;
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        const r =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), 'es', { numeric: true });
        if (r !== 0) return r;
      }
      return 0;
    });
  }
}
