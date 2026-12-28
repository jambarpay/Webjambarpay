import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { RestaurantTermsVersion } from '../domain/restaurant-terms.model';
@Component({
  selector: 'app-restaurant-terms-page', imports: [RouterLink, DatePipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main><a routerLink="/">JambaarPay</a><h1>Conditions générales partenaires</h1>
    @if (terms(); as value) { <p>Version {{ value.version }} · Publiée le {{ value.publishedAt | date:'dd/MM/yyyy HH:mm':'UTC' }}</p><article>{{ value.content }}</article> }
    @else { <p role="status">{{ message() }}</p> }
  </main>`,
  styles: [`main { max-width: 52rem; margin: 2rem auto; padding: 1.5rem; } article { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.75; }`],
})
export class RestaurantTermsPageComponent {
  readonly terms = signal<RestaurantTermsVersion | null>(null);
  readonly message = signal('Chargement…');
  constructor() {
    const version = inject(ActivatedRoute).snapshot.queryParamMap.get('version');
    inject(BackendApiClient).get<RestaurantTermsVersion | null>(version
      ? `restaurants/terms/versions/${encodeURIComponent(version)}` : 'restaurants/terms/current').subscribe({
        next: value => { this.terms.set(value); this.message.set('Les conditions générales ne sont pas encore publiées.'); },
        error: () => this.message.set('Impossible de charger les conditions générales. Réessayez plus tard.'),
      });
  }
}
