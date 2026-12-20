import "server-only";

import { getAccessibleSchools, requireSystemMonitor } from "@/lib/authz";
import { SWITCHABLE_FEATURES } from "@/lib/features";
import { prisma } from "@/lib/db";
import { isBudgetPeriod, periodFromSlug } from "@/lib/finance";
import type { SystemView } from "@/lib/mobile/registry";
import { listOpenAccountLinks } from "@/lib/queries/account-links";
import { getBudget, getFinanceOverview } from "@/lib/queries/finance";
import {
  getInvoiceFormOptions,
  INVOICE_STATUS_FILTERS,
  listInvoices,
  type InvoiceStatusFilter,
} from "@/lib/queries/invoices";
import { listSchoolAdministrators, listSchoolsForUser, listSystemMonitors, summariseSchools } from "@/lib/queries/schools";
import {
  getSchoolBalances,
  getSmsProviderSummary,
  getUnusedGrantedSms,
  listCreditRequestsForMonitor,
} from "@/lib/queries/sms-monitor";
import { listSupportChats } from "@/lib/queries/support";
import { readThread } from "@/lib/support-store";

/**
 * The System Monitor pages. The routes already refuse anyone else; each view
 * re-checks with `requireSystemMonitor`, as each page does.
 */

/** /system: every school, SMS credit, administrators, account links and monitors. */
const overview: SystemView = async () => {
  const user = await requireSystemMonitor();
  const [schools, creditRequests, wallets, balances, administrators, monitors, accountLinks, smsProvider] =
    await Promise.all([
      listSchoolsForUser(user),
      listCreditRequestsForMonitor(),
      getUnusedGrantedSms(),
      getSchoolBalances(),
      listSchoolAdministrators(),
      listSystemMonitors(),
      listOpenAccountLinks(),
      getSmsProviderSummary(),
    ]);

  return {
    currentUserId: user.id,
    schools,
    totals: summariseSchools(schools),
    creditRequests,
    wallets,
    allocatable: schools.map((school) => ({ id: school.id, name: school.name, balance: balances[school.id] ?? 0 })),
    administrators,
    monitors,
    accountLinks,
    smsProvider,
    features: SWITCHABLE_FEATURES.map((feature) => ({ key: feature.key, label: feature.name })),
  };
};

/** /system/finances: costs, revenue and the summary. */
const finances: SystemView = async () => {
  const user = await requireSystemMonitor();
  const [overview, schools] = await Promise.all([getFinanceOverview(), getAccessibleSchools(user)]);

  return { overview, schools: schools.map(({ id, name }) => ({ id, name })) };
};

/** One budget period. */
const budget: SystemView = async ({ args }) => {
  const user = await requireSystemMonitor();
  const period = periodFromSlug(args.str("period"));

  if (!period || !isBudgetPeriod(period)) {
    return null;
  }

  const [view, schools] = await Promise.all([getBudget(period), getAccessibleSchools(user)]);

  return { period, view, schools: schools.map(({ id, name }) => ({ id, name })) };
};

/** Invoices, filtered by school and status. */
const invoices: SystemView = async ({ args }) => {
  await requireSystemMonitor();
  const status = args.pick("status", INVOICE_STATUS_FILTERS as readonly InvoiceStatusFilter[]);
  const options = await getInvoiceFormOptions();
  const requested = args.opt("school");
  const schoolId = options.schools.some((school) => school.id === requested) ? requested : undefined;

  return { options, list: await listInvoices({ schoolId, status }), status: status ?? null, schoolId: schoolId ?? null };
};

/** The support inbox, and one chat when asked for. */
const support: SystemView = async ({ args }) => {
  await requireSystemMonitor();
  const chatId = args.opt("chat") ?? null;
  const [chats, thread] = await Promise.all([
    listSupportChats(),
    chatId ? readThread(prisma, { chatId }, true) : null,
  ]);

  return { chats, chat: chats.find((candidate) => candidate.id === chatId) ?? null, thread };
};

export const SYSTEM_VIEWS: Record<string, SystemView> = {
  overview,
  finances,
  budget,
  invoices,
  support,
};
