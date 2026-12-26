import { CartView } from '../../src/components/CartDrawer.jsx';

export const metadata = {
  title: 'Shopping Cart | Weave 365',
  robots: {
    index: false,
    follow: false,
  },
};

export default function CartRoute() {
  return <CartView />;
}
