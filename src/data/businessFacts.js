/**
 * @file businessFacts.js
 * @description Single source of truth for Weave 365 NAP, operating hours, MOQ tiers,
 * quality inspection, fulfillment SLAs, logistics partners, and payment/currency facts.
 * All JSON-LD schemas and structured copy should derive from this module.
 */

export const BUSINESS_FACTS = {
  brandName: 'Weave 365',
  alternateNames: ['Weave365', 'Weave 365 B2B', 'Weave365 Wholesale'],
  legalName: 'Nexrize Ventures',
  gstin: '09ADDPA8944K1ZA',
  iec: 'ADDPA8944K',

  contact: {
    phone: '+91-8948489484',
    phoneRaw: '918948489484',
    whatsapp: '918948489484',
    email: 'weave365@gmail.com',
    salesEmail: 'sales@weave365.com',
    whatsappCommunity: 'https://chat.whatsapp.com/J6DAhAYZDrC5JPguNLfrga',
    appointmentBookingUrl: 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ22my_S0pCzkXDRXtdOpae6Gjdi1NResy_ovuPEsFhXxw66U_QKpDerb6LhAlEUOqENgYOtToG6',
    availableLanguages: ['English', 'Hindi'],
  },

  address: {
    streetAddress: 'Chhattatale, Govindpura, Chowk',
    addressLocality: 'Varanasi',
    addressRegion: 'Uttar Pradesh',
    postalCode: '221001',
    addressCountry: 'IN',
  },

  geo: {
    latitude: '25.3176',
    longitude: '82.9739',
  },

  // Verified canonical hours matching ContactPage, sell-banarasi-sarees, and supplierPageContent.js (IST)
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      opens: '10:00',
      closes: '19:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Sunday'],
      opens: '10:00',
      closes: '14:00',
    },
  ],
  openingHoursLabel: 'Mon–Sat: 10:00 AM–7:00 PM IST, Sun: 10:00 AM–2:00 PM IST',

  socialProfiles: [
    'https://www.instagram.com/weaves365.wholesale',
    'https://www.facebook.com/weaves365',
    'https://www.linkedin.com/company/weaves365',
    'https://www.youtube.com/@weaves365',
    'https://in.pinterest.com/weaves365/',
    'https://www.google.com/maps?cid=8071940690954131882',
  ],

  brandMedia: {
    logo: {
      path: '/weave365-logo.png',
      width: 1200,
      height: 223,
    },
    ogImage: {
      path: '/og-image.png',
      width: 1200,
      height: 630,
    },
  },

  knowsAbout: [
    'Banarasi Sarees',
    'Banarasi Suits',
    'B2B Textile Wholesale',
    'White-Label Dropshipping',
    'Custom Weaving',
    'E-commerce Catalog API',
  ],

  moq: {
    singlePiece: 1,
    singlePieceLabel: '1 piece (single-piece, reseller dropshipping & Under 999 orders)',
    starterTrialPack: '4–5 sarees',
    starterTrialPackLabel: '4–5 sarees B2B Starter Trial Pack (mix & match across fabrics at wholesale rates)',
    customWeaving: 15,
    customWeavingPowerloom: 50,
    customWeavingLabel: '15 pieces per design (handloom) / 50 pieces per design (powerloom)',
  },

  qualityControl: {
    checkpoints: 5,
    label: '5-point quality inspection',
  },

  fulfillment: {
    handlingDays: { min: 3, max: 3 },
    handlingLabel: 'Approx. 3 business days',
    domesticTransitDays: { min: 4, max: 7 },
    domesticTransitLabel: '4–7 business days (India)',
    internationalTransitDays: { min: 7, max: 12 },
    internationalTransitLabel: '7–12 business days (International air express)',
    domesticCouriers: ['Delhivery', 'Blue Dart', 'Xpressbees'],
    internationalCouriers: ['DHL Express', 'FedEx', 'UPS', 'Aramex', 'India Post'],
    exportMarkets: [
      'USA',
      'UK',
      'UAE',
      'Canada',
      'Australia',
      'Singapore',
      'Malaysia',
      'Europe',
    ],
    hsCodes: ['5007', '5208'],
  },

  payments: {
    currenciesAccepted: 'INR, USD, EUR, GBP, AED, CAD, AUD',
    paymentAccepted: 'UPI, Bank Transfer (NEFT/RTGS/IMPS), Credit Card, Debit Card, Net Banking, SWIFT Wire Transfer, Partial Cash on Delivery (selected products, India/INR only)',
    priceRange: '₹₹',
    cod: {
      available: true,
      mode: 'partial_cod',
      scope: 'selected_products',
      indiaOnly: true,
      label: 'Partial COD available on selected products (India/INR only): ₹300 advance under ₹1,000, ₹500 advance at ₹1,000+, balance due on delivery',
      tierThresholdInr: 1000,
      advanceBelowThresholdInr: 300,
      advanceDefaultInr: 500,
      supportedGateways: ['PhonePe', 'Cashfree'],
    },
  },
};

export default BUSINESS_FACTS;
