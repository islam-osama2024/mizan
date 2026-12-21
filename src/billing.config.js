// ---------------------------------------------------------------
//  BILLING / SUBSCRIPTION SETTINGS
//  Prices, payment details and the admin account for the paid
//  plans. Change values here; the app and landing page follow.
// ---------------------------------------------------------------
export default {
  // Firebase UID of the owner/admin. The in-app admin panel (list
  // subscribers, activate plans) only appears for this account.
  // Set it to Eslam's Firebase UID once he signs in once and copies
  // it from Settings. Until then it stays null and no panel shows.
  adminUid: 'tI45ESflLGghZCWUD7DjUOW1rkv2',

  trialDays: 14,
  freeEmployeeCap: 5,

  plans: {
    monthly: { price: 100, months: 1 }, // EGP
    yearly: { price: 1000, months: 12 }, // EGP
  },

  payment: {
    vodafoneCash: '01021771120',
    instapayAddress: 'eslam.radwan7074@instapay',
    instapayLink: 'https://ipn.eg/S/eslam.radwan7074/instapay/0pOSoQ',
    // WhatsApp number that receives payment-proof screenshots.
    whatsapp: '201021771120',
  },
};
