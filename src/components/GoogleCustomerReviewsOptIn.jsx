'use client';

import { useEffect, useRef } from 'react';

const GCR_MERCHANT_ID = process.env.NEXT_PUBLIC_GOOGLE_MERCHANT_ID;
const GCR_SCRIPT_SRC = 'https://apis.google.com/js/platform.js?onload=renderOptIn';

/**
 * Renders Google Customer Reviews survey opt-in on confirmed paid orders.
 * Strictly no-ops unless NEXT_PUBLIC_GOOGLE_MERCHANT_ID is configured.
 */
export function GoogleCustomerReviewsOptIn({
  orderId,
  email,
  deliveryCountry = 'IN',
  estimatedDeliveryDate,
  products = [],
}) {
  const triggeredOrderRef = useRef(null);

  useEffect(() => {
    const merchantIdNum = Number(GCR_MERCHANT_ID);
    const cleanOrderId = String(orderId || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanCountry = String(deliveryCountry || 'IN').trim().toUpperCase().slice(0, 2);
    const cleanDate = String(estimatedDeliveryDate || '').trim();

    if (
      typeof window === 'undefined' ||
      !Number.isFinite(merchantIdNum) ||
      merchantIdNum <= 0 ||
      !cleanOrderId ||
      !cleanEmail ||
      !/^[A-Z]{2}$/.test(cleanCountry) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)
    ) {
      return;
    }

    if (triggeredOrderRef.current === cleanOrderId) return;
    triggeredOrderRef.current = cleanOrderId;

    const payload = {
      merchant_id: merchantIdNum,
      order_id: cleanOrderId,
      email: cleanEmail,
      delivery_country: cleanCountry,
      estimated_delivery_date: cleanDate,
    };

    const normalizedProducts = Array.isArray(products)
      ? products.filter((p) => p?.gtin).map((p) => ({ gtin: String(p.gtin) }))
      : [];
    if (normalizedProducts.length > 0) {
      payload.products = normalizedProducts;
    }

    const runOptIn = () => {
      if (!window.gapi?.load) return;
      window.gapi.load('surveyoptin', () => {
        window.gapi.surveyoptin.render(payload);
      });
    };

    if (window.gapi?.load) {
      runOptIn();
      return;
    }

    window.renderOptIn = runOptIn;

    const existing = document.querySelector(`script[src="${GCR_SCRIPT_SRC}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.src = GCR_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
  }, [orderId, email, deliveryCountry, estimatedDeliveryDate, products]);

  return null;
}

export default GoogleCustomerReviewsOptIn;
