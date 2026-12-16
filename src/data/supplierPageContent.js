/**
 * @file supplierPageContent.js
 * @description Single source of truth for English (/sell-banarasi-sarees) and
 * Devanagari Hindi (/hi/sell-banarasi-sarees) supplier onboarding content and FAQs.
 * Preserves all exact commercial terms (₹0 fee, 2-day post-delivery direct bank payout,
 * 3-day Varanasi hub dispatch, 3 supplier responsibilities, and zero exclusivity)
 * and guarantees strict FAQPage JSON-LD parity.
 */

export const SUPPLIER_FAQS_EN = [
  {
    q: 'Is supplier registration free on Weave 365?',
    a: 'Yes. Supplier registration on Weave 365 is completely free. There is no joining fee, monthly subscription, or yearly renewal charge.',
  },
  {
    q: 'Do I have to list my entire collection on Weave 365?',
    a: 'No. You do not need to list your entire collection. You can list only selected products on Weave 365. Simply share product photos and details—we handle the rest of the listing work, and you only sell the stock you have available.',
  },
  {
    q: 'Can I supply Banarasi suits, lehengas, and dupattas along with sarees?',
    a: 'Yes. Along with Banarasi sarees, you can list unstitched Banarasi suits, dress materials, bridal lehengas, silk dupattas, stoles, and running Banarasi or Mashru fabrics. Simply share photos and specifications of the products you want to sell.',
  },
  {
    q: 'Will my collection appear in the online catalog without paid ads?',
    a: 'Yes. Your approved products are shown in the Weave 365 online catalog at ₹0 listing or promotion fee. Unlike marketplaces, you do not have to pay for ads to rank your products higher. Simply share product photos and details—we add them to our catalog for buyers across India and 25+ countries. If your pricing is competitive, buyer orders naturally increase because Weave 365 highlights products based on buyer demand and price at zero extra ad cost.',
  },
  {
    q: 'Do I have to manage customer returns like on consumer marketplaces?',
    a: 'No. Weave 365 handles customer-facing change-of-mind returns and cancellations. Your responsibility is to check quality and dispatch the exact product shown in your shared photo to our Varanasi hub. Verified quality defects or wrong items sent by the supplier follow a separate claim review process.',
  },
  {
    q: 'Who handles NDR and RTO?',
    a: 'You are not burdened with customer-side NDR follow-ups. All applicable RTO rules and commercial terms are clearly communicated before you confirm an order, so there are no surprise deductions.',
  },
  {
    q: 'How does GST and invoicing work?',
    a: 'GST billing rules depend on your business setup and order type. Weave 365 provides GST invoices for its applicable transactions, and any GST obligation on your own sale depends on your GST registration and business structure. Our Varanasi team guides both GST-registered and non-GST suppliers clearly during onboarding.',
  },
  {
    q: 'Can I continue selling to my existing offline buyers and mandi dealers?',
    a: 'Yes. There is zero exclusivity lock-in. You can continue your existing Varanasi gaddi, mandi wholesale, exhibition, and WhatsApp business exactly as before while using Weave 365 as an additional B2B and export sales channel.',
  },
  {
    q: 'How is supplying through Weave 365 different from selling on marketplaces?',
    a: 'On open marketplaces, sellers face 15%–28% commissions, paid ad wars, and 18%–35% reverse return/RTO penalties. On Weave 365, you are not left alone to fight ad algorithms—your approved stock is curated directly for verified B2B boutiques, wholesalers, resellers, and export buyers at ₹0 monthly fee while we handle cataloging, sales, and fulfilment.',
  },
  {
    q: 'Why should I sell my Banarasi collection through Weave 365?',
    a: 'Because you do not have to build your own online store, hire a catalog team, or bring buyers on your own. You simply quality-check your Banarasi products and dispatch confirmed orders to our Varanasi hub—Weave 365 handles cataloging, buyer matching, and domestic/international fulfilment alongside your existing offline business.',
  },
  {
    q: 'When and how do suppliers receive payment?',
    a: 'Your payment is cleared directly into your bank account 2 days after successful order delivery—with no 30–90 day local credit (udhaar) cycle and no hidden marketplace deductions.',
  },
  {
    q: 'Where is the Weave 365 Varanasi office and hub located? Can I visit with samples?',
    a: 'Yes. Weave 365 (Nexrize Ventures) has its registered office and operations hub right in Varanasi at Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh. You can call or WhatsApp +91 9919101369 to schedule an appointment for sample review and in-person onboarding.',
  },
  {
    q: 'Can individual weavers (bunkars), master weavers, or co-operative societies join?',
    a: 'Yes. Whether you are an independent weaver (bunkar), master weaver (karkhanedar), weaving cluster in Madanpura, Pilikothi, Lohta, Jaitpura, or Lallapura, or a registered handloom co-operative society—you can register free with ready stock or custom weaving capacity.',
  },
  {
    q: 'Do you accept only pure handloom, or semi-handloom and powerloom Banarasi stock too?',
    a: 'Weave 365 accepts pure handloom Banarasi weaves (Katan Silk, Kadhwa, Meenakari, Kora Organza, Khaddi Georgette) as well as high-quality semi-handloom and powerloom Banarasi sarees, suits, dupattas, and lehengas—as long as fabric and weave specifications are disclosed accurately.',
  },
  {
    q: 'Can small weavers without GST registration join Weave 365?',
    a: 'Yes. Even if you do not currently have a GST registration, you can register free—simply select "No" on the GST question in the signup form. Our Varanasi onboarding team will guide you on applicable billing and onboarding terms.',
  },
];

export const SUPPLIER_FAQS_HI = [
  {
    q: 'क्या Weave 365 पर सप्लायर रजिस्ट्रेशन फ्री है?',
    a: 'हाँ। Weave 365 पर सप्लायर और बुनकर रजिस्ट्रेशन बिल्कुल फ्री है। कोई जॉइनिंग फीस, मासिक सब्सक्रिप्शन या सालाना चार्ज नहीं है।',
  },
  {
    q: 'क्या मुझे अपना पूरा कलेक्शन Weave 365 पर लिस्ट करना होगा?',
    a: 'नहीं। आपको अपना पूरा कलेक्शन लिस्ट करने की ज़रूरत नहीं है। आप अपने चुने हुए प्रोडक्ट्स ही Weave 365 पर लिस्ट कर सकते हैं—बस प्रोडक्ट की फोटो और विवरण शेयर करें, बाकी लिस्टिंग का काम हम करेंगे। जितना स्टॉक उपलब्ध होगा, उतना ही आप बेच सकते हैं।',
  },
  {
    q: 'क्या मैं साड़ी के साथ बनारसी सूट, लहंगा और दुपट्टा भी सप्लाई कर सकता हूँ?',
    a: 'हाँ। बनारसी साड़ियों के साथ आप अनस्टिच्ड बनारसी सूट, ड्रेस मटेरियल, ब्राइडल लहंगे, सिल्क दुपट्टे, स्टोल और बनारसी या मशरू रनिंग फैब्रिक भी लिस्ट कर सकते हैं। बस जो प्रोडक्ट आप बेचना चाहते हैं, उनकी फोटो और विवरण शेयर करें।',
  },
  {
    q: 'क्या बिना पेड ऐड के मेरा कलेक्शन ऑनलाइन कैटलॉग में दिखेगा?',
    a: 'हाँ। आपके अप्रूव्ड प्रोडक्ट्स Weave 365 के ऑनलाइन कैटलॉग में ₹0 लिस्टिंग और प्रमोशन फीस पर दिखाए जाते हैं। मार्केटप्लेस की तरह प्रोडक्ट ऊपर दिखाने के लिए अलग से पेड ऐड नहीं चलाना पड़ता। यदि आपके रेट प्रतिस्पर्धी हैं, तो ग्राहक की मांग और कीमत के आधार पर Weave 365 प्रोडक्ट्स को अपने-आप प्रमोट करता है—बिना किसी अतिरिक्त ऐड खर्च के।',
  },
  {
    q: 'क्या मुझे मार्केटप्लेस की तरह कस्टमर रिटर्न संभालने पड़ेंगे?',
    a: 'नहीं। कस्टमर रिटर्न और कैंसिलेशन का काम Weave 365 संभालता है। आपको बस प्रोडक्ट की क्वालिटी चेक करके वही प्रोडक्ट हमारे वाराणसी हब तक भेजना है जिसकी फोटो आपने शेयर की थी। क्वालिटी डिफेक्ट या गलत प्रोडक्ट के लिए अलग क्लेम प्रक्रिया होती है।',
  },
  {
    q: 'NDR और RTO का क्या होगा?',
    a: 'कस्टमर-साइड NDR फॉलो-अप की ज़िम्मेदारी आप पर नहीं होगी। ऑर्डर कन्फर्म करने से पहले RTO के नियम और सभी शर्तें साफ तौर पर बता दी जाती हैं ताकि कोई छिपी कटौती न हो।',
  },
  {
    q: 'GST और बिलिंग कैसे काम करती है?',
    a: 'GST का नियम आपके बिज़नेस सेटअप और ऑर्डर के अनुसार लागू होता है। Weave 365 अपने लागू ट्रांज़ैक्शन का GST इनवॉइस देता है, और आपकी बिक्री पर GST की ज़िम्मेदारी आपके GST रजिस्ट्रेशन व बिज़नेस मॉडल पर निर्भर करती है। हमारी वाराणसी टीम ऑनबोर्डिंग के समय GST और नॉन-GST दोनों सप्लायर्स को सही मार्गदर्शन देती है।',
  },
  {
    q: 'क्या मैं अपने पुराने ऑफलाइन खरीदारों और मंडी व्यापारियों के साथ काम जारी रख सकता हूँ?',
    a: 'हाँ। Weave 365 पर कोई एक्सक्लूसिविटी लॉक-इन नहीं है। आप अपनी वाराणसी गद्दी, मंडी होलसेल, एग्ज़िबिशन और व्हाट्सएप बिक्री पहले की तरह जारी रखते हुए इसे एक अतिरिक्त B2B और एक्सपोर्ट सेल्स चैनल बना सकते हैं।',
  },
  {
    q: 'Weave 365 पर सप्लाई करना ऑनलाइन मार्केटप्लेस से कैसे अलग है?',
    a: 'ओपन मार्केटप्लेस में 15%–28% कमीशन, पेड ऐड्स और 18%–35% रिटर्न/RTO पेनल्टी झेलनी पड़ती है। Weave 365 पर आपको सिर्फ लिस्ट करके प्रतियोगिता में नहीं छोड़ा जाता—आपके अप्रूव्ड प्रोडक्ट्स ₹0 मासिक फीस पर वेरिफाइड बुटीक, होलसेलर्स, रिसेलर्स और एक्सपोर्ट खरीदारों के सामने पेश किए जाते हैं और बिक्री व फुलफिलमेंट हम संभालते हैं।',
  },
  {
    q: 'मुझे अपना बनारसी कलेक्शन Weave 365 के ज़रिए क्यों बेचना चाहिए?',
    a: 'क्योंकि आपको अलग से ऑनलाइन स्टोर बनाने, कैटलॉग टीम रखने या खुद खरीदार लाने का बोझ नहीं उठाना पड़ता। आप क्वालिटी चेक करके हमारे वाराणसी हब तक प्रोडक्ट भेजें—कैटलॉगिंग, खरीदार और शिपिंग Weave 365 संभालता है, और आपका पुराना बिज़नेस भी साथ-साथ चलता रहता है।',
  },
  {
    q: 'पेमेंट कब और कैसे मिलेगा?',
    a: 'ऑर्डर सफलतापूर्वक डिलीवर होने के 2 दिन बाद आपका पेमेंट सीधे आपके बैंक अकाउंट में क्लियर कर दिया जाता है। कोई छिपी मार्केटप्लेस कटौती या 30–90 दिन का उधार चक्र नहीं होता।',
  },
  {
    q: 'वाराणसी में Weave 365 का ऑफिस और हब कहाँ है? क्या मैं सैंपल लेकर मिल सकता हूँ?',
    a: 'हाँ। Weave 365 (Nexrize Ventures) का रजिस्टर्ड ऑफिस और ऑपरेशंस हब वाराणसी में ही छत्तातले, गोविंदपुरा, चौक, वाराणसी, उत्तर प्रदेश में है। सैंपल दिखाने और ऑनबोर्डिंग मीटिंग के लिए आप +91 9919101369 पर कॉल या व्हाट्सएप करके अपॉइंटमेंट ले सकते हैं।',
  },
  {
    q: 'क्या छोटे बुनकर, मास्टर वीवर (कारखानेदार) और को-ऑपरेटिव सोसाइटी भी जुड़ सकते हैं?',
    a: 'बिल्कुल। चाहे आप स्वतंत्र बुनकर हों, मास्टर वीवर (कारखानेदार) हों, मदनपुरा, पीलीकोठी, लोहता, जैतपुरा या लल्लापुरा के क्लस्टर से हों, या रजिस्टर्ड हैंडलूम को-ऑपरेटिव सोसाइटी—आप अपने रेडी स्टॉक या कस्टम बुनाई क्षमता के साथ फ्री रजिस्टर कर सकते हैं।',
  },
  {
    q: 'क्या सिर्फ प्योर हैंडलूम चलता है या सेमी-हैंडलूम और पावरलूम बनारसी भी?',
    a: 'Weave 365 पर प्योर हैंडलूम (कतान सिल्क, कड़वा, मीनाकारी, कोरा ऑर्गेंज़ा, खड्डी जॉर्जेट) के साथ-साथ अच्छी क्वालिटी के सेमी-हैंडलूम और पावरलूम बनारसी साड़ी, सूट, दुपट्टे और लहंगे भी स्वीकार किए जाते हैं—बस फैब्रिक और बुनाई की सही जानकारी देना ज़रूरी है।',
  },
  {
    q: 'क्या बिना GST रजिस्ट्रेशन के छोटे बुनकर जुड़ सकते हैं?',
    a: 'हाँ। अगर आपके पास अभी GST रजिस्ट्रेशन नहीं है, तो भी आप फ्री रजिस्टर कर सकते हैं—साइनअप फॉर्म में GST वाले सवाल पर "No" चुनें। हमारी वाराणसी टीम आपको आगे की बिलिंग और ऑनबोर्डिंग प्रक्रिया में पूरी मदद करेगी।',
  },
];

export const SUPPLIER_COPY = {
  en: {
    langCode: 'en',
    breadcrumbCurrent: 'Sell Banarasi Sarees',
    switchLangHref: '/hi/sell-banarasi-sarees',
    switchLangLabel: 'हिंदी में पढ़ें',
    heroTitleLead: 'Sell Banarasi Sarees & Suits Online',
    heroTitleAccent: 'Direct from Varanasi to 25+ Countries.',
    heroDesc:
      'Sell your handloom, semi-handloom, and powerloom Banarasi sarees, suits, lehengas, and dupattas through Weave 365 to verified wholesalers, retailers, boutiques, resellers, and export buyers across 25+ countries—without managing marketplace listings, shipping, returns, cancellations, RTO, or NDR.',
    ctaPrimary: 'Register Free as a Supplier',
    ctaFaqs: 'Seller FAQs',
    ctaWhatsapp: 'WhatsApp +91 9919101369',
    ctaWhatsappBtn: 'WhatsApp',
    ctaCall: 'Call +91 9919101369',
    ctaLocation: 'Varanasi Hub Location',
    heroAlt: 'Master artisan weaving authentic Banarasi silk saree on a handloom in Varanasi',
    quickFactsAria: 'Key supplier commercial terms',
    quickFacts: [
      { label: 'Registration Fee', value: '₹0 · No Monthly Fee' },
      { label: 'Payout Cycle', value: '2 Days Post-Delivery · Direct Bank' },
      { label: 'Dispatch Window', value: '3 Days to Varanasi Hub' },
      { label: 'Local Varanasi Hub', value: 'Chhattatale, Govindpura, Chowk, Varanasi' },
    ],
    hookEyebrow: 'Direct B2B & B2C Supply Channel',
    hookHeading: 'Sell Your Banarasi Collection with Weave 365 — Without Becoming a Marketplace Seller',
    hookSub: 'Direct Supply Network for Varanasi Weavers, Master Weavers (Karkhanedars) & Manufacturers',
    hookLead:
      'Varanasi weavers, master weavers, bunkars, and manufacturers can list Banarasi sarees, suits, lehengas, and dupattas on Weave 365 without consumer marketplace returns, cancellations, NDR, RTO, or paid listing ads—reaching boutiques, wholesalers, retailers, resellers, and exporters across India and 25+ countries directly.',
    hookHighlights: [
      {
        id: 'zero-rto',
        title: 'No Marketplace Hassle',
        desc: 'Zero burden of customer change-of-mind returns, cancellations, NDR, RTO, or hidden deductions.',
      },
      {
        id: 'verified-buyers',
        title: 'Verified B2B & B2C Buyers',
        desc: 'Direct reach to boutiques, retail stores, resellers, and export buyers across India & 25+ countries.',
      },
      {
        id: 'fast-payout',
        title: '₹0 Fee · 2-Day Bank Payout',
        desc: 'Free registration with direct bank payout 2 days after successful delivery to the buyer.',
      },
      {
        id: 'free-catalog',
        title: 'Free WhatsApp Cataloging',
        desc: 'Share photos & loom-gate rates via WhatsApp (+91 9919101369); we build and publish your catalog.',
      },
    ],
    hookCallout:
      'Instead of battling consumer marketplaces—become a verified collection partner in Weave 365’s Varanasi supply network.',
    clustersEyebrow: 'Varanasi Weaving Clusters',
    clustersHeading: 'Built for Varanasi Bunkars, Karkhanedars & Weaving Clusters',
    clustersLead:
      'Most weavers and manufacturers in Varanasi face two tough choices: accept 30–90 day credit cycles and 2%–10% brokerage from local gaddis, or absorb 15%–28% commissions and heavy RTO losses on consumer marketplaces. Weave 365 connects your looms directly to verified buyers from our Chowk, Varanasi hub.',
    clusters: [
      {
        title: 'Old City & Core Handloom Hubs',
        desc: 'Madanpura, Pilikothi, Alaipura, Nati Imli, Badi Bazar, and Jaitpura — direct doorstep collection and Chowk hub quality-check support for bunkars and karkhanedars.',
      },
      {
        title: 'Suburban & Powerloom Belts',
        desc: 'Lohta, Bajardiha, Lallapura, Kotwa, and Ramnagar — bulk batch onboarding, ready-stock WhatsApp cataloging, and B2B dispatch pickup.',
      },
      {
        title: 'Extended Artisan Clusters',
        desc: 'Sarai Mohana, Cholapur, Chiraigaon, Ashapur, and Bunkar Colony, plus nearby Mubarakpur (Azamgarh) and Mau — co-operative society and independent weaver onboarding.',
      },
      {
        title: 'Banarasi Weaves & Certifications',
        desc: 'Katan Silk, Kora Organza, Khaddi Georgette, Tanchoi, Jangla, Shikargah, Kadhwa & Meenakari Brocade across Handloom, Semi-Handloom, and Powerloom (Pure & Tested Zari), including GI-Tagged (GI No. 99), Handloom Mark, and Silk Mark stock.',
      },
    ],
    introLinks: [
      { route: 'handloom-vs-powerloom-guide', href: '/handloom-vs-powerloom-guide', label: 'Handloom vs. Powerloom Guide' },
      { route: 'custom-weaving', href: '/custom-weaving', label: 'Custom Loom & Bulk Weaving' },
      { route: 'sourcing-partners', href: '/sourcing-partners', label: 'Sourcing Partnerships' },
      { route: 'supplier-terms-conditions', href: '/supplier-terms-conditions', label: 'Read Supplier Terms' },
    ],
    pillarsEyebrow: 'Why Supply to Weave 365',
    pillarsHeading: 'Why Supply to & Sell Through Weave 365?',
    pillarsSub:
      'A reliable direct-to-buyer supply channel for Varanasi weavers, master weavers, weaving clusters, and handloom co-operative societies—where you focus on weaving and quality while we handle cataloging, sales, shipping, and export.',
    pillars: [
      {
        num: '01',
        title: 'Direct Loom-Gate Rate — Zero Middleman Brokerage',
        desc: 'Reach verified buyers directly with your Banarasi saree, suit, lehenga, and dupatta collections without paying local broker commissions.',
      },
      {
        num: '02',
        title: '2-Day Direct Bank Payout (No 60-Day Credit)',
        desc: 'Your payment is cleared directly into your bank account 2 days after successful order delivery—with no 30–90 day udhaar or hidden deductions.',
      },
      {
        num: '03',
        title: 'India & 25+ Countries Reach — Without Export Paperwork',
        desc: 'Your collection is showcased to Pan-India boutiques, wholesalers, retailers, and international buyers in 25+ countries while Weave 365 handles export documentation.',
      },
      {
        num: '04',
        title: 'Zero Change-of-Mind Returns, NDR & RTO Tension',
        desc: 'Weave 365 manages customer change-of-mind returns, cancellations, NDR, and RTO—you never need to run a consumer marketplace portal.',
      },
      {
        num: '05',
        title: 'Free Cataloging & Digital Showcase via WhatsApp',
        desc: 'Simply share product photos, weave specifications, and wholesale rates on WhatsApp—our team handles professional cataloging and listing.',
      },
      {
        num: '06',
        title: 'Year-Round Repeat Orders — Alongside Your Existing Business',
        desc: 'Keep serving your existing offline and local mandi buyers while using Weave 365 as a steady wholesale and repeat-order supply channel.',
      },
    ],
    responsibilitiesLabel: 'Your Only 3 Responsibilities:',
    responsibilitiesText:
      '(1) Quality-check and dispatch the exact product matching your photo & colour · (2) Deliver confirmed orders within 3 days to our Varanasi (Govindpura) hub · (3) Keep stock availability updated.',
    painsEyebrow: 'Escape Marketplace Friction',
    painsHeading: 'Tired of Marketplace Commissions, Returns & RTO Losses?',
    painsLead:
      'The biggest burden of selling Banarasi sarees and suits on consumer marketplaces is not production—it is managing customer-facing returns, cancellations, NDR, RTO, and platform deductions. As a Varanasi weaver or manufacturer, you do not need to run a retail marketplace operation.',
    painsList: [
      { title: 'Return Requests', desc: 'Customer dislikes the product or changes their mind after delivery.' },
      { title: 'Cancellation Pressure', desc: 'Cancellations even after order confirmation and constant operational follow-up.' },
      { title: 'NDR & RTO Losses', desc: 'Customer unavailable, address error, or delivery refusal—resulting in reverse freight penalties.' },
      { title: 'After-Sales Management', desc: 'Time-consuming buyer disputes, claims, and courier coordination.' },
      { title: 'Shifting Marketplace Rules', desc: 'Mandatory paid ads, forced discounting, and sudden policy deductions.' },
    ],
    painsCallout:
      'Weave 365 gives you a cleaner route—focus on your collection while we handle B2B & B2C buyer discovery, shipping, and export.',
    personasEyebrow: 'Tailored Onboarding',
    personasHeading: 'Built for Varanasi Weavers, Manufacturers & Stockists',
    personasSub:
      'Whether you run a single pit loom in Madanpura or a multi-loom unit in Lohta or Mubarakpur, onboarding takes minutes with zero exclusivity lock-in.',
    tabWeaversLabel: 'Weavers & Clusters',
    tabManufacturersLabel: 'Manufacturers & Stockists',
    persona1Title: 'Varanasi Weavers & Handloom Clusters',
    persona1Text:
      'Designed for independent bunkars, master weavers (karkhanedars), and handloom co-operative societies across Varanasi and nearby weaving belts. No GST is mandatory to start—bring 5–10 samples to our Govindpura hub for free cataloging.',
    persona1Cta: 'Start Weaver Registration',
    persona1Steps: [
      {
        title: 'Share Photos & Loom-Gate Rates',
        desc: 'Send saree or suit photos, weave specs, and wholesale rates via WhatsApp or signup.',
      },
      {
        title: 'Verification & Free Cataloging',
        desc: 'Our Varanasi team verifies fabric details and publishes your collection at ₹0 listing fee.',
      },
      {
        title: '3-Day Hub Dispatch & 2-Day Payout',
        desc: 'Deliver confirmed pieces to our Chowk hub within 3 days; receive direct bank payout 2 days after delivery.',
      },
    ],
    persona2Title: 'Manufacturers, Powerloom Units & Stockists',
    persona2Text:
      'Ideal for Banarasi saree manufacturers, semi-handloom and powerloom units, and Chowk/Kunj Gali stockists supplying ready sets and custom loom runs. Keep selling to your existing offline buyers while adding steady Pan-India and export volume.',
    persona2Cta: 'Share Ready Stock on WhatsApp',
    persona2Steps: [
      {
        title: 'Accurate Fabric Disclosure',
        desc: 'Handloom, semi-handloom, and powerloom weaves accepted with honest silk & zari specs.',
      },
      {
        title: 'Zero Exclusivity Lock-In',
        desc: 'Continue your Chowk gaddi, mandi, and offline wholesale business alongside Weave 365.',
      },
      {
        title: 'Repeat Bulk & Custom Loom Orders',
        desc: 'Get matched with boutiques, showrooms, and exporters ordering seasonal assortments.',
      },
    ],
    compHeading: 'Weave 365 vs. Local Brokers vs. Online Marketplaces',
    compSub: 'See how our direct Varanasi model protects your margins, cash flow, and time compared to local brokers and consumer marketplaces.',
    compHeaders: ['Parameter', 'Weave 365 Direct', 'Local Brokers & Gaddis', 'Online Marketplaces'],
    compRows: [
      ['Listing & Ad Fees', '₹0 Free Listing · Zero Paid Promotion Fees', '2% – 10% Brokerage & Margin Cuts', '15% – 28% Commission + Mandatory Ad Spend'],
      ['Returns, NDR & RTO', 'Handled by Weave 365 · Zero Change-of-Mind Returns & RTO', 'Unsold Stock & Disputes Returned to Weaver', '18% – 35% Reverse Returns, RTO & Penalty Deductions'],
      ['Payment Cycle', '2 Days Post-Delivery Direct Bank Payout', '30 – 90 Days Credit (Udhaar) & Follow-Ups', '14 – 30 Days Hold + Settlement Deductions'],
      ['Catalog Support', 'Free Cataloging — Share Photos & Specs via WhatsApp', 'Manual Sample Visits Only', 'Complex DIY Portal & Studio Shoot Costs'],
      ['Buyer Reach', 'Pan-India & Worldwide B2B, Boutique & Export Buyers', 'Limited to Local Mandi & Few Regular Dealers', 'Price-War Retail Crowd Only (No B2B Sourcing)'],
    ],
    hubVisitNote:
      'Varanasi Hub Visit: Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh — sample review & onboarding meeting by appointment on',
    stepsEyebrow: 'Onboarding Process',
    stepsHeading: '6-Step Process From Registration to 2-Day Payout',
    stepsSub: 'From free registration to 2-day post-delivery bank settlement—clear, predictable steps with zero portal fees.',
    steps: [
      { num: '01', title: 'Register Your Business', desc: 'Submit your name, Varanasi cluster or city, product categories, and GST status (optional for small weavers).' },
      { num: '02', title: 'Share Your Collection', desc: 'Send photos, fabric/zari specifications, and loom-gate wholesale prices of your Banarasi sarees, suits, lehengas, or dupattas.' },
      { num: '03', title: 'Collection Verification', desc: 'Our Varanasi team reviews fabric details, weave authenticity, and sourcing credentials.' },
      { num: '04', title: 'Free Professional Cataloging', desc: 'Approved products are professionally presented on Weave 365 for India and international buyers at ₹0 listing cost.' },
      { num: '05', title: 'Verified Buyer Discovery', desc: 'Wholesalers, boutiques, showrooms, resellers, and exporters discover and place orders for your available collection.' },
      { num: '06', title: '3-Day Hub Dispatch & 2-Day Payout', desc: 'Deliver confirmed pieces to our Chowk hub within 3 days; receive direct bank payment 2 days after successful delivery.' },
    ],
    catalogHeading: 'What Varanasi Weavers & Suppliers Can Sell',
    catalogSub: 'Supply any authentic handloom, semi-handloom, or powerloom Banarasi variety directly to verified buyers:',
    categories: [
      { title: 'Banarasi Sarees', desc: 'Katan Silk, Khaddi Georgette, Kora Organza, Tissue, Tanchoi, Jangla, Kadhwa, Rangkat, Shikargah, and Meenakari bridal collections.' },
      { title: 'Banarasi Suits & Dress Materials', desc: 'Pure Silk, Kora Organza, Brocade, and festive-wedding unstitched suit sets.' },
      { title: 'Banarasi Bridal Lehengas', desc: 'Handloom Kadhwa, Zari-Meenakari, Kalidar, and semi-stitched bridal silk lehengas.' },
      { title: 'Silk Dupattas & Stoles', desc: 'Banarasi zari, Meenakari, and woven silk dupattas for boutiques and ethnic stores.' },
      { title: 'Banarasi, Mashru & Running Fabrics', desc: 'Katan, Cotton-Silk, Linen-Silk, Tussar-Silk, and Kimkhab brocade than fabrics for designers.' },
      { title: 'Custom Loom & Bulk Weaving', desc: 'Buyer-specific colorways, bespoke zari motifs, patterns, and captive bulk production runs.' },
      { title: 'GI-Tagged & Private Label Supply', desc: 'GI-tagged (GI No. 99), Handloom Mark, Silk Mark, and white-label B2B sourcing collections.' },
    ],
    buyersHeading: 'Your Varanasi Collection — Pan-India & Worldwide Buyers',
    buyersSub: 'Move beyond local Madanpura, Chowk, Pilikothi, or Lohta mandi intermediaries and connect directly with verified buyers across India and 25+ countries:',
    buyers: [
      { title: 'Bulk Wholesalers & Mandi Dealers', desc: 'Verified wholesale saree buyers from Delhi (Chandni Chowk), Mumbai, Surat, Kolkata, Jaipur, Hyderabad, and Chennai.' },
      { title: 'Bridal & Designer Boutiques', desc: 'Pan-India luxury bridal boutiques and wedding trousseau stylists sourcing authentic weaves.' },
      { title: 'Saree Showrooms & Retail Stores', desc: 'Established Tier-1 and Tier-2 ethnic wear showrooms placing seasonal repeat orders.' },
      { title: 'Online Sellers & Resellers', desc: 'Verified WhatsApp, Instagram, and digital boutique sellers without marketplace price wars.' },
      { title: 'Export Buyers & NRI Importers', desc: 'International ethnic importers across the USA, UK, UAE, Singapore, Canada, and 25+ countries.' },
      { title: 'Fashion Brands & White-Label Buyers', desc: 'Designer labels commissioning private-label and custom weaving runs directly from Varanasi.' },
      { title: 'Corporate & Wedding Planners', desc: 'Curated bulk Banarasi orders for destination weddings and corporate festive gifting.' },
    ],
    advantagesEyebrow: 'Direct B2B & B2C Advantage',
    advantagesHeading: 'Why the B2B & B2C Direct Model Works Better for Varanasi Suppliers',
    advantagesSub:
      'Skip local brokerage (2%–10%) and consumer marketplace deductions (15%–35% commission, ads, and RTO) with a trusted route to Pan-India and 25+ country buyers:',
    advantages: [
      {
        title: 'Focus on Weaving & Craft — Not Marketplace Rules',
        desc: 'Concentrate on authentic Banarasi weaving, zari quality, and production without marketplace penalties, forced discounts, or deductions.',
      },
      {
        title: 'Bulk Collections Instead of Single-Piece Chasing',
        desc: 'Receive multi-piece and repeat B2B orders from Pan-India wholesalers, boutiques, and showrooms instead of chasing single retail parcels.',
      },
      {
        title: 'Built for Varanasi Bunkars, Karkhanedars & Societies',
        desc: 'Whether handloom kadhwa, semi-handloom, or powerloom—multiple pieces, repeat sets, and custom loom runs fit this direct model.',
      },
      {
        title: 'Free Digital Catalog Without Portal Setup',
        desc: 'Simply share photos and rates on WhatsApp (+91 9919101369)—we present your collection professionally at ₹0 listing fee.',
      },
      {
        title: 'Zero Brokerage & 2-Day Direct Bank Payout',
        desc: 'Freedom from 30–90 day gaddi credit and broker cuts—receive direct bank transfer just 2 days after delivery.',
      },
      {
        title: 'Expand Beyond Varanasi to 25+ Export Countries',
        desc: 'Grow beyond local mandis to verified buyers in Delhi, Mumbai, Bengaluru, Kolkata, and the USA, UK, and UAE.',
      },
    ],
    parallelHeading: 'Keep Selling to Your Existing Offline & Mandi Buyers',
    parallelP1:
      'There is zero exclusivity lock-in or restriction on Weave 365—it never replaces your existing business. Continue serving your Varanasi gaddi, mandi wholesalers, WhatsApp buyers, exhibitions, and offline orders exactly as before.',
    parallelP2:
      'Add Weave 365 as a ₹0-listing B2B & B2C sourcing channel that takes your Banarasi sarees, suits, lehengas, and dupattas to verified new buyers across India and 25+ countries.',
    parallelFormula:
      'Your Existing Buyers (Varanasi Mandi & WhatsApp) + Weave 365 Buyer Network = More Orders, Zero Lock-In',
    suitabilityHeading: 'Who Can Register as a Varanasi Supplier on Weave 365?',
    suitabilitySub:
      'If you weave, stock, or manufacture authentic Banarasi textiles in Varanasi or nearby weaving clusters—whether 1 loom or 100—Weave 365 is built for you:',
    suitabilityList: [
      { title: 'Individual Weavers (Bunkars)', desc: 'Supply your ready handloom, semi-handloom, or powerloom stock directly to buyers without middlemen.' },
      { title: 'Master Weavers (Grihastas / Karkhanedars)', desc: 'Master artisans managing multiple looms and karigars looking for direct Pan-India B2B buyers.' },
      { title: 'Varanasi Weaving Clusters', desc: 'Loom units across Madanpura, Pilikothi, Bajardiha, Lallapura, Lohta, Alaipura, Jaitpura, Kotwa, and Ramnagar.' },
      { title: 'Handloom Co-operatives & Producer Companies', desc: 'Cluster societies supplying authentic GI-tagged (GI No. 99), Handloom Mark, and Silk Mark weaves.' },
      { title: 'Banarasi Saree & Suit Manufacturers', desc: 'Factories producing Katan, Kora Organza, Khaddi Georgette, Tissue, Suits, and Lehengas in bulk.' },
      { title: 'Varanasi Gaddi, Stockists & Wholesalers', desc: 'Suppliers in Chowk, Kunj Gali, and Lakhi Chabutra expanding beyond local mandi buyers across India.' },
      { title: 'Custom Loom & Private-Label Producers', desc: 'Producers fulfilling bespoke colourways, zari motifs, and bulk runs for boutiques and fashion brands.' },
      { title: 'First-Time Online Suppliers', desc: 'Suppliers who want online buyer reach without complex seller portals or studio shoots—just share photos on WhatsApp.' },
    ],
    hubEyebrow: 'Varanasi Hub & Terms',
    hubHeading: 'Transparent Terms & Physical Varanasi Hub',
    hubP1:
      'Unlike remote portals that only exist behind support tickets, Weave 365 (Nexrize Ventures) operates physically from Chhattatale, Govindpura, Chowk in Varanasi. Bring 5–10 sample sarees or suits to our hub for quality verification and free onboarding.',
    hubP2:
      'To maintain high buyer trust, we ask only for accurate fabric and weave disclosure (Pure Silk, Katan, Organza, Georgette, Semi-Handloom, or Powerloom), consistent loom-gate pricing, and 3-day dispatch to our Varanasi hub on confirmed orders.',
    hubMapLabel: 'Open Varanasi Hub on Google Maps',
    hubCallLabel: 'Call +91 9919101369',
    ledgerHeader: ['Commercial Parameter', 'Weave 365 Terms'],
    ledgerRows: [
      { label: 'Registration & Monthly Fee', value: '₹0 (100% Free)' },
      { label: 'Bank Payout Cycle', value: '2 Days Post-Delivery Direct Bank', highlighted: true },
      { label: 'Hub Dispatch Window', value: '3 Days to Varanasi (Govindpura) Hub' },
      { label: 'GST Registration', value: 'Optional for Small Weavers' },
      { label: 'Exclusivity Lock-In', value: 'Zero (Keep Existing Buyers)' },
      { label: 'Varanasi Drop-Off Hub', value: 'Chhattatale, Govindpura, Chowk' },
    ],
    trustItems: [
      { title: 'Physical Varanasi Hub', desc: 'Chhattatale, Govindpura, Chowk, Varanasi — Mon–Sat 10 AM–7 PM.' },
      { title: 'Verified Business Entity', desc: 'Operated by Nexrize Ventures · GSTIN: 09ADDPA8944K1ZA · IEC: ADDPA8944K.' },
      { title: 'Pan-India & 25+ Country Reach', desc: 'Connecting Varanasi weaves with boutiques, retailers, and exporters worldwide.' },
    ],
    faqTitle: 'Frequently Asked Questions',
    faqSub: 'Clear answers on Banarasi saree supplier registration, 2-day post-delivery payouts, GST, returns, and Varanasi hub dispatch.',
    closingTitle: 'Ready to Sell Your Banarasi Collection Directly Without Brokerage?',
    closingDesc:
      'Connect directly from our Chhattatale, Govindpura, Chowk, Varanasi hub to wholesalers, boutiques, and exporters across India and 25+ countries—with ₹0 listing fee, free WhatsApp cataloging, and 2-day post-delivery direct bank payout.',
    shareLabel: 'Share with a Weaver on WhatsApp',
    termsLabel: 'Read Supplier Terms',
    closingTagline: 'From Varanasi Looms to Worldwide Buyers',
    whatsappDeskMsg:
      'Hello Weave 365 team, I want to register as a Banarasi saree/suit supplier from Varanasi. Please share onboarding details.',
    whatsappShareMsg:
      'Become a Banarasi saree supplier on Weave 365 — ₹0 listing fee, free WhatsApp cataloging, zero marketplace RTO, and 2-day post-delivery bank payout: https://www.weave365.com/sell-banarasi-sarees',
    faqs: SUPPLIER_FAQS_EN,
  },
  hi: {
    langCode: 'hi',
    breadcrumbCurrent: 'बनारसी साड़ी सप्लायर बनें',
    switchLangHref: '/sell-banarasi-sarees',
    switchLangLabel: 'Read in English',
    heroTitleLead: 'बनारसी साड़ी और सूट ऑनलाइन बेचें',
    heroTitleAccent: 'वाराणसी से सीधे 25+ देशों तक।',
    heroDesc:
      'अपने हैंडलूम, सेमी-हैंडलूम और पावरलूम बनारसी साड़ी, सूट, लहंगा और दुपट्टा कलेक्शन को Weave 365 के ज़रिए भारत और 25+ देशों के वेरिफाइड होलसेलर्स, रिटेलर्स, बुटीक, रिसेलर्स और एक्सपोर्ट खरीदारों तक बेचें—बिना मार्केटप्लेस लिस्टिंग, शिपिंग, रिटर्न, कैंसिलेशन, RTO या NDR संभाले।',
    ctaPrimary: 'फ्री सप्लायर रजिस्ट्रेशन करें',
    ctaFaqs: 'सप्लायर FAQs',
    ctaWhatsapp: 'व्हाट्सएप +91 9919101369',
    ctaWhatsappBtn: 'व्हाट्सएप',
    ctaCall: 'कॉल +91 9919101369',
    ctaLocation: 'वाराणसी हब लोकेशन',
    heroAlt: 'वाराणसी में हैंडलूम पर असली बनारसी सिल्क साड़ी बुनते हुए मास्टर बुनकर',
    quickFactsAria: 'सप्लायर की मुख्य शर्तें',
    quickFacts: [
      { label: 'रजिस्ट्रेशन फीस', value: '₹0 · कोई मासिक चार्ज नहीं' },
      { label: 'पेमेंट का समय', value: 'डिलीवरी के 2 दिन बाद · सीधा बैंक' },
      { label: 'डिस्पैच समय', value: 'वाराणसी हब तक 3 दिन' },
      { label: 'वाराणसी लोकल हब', value: 'छत्तातले, गोविंदपुरा, चौक, वाराणसी' },
    ],
    hookEyebrow: 'डायरेक्ट B2B और B2C सप्लाई चैनल',
    hookHeading: 'अपना बनारसी कलेक्शन Weave 365 के साथ बेचें — बिना मार्केटप्लेस सेलर बने',
    hookSub: 'वाराणसी के बुनकरों, मास्टर वीवर्स (कारखानेदारों) और साड़ी-सूट सप्लायर्स के लिए डायरेक्ट सप्लाई नेटवर्क',
    hookLead:
      'वाराणसी के बुनकर, मास्टर वीवर और मैन्युफैक्चरर बिना कस्टमर मार्केटप्लेस रिटर्न, कैंसिलेशन, NDR, RTO या पेड ऐड खर्च के अपनी बनारसी साड़ियाँ, सूट, लहंगे और दुपट्टे Weave 365 पर लिस्ट कर सकते हैं—और सीधे भारत व 25+ देशों के बुटीक, होलसेलर्स, रिटेलर्स, रिसेलर्स और एक्सपोर्टर्स तक पहुँच सकते हैं।',
    hookHighlights: [
      {
        id: 'zero-rto',
        title: 'मार्केटप्लेस की झंझट नहीं',
        desc: 'कस्टमर के मन बदलने वाले रिटर्न, कैंसिलेशन, NDR, RTO या छिपी कटौतियों का कोई बोझ नहीं।',
      },
      {
        id: 'verified-buyers',
        title: 'वेरिफाइड B2B और B2C खरीदार',
        desc: 'भारत और 25+ देशों के बुटीक, रिटेल स्टोर्स, रिसेलर्स और एक्सपोर्ट खरीदारों तक सीधी पहुँच।',
      },
      {
        id: 'fast-payout',
        title: '₹0 फीस · 2 दिन में बैंक पेमेंट',
        desc: 'फ्री रजिस्ट्रेशन और कस्टमर को डिलीवरी के 2 दिन बाद सीधे आपके बैंक खाते में पेमेंट।',
      },
      {
        id: 'free-catalog',
        title: 'व्हाट्सएप से फ्री कैटलॉगिंग',
        desc: 'व्हाट्सएप (+91 9919101369) पर फोटो और होलसेल रेट भेजें—हम डिजिटल कैटलॉग तैयार करेंगे।',
      },
    ],
    hookCallout:
      'मार्केटप्लेस सेलर बनकर नुकसान उठाने के बजाय—Weave 365 के वेरिफाइड वाराणसी सप्लाई नेटवर्क का कलेक्शन पार्टनर बनें।',
    clustersEyebrow: 'वाराणसी बुनकर क्लस्टर्स',
    clustersHeading: 'वाराणसी के बुनकरों, कारखानेदारों और क्लस्टर्स के लिए बनाया गया',
    clustersLead:
      'वाराणसी के ज़्यादातर बुनकरों और मैन्युफैक्चरर्स के सामने दो बड़ी दिक्कतें होती हैं: लोकल गद्दी व दलालों को 2%–10% ब्रोकरेज और 30–90 दिन का उधार देना, या ऑनलाइन मार्केटप्लेस पर 15%–28% कमीशन व भारी RTO का नुकसान उठाना। Weave 365 चौक, वाराणसी हब से आपके लूम को सीधे वेरिफाइड खरीदारों से जोड़ता है।',
    clusters: [
      {
        title: 'ओल्ड सिटी और मुख्य हैंडलूम क्लस्टर्स',
        desc: 'मदनपुरा, पीलीकोठी, अलईपुरा, नाटी इमली, बड़ी बाज़ार और जैतपुरा — बुनकरों और कारखानेदारों के लिए डोरस्टेप कलेक्शन और चौक हब पर क्वालिटी चेक सपोर्ट।',
      },
      {
        title: 'उपनगरीय और पावरलूम बेल्ट',
        desc: 'लोहता, बजरडीहा, लल्लापुरा, कोटवा और रामनगर — बल्क बैच ऑनबोर्डिंग, व्हाट्सएप पर रेडी-स्टॉक कैटलॉगिंग और B2B डिस्पैच पिकअप।',
      },
      {
        title: 'विस्तारित और आसपास के बुनाई क्षेत्र',
        desc: 'सराय मोहाना, चोलापुर, चिरईगांव, आशापुर और बुनकर कॉलोनी, साथ ही मुबारकपुर (आज़मगढ़) और मऊ के सिल्क व हैंडलूम उत्पादक।',
      },
      {
        title: 'बनारसी बुनाई और सर्टिफिकेशन',
        desc: 'कतान सिल्क, कोरा ऑर्गेंज़ा, खड्डी जॉर्जेट, तनचोई, जंगला, शिकारगाह, कड़वा और मीनाकारी — हैंडलूम, सेमी-हैंडलूम और पावरलूम (प्योर व टेस्टेड ज़री), GI No. 99, हैंडलूम मार्क और सिल्क मार्क स्टॉक सहित।',
      },
    ],
    introLinks: [
      { route: 'handloom-vs-powerloom-guide', href: '/handloom-vs-powerloom-guide', label: 'हैंडलूम बनाम पावरलूम गाइड' },
      { route: 'custom-weaving', href: '/custom-weaving', label: 'कस्टम लूम और बल्क बुनाई' },
      { route: 'sourcing-partners', href: '/sourcing-partners', label: 'सोर्सिंग पार्टनरशिप' },
      { route: 'supplier-terms-conditions', href: '/supplier-terms-conditions', label: 'सप्लायर नियम व शर्तें पढ़ें' },
    ],
    pillarsEyebrow: 'Weave 365 से क्यों जुड़ें',
    pillarsHeading: 'Weave 365 के साथ सप्लाई और बिक्री क्यों करें?',
    pillarsSub:
      'वाराणसी के बुनकरों, मास्टर वीवर्स, क्लस्टर्स और हैंडलूम को-ऑपरेटिव सोसाइटी के लिए एक भरोसेमंद डायरेक्ट-टू-बायर सप्लाई चैनल—जहाँ आप सिर्फ बुनाई और क्वालिटी पर ध्यान दें, और कैटलॉगिंग, बिक्री, शिपिंग व एक्सपोर्ट हम संभालें।',
    pillars: [
      {
        num: '01',
        title: 'सीधा लूम-गेट रेट — बिना दलाली',
        desc: 'बिना लोकल दलालों को ब्रोकरेज दिए अपनी बनारसी साड़ी, सूट, लहंगा और दुपट्टा कलेक्शन सीधे वेरिफाइड खरीदारों तक पहुँचाएँ।',
      },
      {
        num: '02',
        title: 'डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट (60 दिन का उधार नहीं)',
        desc: 'ऑर्डर सफलतापूर्वक डिलीवर होने के 2 दिन बाद आपका पेमेंट सीधे आपके बैंक खाते में क्लियर होता है—बिना 30–90 दिन के उधार या छिपी कटौती के।',
      },
      {
        num: '03',
        title: 'भारत और 25+ देशों तक पहुँच — बिना एक्सपोर्ट पेपरवर्क',
        desc: 'आपका कलेक्शन भारत के बुटीक, होलसेलर्स, रिटेलर्स और 25+ देशों के खरीदारों के सामने पेश किया जाता है—एक्सपोर्ट पेपरवर्क Weave 365 संभालता है।',
      },
      {
        num: '04',
        title: 'कस्टमर रिटर्न, NDR और RTO से पूरी आज़ादी',
        desc: 'चेंज-ऑफ-माइंड रिटर्न, कैंसिलेशन, NDR और RTO Weave 365 संभालता है—आपको कोई कठिन मार्केटप्लेस पोर्टल नहीं चलाना पड़ता।',
      },
      {
        num: '05',
        title: 'व्हाट्सएप से फ्री कैटलॉगिंग और डिजिटल शोकेस',
        desc: 'बस प्रोडक्ट की फोटो, बुनाई की जानकारी और होलसेल रेट व्हाट्सएप पर भेजें—प्रोफेशनल कैटलॉग और ऑनलाइन लिस्टिंग हम ₹0 में करते हैं।',
      },
      {
        num: '06',
        title: 'साल भर रिपीट ऑर्डर — अपने पुराने काम के साथ',
        desc: 'अपनी स्थानीय गद्दी और ऑफलाइन ग्राहकों को जारी रखते हुए Weave 365 को एक भरोसेमंद होलसेल और रिपीट-ऑर्डर चैनल बनाएँ।',
      },
    ],
    responsibilitiesLabel: 'आपकी सिर्फ 3 ज़िम्मेदारियाँ:',
    responsibilitiesText:
      '(1) फोटो/रंग के अनुसार क्वालिटी चेक करके वही सही पीस भेजना · (2) कन्फर्म ऑर्डर 3 दिन में वाराणसी (गोविंदपुरा) हब तक पहुँचाना · (3) स्टॉक की उपलब्धता अपडेट रखना।',
    painsEyebrow: 'मार्केटप्लेस की परेशानियों से बचाव',
    painsHeading: 'क्या आप मार्केटप्लेस के कमीशन, रिटर्न और RTO से परेशान हैं?',
    painsLead:
      'ऑनलाइन मार्केटप्लेस पर बनारसी साड़ी और सूट बेचने में सबसे बड़ी दिक्कत प्रोडक्ट बनाना नहीं, बल्कि कस्टमर रिटर्न, कैंसिलेशन, NDR, RTO और कटौतियाँ संभालना है। वाराणसी के बुनकर या मैन्युफैक्चरर के रूप में आपको खुद पूरा रिटेल मार्केटप्लेस चलाने की ज़रूरत नहीं है।',
    painsList: [
      { title: 'रिटर्न रिक्वेस्ट', desc: 'ग्राहक को डिलीवरी के बाद रंग/डिज़ाइन पसंद न आने पर वापस भेजना।' },
      { title: 'कैंसिलेशन का दबाव', desc: 'ऑर्डर कन्फर्म होने के बाद भी कैंसिलेशन और फॉलो-अप की परेशानी।' },
      { title: 'NDR और RTO नुकसान', desc: 'ग्राहक उपलब्ध न होने या मना करने पर वापसी और रिवर्स शिपिंग पेनल्टी।' },
      { title: 'आफ्टर-सेल्स झंझट', desc: 'कस्टमर शिकायतें, क्लेम और कूरियर से जुड़े विवाद संभालना।' },
      { title: 'बदलते मार्केटप्लेस नियम', desc: 'पेड ऐड्स, जबरन डिस्काउंट और प्लेटफॉर्म की लगातार बदलती कटौतियाँ।' },
    ],
    painsCallout:
      'Weave 365 आपको बेहतर रास्ता देता है—आप अपने कलेक्शन पर ध्यान दें, और B2B व B2C बिक्री, शिपिंग और एक्सपोर्ट हम पर छोड़ दें।',
    personasEyebrow: 'किसके लिए है',
    personasHeading: 'वाराणसी के बुनकरों, मैन्युफैक्चरर्स और स्टॉकिस्ट्स के लिए बनाया गया',
    personasSub:
      'चाहे आपका मदनपुरा में एक लूम हो या लोहता/मुबारकपुर में बड़ा कारखाना—बिना किसी लॉक-इन के कुछ ही मिनटों में जुड़ें।',
    tabWeaversLabel: 'बुनकर व क्लस्टर्स',
    tabManufacturersLabel: 'मैन्युफैक्चरर व स्टॉकिस्ट',
    persona1Title: 'वाराणसी के बुनकर और हैंडलूम क्लस्टर्स',
    persona1Text:
      'स्वतंत्र बुनकरों, मास्टर वीवर्स (कारखानेदारों) और हैंडलूम को-ऑपरेटिव सोसाइटी के लिए खास तौर पर बनाया गया। शुरुआत के लिए GST अनिवार्य नहीं है—फ्री कैटलॉगिंग के लिए 5–10 सैंपल लेकर हमारे गोविंदपुरा हब आ सकते हैं।',
    persona1Cta: 'बुनकर रजिस्ट्रेशन शुरू करें',
    persona1Steps: [
      {
        title: 'फोटो और लूम-गेट रेट शेयर करें',
        desc: 'व्हाट्सएप या साइनअप फॉर्म पर साड़ी/सूट की फोटो, फैब्रिक डिटेल और होलसेल रेट भेजें।',
      },
      {
        title: 'वेरिफिकेशन और फ्री कैटलॉगिंग',
        desc: 'हमारी वाराणसी टीम क्वालिटी जांच कर ₹0 लिस्टिंग फीस पर कलेक्शन लाइव करती है।',
      },
      {
        title: '3 दिन में डिस्पैच और 2 दिन में पेमेंट',
        desc: 'कन्फर्म ऑर्डर 3 दिन में चौक हब पर दें और डिलीवरी के 2 दिन बाद सीधे बैंक में पेमेंट पाएं।',
      },
    ],
    persona2Title: 'मैन्युफैक्चरर्स, पावरलूम यूनिट्स और स्टॉकिस्ट्स',
    persona2Text:
      'बनारसी साड़ी मैन्युफैक्चरर्स, सेमी-हैंडलूम व पावरलूम यूनिट्स और चौक/कुंज गली के स्टॉकिस्ट्स के लिए आदर्श। अपने पुराने ऑफलाइन खरीदारों के साथ काम जारी रखते हुए पूरे भारत और एक्सपोर्ट से नए ऑर्डर पाएं।',
    persona2Cta: 'व्हाट्सएप पर स्टॉक शेयर करें',
    persona2Steps: [
      {
        title: 'फैब्रिक की सच्ची जानकारी',
        desc: 'सही सिल्क और ज़री विवरण के साथ हैंडलूम, सेमी-हैंडलूम और पावरलूम सभी स्वीकार हैं।',
      },
      {
        title: 'कोई एक्सक्लूसिविटी लॉक-इन नहीं',
        desc: 'Weave 365 के साथ-साथ अपनी गद्दी, मंडी और ऑफलाइन बिक्री पूरी तरह जारी रखें।',
      },
      {
        title: 'रिपीट बल्क और कस्टम लूम ऑर्डर',
        desc: 'सीज़नल और वेडिंग कलेक्शन लेने वाले बुटीक, शोरूम और एक्सपोर्टर्स से जुड़ें।',
      },
    ],
    compHeading: 'Weave 365 बनाम लोकल दलाल बनाम ऑनलाइन मार्केटप्लेस',
    compSub: 'देखिए वाराणसी के बुनकरों और सप्लायर्स के लिए Weave 365 का डायरेक्ट मॉडल कैसे मुनाफा, कैश-फ्लो और समय बचाता है:',
    compHeaders: ['मापदंड', 'Weave 365 डायरेक्ट', 'लोकल दलाल और गद्दी', 'ऑनलाइन मार्केटप्लेस'],
    compRows: [
      ['लिस्टिंग और ऐड फीस', '₹0 फ्री लिस्टिंग · कोई पेड प्रमोशन फीस नहीं', '2% – 10% दलाली और मार्जिन कटौती', '15% – 28% कमीशन + अनिवार्य ऐड खर्च'],
      ['रिटर्न, NDR और RTO', 'Weave 365 संभालता है · कोई चेंज-ऑफ-माइंड RTO नहीं', 'बिना बिका माल और विवाद बुनकर पर वापस', '18% – 35% रिवर्स रिटर्न, RTO और पेनल्टी कटौती'],
      ['पेमेंट का समय', 'डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट', '30 – 90 दिन का उधार और चक्कर', '14 – 30 दिन का होल्ड + कटौतियाँ'],
      ['कैटलॉग सपोर्ट', 'फ्री कैटलॉगिंग — व्हाट्सएप पर फोटो व डिटेल भेजें', 'सिर्फ मैनुअल सैंपल विज़िट', 'कठिन DIY पोर्टल और स्टूडियो शूट खर्च'],
      ['खरीदारों की पहुँच', 'भारत और 25+ देशों के B2B, बुटीक व एक्सपोर्ट खरीदार', 'सिर्फ लोकल मंडी और कुछ व्यापारियों तक सीमित', 'प्राइस-वॉर रिटेल भीड़ (कोई B2B सोर्सिंग नहीं)'],
    ],
    hubVisitNote:
      'वाराणसी हब विज़िट: छत्तातले, गोविंदपुरा, चौक, वाराणसी, उत्तर प्रदेश — सैंपल जांच और ऑनबोर्डिंग मीटिंग के लिए अपॉइंटमेंट लें:',
    stepsEyebrow: 'ऑनबोर्डिंग प्रक्रिया',
    stepsHeading: 'जुड़ने से 2-दिन में पेमेंट तक की 6-स्टेप प्रक्रिया',
    stepsSub: 'फ्री रजिस्ट्रेशन से लेकर डिलीवरी के 2 दिन बाद सीधे बैंक पेमेंट तक—पूरी तरह पारदर्शी प्रक्रिया।',
    steps: [
      { num: '01', title: 'बिज़नेस रजिस्टर करें', desc: 'अपना नाम, वाराणसी क्लस्टर या शहर, प्रोडक्ट कैटेगरी और GST स्थिति (छोटे बुनकरों के लिए वैकल्पिक) भरें।' },
      { num: '02', title: 'कलेक्शन शेयर करें', desc: 'अपनी बनारसी साड़ी, सूट, लहंगा या दुपट्टे की फोटो, फैब्रिक डिटेल और होलसेल रेट शेयर करें।' },
      { num: '03', title: 'कलेक्शन वेरिफिकेशन', desc: 'हमारी वाराणसी टीम फैब्रिक विवरण, बुनाई की गुणवत्ता और सप्लायर जानकारी की पुष्टि करती है।' },
      { num: '04', title: 'फ्री प्रोफेशनल कैटलॉगिंग', desc: 'अप्रूव्ड प्रोडक्ट्स को भारत और विदेशी खरीदारों के लिए ₹0 लिस्टिंग फीस पर प्रोफेशनल तरीके से लाइव किया जाता है।' },
      { num: '05', title: 'वेरिफाइड खरीदारों से ऑर्डर', desc: 'होलसेलर्स, बुटीक, शोरूम, रिसेलर्स और एक्सपोर्टर्स आपके उपलब्ध कलेक्शन को देखकर ऑर्डर देते हैं।' },
      { num: '06', title: '3 दिन में डिस्पैच और 2 दिन में पेमेंट', desc: 'कन्फर्म ऑर्डर 3 दिन में चौक हब पर दें और सफल डिलीवरी के 2 दिन बाद सीधे बैंक में पेमेंट पाएं।' },
    ],
    catalogHeading: 'वाराणसी के बुनकर और सप्लायर क्या बेच सकते हैं',
    catalogSub: 'अपने हैंडलूम, सेमी-हैंडलूम या पावरलूम पर बनने वाली हर असली बनारसी वैरायटी सीधे वेरिफाइड खरीदारों तक पहुँचाएँ:',
    categories: [
      { title: 'बनारसी साड़ियाँ', desc: 'कतान सिल्क, खड्डी जॉर्जेट, कोरा ऑर्गेंज़ा, टिश्यू, तनचोई, जंगला, कड़वा, रंगकाट, शिकारगाह और मीनाकारी ब्राइडल कलेक्शन।' },
      { title: 'बनारसी सूट और ड्रेस मटेरियल', desc: 'प्योर सिल्क, कोरा ऑर्गेंज़ा, ब्रोकेड और फेस्टिव-वेडिंग अनस्टिच्ड सूट सेट्स।' },
      { title: 'बनारसी ब्राइडल लहंगे', desc: 'हैंडलूम कड़वा, ज़री-मीनाकारी, कलीदार और सेमी-स्टिच्ड ब्राइडल सिल्क लहंगे।' },
      { title: 'सिल्क दुपट्टे और स्टोल', desc: 'बुटीक और एथनिक स्टोर्स के लिए बनारसी ज़री, मीनाकारी और बुने हुए सिल्क दुपट्टे।' },
      { title: 'बनारसी, मशरू और रनिंग फैब्रिक', desc: 'डिज़ाइनर्स के लिए कतान, कॉटन-सिल्क, लिनन-सिल्क, टसर-सिल्क और किमखाब ब्रोकेड थान फैब्रिक।' },
      { title: 'कस्टम लूम और बल्क बुनाई', desc: 'खरीदारों के अनुसार खास रंग, ज़री मोटिफ, पैटर्न और बल्क प्रोडक्शन ऑर्डर।' },
      { title: 'GI-टैग्ड और प्राइवेट लेबल सप्लाई', desc: 'GI-टैग्ड (GI No. 99), हैंडलूम मार्क, सिल्क मार्क और व्हाइट-लेबल B2B कलेक्शन।' },
    ],
    buyersHeading: 'आपका कलेक्शन — भारत और दुनिया भर के खरीदार',
    buyersSub: 'मदनपुरा, चौक, पीलीकोठी या लोहता की लोकल मंडी से आगे बढ़कर बिना दलाली भारत और 25+ देशों के वेरिफाइड खरीदारों से जुड़ें:',
    buyers: [
      { title: 'बल्क होलसेलर्स और मंडी डीलर्स', desc: 'दिल्ली (चांदनी चौक), मुंबई, सूरत, कोलकाता, जयपुर, हैदराबाद और चेन्नई के होलसेल साड़ी खरीदार।' },
      { title: 'ब्राइडल और डिज़ाइनर बुटीक', desc: 'पूरे भारत के प्रीमियम ब्राइडल बुटीक और वेडिंग ट्राउसो स्टाइलिस्ट्स।' },
      { title: 'साड़ी शोरूम और रिटेल स्टोर्स', desc: 'टियर-1 और टियर-2 शहरों के प्रतिष्ठित एथनिक शोरूम जो हर सीज़न रिपीट ऑर्डर देते हैं।' },
      { title: 'ऑनलाइन सेलर्स और रिसेलर्स', desc: 'वेरिफाइड व्हाट्सएप, इंस्टाग्राम और डिजिटल बुटीक सेलर्स—बिना मार्केटप्लेस प्राइस वॉर के।' },
      { title: 'एक्सपोर्ट खरीदार और NRI इम्पोर्टर्स', desc: 'USA, UK, UAE, सिंगापुर, कनाडा और 25+ देशों के इंटरनेशनल एथनिक इम्पोर्टर्स।' },
      { title: 'फैशन ब्रांड्स और व्हाइट-लेबल बायर्स', desc: 'वाराणसी के बुनकरों से सीधे प्राइवेट-लेबल और कस्टम बुनाई करवाने वाले डिज़ाइनर ब्रांड्स।' },
      { title: 'कॉर्पोरेट और वेडिंग प्लानर्स', desc: 'डेस्टिनेशन वेडिंग्स और कॉर्पोरेट फेस्टिव गिफ्टिंग के लिए क्यूरेटेड बल्क बनारसी ऑर्डर्स।' },
    ],
    advantagesEyebrow: 'B2B और B2C मॉडल के फायदे',
    advantagesHeading: 'वाराणसी के बुनकरों और सप्लायर्स के लिए B2B और B2C मॉडल क्यों बेहतर है?',
    advantagesSub:
      'लोकल दलाली (2%–10%) और मार्केटप्लेस कटौती (15%–35% कमीशन, ऐड्स और RTO) के बिना भारत और 25+ देशों के वेरिफाइड खरीदारों से जुड़ने का भरोसेमंद रास्ता:',
    advantages: [
      {
        title: 'बुनाई और कारीगरी पर ध्यान — मार्केटप्लेस नियमों पर नहीं',
        desc: 'बिना मार्केटप्लेस पेनल्टी, जबरन डिस्काउंट या कटौती के सिर्फ असली बनारसी बुनाई, ज़री क्वालिटी और उत्पादन पर ध्यान दें।',
      },
      {
        title: 'एक-एक पीस के बजाय बल्क और रिपीट ऑर्डर',
        desc: 'एक-एक रिटेल साड़ी बेचने के बजाय पूरे भारत के होलसेलर्स, बुटीक और शोरूम से मल्टी-पीस और रिपीट B2B ऑर्डर पाएं।',
      },
      {
        title: 'बुनकरों, कारखानेदारों और सोसाइटी के लिए उपयुक्त',
        desc: 'हैंडलूम कड़वा हो, सेमी-हैंडलूम हो या पावरलूम—मल्टीपल पीस, रिपीट सेट्स और कस्टम लूम प्रोडक्शन इस मॉडल में बिल्कुल फिट बैठते हैं।',
      },
      {
        title: 'बिना पोर्टल सेटअप के फ्री डिजिटल कैटलॉग',
        desc: 'बस व्हाट्सएप (+91 9919101369) पर फोटो और रेट भेजें—हम ₹0 लिस्टिंग फीस पर प्रोफेशनल कैटलॉग तैयार करते हैं।',
      },
      {
        title: 'ज़ीरो दलाली और 2 दिन में सीधा बैंक पेमेंट',
        desc: '30–90 दिन के गद्दी उधार या दलाल कमीशन से आज़ादी—डिलीवरी के सिर्फ 2 दिन बाद सीधे आपके बैंक अकाउंट में पेमेंट।',
      },
      {
        title: 'वाराणसी से आगे 25+ एक्सपोर्ट देशों तक विस्तार',
        desc: 'मदनपुरा, पीलीकोठी या चौक मंडी से आगे बढ़कर दिल्ली, मुंबई, बेंगलुरु, कोलकाता और USA, UK, UAE के खरीदारों से जुड़ें।',
      },
    ],
    parallelHeading: 'अपने पुराने व्यापार और मौजूदा खरीदारों के साथ-साथ बेचें',
    parallelP1:
      'Weave 365 पर कोई एक्सक्लूसिविटी लॉक-इन या पाबंदी नहीं है—यह आपके मौजूदा व्यापार की जगह नहीं लेता। आप अपनी वाराणसी गद्दी, मंडी होलसेलर्स, व्हाट्सएप खरीदारों, एग्ज़िबिशन और ऑफलाइन ऑर्डर बिल्कुल पहले की तरह जारी रख सकते हैं।',
    parallelP2:
      'Weave 365 को एक अतिरिक्त ₹0-लिस्टिंग B2B और B2C सोर्सिंग चैनल के रूप में जोड़ें जो आपकी बनारसी साड़ियाँ, सूट, लहंगे और दुपट्टे भारत व 25+ देशों के नए वेरिफाइड खरीदारों तक पहुँचाता है।',
    parallelFormula:
      'आपके पुराने खरीदार (वाराणसी मंडी व व्हाट्सएप) + Weave 365 बायर नेटवर्क = ज़्यादा ऑर्डर, ज़ीरो लॉक-इन',
    suitabilityHeading: 'क्या Weave 365 वाराणसी के बुनकरों और सप्लायर्स के लिए है?',
    suitabilitySub:
      'अगर आप वाराणसी या आसपास के बुनाई क्लस्टर से असली बनारसी टेक्सटाइल बुनते, स्टॉक करते या बनाते हैं—चाहे 1 लूम हो या 100—Weave 365 आपके लिए है:',
    suitabilityList: [
      { title: 'स्वतंत्र बुनकर (Bunkars)', desc: 'अपना रेडी हैंडलूम, सेमी-हैंडलूम या पावरलूम स्टॉक बिना बिचौलिए के सीधे खरीदारों तक पहुँचाएँ।' },
      { title: 'मास्टर वीवर (गृहस्थ / कारखानेदार)', desc: 'कई लूम और कारीगर संभालने वाले मास्टर आर्टिज़न जो पूरे भारत में सीधे B2B खरीदार चाहते हैं।' },
      { title: 'वाराणसी के बुनकर क्लस्टर्स', desc: 'मदनपुरा, पीलीकोठी, बजरडीहा, लल्लापुरा, लोहता, अलईपुरा, जैतपुरा, कोटवा और रामनगर के लूम यूनिट्स।' },
      { title: 'हैंडलूम को-ऑपरेटिव्स और प्रोड्यूसर कंपनियाँ', desc: 'GI-टैग्ड (GI No. 99), हैंडलूम मार्क और सिल्क मार्क बुनाई सप्लाई करने वाली सोसाइटी।' },
      { title: 'बनारसी साड़ी व सूट मैन्युफैक्चरर्स', desc: 'कतान, कोरा ऑर्गेंज़ा, खड्डी जॉर्जेट, टिश्यू, सूट और लहंगे बल्क में बनाने वाली यूनिट्स।' },
      { title: 'वाराणसी गद्दी, स्टॉकिस्ट और होलसेलर्स', desc: 'चौक, कुंज गली और लक्खी चबूतरा के सप्लायर्स जो अपना नेटवर्क पूरे भारत में फैलाना चाहते हैं।' },
      { title: 'कस्टम लूम और प्राइवेट-लेबल निर्माता', desc: 'बुटीक और फैशन ब्रांड्स के लिए खास रंग, ज़री मोटिफ और बल्क प्रोडक्शन करने वाले उत्पादक।' },
      { title: 'पहली बार ऑनलाइन बेचने वाले सप्लायर्स', desc: 'जिन्हें कठिन सेलर पोर्टल या स्टूडियो शूट नहीं चाहिए—बस व्हाट्सएप पर फोटो भेजकर बेचें।' },
    ],
    hubEyebrow: 'वाराणसी हब व शर्तें',
    hubHeading: 'पारदर्शी शर्तें और वाराणसी ऑपरेशंस हब',
    hubP1:
      'सिर्फ ऑनलाइन टिकट पर चलने वाले पोर्टल्स से अलग, Weave 365 (Nexrize Ventures) का फिज़िकल हब छत्तातले, गोविंदपुरा, चौक, वाराणसी में है। आप 5–10 सैंपल लेकर सीधे हमारे हब पर क्वालिटी चेक और फ्री ऑनबोर्डिंग के लिए आ सकते हैं।',
    hubP2:
      'खरीदारों का भरोसा बनाए रखने के लिए हम केवल फैब्रिक व बुनाई की सच्ची जानकारी (प्योर सिल्क, कतान, ऑर्गेंज़ा, जॉर्जेट, सेमी-हैंडलूम या पावरलूम), स्पष्ट होलसेल रेट और कन्फर्म ऑर्डर पर 3 दिन के अंदर वाराणसी हब डिस्पैच की अपेक्षा करते हैं।',
    hubMapLabel: 'गूगल मैप्स पर वाराणसी हब देखें',
    hubCallLabel: 'कॉल करें +91 9919101369',
    ledgerHeader: ['व्यापारिक शर्त', 'Weave 365 नियम'],
    ledgerRows: [
      { label: 'रजिस्ट्रेशन और मासिक फीस', value: '₹0 (100% फ्री)' },
      { label: 'बैंक पेमेंट का समय', value: 'डिलीवरी के 2 दिन बाद सीधा बैंक', highlighted: true },
      { label: 'हब डिस्पैच समय', value: 'वाराणसी (गोविंदपुरा) हब तक 3 दिन' },
      { label: 'GST रजिस्ट्रेशन', value: 'छोटे बुनकरों के लिए वैकल्पिक' },
      { label: 'एक्सक्लूसिविटी लॉक-इन', value: 'शून्य (पुराने खरीदार जारी रखें)' },
      { label: 'वाराणसी ड्रॉप-ऑफ हब', value: 'छत्तातले, गोविंदपुरा, चौक' },
    ],
    trustItems: [
      { title: 'वाराणसी फिज़िकल हब', desc: 'छत्तातले, गोविंदपुरा, चौक, वाराणसी — सोम–शनि सुबह 10 से शाम 7 बजे।' },
      { title: 'वेरिफाइड कंपनी', desc: 'Nexrize Ventures द्वारा संचालित · GSTIN: 09ADDPA8944K1ZA · IEC: ADDPA8944K।' },
      { title: 'भारत और 25+ देशों में पहुँच', desc: 'वाराणसी की बुनाई को देश-विदेश के बुटीक, रिटेलर्स और एक्सपोर्टर्स से जोड़ना।' },
    ],
    faqTitle: 'अक्सर पूछे जाने वाले सवाल (FAQs)',
    faqSub: 'बनारसी साड़ी सप्लायर रजिस्ट्रेशन, डिलीवरी के 2 दिन बाद बैंक पेमेंट, GST, रिटर्न और वाराणसी हब डिस्पैच से जुड़े सभी सवालों के साफ जवाब।',
    closingTitle: 'क्या आप अपने बनारसी कलेक्शन को बिना दलाली सीधे बेचने के लिए तैयार हैं?',
    closingDesc:
      'छत्तातले, गोविंदपुरा, चौक, वाराणसी हब से पूरे भारत और 25+ देशों के होलसेलर्स, बुटीक और एक्सपोर्टर्स तक सीधी पहुँच—₹0 लिस्टिंग फीस, फ्री व्हाट्सएप कैटलॉगिंग और डिलीवरी के 2 दिन बाद सीधे बैंक पेमेंट के साथ।',
    shareLabel: 'वाराणसी के किसी बुनकर या व्यापारी के साथ व्हाट्सएप पर शेयर करें',
    termsLabel: 'सप्लायर नियम व शर्तें पढ़ें',
    closingTagline: 'वाराणसी से दुनिया भर के खरीदारों तक',
    whatsappDeskMsg:
      'नमस्ते Weave 365 टीम, मैं वाराणसी से बनारसी साड़ी/सूट सप्लायर के रूप में जुड़ना चाहता हूँ। कृपया ऑनबोर्डिंग की जानकारी दें।',
    whatsappShareMsg:
      'वाराणसी के बुनकरों, मास्टर वीवर्स और बनारसी साड़ी सप्लायर्स के लिए Weave 365 — ₹0 फीस, फ्री व्हाट्सएप कैटलॉग, ज़ीरो मार्केटप्लेस RTO और डिलीवरी के 2 दिन बाद सीधा बैंक पेमेंट: https://www.weave365.com/hi/sell-banarasi-sarees',
    faqs: SUPPLIER_FAQS_HI,
  },
};
