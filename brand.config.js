// ---------------------------------------------------------------
//  ONE FILE TO REBRAND THE WHOLE APP
//  Change the values below, run `npm run build`, deploy. That's it.
// ---------------------------------------------------------------
export default {
  // Names shown in the header, install prompt and browser tab
  appName: { ar: 'ميزان', en: 'Mizan' },
  tagline: { ar: 'الرواتب والسلف', en: 'Payroll & Advances' },
  businessName: { ar: 'دجاج هيرو', en: 'Hero Chicken' },
  shortName: { ar: 'ميزان', en: 'Mizan' },

  // Logo: an emoji (e.g. '⚖️'), or an image file inside /public (e.g. 'logo.png').
  // For a generic version without a client logo, use an emoji.
  logo: 'logo.png',

  // Money
  currency: { ar: 'ج.م', en: 'EGP' },
  // 'latn' = 1 2 3 , 'arab' = ١ ٢ ٣
  numerals: 'latn',

  // Language: 'ar' (right-to-left) or 'en'. Users can switch inside the app.
  defaultLang: 'ar',

  // Colors (hex). Everything else is derived from these.
  colors: {
    primary: '#1b7a4b', // main green
    primaryDark: '#0e4a2e',
    accent: '#c9982f', // gold
    background: '#f5f1e6',
    ink: '#13241b',
  },

  // Local storage key. Use a different one per client so data never mixes.
  storageKey: 'mizan-hero-chicken-v1',

  // Show a "load sample data" button on the empty screen (great for demos)
  allowDemoData: true,

  // Small credit line in Settings > About. Set show:false to hide.
  credit: { show: true, text: 'أبو إلياس | Abu Elias' },
};
