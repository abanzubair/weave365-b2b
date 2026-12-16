'use client';

import { SellerLandingPage } from '../../../src/views/SellerLandingPage.jsx';
import { useAppNavigate } from '../../../src/hooks/useAppNavigate.js';

export default function SellerPageHindiClient() {
  const navigate = useAppNavigate();
  return <SellerLandingPage navigate={navigate} lang="hi" />;
}
