// orders.routes.ts
import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';

export const ORDERS_ROUTES: Routes = [
  { path: 'admin', canLoad: [authGuard], loadChildren: () => import('./admin/admin.routes') },
];

// orders.service.ts
import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';

@Injectable({ providedIn: 'root' })
export class OrdersService {
  private http = inject(HttpClient);
  private router = inject(Router);
  readonly lastError = signal('');

  constructor() {
    effect(() => this.lastError.set(''), { allowSignalWrites: true });
  }

  upload(file: File) {
    const from = this.router.getCurrentNavigation()?.previousNavigation;
    return this.http.post('/api/orders/import', file, { reportProgress: true, observe: 'events' });
  }

  explain(error: HttpErrorResponse) {
    return `${error.status} ${error.statusText}`;
  }
}

// orders.service.spec.ts
import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';

describe('OrdersService', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [HttpClientTestingModule] }));
  it('clears the error', () => {
    TestBed.flushEffects();
  });
});

// order-form.component.html
// <form [formGroup]="form">
//   <input formControlName="reference" [(ngModel)]="reference">
//   <div [ngSwitch]="form.value.status">
//     <span *ngSwitchCase="'open'">Open</span>
//     <span *ngSwitchDefault>Closed</span>
//   </div>
// </form>
