import { Component, computed, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';

export interface Activo {
  codigo: string;
  codigoAdi: string;
  dia: number;
  mes: number;
  anio: number;
  indiceUfv: number;
  descripcion: string;
  grupo: string;
  auxiliar: string;
  oficina: string;
  responsable: string;
  cargo: string;
  estadoActivo: string;
  idBien: string;
  orgFinanciador: string;
  nroConvenio: string;
  observaciones: string;
  costoInicial: number;
  depAcuInicial: number;
  factorActual: number;
  depreciar: boolean;
  actualizar: boolean;
  vidaAnios: number;
  vidaDias: number;
  depGestion: number;
  depAcumulada: number;
  estadoRegistro: string; // ELABORADO | APROBADO
}

type Modo = 'ver' | 'nuevo' | 'modificar';
type Dialogo = 'duplicar' | 'buscar' | 'eliminar' | null;

@Component({
  selector: 'app-activo-fijo-dialog',
  standalone: true,
  imports: [FormsModule, DecimalPipe],
  templateUrl: './activo-fijo-dialog.html',
  styleUrl: './activo-fijo-dialog.scss',
})
export class ActivoFijoDialog {
  /** Se emite al pulsar "Salir" para que el padre cierre la ventana flotante. */
  cerrar = output<void>();

  // ---- Catálogos (reemplazar por los datos de tus servicios) ----
  readonly UFV = 2.35998;
  readonly meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  readonly grupos = ['EDIFICACIONES', 'OTRAS PLANTACIONES', 'MUEBLES Y ENSERES DE OFICINA', 'EQUIPOS DE COMPUTACION'];
  readonly auxiliares = ['MUEBLES Y ENSERES', 'JHAMIL', 'EQUIPOS DE COMPUTACION'];
  readonly oficinas = ['virtual', 'DIRECCION DE CARRERA', 'SECRETARIA', 'LABORATORIO DE COMPUTACION'];
  readonly responsables = [
    { nombre: 'JHAMIL ALVAREZ', cargo: 'GERENTE' },
    { nombre: 'JUAN PEREZ', cargo: 'DIRECTOR DE CARRERA' },
    { nombre: 'MARIA ROJAS', cargo: 'SECRETARIA' },
    { nombre: 'CARLOS MAMANI', cargo: 'ENCARGADO DE LABORATORIO' },
  ];
  readonly estadosActivo = ['Bueno', 'Regular', 'Malo'];
  readonly estadosRegistro = ['ELABORADO', 'APROBADO'];
  readonly organismos = ['115', '116', '117'];

  // ---- Estado de la pantalla ----
  modo = signal<Modo>('ver');
  editando = computed(() => this.modo() !== 'ver');
  dialogo = signal<Dialogo>(null);
  aviso = signal('');
  pos = signal({ x: 0, y: 0 });

  registros = signal<Activo[]>([
    this.crear({
      codigo: '1', codigoAdi: '12', descripcion: 'ninguna', grupo: 'EDIFICACIONES', auxiliar: 'MUEBLES Y ENSERES',
      oficina: 'virtual', responsable: 'JHAMIL ALVAREZ', cargo: 'GERENTE', estadoActivo: 'Bueno', idBien: '1',
      orgFinanciador: '115', nroConvenio: '125', observaciones: 'ninguna', costoInicial: 2.5, factorActual: 1,
      depreciar: true, actualizar: true, vidaAnios: 40, vidaDias: 1,
    }),
  ]);
  indice = signal(0);
  form: Activo = { ...this.registros()[0] };

  // Fecha de cálculo ("CALCULADOS A")
  calcDia = new Date().getDate();
  calcMes = new Date().getMonth() + 1;
  calcAnio = new Date().getFullYear();

  // Diálogo duplicar
  nuevoCodigo = '';

  // Diálogo buscar
  filtros = this.filtrosVacios();
  resultados = signal<Activo[]>([]);
  seleccion = signal<string | null>(null);

  private temporizador?: ReturnType<typeof setTimeout>;

  // ---- Cálculos ----
  get valorActual() { return this.form.costoInicial * this.form.factorActual; }
  get porcentaje() { return this.form.vidaAnios > 0 ? 100 / this.form.vidaAnios : 0; }
  get valorNeto() { return this.valorActual - this.form.depAcumulada; }
  get nombreMes() { return this.meses[this.calcMes - 1] ?? ''; }
  get filasVacias() { return Array(Math.max(0, 8 - this.resultados().length)); }
  get hayRegistros() { return this.registros().length > 0; }

  // ---- Barra de botones ----
  nuevo() {
    this.form = this.crear({});
    this.modo.set('nuevo');
  }

  modificar() {
    if (!this.hayRegistros) return;
    this.modo.set('modificar');
  }

  cancelar() {
    this.modo.set('ver');
    this.hayRegistros ? this.cargar(this.indice()) : (this.form = this.crear({}));
  }

  guardar() {
    const f = this.form;
    if (!f.descripcion.trim() || !f.grupo || !f.oficina || !f.responsable || !(f.costoInicial > 0)) {
      this.mostrarAviso('Complete descripción, grupo, oficina, responsable y costo inicial');
      return;
    }
    const lista = [...this.registros()];
    if (this.modo() === 'nuevo') {
      if (!f.codigo.trim()) f.codigo = this.siguienteCodigo();
      if (lista.some(r => r.codigo === f.codigo)) {
        this.mostrarAviso('Ya existe un activo con ese código');
        return;
      }
      f.factorActual = 1;
      f.estadoRegistro = 'ELABORADO';
      lista.push({ ...f });
      this.registros.set(lista);
      this.indice.set(lista.length - 1);
    } else {
      lista[this.indice()] = { ...f };
      this.registros.set(lista);
    }
    this.modo.set('ver');
    this.mostrarAviso('Activo guardado');
  }

  transferir() {
    if (!this.hayRegistros) return;
    this.mostrarAviso(
      this.form.estadoRegistro === 'ELABORADO'
        ? 'No se pueden transferir activos en estado elaborado'
        : 'La transferencia aún no está implementada',
    );
  }

  salir() { this.cerrar.emit(); }

  // ---- Duplicar ----
  abrirDuplicar() {
    if (!this.hayRegistros) return;
    this.nuevoCodigo = this.siguienteCodigo();
    this.dialogo.set('duplicar');
  }

  confirmarDuplicar() {
    const codigo = this.nuevoCodigo.trim();
    if (!codigo) { this.mostrarAviso('Ingrese el nuevo código'); return; }
    if (this.registros().some(r => r.codigo === codigo)) { this.mostrarAviso('Ya existe un activo con ese código'); return; }
    const copia: Activo = { ...this.registros()[this.indice()], codigo, estadoRegistro: 'ELABORADO' };
    const lista = [...this.registros(), copia];
    this.registros.set(lista);
    this.indice.set(lista.length - 1);
    this.cargar(lista.length - 1);
    this.dialogo.set(null);
    this.mostrarAviso('Activo duplicado');
  }

  // ---- Eliminar ----
  abrirEliminar() {
    if (this.hayRegistros) this.dialogo.set('eliminar');
  }

  confirmarEliminar() {
    const lista = this.registros().filter((_, i) => i !== this.indice());
    this.registros.set(lista);
    this.indice.set(Math.max(0, Math.min(this.indice(), lista.length - 1)));
    this.hayRegistros ? this.cargar(this.indice()) : (this.form = this.crear({}));
    this.dialogo.set(null);
  }

  // ---- Buscar ----
  abrirBuscar() {
    this.limpiar();
    this.dialogo.set('buscar');
  }

  limpiar() {
    this.filtros = this.filtrosVacios();
    this.buscar();
  }

  buscar() {
    const f = this.filtros;
    this.resultados.set(
      this.registros().filter(r =>
        (!f.grupo || r.grupo === f.grupo) &&
        (!f.auxiliar || r.auxiliar === f.auxiliar) &&
        (!f.oficina || r.oficina === f.oficina) &&
        (!f.responsable || r.responsable === f.responsable) &&
        (!f.codigo || r.codigo === f.codigo) &&
        (f.costo == null || r.costoInicial === +f.costo) &&
        (!f.estado || r.estadoRegistro === f.estado),
      ),
    );
    this.seleccion.set(null);
  }

  aceptarBusqueda() {
    const i = this.registros().findIndex(r => r.codigo === this.seleccion());
    if (i >= 0) { this.indice.set(i); this.cargar(i); }
    this.dialogo.set(null);
  }

  // ---- Navegación ----
  ir(i: number) { this.indice.set(i); this.cargar(i); }
  primero() { this.ir(0); }
  anterior() { this.ir(this.indice() - 1); }
  siguiente() { this.ir(this.indice() + 1); }
  ultimo() { this.ir(this.registros().length - 1); }

  // ---- Formulario ----
  alCambiarResponsable(nombre: string) {
    this.form.responsable = nombre;
    this.form.cargo = this.responsables.find(r => r.nombre === nombre)?.cargo ?? '';
  }

  hoy() {
    const d = new Date();
    this.calcDia = d.getDate();
    this.calcMes = d.getMonth() + 1;
    this.calcAnio = d.getFullYear();
  }

  // ---- Ventana arrastrable ----
  iniciarArrastre(e: PointerEvent) {
    const sx = e.clientX - this.pos().x;
    const sy = e.clientY - this.pos().y;
    const mover = (m: PointerEvent) => this.pos.set({ x: m.clientX - sx, y: m.clientY - sy });
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }

  // ---- Utilidades ----
  private cargar(i: number) { this.form = { ...this.registros()[i] }; }

  private siguienteCodigo() {
    return String(Math.max(0, ...this.registros().map(r => Number(r.codigo) || 0)) + 1);
  }

  mostrarAviso(mensaje: string) {
    this.aviso.set(mensaje);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.aviso.set(''), 3500);
  }

  private filtrosVacios() {
    return { grupo: '', auxiliar: '', oficina: '', responsable: '', codigo: '', costo: null as number | null, estado: '' };
  }

  private crear(p: Partial<Activo>): Activo {
    const h = new Date();
    return {
      codigo: '', codigoAdi: '', dia: h.getDate(), mes: h.getMonth() + 1, anio: h.getFullYear(), indiceUfv: 2.35998,
      descripcion: '', grupo: '', auxiliar: '', oficina: '', responsable: '', cargo: '', estadoActivo: '',
      idBien: '', orgFinanciador: '', nroConvenio: '', observaciones: '', costoInicial: 0, depAcuInicial: 0,
      factorActual: 0, depreciar: false, actualizar: false, vidaAnios: 0, vidaDias: 0, depGestion: 0,
      depAcumulada: 0, estadoRegistro: 'ELABORADO', ...p,
    };
  }
}
