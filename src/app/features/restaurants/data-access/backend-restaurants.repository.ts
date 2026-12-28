import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, throwError } from 'rxjs';
import { BackendApiClient } from '../../../core/http/backend-api.client';
import { RestaurantsRepository } from '../application/restaurants.repository';
import { Restaurant, PartnerType, isPartnerType } from '../domain/restaurant.model';

interface BackendRestaurantDto {
  id: string;
  name: string;
  partnerType?: PartnerType;
  registrationNumber?: string | null;
  ownerId: string;
  phoneNumber: string;
  country: string;
  city: string;
  district: string;
  street: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED' | 'CLOSED';
  paymentEligibilityStatus: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SUSPENDED';
  activatedAt?: string;
  freeTrialEndsAt?: string;
  salesRepCode?: string;
  managerName?: string;
  payoutOperator?: 'WAVE' | 'ORANGE_MONEY';
  payoutPhoneNumber?: string;
  createdAt?: string;
  updatedAt?: string;
  ownerTemporaryPassword?: string;
}

interface CreateRestaurantDto {
  name: string;
  partnerType: PartnerType;
  registrationNumber?: string | null;
  ownerUserId?: string;
  ownerFirstName: string;
  ownerLastName: string;
  ownerPhoneNumber: string;
  ownerEmail?: string;
  phoneNumber: string;
  country: string;
  city: string;
  district: string;
  street: string;
  managerName?: string;
  salesRepCode?: string;
  payoutOperator?: 'WAVE' | 'ORANGE_MONEY';
  payoutPhoneNumber?: string;
}

interface UpdateRestaurantDto {
  name: string;
  partnerType?: PartnerType;
  phoneNumber: string;
  country: string;
  city: string;
  district: string;
  street: string;
}

@Injectable({ providedIn: 'root' })
export class BackendRestaurantsRepository implements RestaurantsRepository {
  private readonly api = inject(BackendApiClient);

  list(): Observable<Restaurant[]> {
    return this.api.get<BackendRestaurantDto[]>('restaurants').pipe(
      map(restaurants => restaurants.map(restaurant => this.toDomain(restaurant))),
    );
  }

  saveAll(restaurants: readonly Restaurant[]): Observable<void> {
    if (restaurants.some(restaurant => !this.hasBackendCreateContract(restaurant))) {
      return throwError(() => new Error(
        'L’import exige un propriétaire, un téléphone et une adresse structurée pour chaque restaurant.',
      ));
    }

    return forkJoin(restaurants.map(restaurant => this.upsert(restaurant))).pipe(map(() => undefined));
  }

  upsert(restaurant: Restaurant): Observable<Restaurant> {
    if (restaurant.source === 'backend') {
      return this.api.put<BackendRestaurantDto, UpdateRestaurantDto>(
        `restaurants/${encodeURIComponent(restaurant.id)}`,
        this.toUpdateDto(restaurant),
      ).pipe(map(response => this.toDomain(response)));
    }

    if (!this.hasBackendCreateContract(restaurant)) {
      return throwError(() => new Error(
        'Le restaurant doit avoir un propriétaire, un téléphone et une adresse structurée.',
      ));
    }

    return this.api.post<BackendRestaurantDto, CreateRestaurantDto>(
      'restaurants',
      this.toCreateDto(restaurant),
    ).pipe(map(response => this.toDomain(response)));
  }

  suspend(id: string): Observable<Restaurant> {
    return this.api.patch<BackendRestaurantDto, Record<string, never>>(
      `restaurants/${encodeURIComponent(id)}/suspend`,
      {},
    ).pipe(map(response => this.toDomain(response)));
  }

  activate(id: string): Observable<Restaurant> {
    return this.api.patch<BackendRestaurantDto, Record<string, never>>(
      `restaurants/${encodeURIComponent(id)}/activate`,
      {},
    ).pipe(map(response => this.toDomain(response)));
  }

  close(id: string): Observable<Restaurant> {
    return this.api.patch<BackendRestaurantDto>(`restaurants/${encodeURIComponent(id)}/close`, {})
      .pipe(map(response => this.toDomain(response)));
  }

  delete(id: string): Observable<void> {
    return this.api.delete<null>(`restaurants/${encodeURIComponent(id)}`)
      .pipe(map(() => undefined));
  }

  private toDomain(dto: BackendRestaurantDto): Restaurant {
    const address = [dto.street, dto.district, dto.city, dto.country]
      .filter(Boolean)
      .join(', ');

    return {
      id: dto.id,
      name: dto.name,
      partnerType: isPartnerType(dto.partnerType) ? dto.partnerType : 'RESTAURANT',
      address,
      phone: dto.phoneNumber,
      totalTransactions: 0,
      totalVolume: 0,
      registrationDate: dto.createdAt ?? '',
      ...(dto.activatedAt ? { activationDate: dto.activatedAt } : {}),
      ...(dto.freeTrialEndsAt ? { freeTrialEndsAt: dto.freeTrialEndsAt } : {}),
      ...(dto.salesRepCode ? { salesRepCode: dto.salesRepCode } : {}),
      ...(dto.managerName ? { managerName: dto.managerName } : {}),
      ...(dto.payoutOperator ? { payoutOperator: dto.payoutOperator } : {}),
      ...(dto.payoutPhoneNumber ? { payoutPhoneNumber: dto.payoutPhoneNumber } : {}),
      status: this.toDisplayStatus(dto.status),
      registrationNumber: dto.registrationNumber ?? undefined,
      ownerId: dto.ownerId,
      country: dto.country,
      city: dto.city,
      district: dto.district,
      street: dto.street,
      paymentEligibilityStatus: dto.paymentEligibilityStatus,
      ownerTemporaryPassword: dto.ownerTemporaryPassword,
      source: 'backend',
    };
  }

  private toCreateDto(restaurant: Restaurant): CreateRestaurantDto {
    return {
      name: restaurant.name,
      partnerType: restaurant.partnerType ?? 'RESTAURANT',
      registrationNumber: restaurant.registrationNumber?.trim() || undefined,
      ...(restaurant.managerName ? { managerName: restaurant.managerName } : {}),
      ...(restaurant.salesRepCode ? { salesRepCode: restaurant.salesRepCode } : {}),
      ...(restaurant.payoutOperator ? { payoutOperator: restaurant.payoutOperator, payoutPhoneNumber: normalizePhone(restaurant.payoutPhoneNumber ?? '') } : {}),
      ...(restaurant.ownerId?.trim() ? { ownerUserId: restaurant.ownerId.trim() } : {}),
      ownerFirstName: restaurant.ownerFirstName ?? '',
      ownerLastName: restaurant.ownerLastName ?? '',
      ownerPhoneNumber: normalizePhone(restaurant.ownerPhoneNumber ?? ''),
      ownerEmail: restaurant.ownerEmail?.trim() || undefined,
      phoneNumber: normalizePhone(restaurant.phone!),
      country: restaurant.country!,
      city: restaurant.city!,
      district: restaurant.district ?? '',
      street: restaurant.street!,
    };
  }

  private toUpdateDto(restaurant: Restaurant): UpdateRestaurantDto {
    return {
      name: restaurant.name,
      // Omitted categories from older clients must not reset an existing shop.
      ...(restaurant.partnerType ? { partnerType: restaurant.partnerType } : {}),
      phoneNumber: normalizePhone(restaurant.phone ?? ''),
      country: restaurant.country ?? '',
      city: restaurant.city ?? '',
      district: restaurant.district ?? '',
      street: restaurant.street ?? '',
    };
  }

  private hasBackendCreateContract(restaurant: Restaurant): boolean {
    const hasExistingOwner = !!restaurant.ownerId?.trim();
    const hasNewOwner = !!restaurant.ownerFirstName?.trim()
      && !!restaurant.ownerLastName?.trim()
      && !!restaurant.ownerPhoneNumber?.trim()
      && !!restaurant.ownerEmail?.trim();

    return (hasExistingOwner || hasNewOwner)
      && !!restaurant.phone?.trim()
      && !!restaurant.country?.trim()
      && !!restaurant.city?.trim()
      && !!restaurant.street?.trim();
  }

  private toDisplayStatus(status: BackendRestaurantDto['status']): Restaurant['status'] {
    if (status === 'ACTIVE') return 'Actif';
    if (status === 'SUSPENDED') return 'Suspendu';
    if (status === 'DISABLED' || status === 'CLOSED') return 'Fermé';
    return 'En attente';
  }
}

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('221') && digits.length === 12 ? digits.slice(3) : digits;
}
