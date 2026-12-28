import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom, timer, switchMap, catchError, EMPTY } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { AuthFacade } from '../../../core/auth/application/auth.facade';
import { USER_ROLES } from '../../../core/auth/domain/auth.models';
import { userErrorMessage } from '../../../core/http/models/user-error-message';
import { RestaurantTermsStatus } from '../domain/restaurant-terms.model';
@Component({
  selector: 'app-restaurant-terms-notice', imports: [FormsModule, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (account of accounts(); track account.restaurantId) {
    @if (account.status === 'PENDING') { <aside class="notice" role="status">{{ account.name }} : votre compte est en attente de validation par l’administrateur. La gratuité de 6 mois commencera à l’activation.</aside> }
    @if (account.requiresAcceptance) { <aside class="notice" aria-live="polite">
      <strong>Nouvelles conditions générales · {{ account.name }}</strong>
      <p>La version {{ account.currentVersion }} est disponible. Consultez le texte complet avant de l’accepter.</p>
      <a routerLink="/conditions-generales" [queryParams]="{version: account.currentVersion}" target="_blank" rel="noopener">Lire les conditions générales</a>
      <label [for]="'terms-consent-' + account.restaurantId"><input [id]="'terms-consent-' + account.restaurantId" type="checkbox" [ngModel]="checked()[account.restaurantId] || false" (ngModelChange)="check(account.restaurantId, $event)" /> J’accepte les conditions générales, version {{ account.currentVersion }}.</label>
      <button type="button" [disabled]="!checked()[account.restaurantId] || saving()" (click)="accept(account)">Confirmer mon acceptation</button>
    </aside> }
  }
  @if (message()) { <p role="status">{{ message() }}</p> }`,
  styles: [`.notice { margin: 0 0 1rem; padding: 1rem; border: 1px solid #f0b28c; border-radius: .75rem; background: #fff6ef; color: #292333; } label { display: flex; gap: .6rem; margin: 1rem 0; } a { color: #a83c14; text-decoration: underline; } button { padding: .65rem 1rem; background: #1a1a2e; color: white; border: 0; border-radius: .5rem; cursor: pointer; } button:disabled { opacity: .5; }`],
})
export class RestaurantTermsNoticeComponent {
  private readonly api = inject(BackendApiClient);
  readonly accounts = signal<RestaurantTermsStatus[]>([]);
  readonly checked = signal<Record<string, boolean>>({});
  readonly saving = signal(false);
  readonly message = signal('');
  constructor() {
    const destroyRef = inject(DestroyRef);
    if (inject(AuthFacade).getRole() !== USER_ROLES.restaurant) return;
    timer(0, 60000).pipe(switchMap(() => this.api.get<RestaurantTermsStatus[]>('restaurants/terms/status').pipe(
      catchError(() => { this.message.set('La vérification des conditions est indisponible.'); return EMPTY; }))),
      takeUntilDestroyed(destroyRef)).subscribe(accounts => {
        this.updateAccounts(accounts);
      });
  }
  private updateAccounts(accounts: RestaurantTermsStatus[]): void {
    const previous = this.accounts();
    for (const account of accounts) {
      if (previous.find(p => p.restaurantId === account.restaurantId)?.currentVersion !== account.currentVersion) this.check(account.restaurantId, false);
    }
    this.accounts.set(accounts);
  }
  check(id: string, value: boolean): void { this.checked.update(current => ({ ...current, [id]: value })); }
  async accept(account: RestaurantTermsStatus): Promise<void> {
    if (!this.checked()[account.restaurantId] || this.saving()) return;
    this.saving.set(true); this.message.set('');
    try {
      await firstValueFrom(this.api.post(`restaurants/${encodeURIComponent(account.restaurantId)}/terms/accept`, { version: account.currentVersion, accepted: true }));
      this.updateAccounts(await firstValueFrom(this.api.get<RestaurantTermsStatus[]>('restaurants/terms/status')));
      this.check(account.restaurantId, false);
    } catch (error) { this.message.set(userErrorMessage(error, 'Acceptation impossible. Rechargez la page pour vérifier la version actuelle.')); }
    finally { this.saving.set(false); }
  }
}
