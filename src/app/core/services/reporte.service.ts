import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
// ✅ Ruta corregida con 3 puntos
import { environment } from '../../../environments/environment';

import {
  ActivoRow,
  FiltrosDisponibles,
  FiltrosReporte,
  ResumenGeneral,
  ResumenRow,
} from '../../features/reportes/models/reporte.model';

@Injectable({
  providedIn: 'root',
})
export class ReporteService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/api/reportes`; // ✅ URL completa

  filtros(): Observable<FiltrosDisponibles> {
    return this.http.get<FiltrosDisponibles>(`${this.apiUrl}/filtros`);
  }

  filtrosCatalogoDBF(): Observable<{ reporte: string; contenido: string }[]> {
    return this.http.get<{ reporte: string; contenido: string }[]>(`${this.apiUrl}/catalogo/dbf`);
  }

  filtrosCatalogo(): Observable<{ nombre: string; descripcion: string }[]> {
    return this.http.get<{ nombre: string; descripcion: string }[]>(`${this.apiUrl}/catalogo`);
  }

  resumen(filtros: FiltrosReporte = {}): Observable<ResumenGeneral> {
    return this.http.get<ResumenGeneral>(`${this.apiUrl}/resumen`, {
      params: this.crearParametros(filtros),
    });
  }

  general(filtros: FiltrosReporte = {}): Observable<ActivoRow[]> {
    return this.http.get<ActivoRow[]>(`${this.apiUrl}/general`, {
      params: this.crearParametros(filtros),
    });
  }

  porGrupo(filtros: FiltrosReporte = {}): Observable<ResumenRow[]> {
    return this.http.get<ResumenRow[]>(`${this.apiUrl}/por-grupo`, {
      params: this.crearParametros(filtros),
    });
  }

  porOficina(filtros: FiltrosReporte = {}): Observable<ResumenRow[]> {
    return this.http.get<ResumenRow[]>(`${this.apiUrl}/por-oficina`, {
      params: this.crearParametros(filtros),
    });
  }

  porResponsable(filtros: FiltrosReporte = {}): Observable<ResumenRow[]> {
    return this.http.get<ResumenRow[]>(`${this.apiUrl}/por-responsable`, {
      params: this.crearParametros(filtros),
    });
  }

  descargarCsv(filtros: FiltrosReporte = {}): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/general/csv`, {
      params: this.crearParametros(filtros),
      responseType: 'blob',
    });
  }

  private crearParametros(filtros: FiltrosReporte): HttpParams {
    let params = new HttpParams();
    Object.entries(filtros).forEach(([clave, valor]) => {
      if (valor !== null && valor !== undefined && valor !== '') {
        params = params.set(clave, String(valor));
      }
    });
    return params;
  }
}
