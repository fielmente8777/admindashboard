import { env } from "@/lib/env";

import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export type ExtraPricing = "per_stay" | "per_night" | "per_adult_per_night";

export interface EngineExtra {
  id: string;
  name: string;
  description: string;
  pricing: ExtraPricing;
  /** rupees, before tax */
  price: number;
  needsFlightNumber: boolean;
  active: boolean;
}

export interface EnginePromoCode {
  id: string;
  code: string;
  /** off the room price, before tax */
  percent: number;
  description: string;
  /** shown on the booking page as an offer */
  public: boolean;
  active: boolean;
  /** check-in between these days (YYYY-MM-DD); null = no limit */
  validFrom: string | null;
  validTo: string | null;
  minNights: number;
}

/** A property's booking engine settings: the same ones the hotel edits in its dashboard. */
export interface EngineSettings {
  ndid: string;
  hid: string;
  name: string;
  bookingsOpen: boolean;
  enquiriesOpen: boolean;
  checkInTime: string;
  checkOutTime: string;
  maxNights: number;
  houseRules: string[];
  highlights: string[];
  nearby: { name: string; time: string }[];
  taxRate: number;
  partPercent: number;
  logoUrl: string | null;
  promoCodes: EnginePromoCode[];
  extras: EngineExtra[];
  payFull: boolean;
  payPart: boolean;
  payAtHotel: boolean;
  addTax: boolean;
  razorpayKeyId: string;
  brandColor: string | null;
  bannerUrl: string | null;
  mapEmbedUrl: string | null;
  cancellationPolicy: string;
  privacyPolicy: string;
  termsAndConditions: string;
  /** the secret itself is never sent */
  hasRazorpaySecret: boolean;
  razorpayReady: boolean;
  websiteLogoUrl: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Only the fields sent change. The secret is write-only. */
export type EngineSettingsPatch = Partial<
  Omit<EngineSettings, "ndid" | "hid" | "name" | "hasRazorpaySecret" | "razorpayReady" | "websiteLogoUrl" | "updatedAt" | "updatedBy">
> & { razorpayKeySecret?: string };

/** The property's guest booking page (engine.eazotel.com/?id=…&hid=…). */
export function bookingPageLink(ndid: string, hid: string): string {
  return `${env.bookingEngineUrl}/?id=${encodeURIComponent(ndid)}&hid=${encodeURIComponent(hid)}`;
}

/** /admin/clients/:ndid/booking-engine/:hid (gian-new booking-engine settings) */
class BookingEngineApi {
  constructor(private readonly client: ApiClient) {}

  private path(ndid: string, hid: string) {
    return `/admin/clients/${encodeURIComponent(ndid)}/booking-engine/${encodeURIComponent(hid)}`;
  }

  get(ndid: string, hid: string): Promise<EngineSettings> {
    return this.client.get(this.path(ndid, hid));
  }

  update(ndid: string, hid: string, patch: EngineSettingsPatch): Promise<EngineSettings> {
    return this.client.patch(this.path(ndid, hid), patch);
  }
}

export const bookingEngineApi = new BookingEngineApi(adminClient);
