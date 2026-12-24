import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StoreReel } from '../generated/order-ui/components/ui/store-reel.js';

export function renderStoryMarquee(items) {
  return renderToStaticMarkup(createElement(StoreReel, {items}));
}
