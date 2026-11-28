export const metadata = {
  title: 'Weave 365 – Supplier Terms & Conditions',
  description: 'Weave 365 – Supplier Terms & Conditions',
  robots: { index: false, follow: false },
};

const bodyFont = "var(--font-body, 'Manrope', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)";

const headingStyle = {
  fontFamily: bodyFont,
  fontSize: '16px',
  fontWeight: 700,
  lineHeight: 1.4,
  margin: '20px 0 6px',
  color: '#111111',
};

const paragraphStyle = {
  margin: '0 0 16px',
  color: '#1f2937',
};

export default function SupplierTermsConditionsPage() {
  return (
    <div
      style={{
        background: '#ffffff',
        color: '#111111',
        fontFamily: bodyFont,
        fontSize: '15px',
        lineHeight: 1.65,
        padding: '40px 20px 64px',
      }}
    >
      <article style={{ maxWidth: '760px', margin: '0 auto' }}>
        <h1
          style={{
            fontFamily: bodyFont,
            fontSize: '24px',
            fontWeight: 700,
            lineHeight: 1.3,
            margin: '0 0 20px',
            color: '#111111',
          }}
        >
          Weave 365 – Supplier Terms &amp; Conditions
        </h1>

        <p style={{ margin: '0 0 18px', color: '#1f2937' }}>
          Dear Supplier,
          <br />
          Weave 365 ke saath business karne ke liye neeche diye gaye Terms &amp; Conditions ka follow karna zaroori hai. Hum apne customers ko best product quality, accurate designs aur timely delivery provides karne ke liye committed hain. Isliye sabhi suppliers se request hai ki har order mein in guidelines ka strictly follow karein.
        </p>

        <h2 style={headingStyle}>1. Same Product &amp; Design</h2>
        <p style={paragraphStyle}>
          Weave 365 ko jo product photo ya catalogue share kariyega, aapko wahi exact product aur design supply karna hoga. Product mein kisi bhi tarah ka change accept nahi kiya jayega.
        </p>

        <h2 style={headingStyle}>2. Exact Colour Matching</h2>
        <p style={paragraphStyle}>
          Photo ya catalogue mein jo colour dikhaya gaya hai, aapko wahi exact colour supply karna hoga. Kisi bhi tarah ka different shade ya doosra colour accept nahi kiya jayega.
        </p>

        <h2 style={headingStyle}>3. Delivery Se Pehle Quality Check</h2>
        <p style={paragraphStyle}>
          Har saree, suit, lehenga ya dupatta deliver karne se pehle uski proper quality checking karna aapki responsibility hogi. Checking mein color difference, fabric quality, weaving, finishing, cuts, holes aur kisi bhi tarah ke defects ko properly check karein. Koi bhi color difference, defective ya damaged product ki delivery na karein.
        </p>

        <h2 style={headingStyle}>4. Stock Availability Update</h2>
        <p style={paragraphStyle}>
          Agar koi design ya colour stock mein available nahi hai, toh aapko Weave 365  ke app pe update karna aap ki responsibility hogi. Bina availability confirm kiye kisi bhi product ko update nahi kare, taaki customer ko galat commitment / information na ja sake.
        </p>

        <h2 style={headingStyle}>5. Delivery Timeline – Within 3 Days</h2>
        <p style={paragraphStyle}>
          Har confirmed order ki delivery, order confirmation ke 3 din ke andar complete honi chahiye. Is timeline ko maintain karna supplier ki responsibility hogi.
        </p>

        <h2 style={headingStyle}>6. Late Delivery Policy</h2>
        <p style={paragraphStyle}>
          Agar kisi order ki delivery 3 din se late hoti hai, toh Weave 365 woh product sirf tabhi accept karega jab customer delayed delivery ke liye ready ho. Agar customer delay ki wajah se order cancel kar deta hai, toh Weave 365 us product ko accept karne ke liye responsible nahi hoga.
        </p>

        <h2 style={headingStyle}>7. Safe &amp; Secure Packaging</h2>
        <p style={paragraphStyle}>
          Supplier ko har product proper aur secure packing mein dispatch karna hoga, taaki transportation ke dauran product mein kisi bhi tarah ka damage, daag ya kharabi na aaye.
        </p>

        <h2 style={headingStyle}>8. Return Policy – Quality &amp; Product Defects</h2>
        <p style={paragraphStyle}>
          Agar customer ko product mein colour variation, fabric quality issue, weaving defect, cut, hole ya kisi bhi tarah ka product-related defect milta hai aur product return hota hai, toh supplier ko woh product wapas lena hoga.
        </p>

        <h2 style={headingStyle}>9. Courier Charges on Returns</h2>
        <p style={paragraphStyle}>
          Agar product colour variation, quality issue, damage, defect, cut ya hole ki wajah se return hota hai, toh product bhejne aur wapas mangwane, dono taraf ke courier charges supplier ko bear karne honge.
        </p>

        <h2 style={headingStyle}>10. Payment Terms</h2>
        <p style={paragraphStyle}>
          Successfully product deliver hone ke 2 din baad supplier ka payment clear kar diya jayega.
        </p>

        <h2 style={headingStyle}>11. Repeated Issues Par Action</h2>
        <p style={paragraphStyle}>
          Agar kisi supplier ki taraf se baar-baar quality defects, colour mismatch, incorrect design ya late delivery ki complaints milti hain, toh Weave 365 ko future orders hold ya permanently discontinue karne ka poora right hoga. Iske alawa, concerned supplier ke products ko Weave 365 ki website se remove bhi kiya ja sakta hai.
        </p>

        <h2 style={{ ...headingStyle, marginTop: '24px' }}>Important Note</h2>
        <p style={paragraphStyle}>
          Weave 365 ke saath business continue karne ka matlab hai ki supplier upar diye gaye sabhi Terms &amp; Conditions ko accept karta hai aur unka proper follow karne ke liye agree hai.
        </p>

        <p style={{ margin: '0 0 24px', color: '#1f2937' }}>
          Hum suppliers se professional working relationship, product quality aur timely service maintain karne ki expectation rakhte hain.
        </p>

        <p style={{ margin: 0, color: '#111111' }}>
          Regards,
          <br />
          Team Weave 365
        </p>
      </article>
    </div>
  );
}
