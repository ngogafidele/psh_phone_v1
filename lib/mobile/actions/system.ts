import "server-only";

import {
  addMonitorAction,
  deleteAccountLinkAction,
  newAccountLinkAction,
  resetAdminPasswordAction,
  resetMonitorPasswordAction,
  sendAccountLinkAgainAction,
  setMonitorActiveAction,
} from "@/app/system/account-actions";
import {
  copyBudgetAction,
  createBudgetLineAction,
  removeBudgetLineAction,
  updateBudgetLineAction,
} from "@/app/system/budget-actions";
import {
  createCostAction,
  createRevenueAction,
  removeCostAction,
  removeRevenueAction,
  updateCostAction,
  updateRevenueAction,
} from "@/app/system/finance-actions";
import {
  createInvoiceAction,
  invoiceHistoryAction,
  markInvoicePaidAction,
  removeInvoiceAction,
  undoInvoicePaidAction,
  updateInvoiceAction,
} from "@/app/system/invoice-actions";
import {
  createSchoolAction,
  setSchoolClassificationAction,
  setSchoolFeaturesAction,
} from "@/app/system/school-actions";
import {
  allocateCreditAction,
  decideCreditRequestAction,
  reduceCreditAction,
  setSmsProviderAction,
} from "@/app/system/sms-actions";
import { markSupportChatReadAction, markSupportDoneAction, replySupportAction } from "@/app/system/support-actions";
import type { SystemAction } from "@/lib/mobile/registry";

/**
 * The System Monitor pages' Server Actions, by the name the phone calls them.
 * Each re-checks that the caller is a System Monitor, as for the website.
 */
export const SYSTEM_ACTIONS: Record<string, SystemAction> = {
  // Schools
  "schools.create": ({ form }) => createSchoolAction(form),
  "schools.setFeatures": ({ form }) => setSchoolFeaturesAction(form),
  "schools.setClassification": ({ form }) => setSchoolClassificationAction(form),

  // SMS credit and provider
  "sms.decideRequest": ({ form }) => decideCreditRequestAction(form),
  "sms.allocate": ({ form }) => allocateCreditAction(form),
  "sms.reduce": ({ form }) => reduceCreditAction(form),
  "sms.setProvider": ({ args }) => setSmsProviderAction(args.str("provider")),

  // Accounts: administrators' passwords, other monitors, account links
  "accounts.resetAdminPassword": ({ args }) => resetAdminPasswordAction(args.str("schoolId"), args.str("userId")),
  "accounts.addMonitor": ({ form }) => addMonitorAction(form),
  "accounts.setMonitorActive": ({ args }) => setMonitorActiveAction(args.str("userId"), args.bool("active")),
  "accounts.resetMonitorPassword": ({ args }) => resetMonitorPasswordAction(args.str("userId")),
  "accounts.newLink": ({ args }) => newAccountLinkAction(args.str("userId")),
  "accounts.deleteLink": ({ args }) => deleteAccountLinkAction(args.str("linkId")),
  "accounts.sendLinkAgain": ({ args }) => sendAccountLinkAgainAction(args.str("userId")),

  // Finances
  "finance.createCost": ({ form }) => createCostAction(form),
  "finance.updateCost": ({ form }) => updateCostAction(form),
  "finance.removeCost": ({ args }) => removeCostAction(args.str("costId")),
  "finance.createRevenue": ({ form }) => createRevenueAction(form),
  "finance.updateRevenue": ({ form }) => updateRevenueAction(form),
  "finance.removeRevenue": ({ args }) => removeRevenueAction(args.str("revenueId")),
  "budget.createLine": ({ form }) => createBudgetLineAction(form),
  "budget.updateLine": ({ form }) => updateBudgetLineAction(form),
  "budget.removeLine": ({ args }) => removeBudgetLineAction(args.str("lineId")),
  "budget.copy": ({ form }) => copyBudgetAction(form),
  "invoices.create": ({ form }) => createInvoiceAction(form),
  "invoices.update": ({ form }) => updateInvoiceAction(form),
  "invoices.markPaid": ({ form }) => markInvoicePaidAction(form),
  "invoices.undoPaid": ({ args }) => undoInvoicePaidAction(args.str("invoiceId")),
  "invoices.remove": ({ args }) => removeInvoiceAction(args.str("invoiceId")),
  "invoices.history": ({ args }) => invoiceHistoryAction(args.str("invoiceId")),

  // Support chats
  "support.reply": ({ form, args }) => replySupportAction(args.str("chatId"), form),
  "support.markRead": async ({ args }) => {
    await markSupportChatReadAction(args.str("chatId"), args.str("messageId"));

    return { ok: true };
  },
  "support.markDone": ({ args }) => markSupportDoneAction(args.str("chatId"), args.str("messageId")),
};
