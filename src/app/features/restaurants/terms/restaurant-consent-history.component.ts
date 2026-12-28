import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { RestaurantTermsAcceptance } from '../domain/restaurant-terms.model';

@Component({
  selector: 'app-restaurant-consent-history',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section><h3>Acceptations des conditions</h3>
    @for (record of records(); track record.version) {
      <p><a routerLink="/conditions-generales" [queryParams]="{version: record.version}" target="_blank" rel="noopener">Version {{ record.version }}</a>
        · {{ record.acceptedAt | date:'dd/MM/yyyy HH:mm:ss':'UTC' }}<br />Restaurant : {{ record.restaurantId }} · Compte : {{ record.acceptedBy }}</p>
    } @empty { <p role="status">{{ message() }}</p> }
  </section>`,
})
export class RestaurantConsentHistoryComponent {
  private readonly api = inject(BackendApiClient);
  readonly restaurantId = input.required<string>();
  readonly records = signal<RestaurantTermsAcceptance[]>([]);
  readonly message = signal('Chargement…');
  constructor() {
    effect(onCleanup => {
      this.records.set([]);
      this.message.set('Chargement…');
      const subscription = this.api.get<RestaurantTermsAcceptance[]>(`restaurants/${encodeURIComponent(this.restaurantId())}/terms/acceptances`).subscribe({
        next: records => { this.records.set(records); this.message.set('Aucune acceptation enregistrée.'); },
        error: () => this.message.set('Historique des acceptations indisponible.'),
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }
}
