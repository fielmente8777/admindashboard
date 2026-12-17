import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export const REQUEST_STATUSES = ["Pending", "In Progress", "Completed", "Cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** One property using GRM (guest requests from the room QR site). */
export interface GrmPropertyRow {
  ndid: string;
  hid: string;
  hotelName: string | null;
  property: string | null;
  requests: number;
  pending: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  lastRequestAt: string | null;
  emergencies: number;
  lastEmergencyAt: string | null;
}

export interface GuestRequest {
  requestId: string;
  guestName: string;
  guestPhoneNumber: string;
  roomNumber: string;
  roomType: string;
  requestedItems: { item: string; quantity: number }[];
  specialRequest: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyAlert {
  requestId: string;
  guestName: string;
  guestPhoneNumber: string;
  roomNumber: string;
  roomType: string;
  /** a Google Maps link to the guest's location, or what they typed */
  request: string;
  createdAt: string;
}

class GrmApi {
  constructor(private readonly client: ApiClient) {}

  private path(ndid: string, hid: string) {
    return `/admin/clients/${encodeURIComponent(ndid)}/grm/${encodeURIComponent(hid)}`;
  }

  summary(): Promise<GrmPropertyRow[]> {
    return this.client.get("/admin/grm");
  }

  /** the newest 200 */
  requests(ndid: string, hid: string, status?: RequestStatus): Promise<GuestRequest[]> {
    const q = new URLSearchParams({ limit: "200" });
    if (status) q.set("status", status);
    return this.client.get(`${this.path(ndid, hid)}/requests?${q}`);
  }

  emergencies(ndid: string, hid: string): Promise<EmergencyAlert[]> {
    return this.client.get(`${this.path(ndid, hid)}/emergencies?limit=100`);
  }

  setStatus(ndid: string, hid: string, requestId: string, status: RequestStatus): Promise<GuestRequest> {
    return this.client.patch(`${this.path(ndid, hid)}/requests/${encodeURIComponent(requestId)}`, { status });
  }
}

export const grmApi = new GrmApi(adminClient);
