/**
 * @file profileCompletion.js
 * @description Calculates progressive profile completion percentage and step-by-step
 * milestones for Customer, Business, and Vendor accounts.
 */

import { detectAccountCategory } from './buyerAccess.js';

function cleanDigits(val) {
  return String(val || '').replace(/\D/g, '').slice(0, 15);
}

function hasText(val, minLen = 1) {
  return String(val || '').trim().length >= minLen;
}

/**
 * Normalizes user + buyerProfile into a flat inspection object.
 */
function extractFields(user, buyerProfile) {
  const meta = user?.user_metadata || {};
  const metaBp = meta.buyer_profile || {};
  const p = buyerProfile || metaBp || {};
  const q =
    (typeof p.qualification === 'object' && p.qualification) ||
    (typeof metaBp.qualification === 'object' && metaBp.qualification) ||
    (typeof meta.qualification === 'object' && meta.qualification) ||
    {};

  const fullName = p.full_name || meta.full_name || meta.name || q.contact_person || '';
  const email = user?.email || p.email || meta.email || q.business_email || '';
  const phone = cleanDigits(p.whatsapp_number || p.whatsapp || p.phone || user?.phone || q.phone || '');
  const businessName = p.business_name || q.business_name || q.vendorBusinessName || q.supplierBusinessName || '';
  const city = p.city || p.location_city || q.location_city || '';
  const state = p.state || '';
  const pincode = String(p.pincode || p.postal_code || '').replace(/[^a-zA-Z0-9\s-]/g, '').trim();
  const country = p.country || '';
  const socialHandle = p.social_handle || p.socialHandle || q.instagram || '';
  const website = p.website || q.ecommerce_website || '';
  const interestedCategories = Array.isArray(p.interested_categories) ? p.interested_categories : [];

  return {
    fullName,
    email,
    phone,
    businessName,
    city,
    state,
    pincode,
    country,
    socialHandle,
    website,
    interestedCategories,
    q,
  };
}

/**
 * Computes profile completion percentage (0-100), completed steps, and remaining steps.
 *
 * @param {object|null} user
 * @param {object|null} buyerProfile
 * @returns {{
 *   category: 'customer'|'business'|'vendor',
 *   percentage: number,
 *   remainingPercentage: number,
 *   isComplete: boolean,
 *   steps: Array<{id: string, label: string, description: string, points: number, completed: boolean, sectionKey: string}>,
 *   completedSteps: Array,
 *   pendingSteps: Array,
 *   nextStep: object|null
 * }}
 */
export function calculateProfileCompletion(user, buyerProfile) {
  const detected = detectAccountCategory(user, buyerProfile);
  const category =
    detected === 'vendor' || detected === 'supplier'
      ? 'vendor'
      : detected === 'reseller'
        ? 'business'
        : 'customer';
  const f = extractFields(user, buyerProfile);
  const q = f.q || {};

  let steps = [];

  if (category === 'business') {
    const basicsDone = hasText(f.fullName) && hasText(f.businessName) && hasText(f.email) && f.phone.length >= 6;
    const locationDone = hasText(f.city) && hasText(f.state) && f.pincode.length >= 3 && hasText(f.country);
    const presenceDone = hasText(f.socialHandle) || hasText(f.website);
    const qualDone =
      hasText(q.business_type) &&
      hasText(q.business_experience || q.experience) &&
      hasText(q.monthly_budget) &&
      Array.isArray(q.sales_channels) &&
      q.sales_channels.length > 0 &&
      hasText(q.purchase_intent);

    steps = [
      {
        id: 'account_basics',
        label: 'Account & Business Basics',
        description: 'Name, business name, email & WhatsApp number',
        points: 35,
        completed: basicsDone,
        sectionKey: 'basics',
      },
      {
        id: 'location',
        label: 'Business Location',
        description: 'City, state, pincode & country for GST & shipping',
        points: 25,
        completed: locationDone,
        sectionKey: 'location',
      },
      {
        id: 'online_presence',
        label: 'Social / Website Presence',
        description: 'Instagram handle or store website',
        points: 15,
        completed: presenceDone,
        sectionKey: 'presence',
      },
      {
        id: 'business_qualification',
        label: 'Wholesale Preferences',
        description: 'Business type, experience, monthly budget & sales channels',
        points: 25,
        completed: qualDone,
        sectionKey: 'qualification',
      },
    ];
  } else if (category === 'vendor' || category === 'supplier') {
    const basicsDone = hasText(f.fullName) && hasText(f.businessName) && hasText(f.email) && f.phone.length >= 6;
    const locationDone = hasText(f.city) && hasText(f.state) && f.pincode.length >= 3 && hasText(f.country);
    const detailsDone =
      hasText(q.business_type) &&
      hasText(q.business_experience || q.experience) &&
      hasText(q.wholesale_price_range);
    const capabilitiesDone =
      Array.isArray(q.supplied_products) &&
      q.supplied_products.length > 0 &&
      Array.isArray(q.weaving_specialisation) &&
      q.weaving_specialisation.length > 0;

    steps = [
      {
        id: 'account_basics',
        label: 'Account & Firm Basics',
        description: 'Contact person, firm name, email & phone number',
        points: 30,
        completed: basicsDone,
        sectionKey: 'basics',
      },
      {
        id: 'location',
        label: 'Loom / Dispatch Location',
        description: 'City, state, pincode & country for bulk dispatch',
        points: 20,
        completed: locationDone,
        sectionKey: 'location',
      },
      {
        id: 'vendor_details',
        label: 'Business & Pricing Details',
        description: 'Business role, years in industry & wholesale price range',
        points: 25,
        completed: detailsDone,
        sectionKey: 'vendor_details',
      },
      {
        id: 'vendor_capabilities',
        label: 'Products & Supply Capabilities',
        description: 'Supplied products, weaving specialisation & catalogue info',
        points: 25,
        completed: capabilitiesDone,
        sectionKey: 'vendor_capabilities',
      },
    ];
  } else {
    // Customer
    const basicsDone = hasText(f.fullName) && hasText(f.email) && f.phone.length >= 6;
    const locationDone = hasText(f.city) && hasText(f.state) && f.pincode.length >= 3 && hasText(f.country);
    const preferencesDone = f.interestedCategories.length > 0;

    steps = [
      {
        id: 'account_basics',
        label: 'Account Basics',
        description: 'Full name, email & WhatsApp number',
        points: 40,
        completed: basicsDone,
        sectionKey: 'basics',
      },
      {
        id: 'location',
        label: 'Delivery Location',
        description: 'City, state, pincode & country for seamless delivery',
        points: 40,
        completed: locationDone,
        sectionKey: 'location',
      },
      {
        id: 'preferences',
        label: 'Shopping Preferences',
        description: 'Select handloom categories you love',
        points: 20,
        completed: preferencesDone,
        sectionKey: 'preferences',
      },
    ];
  }

  const percentage = Math.min(
    100,
    steps.reduce((sum, step) => sum + (step.completed ? step.points : 0), 0)
  );
  const completedSteps = steps.filter((s) => s.completed);
  const pendingSteps = steps.filter((s) => !s.completed);

  return {
    category,
    percentage,
    remainingPercentage: Math.max(0, 100 - percentage),
    isComplete: percentage >= 100,
    steps,
    completedSteps,
    pendingSteps,
    nextStep: pendingSteps[0] || null,
  };
}
