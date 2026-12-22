// Server rendering keeps the native checkout form and order history usable
// without hydration, client-side credentials or a second order request.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrderTracking } from '../generated/order-ui/components/ui/order-tracking.js';
import DispatchMark from '../generated/order-ui/components/ui/dispatch-mark.js';

export const checkoutTaxi = renderToStaticMarkup(createElement(DispatchMark));
export function renderOrderTracking(steps) {
  return renderToStaticMarkup(createElement(OrderTracking, { events: steps }));
}
