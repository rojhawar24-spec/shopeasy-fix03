// Server rendering keeps the native checkout form and order history usable
// without hydration, client-side credentials or a second order request.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrderTracking } from '../generated/order-ui/components/ui/order-tracking.js';
import DepotOrderButton from '../generated/order-ui/components/ui/depot-order-button.js';

export const checkoutTaxi = renderToStaticMarkup(createElement(DepotOrderButton));
export function renderOrderTracking(steps) {
  return renderToStaticMarkup(createElement(OrderTracking, { steps, className: 'parcel-timeline es:max-w-none' }));
}
