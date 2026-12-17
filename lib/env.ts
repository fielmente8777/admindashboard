// NEXT_PUBLIC_* values are inlined at build time, so each must be read by its full name.
export const env = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  googleClientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "",
  /** the hotel dashboard (dashboard-new), where "Open account" signs staff in as a client */
  hotelDashboardUrl: (
    process.env.NEXT_PUBLIC_HOTEL_DASHBOARD_URL ?? ""
  ).replace(/\/+$/, ""),
  /** the guest booking page (bookingengine repo): links to a property's booking page */
  bookingEngineUrl: (
    process.env.NEXT_PUBLIC_BOOKING_ENGINE_URL || "https://engine.eazotel.com"
  ).replace(/\/+$/, ""),
  /** the GRM guest site a room's QR code opens */
  grmSiteUrl: (process.env.NEXT_PUBLIC_GRM_SITE_URL || "https://grm.eazotel.com").replace(/\/+$/, ""),
};
