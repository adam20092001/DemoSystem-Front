import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient, QueryParams } from '../../core/http/api-client.service';

/** Fila genérica de las respuestas de Contabilidad integrada (R7); los campos son los del contrato de la API. */
// Respuestas JSON de la API (el contrato está documentado en docs/r7-accounting-integrated-api.md).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

/** Cliente delgado de los endpoints de R7 (tesorería, cuentas por cobrar/pagar, valorización, importaciones, activos fijos, moneda y conciliaciones). */
@Injectable({ providedIn: 'root' })
export class R7Service {
  private readonly api = inject(ApiClient);
  get<T = Row[]>(path: string, query?: QueryParams): Observable<T> { return this.api.get<T>(path, query); }
  post<T = Row>(path: string, body: unknown = {}, headers?: Record<string, string>): Observable<T> { return this.api.post<T, unknown>(path, body, headers); }
  put<T = Row>(path: string, body: unknown): Observable<T> { return this.api.put<T, unknown>(path, body); }
  patch<T = Row>(path: string, body: unknown): Observable<T> { return this.api.patch<T, unknown>(path, body); }
  download(path: string, query?: QueryParams): Observable<Blob> { return this.api.download(path, query); }
  delete<T = Row>(path: string): Observable<T> { return this.api.delete<T>(path); }
  upload<T = Row>(path: string, file: File, extra: Record<string, string> = {}): Observable<T> {
    const form = new FormData();
    form.append('file', file);
    for (const [k, v] of Object.entries(extra)) if (v !== '') form.append(k, v);
    return this.api.post<T, FormData>(path, form);
  }
}
