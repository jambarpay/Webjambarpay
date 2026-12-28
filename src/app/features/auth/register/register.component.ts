import { ApiHttpError } from '../../../core/http/models/api-http.error';
import { RestaurantTermsVersion } from '../../restaurants/domain/restaurant-terms.model';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { userErrorMessage } from '../../../core/http/models/user-error-message';
import { InputTextModule } from 'primeng/inputtext';
import { PartnerTypePickerComponent } from '../../restaurants/partner-type-picker/partner-type-picker.component';
import { PARTNER_TYPES, PartnerType, isPartnerType } from '../../restaurants/domain/restaurant.model';
import {
  hasMinLength,
  hasValue,
  isPositiveInteger,
  isStrongPassword,
  isValidEmail,
  isValidNinea,
  isValidSenegalPhone,
} from '../../../core/utils/form-validation';

interface RegisterForm {
  partnerType: PartnerType;
  companyName: string;
  email: string;
  phone: string;
  hrManager: string;
  sector: string;
  employeeCount: string;
  ninea: string;
  location: string;
  city: string;
  password: string;
  confirmPassword: string;
  district: string;
  payoutOperator: 'WAVE' | 'ORANGE_MONEY';
  payoutPhoneNumber: string;
  salesRepCode: string;
  termsAccepted: boolean;
  phoneOtp: string;
}

@Component({
    selector: 'app-register',
    host: {
        class: 'register-page',
    },
    imports: [FormsModule, RouterLink, InputTextModule, PartnerTypePickerComponent],
    templateUrl: './register.component.html',
    styleUrls: ['./register.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class RegisterComponent {
  private readonly api = inject(BackendApiClient);
  private readonly route = inject(ActivatedRoute);
  accountType = signal<'enterprise' | 'restaurant'>('enterprise');
  showPassword = signal(false);
  showConfirmPassword = signal(false);
  submitted = signal(false);
  successMessage = signal('');
  errorMessage = signal('');
  readonly registrationStep = signal<1 | 2>(1);
  readonly submitting = signal(false);
  readonly terms = signal<RestaurantTermsVersion | null>(null);
  readonly termsLoading = signal(false);
  readonly termsError = signal('');
  readonly sendingCode = signal(false);
  readonly codeSentTo = signal('');
  readonly codeMessage = signal('');

  form: RegisterForm = {
    partnerType: 'RESTAURANT',
    companyName: '',
    email: '',
    phone: '',
    hrManager: '',
    sector: '',
    employeeCount: '',
    ninea: '',
    location: '',
    city: '',
    password: '',
    confirmPassword: '',
    district: '', payoutOperator: 'WAVE', payoutPhoneNumber: '', salesRepCode: '',
    termsAccepted: false, phoneOtp: '',
  };

  readonly passwordMinLength = 8;

  constructor() {
    if (this.route.snapshot.queryParamMap.get('type') === 'restaurant') {
      this.accountType.set('restaurant');
      this.loadTerms();
    }
  }

  private isFormValid(): boolean {
    return (this.accountType() !== 'restaurant' || isPartnerType(this.form.partnerType))
      && !this.companyNameError
      && !this.emailError
      && !this.phoneError
      && !this.hrManagerError
      && (this.accountType() === 'restaurant' || (!this.sectorError && !this.employeeCountError && !this.nineaError))
      && !this.locationError
      && !this.cityError
      && !this.passwordError
      && !this.confirmPasswordError
      && (this.accountType() !== 'restaurant' || (!this.districtError && !this.payoutPhoneError
        && !this.nineaError && !this.salesRepCodeError && !this.termsAcceptanceError && !this.phoneOtpError));
  }

  togglePassword(): void {
    this.showPassword.update(value => !value);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update(value => !value);
  }

  get selectedPartnerType() {
    return PARTNER_TYPES.find(type => type.value === this.form.partnerType);
  }

  continueToDetails(): void {
    if (this.submitting() || this.successMessage()) return;
    if (!isPartnerType(this.form.partnerType)) {
      this.errorMessage.set('Choisissez une catégorie de partenaire valide.');
      return;
    }
    this.errorMessage.set('');
    this.submitted.set(false);
    this.registrationStep.set(2);
  }

  backToCategory(): void {
    if (this.submitting() || this.successMessage()) return;
    this.registrationStep.set(1);
    this.submitted.set(false);
    this.errorMessage.set('');
  }

  async onSubmit(): Promise<void> {
    if (this.submitting() || this.successMessage()) return;
    if (this.accountType() === 'restaurant' && this.registrationStep() === 1) {
      this.continueToDetails();
      return;
    }
    this.submitted.set(true);
    this.successMessage.set('');
    this.errorMessage.set('');
    this.form.location = this.form.location.trim();
    this.form.city = this.form.city.trim();

    if (!this.isFormValid()) {
      return;
    }

    this.submitting.set(true);
    try {
      const role = this.accountType() === 'enterprise' ? 'ENTREPRISE' : 'RESTAURANT';
      await firstValueFrom(this.api.post<{ data: { id: string } }, unknown>('auth/register/organization', {
        phoneNumber: this.form.phone.replace(/\D/g, '').replace(/^221/, ''),
        firstName: this.form.hrManager.trim().split(/\s+/)[0],
        lastName: this.form.hrManager.trim().split(/\s+/).slice(1).join(' ') || this.form.hrManager.trim().split(/\s+/)[0],
        email: this.form.email.trim(),
        password: this.form.password,
        role,
        organizationName: this.form.companyName.trim(),
        ...(this.accountType() === 'restaurant' ? {
          partnerType: this.form.partnerType,
          district: this.form.district.trim(),
          payoutOperator: this.form.payoutOperator,
          payoutPhoneNumber: this.normalizePhone(this.form.payoutPhoneNumber),
          salesRepCode: this.form.salesRepCode.trim() || undefined,
          termsAccepted: this.form.termsAccepted,
          termsVersion: this.terms()?.version,
          phoneOtp: this.form.phoneOtp.trim(),
        } : {}),
        sector: this.form.sector.trim() || undefined,
        employeeCount: this.form.employeeCount ? Number(this.form.employeeCount) : undefined,
        registrationNumber: this.form.ninea.trim() || undefined,
        location: this.form.location,
        city: this.form.city,
      }));

      this.successMessage.set(this.accountType() === 'restaurant'
        ? 'Votre compte partenaire est en attente de validation par l’administrateur. Vos 6 mois de gratuité commenceront à son activation.'
        : 'Entreprise inscrite avec succès. Vous pouvez maintenant vous connecter.');
    } catch (error) {
      this.errorMessage.set(this.getRegistrationErrorMessage(error));
      if (error instanceof ApiHttpError && error.status === 409 && this.accountType() === 'restaurant') this.loadTerms();
    } finally {
      this.submitting.set(false);
    }
  }

  loadTerms(): void {
    this.termsLoading.set(true);
    this.termsError.set('');
    this.form.termsAccepted = false;
    this.api.get<RestaurantTermsVersion | null>('restaurants/terms/current').subscribe({
      next: terms => { this.terms.set(terms); this.termsLoading.set(false); },
      error: () => { this.terms.set(null); this.termsLoading.set(false); this.termsError.set('Impossible de charger les conditions. Réessayez.'); },
    });
  }

  async sendPhoneCode(): Promise<void> {
    if (this.phoneError || this.sendingCode() || this.submitting() || this.successMessage()) return;
    this.sendingCode.set(true);
    this.codeMessage.set('');
    this.errorMessage.set('');
    const phone = this.normalizePhone(this.form.phone);
    try {
      const response = await firstValueFrom(this.api.post<{ data: { channel: string } }>(
        'auth/register/organization/send-code', { phoneNumber: phone }));
      this.codeSentTo.set(phone);
      this.form.phoneOtp = '';
      this.codeMessage.set(`Code envoyé par ${response.data.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}. Valable 10 minutes.`);
    } catch (error) { this.errorMessage.set(userErrorMessage(error, 'Envoi du code impossible.')); }
    finally { this.sendingCode.set(false); }
  }

  private normalizePhone(phone: string): string { return phone.replace(/\D/g, '').replace(/^221/, ''); }
  get districtError(): string { return this.form.district.trim() ? '' : 'Le quartier est requis.'; }
  get payoutPhoneError(): string {
    if (!['WAVE', 'ORANGE_MONEY'].includes(this.form.payoutOperator)) return 'Choisissez un opérateur de réception.';
    return isValidSenegalPhone(this.form.payoutPhoneNumber) ? '' : 'Saisissez un numéro de réception sénégalais valide.';
  }
  get salesRepCodeError(): string { return !this.form.salesRepCode.trim() || /^[A-Za-z0-9_-]{1,40}$/.test(this.form.salesRepCode.trim()) ? '' : 'Code commerciale invalide (40 caractères maximum).'; }
  get termsAcceptanceError(): string {
    if (!this.terms()) return 'Les conditions générales doivent être publiées avant l’inscription.';
    return this.form.termsAccepted ? '' : 'Veuillez accepter les conditions générales.';
  }
  get phoneOtpError(): string {
    if (this.codeSentTo() !== this.normalizePhone(this.form.phone)) return 'Demandez un code pour ce numéro de téléphone.';
    return /^\d{6}$/.test(this.form.phoneOtp.trim()) ? '' : 'Saisissez le code de validation à 6 chiffres.';
  }

  private getRegistrationErrorMessage(error: unknown): string {
    return userErrorMessage(error, 'Impossible d’inscrire le compte pour le moment.');
  }

  showRequiredError(value: string | number | null | undefined): boolean {
    return this.submitted() && !hasValue(value);
  }

  showEmailError(): boolean {
    return this.submitted() && !!this.emailError;
  }

  showPasswordError(): boolean {
    return this.submitted() && !!this.passwordError;
  }

  showConfirmPasswordError(): boolean {
    return this.submitted() && !!this.confirmPasswordError;
  }

  showPhoneError(): boolean {
    return this.submitted() && !!this.phoneError;
  }

  showEmployeeCountError(): boolean {
    return this.submitted() && !!this.employeeCountError;
  }

  showNineaError(): boolean {
    return this.submitted() && !!this.nineaError;
  }

  get companyNameError(): string {
    const label = this.accountType() === 'restaurant' ? 'de l’établissement' : 'de l’entreprise';
    if (!hasValue(this.form.companyName)) return `Le nom ${label} est requis.`;
    if (!hasMinLength(this.form.companyName, 2)) return `Le nom ${label} doit contenir au moins 2 caractères.`;
    return '';
  }

  get emailError(): string {
    if (!hasValue(this.form.email)) return 'L’adresse email est requise.';
    if (!isValidEmail(this.form.email)) return 'Veuillez saisir une adresse email valide.';
    return '';
  }

  get phoneError(): string {
    if (!hasValue(this.form.phone)) return 'Le telephone est requis.';
    if (!isValidSenegalPhone(this.form.phone)) return 'Veuillez saisir un numero senegalais valide sur 9 chiffres.';
    return '';
  }

  get hrManagerError(): string {
    const label = this.accountType() === 'restaurant' ? 'gérant' : 'responsable RH';
    if (!hasValue(this.form.hrManager)) return `Le nom du ${label} est requis.`;
    if (!hasMinLength(this.form.hrManager, 3)) return `Le nom du ${label} doit contenir au moins 3 caractères.`;
    return '';
  }

  get sectorError(): string {
    if (!hasValue(this.form.sector)) return 'Le secteur d’activite est requis.';
    return '';
  }

  get employeeCountError(): string {
    if (!hasValue(this.form.employeeCount)) return 'Le nombre de salaries est requis.';
    if (!isPositiveInteger(this.form.employeeCount)) return 'Le nombre de salaries doit etre un entier positif.';
    return '';
  }

  get nineaError(): string {
    if (!hasValue(this.form.ninea)) return this.accountType() === 'restaurant' ? '' : 'Le NINEA ou RCCM est requis.';
    if (!isValidNinea(this.form.ninea)) return 'Le NINEA ou RCCM doit contenir entre 6 et 20 caracteres valides.';
    return '';
  }

  get locationError(): string {
    if (!hasValue(this.form.location)) return 'La localisation est requise.';
    if (!hasMinLength(this.form.location, 5)) return 'La localisation doit etre plus precise.';
    return '';
  }

  get cityError(): string {
    if (!hasValue(this.form.city)) return 'La ville est requise.';
    if (!hasMinLength(this.form.city, 2)) return 'La ville doit contenir au moins 2 caracteres.';
    return '';
  }

  get passwordError(): string {
    if (!hasValue(this.form.password)) return 'Le mot de passe est requis.';
    if (this.form.password.length < this.passwordMinLength) {
      return `Le mot de passe doit contenir au moins ${this.passwordMinLength} caracteres.`;
    }
    if (!isStrongPassword(this.form.password)) {
      return 'Le mot de passe doit contenir une majuscule, une minuscule et un chiffre.';
    }
    return '';
  }

  get confirmPasswordError(): string {
    if (!hasValue(this.form.confirmPassword)) return 'La confirmation du mot de passe est requise.';
    if (this.form.password !== this.form.confirmPassword) return 'Les mots de passe ne correspondent pas.';
    return '';
  }
}
