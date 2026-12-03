import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { AboutDialog } from './about-dialog/about-dialog';
import { ActivoFijoDialog } from '../features/activos-fijos/activo-fijo-dialog/activo-fijo-dialog';
import { GenerarReportes } from '../features/reportes/generar-reportes/generar-reportes';

interface MenuItem {
  label: string;
  /** Índice de la letra subrayada (atajo). */
  mnemonic: number;
  action?: 'logout' | 'activos' | 'reportes';
  route?: string;
}

@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, AboutDialog, ActivoFijoDialog, GenerarReportes],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class Layout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly session = this.auth.session;
  protected readonly sidebarOpen = signal(false);
  protected readonly aboutOpen = signal(false);
  protected readonly activosOpen = signal(false);
  protected readonly active = signal<string | null>(null);
  protected readonly reportesOpen = signal(false);
  private static readonly THEMES = [
    '1.PNG',
    '2.PNG',
    '3.PNG',
    '4.PNG',
    '5.PNG',
    '6.png',
    '7.PNG',
    '8.PNG',
    '9.PNG',
  ];

  protected readonly headerBackground = `url('assets/images/barravsiaf.jpg')`;

  protected readonly background = `url('assets/images/themes/${
    Layout.THEMES[Math.floor(Math.random() * Layout.THEMES.length)]
  }')`;

  protected readonly menu: MenuItem[] = [
    { label: 'Activos Fijos', mnemonic: 0, action: 'activos' },
    { label: 'Grupos y Auxiliares', mnemonic: 0 },
    { label: 'Oficinas y Responsables', mnemonic: 0 },
    { label: 'Generar Reportes', mnemonic: 8, action: 'reportes' },
    { label: 'Administradores', mnemonic: 1 },
    { label: 'Iniciar sesión', mnemonic: 0, action: 'logout' },
    { label: 'Respaldos BD', mnemonic: 10 },
    { label: 'Administrar Unidad', mnemonic: 1 },
    { label: 'Localizacion BD', mnemonic: 0 },
  ];

  protected toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  protected select(item: MenuItem): void {
    if (item.action === 'logout') {
      this.logout();
      return;
    }
    this.sidebarOpen.set(false);

    // al abrir una ventana se cierra la otra
    this.activosOpen.set(false);
    this.reportesOpen.set(false);

    if (item.action === 'activos') {
      this.activosOpen.set(true);
      return;
    }
    if (item.action === 'reportes') {
      this.reportesOpen.set(true);
      return;
    }
    this.active.set(item.label);
    if (item.route) {
      this.router.navigateByUrl(item.route);
    }
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
