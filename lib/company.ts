/**
 * Prime Systems Hub Ltd as its invoices name it (2026-12-02): the legal name,
 * TIN and registered office from its RDB certificate, the telephone and bank
 * account the user gave for invoices. Not the Service Agreement's letterhead
 * (documents/service-agreement.py), which still has its own address and phone.
 *
 * No imports, so scripts under plain node can read it.
 */
export const COMPANY = {
  name: "Prime Systems Hub Ltd",
  tin: "157166036",
  address: "Itetero, Kamatamu, Kacyiru, Gasabo, Kigali, Rwanda",
  phone: "0787442652",
  bank: {
    name: "Equity Bank",
    account: "4026201466093",
    holder: "Prime Systems Hub Ltd",
  },
} as const;
