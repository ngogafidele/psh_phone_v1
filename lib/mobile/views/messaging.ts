import "server-only";

import { canUseFeature, requireSchoolAdmin, requireFeature } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { CHECK_ALL_LIMIT, countStillSent, getCheckAllRun } from "@/lib/messaging/check-all";
import { BROADCAST_MAX_RECIPIENTS, BROADCAST_MAX_SELECTED } from "@/lib/messaging/recipients";
import { canResendSms } from "@/lib/messaging/resend-policy";
import { SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import type { SchoolView } from "@/lib/mobile/registry";
import { PERMISSION_STATUS_LABELS, PERMISSION_STATUSES, permissionStatus, type PermissionStatus } from "@/lib/permissions";
import {
  BROADCAST_HISTORY_LIMIT,
  getBroadcast,
  getMessagingOverview,
  getWallet,
  listBroadcasts,
  listFailedDisciplineNotices,
  listMessagingCandidates,
} from "@/lib/queries/messaging";
import { getPermissionSummary, listPermissions } from "@/lib/queries/permissions";
import { getContactPhone } from "@/lib/queries/schools";

import { pageAccess } from "./common";

/** Messaging is for administrators (the messaging layout), and can be switched off. */
async function messagingAccess(schoolId: string) {
  return requireFeature(await requireSchoolAdmin(schoolId), "messaging");
}

/** Messaging: the wallet, what was sent, failed notices and "Check all". */
const overview: SchoolView = async ({ schoolId }) => {
  const access = await messagingAccess(schoolId);
  const { school } = access;
  const [showsDiscipline, canResend] = await Promise.all([
    canUseFeature(access, "discipline"),
    canResendSms(access.role === "SYSTEM_MONITOR"),
  ]);
  const [summary, broadcasts, wallet, failed, stillSent] = await Promise.all([
    getMessagingOverview(school.id),
    listBroadcasts(school.id),
    getWallet(school.id),
    showsDiscipline ? listFailedDisciplineNotices(school.id) : null,
    countStillSent(prisma, school.id),
  ]);

  return {
    overview: summary,
    broadcasts,
    historyLimit: BROADCAST_HISTORY_LIMIT,
    wallet,
    failed,
    stillSent,
    checkAllRun: getCheckAllRun(school.id),
    checkAllLimit: CHECK_ALL_LIMIT,
    canResend,
    canRequestCredit: true,
    statusLabels: SMS_STATUS_LABELS,
  };
};

/** One message sent to many parents, and what became of each text. */
const broadcast: SchoolView = async ({ schoolId, args }) => {
  const access = await messagingAccess(schoolId);
  const canResend = await canResendSms(access.role === "SYSTEM_MONITOR");
  const found = await getBroadcast(access.school.id, args.str("broadcastId"));

  if (!found) {
    return null;
  }

  const inFlight = found.tally[SmsStatus.PENDING];
  const failed = found.tally[SmsStatus.FAILED];

  return {
    broadcast: found,
    canResend,
    balance: canResend && failed > 0 && inFlight === 0 ? (await getWallet(access.school.id)).balance : null,
    statusLabels: SMS_STATUS_LABELS,
  };
};

/** Writing a new message: who can be texted, the wallet, the school's number. */
const compose: SchoolView = async ({ schoolId }) => {
  const access = await messagingAccess(schoolId);
  const [{ candidates, classes }, wallet, contactPhone] = await Promise.all([
    listMessagingCandidates(access.school.id),
    getWallet(access.school.id),
    getContactPhone(access.school.id, access.user.id),
  ]);

  return {
    candidates,
    classes,
    wallet,
    contactPhone,
    maxRecipients: BROADCAST_MAX_RECIPIENTS,
    maxSelected: BROADCAST_MAX_SELECTED,
  };
};

/** Permissions to leave, with every column and control the website's page has. */
const permissions: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "permissions");
  const [canText, canResend] = await Promise.all([
    canUseFeature(access, "messaging"),
    canResendSms(access.role === "SYSTEM_MONITOR"),
  ]);
  const status = args.pick("status", PERMISSION_STATUSES as readonly PermissionStatus[]);
  const now = new Date();
  const [list, summary, smsBalance] = await Promise.all([
    listPermissions(access.school.id, { status, page: args.optInt("page") ?? 1 }, now),
    getPermissionSummary(access.school.id, now),
    canText ? getWallet(access.school.id).then((wallet) => wallet.balance) : null,
  ]);

  return {
    ...list,
    permissions: list.permissions.map((row) => ({ ...row, status: permissionStatus(row, now) })),
    summary,
    smsBalance,
    canText,
    canResend,
    canEditSms: access.role !== "STAFF",
    statusLabels: PERMISSION_STATUS_LABELS,
  };
};

export const MESSAGING_VIEWS = {
  "messaging.overview": overview,
  "messaging.broadcast": broadcast,
  "messaging.compose": compose,
  "permissions.list": permissions,
} satisfies Record<string, SchoolView>;
