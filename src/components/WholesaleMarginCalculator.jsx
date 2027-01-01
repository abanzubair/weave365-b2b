'use client';

import { useState, useMemo, useId } from 'react';
import '../styles/wholesaleMarginCalculator.css';

// Verified starting reseller prices from live Supabase catalog (Jan 2027)
const FABRIC_PRESETS = [
  { id: 'cotton-silk', label: 'Cotton Silk (₹756)', cost: 756, gst: 5, shipping: 80, qty: 1 },
  { id: 'banarasi-suit', label: 'Banarasi Suit (₹1,134)', cost: 1134, gst: 5, shipping: 90, qty: 1 },
  { id: 'katan-silk', label: 'Katan Silk (₹1,323)', cost: 1323, gst: 5, shipping: 90, qty: 1 },
  { id: 'soft-silk', label: 'Soft Silk (₹1,428)', cost: 1428, gst: 5, shipping: 85, qty: 1 },
  { id: 'organza', label: 'Kora Organza (₹1,701)', cost: 1701, gst: 5, shipping: 80, qty: 1 },
  { id: 'tissue-lot', label: 'Tissue Lot (₹2,680)', cost: 2680, gst: 5, shipping: 65, qty: 6 },
  { id: 'mashru-lot', label: 'Mashru Lot (₹3,000)', cost: 3000, gst: 5, shipping: 75, qty: 8 },
];

const formatInr = (value) => {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
};

const clampNum = (raw, min, max, fallback = 0) => {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export function WholesaleMarginCalculator({
  variant = 'wholesale',
  defaultPresetId = 'soft-silk',
}) {
  const baseId = useId();
  const initialPreset =
    FABRIC_PRESETS.find((p) => p.id === defaultPresetId) || FABRIC_PRESETS[0];

  const [activePreset, setActivePreset] = useState(initialPreset.id);
  const [unitCost, setUnitCost] = useState(String(initialPreset.cost));
  const [quantity, setQuantity] = useState(String(initialPreset.qty));
  const [gstRate, setGstRate] = useState(String(initialPreset.gst));
  const [shippingPerPc, setShippingPerPc] = useState(String(initialPreset.shipping));
  const [markupPct, setMarkupPct] = useState('60');
  const [feePct, setFeePct] = useState('2');

  const handlePresetClick = (preset) => {
    setActivePreset(preset.id);
    setUnitCost(String(preset.cost));
    setGstRate(String(preset.gst));
    setShippingPerPc(String(preset.shipping));
    setQuantity(String(preset.qty));
  };

  const results = useMemo(() => {
    const cost = clampNum(unitCost, 0, 500000, 0);
    const qty = Math.max(1, Math.round(clampNum(quantity, 1, 10000, 1)));
    const gst = clampNum(gstRate, 0, 28, 0);
    const shipping = clampNum(shippingPerPc, 0, 50000, 0);
    const markup = clampNum(markupPct, 0, 500, 0);
    const fee = clampNum(feePct, 0, 40, 0);

    const gstAmountPerPc = cost * (gst / 100);
    const landedCostPerPc = cost + gstAmountPerPc + shipping;
    const retailPricePerPc = landedCostPerPc * (1 + markup / 100);
    const feeAmountPerPc = retailPricePerPc * (fee / 100);
    const netProfitPerPc = retailPricePerPc - landedCostPerPc - feeAmountPerPc;
    const netMarginPct = retailPricePerPc > 0 ? (netProfitPerPc / retailPricePerPc) * 100 : 0;

    return {
      qty,
      gstAmountPerPc,
      landedCostPerPc,
      retailPricePerPc,
      feeAmountPerPc,
      netProfitPerPc,
      netMarginPct,
      totalInvestment: landedCostPerPc * qty,
      totalRevenue: retailPricePerPc * qty,
      totalProfit: netProfitPerPc * qty,
    };
  }, [unitCost, quantity, gstRate, shippingPerPc, markupPct, feePct]);

  const isNegative = results.netProfitPerPc < 0;

  return (
    <div className={`wmc-wrapper ${variant === 'dropshipping' ? 'is-dropshipping' : 'is-wholesale'}`}>
      <div className="wmc-card">
        <div className="wmc-presets" role="group" aria-label="Quick catalog price presets">
          <span className="wmc-presets-label">Try Live Starting Rates:</span>
          {FABRIC_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`wmc-preset-btn ${activePreset === preset.id ? 'is-active' : ''}`}
              onClick={() => handlePresetClick(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="wmc-grid">
          <div className="wmc-inputs">
            <div className="wmc-field-row">
              <div className="wmc-field">
                <label htmlFor={`${baseId}-cost`} className="wmc-label">
                  Wholesale Cost / pc
                </label>
                <div className="wmc-input-wrap">
                  <span className="wmc-prefix" aria-hidden="true">₹</span>
                  <input
                    id={`${baseId}-cost`}
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    className="wmc-input has-prefix"
                    value={unitCost}
                    onChange={(e) => {
                      setActivePreset('');
                      setUnitCost(e.target.value);
                    }}
                  />
                </div>
              </div>

              <div className="wmc-field">
                <label htmlFor={`${baseId}-qty`} className="wmc-label">
                  Order Quantity
                  <span className="wmc-label-hint">pcs</span>
                </label>
                <input
                  id={`${baseId}-qty`}
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  inputMode="numeric"
                  className="wmc-input"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
            </div>

            <div className="wmc-field-row">
              <div className="wmc-field">
                <label htmlFor={`${baseId}-gst`} className="wmc-label">
                  GST Rate
                </label>
                <select
                  id={`${baseId}-gst`}
                  className="wmc-select"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                >
                  <option value="5">5% (Domestic textile)</option>
                  <option value="0">0% (Export zero-rated)</option>
                  <option value="12">12% (Other slab)</option>
                </select>
              </div>

              <div className="wmc-field">
                <label htmlFor={`${baseId}-shipping`} className="wmc-label">
                  Shipping / pc
                  <span className="wmc-label-hint">est.</span>
                </label>
                <div className="wmc-input-wrap">
                  <span className="wmc-prefix" aria-hidden="true">₹</span>
                  <input
                    id={`${baseId}-shipping`}
                    type="number"
                    min="0"
                    step="5"
                    inputMode="numeric"
                    className="wmc-input has-prefix"
                    value={shippingPerPc}
                    onChange={(e) => setShippingPerPc(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="wmc-field">
              <label htmlFor={`${baseId}-markup-range`} className="wmc-label">
                Target Markup on Landed Cost
                <span className="wmc-label-hint">{markupPct || 0}%</span>
              </label>
              <input
                id={`${baseId}-markup-range`}
                type="range"
                min="10"
                max="200"
                step="5"
                className="wmc-range"
                aria-label="Target markup percentage slider"
                value={Math.min(200, Math.max(10, Number(markupPct) || 0))}
                onChange={(e) => setMarkupPct(e.target.value)}
              />
              <div className="wmc-range-ticks" aria-hidden="true">
                <span>10%</span>
                <span>50%</span>
                <span>100%</span>
                <span>150%</span>
                <span>200%</span>
              </div>
            </div>

            <div className="wmc-field-row">
              <div className="wmc-field">
                <label htmlFor={`${baseId}-markup`} className="wmc-label">
                  Exact Markup %
                </label>
                <div className="wmc-input-wrap">
                  <input
                    id={`${baseId}-markup`}
                    type="number"
                    min="0"
                    max="500"
                    step="1"
                    inputMode="decimal"
                    className="wmc-input has-suffix"
                    value={markupPct}
                    onChange={(e) => setMarkupPct(e.target.value)}
                  />
                  <span className="wmc-suffix" aria-hidden="true">%</span>
                </div>
              </div>

              <div className="wmc-field">
                <label htmlFor={`${baseId}-fee`} className="wmc-label">
                  Gateway / Misc Fee %
                </label>
                <div className="wmc-input-wrap">
                  <input
                    id={`${baseId}-fee`}
                    type="number"
                    min="0"
                    max="40"
                    step="0.5"
                    inputMode="decimal"
                    className="wmc-input has-suffix"
                    value={feePct}
                    onChange={(e) => setFeePct(e.target.value)}
                  />
                  <span className="wmc-suffix" aria-hidden="true">%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="wmc-results" aria-live="polite">
            <div className="wmc-hero-stat">
              <span className="wmc-hero-label">Suggested Retail Price / pc</span>
              <div className="wmc-hero-value">{formatInr(results.retailPricePerPc)}</div>
              <span className={`wmc-profit-pill ${isNegative ? 'is-negative' : ''}`}>
                {isNegative ? 'Loss' : 'Net Profit'}: {formatInr(results.netProfitPerPc)} / pc ({results.netMarginPct.toFixed(1)}% margin)
              </span>
            </div>

            <ul className="wmc-breakdown">
              <li className="wmc-breakdown-row">
                <span>GST ({clampNum(gstRate, 0, 28, 0)}%) per piece</span>
                <strong>{formatInr(results.gstAmountPerPc)}</strong>
              </li>
              <li className="wmc-breakdown-row">
                <span>Landed cost per piece (incl. GST &amp; shipping)</span>
                <strong>{formatInr(results.landedCostPerPc)}</strong>
              </li>
              <li className="wmc-breakdown-row">
                <span>Payment / packaging fee ({clampNum(feePct, 0, 40, 0)}%)</span>
                <strong>{formatInr(results.feeAmountPerPc)}</strong>
              </li>
            </ul>

            <div className="wmc-batch-box">
              <div className="wmc-batch-item">
                <span className="wmc-batch-label">Total Landed Cost ({results.qty} pcs)</span>
                <span className="wmc-batch-val">{formatInr(results.totalInvestment)}</span>
              </div>
              <div className="wmc-batch-item">
                <span className="wmc-batch-label">Total Net Profit ({results.qty} pcs)</span>
                <span className={`wmc-batch-val ${isNegative ? 'is-negative' : 'is-positive'}`}>
                  {formatInr(results.totalProfit)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="wmc-disclaimer">
        *Planning estimate only — resellers and boutiques set their own retail prices. Preset starting rates match live Weave 365 reseller pricing (January 2027); confirm final GST rate, HSN code (5007 / 5208), and freight charges on your formal invoice.
      </p>
    </div>
  );
}

export default WholesaleMarginCalculator;
