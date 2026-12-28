import { ChangeDetectionStrategy, Component, signal, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RouterModule } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { firstValueFrom } from 'rxjs';
import { userErrorMessage } from '../../../core/http/models/user-error-message';
import { FeedbackMessage, FeedbackMessageComponent } from '../../../design-system/components/feedback-message/feedback-message.component';
import { RESTAURANTS_REPOSITORY, RestaurantsRepository } from '../application/restaurants.repository';
import { Restaurant, PartnerType, isPartnerType } from '../domain/restaurant.model';
import { PartnerTypePickerComponent } from '../partner-type-picker/partner-type-picker.component';
import {
  hasMinLength,
  hasValue,
  isValidEmail,
  isValidSenegalPhone,
} from '../../../core/utils/form-validation';

@Component({
    selector: 'app-restaurant-add',
    imports: [FormsModule, RouterModule, InputTextModule, FeedbackMessageComponent, PartnerTypePickerComponent],
    templateUrl: './restaurant-add.component.html',
    styleUrls: ['./restaurant-add.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class RestaurantAddComponent {
  private readonly router = inject(Router);
  private readonly restaurantsRepository = inject<RestaurantsRepository>(RESTAURANTS_REPOSITORY);
  readonly backendMode = true;

  submitted = signal(false);
  submitting = signal(false);
  feedback = signal<FeedbackMessage | null>(null);

  form = {
    partnerType: 'RESTAURANT' as PartnerType,
    name: '',
    ownerName: '',
    ownerEmail: '',
    phoneNumber: '+221 ',
    city: 'Dakar',
    location: '',
    district: '', ninea: '', payoutOperator: 'WAVE' as 'WAVE' | 'ORANGE_MONEY', payoutPhoneNumber: '', salesRepCode: '',
  };

  onCancel(): void {
    this.router.navigate(['/restaurants']);
  }

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.feedback.set(null);

    if (!this.isFormValid() || this.submitting()) {
      return;
    }

    this.submitting.set(true);
    try {
      const createdRestaurant = await firstValueFrom(this.restaurantsRepository.upsert(this.buildRestaurant()));
      if (createdRestaurant.ownerTemporaryPassword) {
        this.feedback.set({
          type: 'success',
          message: `Restaurant créé. Mot de passe temporaire du propriétaire : ${createdRestaurant.ownerTemporaryPassword}. Notez-le maintenant.`,
        });
        return;
      }
      await this.router.navigate(['/restaurants']);
    } catch (error) {
      this.feedback.set({
        type: 'error',
        message: userErrorMessage(error, 'Le restaurant n’a pas pu être enregistré. Veuillez réessayer.'),
      });
    } finally {
      this.submitting.set(false);
    }
  }

  isFormValid(): boolean {
    return isPartnerType(this.form.partnerType) && !this.nameError
      && !this.ownerNameError
      && !this.ownerEmailError
      && !this.phoneNumberError
      && !this.cityError
      && !this.locationError && !!this.form.district.trim()
      && isValidSenegalPhone(this.form.payoutPhoneNumber)
      && (!this.form.ninea.trim() || /^[A-Za-z0-9-]{6,20}$/.test(this.form.ninea.trim()))
      && (!this.form.salesRepCode.trim() || /^[A-Za-z0-9_-]{1,40}$/.test(this.form.salesRepCode.trim()));
  }

  get nameError(): string {
    if (!hasValue(this.form.name)) return 'Le nom du restaurant est requis.';
    if (!hasMinLength(this.form.name, 2)) return 'Le nom du restaurant doit contenir au moins 2 caracteres.';
    return '';
  }

  get ownerNameError(): string {
    if (!hasValue(this.form.ownerName)) return 'Le nom du propriétaire est requis.';
    if (!hasMinLength(this.form.ownerName, 3)) return 'Le nom du propriétaire doit contenir au moins 3 caractères.';
    return '';
  }

  get ownerEmailError(): string {
    if (!hasValue(this.form.ownerEmail)) return 'L’adresse email est requise.';
    if (!isValidEmail(this.form.ownerEmail)) return 'Veuillez saisir une adresse email valide.';
    return '';
  }

  get phoneNumberError(): string {
    if (!hasValue(this.form.phoneNumber)) return 'Le téléphone du restaurant est requis.';
    if (!isValidSenegalPhone(this.form.phoneNumber)) return 'Saisissez un numéro sénégalais valide sur 9 chiffres.';
    return '';
  }

  get cityError(): string {
    if (!hasValue(this.form.city)) return 'La ville est requise.';
    return '';
  }

  get locationError(): string {
    if (!hasValue(this.form.location)) return 'La localisation est requise.';
    if (!hasMinLength(this.form.location, 5)) return 'La localisation doit être plus précise.';
    return '';
  }

  private buildRestaurant(): Restaurant {
    const location = this.form.location.trim();
    const city = this.form.city.trim();
    const [ownerFirstName, ...ownerLastName] = this.form.ownerName.trim().split(/\s+/);

    return {
      id: `restaurant-${Date.now()}`,
      name: this.form.name.trim(),
      partnerType: this.form.partnerType,
      address: [location, city, 'Sénégal'].filter(Boolean).join(', '),
      phone: this.form.phoneNumber.trim(),
      totalTransactions: 0,
      totalVolume: 0,
      registrationDate: new Date().toISOString().slice(0, 10),
      status: this.backendMode ? 'En attente' : 'Actif',
      registrationNumber: this.form.ninea.trim() || undefined,
      managerName: this.form.ownerName.trim(),
      payoutOperator: this.form.payoutOperator,
      payoutPhoneNumber: this.form.payoutPhoneNumber,
      salesRepCode: this.form.salesRepCode.trim() || undefined,
      country: 'Sénégal',
      city,
      district: this.form.district.trim(),
      street: location,
      paymentEligibilityStatus: this.backendMode ? 'NOT_ELIGIBLE' : undefined,
      ownerFirstName,
      ownerLastName: ownerLastName.join(' ') || ownerFirstName,
      ownerPhoneNumber: this.form.phoneNumber.trim(),
      ownerEmail: this.form.ownerEmail.trim(),
      source: this.backendMode ? 'new' : 'local',
    };
  }
}
