export interface RestaurantTermsVersion { version: string; content: string; publishedAt: string; }
export interface RestaurantTermsStatus {
  restaurantId: string; name: string; currentVersion: string | null; acceptedAt: string | null;
  notifiedAt: string | null; requiresAcceptance: boolean; status: string;
}
export interface RestaurantTermsAcceptance { restaurantId: string; version: string; acceptedAt: string; acceptedBy: string; }
