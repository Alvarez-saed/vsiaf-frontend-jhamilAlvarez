/** Se reutiliza el modelo real de activos fijos (el que devuelve /api/reportes/general). */
export type { ActivoRow } from '../../activos-fijos/models/activo-fijo.model';

export interface Opcion {
  codigo: number;
  nombre: string;
}

export interface FiltrosDisponibles {
  grupos: Opcion[];
  oficinas: Opcion[];
  responsables: Opcion[];
  estados: string[];
}

export interface FiltrosReporte {
  codOfic?: number | null;
  codGrupo?: number | null;
  codResp?: number | null;
  estado?: string | null;
  desde?: string | null;
  hasta?: string | null;
  corte?: string | null;
  /** Casilla "Solo Incorporaciones especiales". Se envía solo cuando está marcada. */
  soloIncorporaciones?: boolean | null;
}

export interface ResumenGeneral {
  entidad: string;
  unidad: string;
  fechaCorte: string;
  cantidad: number;
  costoTotal: number;
  depreciacionAcumulada: number;
  valorNeto: number;
}

export interface ResumenRow {
  codigo: number;
  nombre: string;
  cantidad: number;
  costoTotal: number;
  depreciacionAcumulada: number;
  valorNeto: number;
}
