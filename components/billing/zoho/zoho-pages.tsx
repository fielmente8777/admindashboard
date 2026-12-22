"use client";

import { CustomersCard, InvoicesCard, ZohoSetupPanel } from "../zoho-page";
import { ZohoCalculator } from "./zoho-calculator";
import { ZohoCreditNotes } from "./zoho-credit-notes";
import { ZohoExpenses } from "./zoho-expenses";
import { ZohoInvoices, ZohoPayments } from "./zoho-lists";
import { ZohoOverview } from "./zoho-overview";
import { ZohoRecurring } from "./zoho-recurring";
import { ZohoShell } from "./zoho-shell";

/** The Billing → Zoho Books tabs, each inside the same frame. */
export function ZohoOverviewPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoOverview canManage={canManage} />}</ZohoShell>;
}

export function ZohoInvoicesPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoInvoices canManage={canManage} />}</ZohoShell>;
}

export function ZohoPaymentsPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoPayments canManage={canManage} />}</ZohoShell>;
}

export function ZohoCreditNotesPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoCreditNotes canManage={canManage} />}</ZohoShell>;
}

export function ZohoRecurringPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoRecurring canManage={canManage} />}</ZohoShell>;
}

export function ZohoExpensesPage() {
  return <ZohoShell>{(_s, canManage) => <ZohoExpenses canManage={canManage} />}</ZohoShell>;
}

export function ZohoCalculatorPage() {
  return <ZohoShell>{(s, canManage) => <ZohoCalculator canManage={canManage} connected={s.connected} />}</ZohoShell>;
}

export function ZohoRenewalsPage() {
  return <ZohoShell>{(_s, canManage) => <InvoicesCard canManage={canManage} />}</ZohoShell>;
}

export function ZohoCustomersPage() {
  return (
    <ZohoShell>
      {(_s, canManage) =>
        canManage ? (
          <CustomersCard />
        ) : (
          <p className="text-sm text-muted-foreground">Linking Zoho customers to clients needs billing.manage.</p>
        )
      }
    </ZohoShell>
  );
}

export function ZohoSetupPage() {
  return <ZohoShell>{(s, canManage) => <ZohoSetupPanel status={s} canManage={canManage} />}</ZohoShell>;
}
