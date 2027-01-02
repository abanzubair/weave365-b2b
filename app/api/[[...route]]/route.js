/**
 * @file Single Catch-All Edge API Router for Cloudflare Pages
 * Consolidates all API endpoints into a single Edge Function bundle
 * to comply with Cloudflare Pages Worker 3 MiB size limit.
 */

import { registerEdgeBindings } from '../../../src/utils/registerEdgeBindings.js';

registerEdgeBindings();

// Import handler logic
import { POST as contactPost } from './contactHandler.js';
import { GET as handleAdminAnalyticsGet } from './analytics/adminAnalyticsHandler.js';
import { GET as imageGet } from './imageHandler.js';
import { POST as inquiryNotificationPost } from './inquiryNotificationHandler.js';
import { POST as uploadPost } from './uploadHandler.js';
import { GET as storefrontGet, POST as storefrontPost } from './storefrontHandler.js';
import { GET as googleShoppingGet } from './googleShoppingHandler.js';
import { GET as vendorRegistrationGet, POST as vendorRegistrationPost } from './vendorRegistrationHandler.js';
import { POST as adminSyncPost } from './adminSyncHandler.js';
import { POST as checkEmailPost } from './checkEmailHandler.js';
import { POST as orderPost } from './orderHandler.js';
import { generateSitemapXml } from './sitemapHandler.js';
import { GET as catalogGet } from './catalogHandler.js';
import { handleDeveloperApiGet, handleDeveloperApiPost } from './developerApiHandler.js';
import { GET as countryPricingGet, POST as countryPricingPost } from './countryPricingHandler.js';
import { GET as shippingRatesGet, POST as shippingRatesPost } from './shippingRatesHandler.js';
import {
  handleCreateOrder as cashfreeCreateOrder,
  handleVerifyOrder as cashfreeVerifyOrder,
  handleWebhook as cashfreeWebhook,
  handleCancelOrder as cashfreeCancelOrder,
} from './cashfreeHandler.js';
import {
  handleSellerProductGet,
  handleSellerProductPost,
  handleAdminSellerProductPatch,
} from './sellerProductHandler.js';
import {
  handleCreateOrder as phonepeCreateOrder,
  handleVerifyOrder as phonepeVerifyOrder,
  handleWebhook as phonepeWebhook,
} from './phonepeHandler.js';
import {
  handleClientToken as paypalClientToken,
  handleCreateOrder as paypalCreateOrder,
  handleCaptureOrder as paypalCaptureOrder,
  handleOrderStatus as paypalOrderStatus,
  handleCancelOrder as paypalCancelOrder,
  handleWebhook as paypalWebhook,
} from './paypalHandler.js';
import {
  handleCreateOrder as bankTransferCreateOrder,
  handleSubmitProof as bankTransferSubmitProof,
} from './bankTransferHandler.js';
import {
  handleAdminCouponsGet,
  handleAdminCouponsPost,
  handleAdminCouponsDelete,
  handleValidateCoupon,
} from './couponsHandler.js';
import { GET as presenceGet, POST as presencePost } from './presenceHandler.js';
import { POST as chatPost } from './chatHandler.js';
import { GET as userBootstrapGet } from './userBootstrapHandler.js';
import { handleAdminProductsRequest } from './adminProductsHandler.js';
import { handleVendorStockGet, handleVendorStockPatch } from './vendorStockHandler.js';
import { handleAdminCodAction } from './adminCodHandler.js';

export async function GET(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  if (routeArray[0] === 'v1' || routeArray[0] === 'developer') {
    return handleDeveloperApiGet(request, routeArray);
  }
  if (routeArray[0] === 'admin' && routeArray[1] === 'products') {
    return handleAdminProductsRequest(request, routeArray);
  }

  if (routeKey === 'admin/analytics') return handleAdminAnalyticsGet(request);
  if (routeKey === 'admin/coupons' || routeKey === 'coupons') return handleAdminCouponsGet(request);
  if (routeKey === 'admin/presence' || routeKey === 'admin/users-presence') return presenceGet(request);
  if (routeKey === 'seller/products' || routeKey === 'seller-products') return handleSellerProductGet(request);
  if (routeKey === 'sitemap.xml' || routeKey === 'sitemap') return generateSitemapXml(request);
  if (routeKey === 'catalog') return catalogGet(request);
  if (routeKey === 'country-pricing' || routeKey === 'countries') return countryPricingGet(request);
  if (routeKey === 'shipping-rates' || routeKey === 'admin/shipping-rates') return shippingRatesGet(request);
  if (routeKey === 'image') return imageGet(request);
  if (routeKey === 'storefront') return storefrontGet(request);
  if (routeKey === 'feed/google-shopping') return googleShoppingGet(request);
  if (routeKey === 'vendor-registration') return vendorRegistrationGet(request);
  if (routeKey === 'vendor/stock') return handleVendorStockGet(request);
  if (routeKey === 'user-bootstrap') return userBootstrapGet(request);
  if (routeKey === 'cashfree/webhook') return Response.json({ status: 'active', service: 'cashfree-webhook' }, { status: 200 });
  if (routeKey === 'phonepe/webhook') return Response.json({ status: 'active', service: 'phonepe-webhook' }, { status: 200 });
  if (routeKey === 'paypal/webhook') return Response.json({ status: 'active', service: 'paypal-webhook' }, { status: 200 });
  if (routeKey === 'paypal/client-token') return paypalClientToken(request);
  if (routeKey === 'paypal/order-status') return paypalOrderStatus(request);

  return Response.json({ error: `GET /api/${routeKey} Not Found` }, { status: 404 });
}

export async function POST(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  if (routeArray[0] === 'v1' || routeArray[0] === 'developer') {
    return handleDeveloperApiPost(request, routeArray);
  }
  if (routeArray[0] === 'admin' && routeArray[1] === 'products') {
    return handleAdminProductsRequest(request, routeArray);
  }

  if (routeKey === 'admin/coupons') return handleAdminCouponsPost(request);
  if (routeKey === 'admin/orders/cod-action') return handleAdminCodAction(request);
  if (routeKey === 'coupons/validate' || routeKey === 'coupon/validate') return handleValidateCoupon(request);
  if (routeKey === 'seller/products' || routeKey === 'seller-products') return handleSellerProductPost(request);
  if (routeKey === 'admin/seller-products') return handleAdminSellerProductPatch(request);
  if (routeKey === 'orders' || routeKey === 'order') return orderPost(request);
  if (routeKey === 'cashfree/create-order') return cashfreeCreateOrder(request);
  if (routeKey === 'cashfree/cancel-order') return cashfreeCancelOrder(request);
  if (routeKey === 'cashfree/verify-order') return cashfreeVerifyOrder(request);
  if (routeKey === 'cashfree/webhook') return cashfreeWebhook(request);
  if (routeKey === 'phonepe/create-order') return phonepeCreateOrder(request);
  if (routeKey === 'phonepe/verify-order') return phonepeVerifyOrder(request);
  if (routeKey === 'phonepe/webhook') return phonepeWebhook(request);
  if (routeKey === 'paypal/client-token') return paypalClientToken(request);
  if (routeKey === 'paypal/create-order') return paypalCreateOrder(request);
  if (routeKey === 'paypal/capture-order') return paypalCaptureOrder(request);
  if (routeKey === 'paypal/cancel-order') return paypalCancelOrder(request);
  if (routeKey === 'paypal/webhook') return paypalWebhook(request);
  if (routeKey === 'bank-transfer/create-order') return bankTransferCreateOrder(request);
  if (routeKey === 'bank-transfer/submit-proof') return bankTransferSubmitProof(request);
  if (routeKey === 'country-pricing' || routeKey === 'admin/country-pricing') return countryPricingPost(request);
  if (routeKey === 'shipping-rates' || routeKey === 'admin/shipping-rates') return shippingRatesPost(request);
  if (routeKey === 'contact') return contactPost(request);
  if (routeKey === 'inquiry-notification') return inquiryNotificationPost(request);
  if (routeKey === 'upload') return uploadPost(request);
  if (routeKey === 'storefront') return storefrontPost(request);
  if (routeKey === 'vendor-registration') return vendorRegistrationPost(request);
  if (routeKey === 'admin/sync') return adminSyncPost(request);
  if (routeKey === 'check-email' || routeKey === 'auth/check-email') return checkEmailPost(request);
  if (routeKey === 'presence' || routeKey === 'admin/presence') return presencePost(request);
  if (routeKey === 'chat') return chatPost(request);
  return Response.json({ error: `POST /api/${routeKey} Not Found` }, { status: 404 });
}

export async function DELETE(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  if (routeArray[0] === 'admin' && routeArray[1] === 'products') {
    return handleAdminProductsRequest(request, routeArray);
  }
  if (routeKey === 'admin/coupons') return handleAdminCouponsDelete(request);

  return Response.json({ error: `DELETE /api/${routeKey} Not Found` }, { status: 404 });
}

export async function PATCH(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  if (routeArray[0] === 'admin' && routeArray[1] === 'products') {
    return handleAdminProductsRequest(request, routeArray);
  }
  if (routeKey === 'admin/seller-products' || routeKey === 'seller/products' || routeKey === 'seller-products') {
    return handleAdminSellerProductPatch(request);
  }
  if (routeKey === 'vendor/stock') return handleVendorStockPatch(request);

  return Response.json({ error: `PATCH /api/${routeKey} Not Found` }, { status: 404 });
}

export async function PUT(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  if (routeArray[0] === 'admin' && routeArray[1] === 'products') {
    return handleAdminProductsRequest(request, routeArray);
  }

  return Response.json({ error: `PUT /api/${routeKey} Not Found` }, { status: 404 });
}

const ALLOWED_ADMIN_ORIGINS = [
  'https://www.weave365.com',
  'https://weave365.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

export async function OPTIONS(request, { params }) {
  const resolvedParams = await params;
  const routeArray = resolvedParams?.route || [];
  const routeKey = routeArray.join('/');

  // If route is under admin, restrict CORS to allowed origins
  if (routeArray[0] === 'admin' || routeKey.startsWith('admin/')) {
    const origin = request?.headers?.get('origin');
    const isAllowed = origin && (ALLOWED_ADMIN_ORIGINS.includes(origin) || origin.endsWith('.weave365.com'));
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.weave365.com',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Vary': 'Origin',
      },
    });
  }

  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
    },
  });
}
