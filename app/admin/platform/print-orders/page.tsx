/**
 * Admin — Platform › Print orders
 *
 * Mister Chameleon print: tenants order printing and posting of their letters,
 * paid per letter from their wallet. Here the price is set, and the orders of
 * every tenant are handled: download the PDF for the print shop, mark
 * printing, mark posted, or cancel (the tenant's wallet is refunded).
 * Superadmin only (the platform layout guards it). Migration 211.
 */

import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { getPrintServiceAction, listPrintOrdersAction, listPrintShopsAction } from "./actions";
import { PrintOrdersClient } from "./_components/PrintOrdersClient";

export const dynamic = "force-dynamic";

export default async function PrintOrdersPage() {
  const [service, orders, shops] = await Promise.all([getPrintServiceAction(), listPrintOrdersAction(), listPrintShopsAction()]);
  return (
    <div className="space-y-6 p-4 pb-24 sm:p-8 sm:pb-24">
      <AdminPageHeader
        eyebrow="Platform"
        title="Print orders"
        description="Tenants can have Mister Chameleon print and post their letters, paid per letter from their credit. Set the price here and add your print shops. A new order goes to the shop that serves most of its addresses; send it to them and the shop downloads the PDF and reports printing and posted through its own link."
      />
      <PrintOrdersClient initialService={service} initialOrders={orders} initialShops={shops} />
    </div>
  );
}
