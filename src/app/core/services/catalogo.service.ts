import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ReporteCatalogo {
  codigo: string;
  nombre: string;
}

export interface ReporteDbf {
  id: number;
  reportName: string;
  contents: string;
  modType: string;
  notes: string | null;
  columnas: string[];
}

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/api/reportes/catalogo`;

  lista(): Observable<ReporteCatalogo[]> {
    return this.http.get<ReporteCatalogo[]>(this.url);
  }

  tablaDbf(): Observable<ReporteDbf[]> {
    return this.http.get<ReporteDbf[]>(`${this.url}/dbf`);
  }
}
