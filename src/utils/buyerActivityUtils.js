/**
 * @file buyerActivityUtils.js
 * Shared utilities for aggregating buyer interaction activity, intent scores,
 * products of interest, and prefilled WhatsApp follow-up links across
 * Admin Buyer Activity and Accounts (BuyerPipeline).
 */
import { getProductCategorySlug } from '../config.js';
import { isVendorProfile } from './buyerAccess.js';

export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function buildProfileLookupMap(profiles = []) {
  const map = new Map();
  (profiles || []).forEach((p) => {
    if (p?.id) map.set(p.id, p);
    if (p?.email) map.set(String(p.email).toLowerCase(), p);
  });
  return map;
}

export function buildProductLookupMap(products = []) {
  const map = new Map();
  (products || []).forEach((prod) => {
    const pid = String(prod?.id || '').trim();
    if (pid) map.set(pid, prod);
  });
  return map;
}

export function getProductDetails(itemKey, variantCode, productMap) {
  const rawKey = String(itemKey || variantCode || '').trim();
  const pidMatch = rawKey.match(/^[0-9]+/);
  const pid = pidMatch ? pidMatch[0] : rawKey;
  const prod = productMap?.get(pid);

  const title = prod ? prod.title : (itemKey ? `Product #${rawKey}` : 'Banarasi Craft Article');
  const categorySlug = getProductCategorySlug(pid, prod?.category);
  const matchedV = prod?.variants?.find((v) => v.code === variantCode || v.code === rawKey);
  const queryParams = [];
  if (matchedV?.color) {
    queryParams.push(`color=${encodeURIComponent(matchedV.color)}`);
  }
  if (matchedV?.code && matchedV.code !== pid) {
    queryParams.push(`variant=${encodeURIComponent(matchedV.code)}`);
  }
  const queryString = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';
  const url = pid ? `/${categorySlug}/${encodeURIComponent(pid)}${queryString}` : '/catalogue';
  const image = matchedV?.image || prod?.image || null;

  return { title, url, image, pid };
}

export function resolveBuyerInfo(
  userId,
  email,
  phone,
  name,
  business,
  city,
  pincode,
  type,
  profileMap
) {
  const profile = userId
    ? profileMap?.get(userId)
    : (email ? profileMap?.get(String(email).toLowerCase()) : null);

  const buyerName = profile?.full_name || name || profile?.email?.split('@')[0] || 'Buyer / Customer';
  const bName = profile?.business_name || business || 'B2B Client';
  const bCity = profile?.city || city || '';
  const bPincode = profile?.pincode || pincode || '';
  const bEmail = profile?.email || email || '';
  const bPhone = profile?.whatsapp || profile?.whatsapp_number || profile?.phone || phone || '';

  const isVendor =
    isVendorProfile(profile) ||
    profile?.user_type === 'vendor' ||
    profile?.user_type === 'supplier' ||
    profile?.role === 'vendor' ||
    profile?.role === 'supplier' ||
    profile?.buyer_type === 'vendor' ||
    profile?.buyer_type === 'supplier';

  let formattedType = 'Wholesaler';
  if (isVendor) {
    formattedType = 'Vendor';
  } else {
    const rawType = profile?.buyer_type || profile?.price_group || type || 'wholesale';
    const lowerType = String(rawType).toLowerCase();
    if (lowerType.includes('reseller') || lowerType.includes('b2r')) {
      formattedType = 'Reseller';
    } else if (
      lowerType.includes('user') ||
      lowerType.includes('guest') ||
      lowerType.includes('single') ||
      lowerType.includes('d2c')
    ) {
      formattedType = 'User';
    }
  }

  return {
    name: buyerName,
    businessName: bName,
    city: bCity,
    pincode: bPincode,
    location: bCity
      ? (bPincode ? `${bCity} (${bPincode})` : bCity)
      : (bPincode ? `Pincode ${bPincode}` : 'Varanasi, UP'),
    email: bEmail,
    phone: bPhone,
    type: formattedType,
    profile: profile || null,
  };
}

export function getBuyerKey(b) {
  const phoneDigits = String(b?.phone || '').replace(/\D/g, '');
  if (phoneDigits && phoneDigits.length >= 10) {
    return `phone_${phoneDigits.slice(-10)}`;
  }
  if (b?.email && b.email.includes('@')) {
    return `email_${b.email.toLowerCase().trim()}`;
  }
  const cleanName = String(b?.name || 'buyer').toLowerCase().replace(/\s+/g, '_').trim();
  const cleanCity = String(b?.city || '').toLowerCase().trim();
  return `name_${cleanName}_${cleanCity}`;
}

export function buildAllActivities(adminData = {}, profileMap, productMap) {
  const list = [];
  const nowMs = Date.now();

  const favList = adminData.favorites || adminData.favourites || adminData.optional?.favorites || [];
  const cartList = adminData.cartItems || adminData.carts || adminData.optional?.cartItems || [];
  const inqList = adminData.inquiries || adminData.optional?.inquiries || [];
  const dlList = adminData.download_logs || adminData.optional?.download_logs || [];

  favList.forEach((fav) => {
    const b = resolveBuyerInfo(
      fav.user_id,
      fav.user_email,
      fav.phone,
      fav.full_name,
      fav.business_name,
      fav.city,
      fav.pincode,
      undefined,
      profileMap
    );
    const prodInfo = getProductDetails(fav.item_key || fav.product_id, fav.variant_code, productMap);
    list.push({
      id: `fav_${fav.id}`,
      type: 'favourites',
      activityType: 'Favourites',
      date: fav.created_at || new Date().toISOString(),
      buyer: b,
      products: [{ ...prodInfo, qty: 1 }],
    });
  });

  cartList.forEach((cart) => {
    const b = resolveBuyerInfo(
      cart.user_id,
      cart.email,
      cart.phone,
      cart.full_name,
      cart.business_name,
      cart.city,
      cart.pincode,
      undefined,
      profileMap
    );
    const cartDateMs = cart.updated_at
      ? new Date(cart.updated_at).getTime()
      : (cart.created_at ? new Date(cart.created_at).getTime() : nowMs);
    const isAbandoned = (nowMs - cartDateMs) > TWENTY_FOUR_HOURS_MS;
    const activityType = isAbandoned ? 'Abandoned Carts' : 'Shopping Carts';

    let items = [];
    if (Array.isArray(cart.items) && cart.items.length > 0) {
      items = cart.items.map((it) => {
        const info = getProductDetails(
          it.product_group_key || it.item_key || it.product_id,
          it.variant_code,
          productMap
        );
        return { ...info, qty: it.quantity || it.qty || 1 };
      });
    } else {
      const info = getProductDetails(
        cart.product_group_key || cart.item_key || cart.product_id,
        cart.variant_code,
        productMap
      );
      items = [{ ...info, qty: cart.quantity || cart.qty || 1 }];
    }

    list.push({
      id: `cart_${cart.id}`,
      type: isAbandoned ? 'abandoned' : 'cart',
      activityType,
      date: cart.updated_at || cart.created_at || new Date().toISOString(),
      buyer: b,
      products: items,
    });
  });

  inqList.forEach((inq) => {
    const b = resolveBuyerInfo(
      inq.user_id,
      inq.email,
      inq.phone,
      inq.buyer_name || inq.full_name,
      inq.business_name,
      inq.city,
      inq.pincode,
      undefined,
      profileMap
    );
    let items = [];
    if (Array.isArray(inq.items) && inq.items.length > 0) {
      items = inq.items.map((it) => {
        const info = getProductDetails(it.item_key || it.product_id, it.variant_code, productMap);
        return { ...info, qty: it.quantity || it.qty || 1 };
      });
    } else {
      const info = getProductDetails(inq.item_key || inq.product_id, inq.variant_code, productMap);
      items = [{ ...info, qty: inq.quantity || inq.qty || 1 }];
    }

    list.push({
      id: `inq_${inq.id}`,
      type: 'enquiry',
      activityType: 'Enquiry',
      date: inq.created_at || new Date().toISOString(),
      buyer: b,
      products: items,
      message: inq.message || '',
    });
  });

  dlList.forEach((dl) => {
    const b = resolveBuyerInfo(
      dl.user_id,
      dl.user_email,
      dl.phone,
      dl.full_name,
      dl.business_name,
      dl.city,
      dl.pincode,
      undefined,
      profileMap
    );
    const prodInfo = getProductDetails(dl.product_id || dl.item_key, dl.variant_code, productMap);
    list.push({
      id: `dl_${dl.id}`,
      type: 'download',
      activityType: 'Catalogue Downloads',
      date: dl.downloaded_at || dl.created_at || new Date().toISOString(),
      buyer: b,
      products: [{ ...prodInfo, qty: 1 }],
    });
  });

  return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function buildGroupedBuyers(allActivities = []) {
  const map = new Map();

  allActivities.forEach((act) => {
    const key = getBuyerKey(act.buyer);
    if (!map.has(key)) {
      map.set(key, {
        key,
        buyer: { ...act.buyer },
        lastActive: act.date,
        firstSeen: act.date,
        counts: {
          abandoned: 0,
          cart: 0,
          download: 0,
          favourites: 0,
          enquiry: 0,
          total: 0,
        },
        productsMap: new Map(),
        activities: [],
      });
    }

    const group = map.get(key);
    group.activities.push(act);
    group.counts.total++;

    const actTime = new Date(act.date).getTime();
    if (actTime > new Date(group.lastActive).getTime()) {
      group.lastActive = act.date;
      if (act.buyer.phone && !group.buyer.phone) group.buyer.phone = act.buyer.phone;
      if (act.buyer.email && !group.buyer.email) group.buyer.email = act.buyer.email;
      if (act.buyer.businessName && act.buyer.businessName !== 'B2B Client') {
        group.buyer.businessName = act.buyer.businessName;
      }
    }
    if (actTime < new Date(group.firstSeen).getTime()) {
      group.firstSeen = act.date;
    }

    if (act.activityType === 'Abandoned Carts') group.counts.abandoned++;
    else if (act.activityType === 'Shopping Carts') group.counts.cart++;
    else if (act.activityType === 'Catalogue Downloads') group.counts.download++;
    else if (act.activityType === 'Favourites') group.counts.favourites++;
    else if (act.activityType === 'Enquiry') group.counts.enquiry++;

    act.products.forEach((p) => {
      const pKey = p.pid || p.title;
      if (!group.productsMap.has(pKey)) {
        group.productsMap.set(pKey, { ...p });
      } else {
        const ex = group.productsMap.get(pKey);
        ex.qty = (ex.qty || 1) + (p.qty || 1);
      }
    });
  });

  return Array.from(map.values()).map((g) => {
    g.products = Array.from(g.productsMap.values());
    g.activities.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const cartQty = g.activities.reduce((sum, act) => {
      if (
        act.activityType === 'Shopping Carts' ||
        act.activityType === 'Abandoned Carts' ||
        act.type === 'cart' ||
        act.type === 'abandoned'
      ) {
        return sum + act.products.reduce((pSum, p) => pSum + (Number(p.qty) || 1), 0);
      }
      return sum;
    }, 0);

    const totalProdQty = g.products.reduce((sum, p) => sum + (Number(p.qty) || 1), 0);

    g.totalCartQty = cartQty > 0 ? cartQty : (g.counts.cart > 0 || g.counts.abandoned > 0 ? totalProdQty : 0);
    g.totalQty = totalProdQty;
    g.totalActivities = g.counts.total;

    g.intentScore =
      (g.counts.abandoned * 100) +
      (g.counts.enquiry * 80) +
      (g.counts.cart * 50) +
      (g.counts.download * 20) +
      (g.counts.favourites * 5);

    g.isHighActivity = g.totalCartQty >= 5 || g.totalActivities >= 4 || g.totalQty >= 5;

    return g;
  });
}

export function buildGroupedBuyerIndex(groupedBuyers = []) {
  const byUserId = new Map();
  const byKey = new Map();
  const byPhone = new Map();
  const byEmail = new Map();

  groupedBuyers.forEach((g) => {
    byKey.set(g.key, g);
    if (g.buyer?.profile?.id) byUserId.set(g.buyer.profile.id, g);

    const phoneDigits = String(g.buyer?.phone || '').replace(/\D/g, '');
    if (phoneDigits.length >= 10) {
      byPhone.set(phoneDigits.slice(-10), g);
    }
    if (g.buyer?.email && g.buyer.email.includes('@')) {
      byEmail.set(g.buyer.email.toLowerCase().trim(), g);
    }
  });

  return { byUserId, byKey, byPhone, byEmail };
}

export function lookupGroupedBuyerForProfile(profile, index) {
  if (!profile || !index) return null;
  if (profile.id && index.byUserId.has(profile.id)) {
    return index.byUserId.get(profile.id);
  }
  const phone = profile.whatsapp || profile.whatsapp_number || profile.phone || '';
  const phoneDigits = String(phone).replace(/\D/g, '');
  if (phoneDigits.length >= 10 && index.byPhone.has(phoneDigits.slice(-10))) {
    return index.byPhone.get(phoneDigits.slice(-10));
  }
  if (profile.email && index.byEmail.has(String(profile.email).toLowerCase().trim())) {
    return index.byEmail.get(String(profile.email).toLowerCase().trim());
  }
  const fallbackKey = getBuyerKey({
    phone,
    email: profile.email,
    name: profile.full_name || profile.business_name,
    city: profile.city,
  });
  return index.byKey.get(fallbackKey) || null;
}

export function formatActivityTimeClean(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.round(diffMs / (60 * 1000));
  const diffHours = Math.round(diffMs / (60 * 60 * 1000));

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24 && d.getDate() === now.getDate()) {
    return `Today, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function getWhatsAppUrl(phone, text) {
  if (!phone) return null;
  const clean = String(phone).replace(/\D/g, '');
  if (!clean) return null;
  const full = clean.length === 10 ? `91${clean}` : clean;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function getGroupedWhatsAppUrl(group, fallbackProfile = null) {
  const b = group?.buyer;
  const phone = b?.phone || fallbackProfile?.whatsapp || fallbackProfile?.whatsapp_number || fallbackProfile?.phone || '';
  if (!phone) return null;

  const name = b?.name || fallbackProfile?.full_name || fallbackProfile?.business_name || 'there';
  if (!group) {
    return getWhatsAppUrl(phone, `Hello ${name}, greetings from Weave365 Admin team!`);
  }

  const topProd = group.products?.[0]?.title || 'our collection';
  const cartQtyText = group.totalCartQty > 1 ? ` (${group.totalCartQty} items)` : '';
  let msg = '';

  if (group.counts.abandoned > 0 || group.totalCartQty >= 5) {
    msg = `Hello ${name}, this is Weave 365 Varanasi Weaver Facility. We noticed your wholesale cart${cartQtyText} including ${topProd}. We provide direct weaver bulk pricing and express parcel dispatch. Would you like assistance confirming your parcel?`;
  } else if (group.counts.download > 0) {
    msg = `Hello ${name}, this is Weave 365 Varanasi Handloom. We noticed you downloaded our latest wholesale catalogues. Are you looking for sarees, suits, or custom weave collections for your store?`;
  } else if (group.counts.enquiry > 0) {
    msg = `Hello ${name}, this is Weave 365. Regarding your wholesale enquiry on our store, our sourcing desk is available to assist you.`;
  } else {
    msg = `Hello ${name}, this is Weave 365 Varanasi Handloom. We noticed your interest in ${topProd} on our B2B wholesale platform. How can we assist your business today?`;
  }
  return getWhatsAppUrl(phone, msg);
}

export function getActivityBadgeClass(type) {
  switch (type) {
    case 'Favourites': return 'badge-activity-favourites';
    case 'Enquiry': return 'badge-activity-enquiry';
    case 'Abandoned Carts': return 'badge-activity-abandoned';
    case 'Shopping Carts': return 'badge-activity-shopping';
    case 'Catalogue Downloads': return 'badge-activity-download';
    default: return 'badge-activity-default';
  }
}

export function formatIntentSummaryText(group) {
  if (!group) return '';
  const parts = [];
  if (group.totalCartQty >= 5) parts.push(`${group.totalCartQty} in cart`);
  else if (group.counts.cart > 0) parts.push(`Active cart (${group.counts.cart})`);
  if (group.counts.abandoned > 0) parts.push(`Abandoned (${group.counts.abandoned})`);
  if (group.counts.download > 0) parts.push(`${group.counts.download} DLs`);
  if (group.counts.enquiry > 0) parts.push(`Enquiry (${group.counts.enquiry})`);
  if (group.counts.favourites > 0) parts.push(`${group.counts.favourites} Favs`);
  return parts.join(', ');
}
