/**
 * @file cspConfig.js
 * @description Single source of truth for Content-Security-Policy directives,
 * shared by both `next.config.js` and `proxy.js` so headers never drift.
 */

export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://www.paypalobjects.com https://*.paypalobjects.com https://www.googletagmanager.com https://www.google-analytics.com https://static.cloudflareinsights.com https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.supabase.co https://sdk.cashfree.com https://*.paypal.com https://*.paypalobjects.com https://assets.weave365.com https://drive.google.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://www.googletagmanager.com https://www.google-analytics.com https://www.gstatic.com",
  "media-src 'self' data: blob: https://assets.weave365.com",
  "connect-src 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://c.paypal.com https://*.supabase.co wss://*.supabase.co https://assets.weave365.com https://www.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://api.resend.com https://cloudflareinsights.com https://*.cloudflareinsights.com https://apis.google.com https://www.google.com",
  "frame-src 'self' https://sdk.cashfree.com https://*.cashfree.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com https://*.sandbox.paypal.com https://*.paypalobjects.com https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app https://www.youtube.com https://player.vimeo.com https://apis.google.com https://www.google.com",
  "frame-ancestors 'self' https://ecom-template-1-tau.vercel.app https://50k-gamma.vercel.app https://e-com-template-3.vercel.app",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://*.paypal.com https://*.sandbox.paypal.com",
].join('; ');
