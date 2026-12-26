import { siteUrl } from '../config.js';
import { BUSINESS_FACTS } from '../data/businessFacts.js';

export default function SchemaMarkup() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: BUSINESS_FACTS.brandName,
        legalName: BUSINESS_FACTS.legalName,
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: `${siteUrl}${BUSINESS_FACTS.brandMedia.logo.path}`,
          width: BUSINESS_FACTS.brandMedia.logo.width,
          height: BUSINESS_FACTS.brandMedia.logo.height,
        },
        description:
          "Weave 365 is India's trusted B2B wholesale platform for authentic Banarasi sarees, suits, lehengas, dupattas and ghararas sourced directly from Varanasi weavers.",
        address: {
          "@type": "PostalAddress",
          ...BUSINESS_FACTS.address,
        },
        contactPoint: {
          "@type": "ContactPoint",
          telephone: BUSINESS_FACTS.contact.phone,
          contactType: "customer service",
          availableLanguage: BUSINESS_FACTS.contact.availableLanguages,
          hoursAvailable: BUSINESS_FACTS.openingHoursSpecification,
        },
        email: BUSINESS_FACTS.contact.email,
        sameAs: BUSINESS_FACTS.socialProfiles,
        knowsAbout: BUSINESS_FACTS.knowsAbout,
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: BUSINESS_FACTS.brandName,
        alternateName: BUSINESS_FACTS.alternateNames,
        publisher: {
          "@id": `${siteUrl}/#organization`,
        },
      },
      {
        "@type": "Store",
        "@id": `${siteUrl}/#store`,
        name: `${BUSINESS_FACTS.brandName} Wholesale`,
        url: siteUrl,
        image: `${siteUrl}${BUSINESS_FACTS.brandMedia.ogImage.path}`,
        description:
          "Wholesale Banarasi sarees, suits, lehengas, dupattas and ghararas for B2B buyers, resellers, boutiques and global importers across India and 25+ countries.",
        telephone: BUSINESS_FACTS.contact.phone,
        email: BUSINESS_FACTS.contact.email,
        priceRange: BUSINESS_FACTS.payments.priceRange,
        currenciesAccepted: BUSINESS_FACTS.payments.currenciesAccepted,
        paymentAccepted: BUSINESS_FACTS.payments.paymentAccepted,
        address: {
          "@type": "PostalAddress",
          ...BUSINESS_FACTS.address,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: BUSINESS_FACTS.geo.latitude,
          longitude: BUSINESS_FACTS.geo.longitude,
        },
        openingHoursSpecification: BUSINESS_FACTS.openingHoursSpecification,
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Banarasi Saree Catalogue",
          itemListElement: [
            {
              "@type": "OfferCatalog",
              name: "Banarasi Sarees",
              url: `${siteUrl}/sarees`,
            },
            {
              "@type": "OfferCatalog",
              name: "Suits",
              url: `${siteUrl}/suits`,
            },
            {
              "@type": "OfferCatalog",
              name: "Lehengas",
              url: `${siteUrl}/lehengas`,
            },
            {
              "@type": "OfferCatalog",
              name: "Dupattas",
              url: `${siteUrl}/dupattas`,
            },
            {
              "@type": "OfferCatalog",
              name: "Ghararas",
              url: `${siteUrl}/ghararas`,
            },
            {
              "@type": "OfferCatalog",
              name: "Under 999",
              url: `${siteUrl}/under-999`,
            },
          ],
        },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
