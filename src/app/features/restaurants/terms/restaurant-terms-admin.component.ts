import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { userErrorMessage } from '../../../core/http/models/user-error-message';
import { RestaurantTermsVersion } from '../domain/restaurant-terms.model';
@Component({
  selector: 'app-restaurant-terms-admin', imports: [FormsModule, RouterLink, DatePipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section><a routerLink="/restaurants">← Restaurants</a><h2>Conditions générales partenaires</h2>
    @if (current(); as value) { <p>Version actuelle : <a routerLink="/conditions-generales" [queryParams]="{version: value.version}" target="_blank" rel="noopener">{{ value.version }}</a> · {{ value.publishedAt | date:'dd/MM/yyyy HH:mm':'UTC' }}</p> }
    @else { <p>Aucune version publiée. Ajoutez le texte complet pour ouvrir l’inscription.</p> }
    <p>Chaque publication conserve les versions précédentes et avertit les restaurants dans leur espace. Une nouvelle acceptation leur sera demandée.</p>
    <form (ngSubmit)="publish()">
      <label for="terms-version">Nouvelle version *</label><input id="terms-version" name="version" [(ngModel)]="version" maxlength="64" required placeholder="Ex : 2026-12-v1" />
      <label for="terms-content">Texte complet *</label><textarea id="terms-content" name="content" [(ngModel)]="content" rows="18" maxlength="200000" required placeholder="Collez ici le texte des conditions générales validé." [disabled]="publishing()"></textarea>
      <button type="submit" [disabled]="publishing() || !version.trim() || !content.trim()">{{ publishing() ? 'Publication…' : 'Publier et notifier les restaurants' }}</button>
    </form>
    @if (message()) { <p role="status">{{ message() }}</p> }
  </section>`,
  styles: [`section { max-width: 60rem; background: white; border-radius: 1rem; padding: 1.5rem; } form { display: grid; gap: .75rem; } input, textarea { width: 100%; box-sizing: border-box; padding: .75rem; font: inherit; border: 1px solid #d8d8df; border-radius: .5rem; } button { justify-self: start; padding: .75rem 1.25rem; border: 0; border-radius: .5rem; background: #1a1a2e; color: white; cursor: pointer; } button:disabled { opacity: .6; }`],
})
export class RestaurantTermsAdminComponent {
  private readonly api = inject(BackendApiClient);
  readonly current = signal<RestaurantTermsVersion | null>(null);
  readonly publishing = signal(false);
  readonly message = signal('');
  version = ''; content = '';
  constructor() { this.api.get<RestaurantTermsVersion | null>('restaurants/terms/current').subscribe({ next: value => this.current.set(value), error: () => this.message.set('Chargement de la version actuelle impossible.') }); }
  async publish(): Promise<void> {
    if (this.publishing() || !/^[A-Za-z0-9._-]{1,64}$/.test(this.version.trim()) || !this.content.trim()) {
      this.message.set('Renseignez une version valide et le texte complet.'); return;
    }
    this.publishing.set(true); this.message.set('');
    try {
      const result = await firstValueFrom(this.api.post<RestaurantTermsVersion>('restaurants/terms/versions', { version: this.version.trim(), content: this.content.trim() }));
      this.current.set(result); this.version = ''; this.content = '';
      this.message.set('Conditions publiées. Les restaurants ont une notification dans leur espace et doivent accepter cette version.');
    } catch (error) { this.message.set(userErrorMessage(error, 'Publication impossible.')); }
    finally { this.publishing.set(false); }
  }
}
