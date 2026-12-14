// Explicit runtime stylesheet inventory. Route-specific assets are not bundled or loaded globally.
import fs from 'node:fs';
import path from 'node:path';
export const RUNTIME_STYLES = Object.freeze([
  "/css/design-foundation.min.css",
  "/theme/shop.css",
  "/css/design-polish.min.css",
  "/css/manager-workspace-easy.css",
  "/css/manager-products-easy.css",
  "/css/manager-categories-easy.css",
  "/css/manager-orders-easy.css",
  "/css/manager-after-sales.css",
  "/css/manager-promotions-easy.css",
  "/css/manager-engagement-easy.css",
  "/css/manager-content-easy.css",
  "/css/home-spotlight.css",
  "/css/product-discovery.css",
  "/css/product-photo-queue.css",
  "/css/shop-category-nav.css",
  "/css/storefront-11c.css",
  "/css/customer-11d.css"
]);
export const ROUTE_STYLES = Object.freeze(RUNTIME_STYLES.slice(3));
export function verifyRuntimeStyles(root, header) {
  const clean=header.replace(/<%[\s\S]*?%>/g,'');
  const links=[...clean.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi)].map(([tag])=>{
    const href=tag.match(/\bhref="([^"]+)"/)?.[1];
    if(!href||!/^\/(?:css\/[-a-z0-9.]+\.css|theme\/shop\.css)\?v=[-a-zA-Z0-9._]+$/.test(href))throw new Error('Invalid stylesheet URL: '+String(href));
    return href;
  });
  const urls=links.map(href=>href.split('?')[0]);
  if(JSON.stringify(urls)!==JSON.stringify(RUNTIME_STYLES))throw new Error('The runtime must preserve foundation → dynamic /theme/shop.css → polish cascade order and the full route-specific stylesheet inventory.');
  if(new Set(urls).size!==urls.length)throw new Error('Duplicate runtime stylesheets.');
  for(const href of ROUTE_STYLES){
    const stat=fs.lstatSync(path.join(root,'public',href.slice(1)));
    if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Invalid route-specific stylesheet: '+href);
  }
  return links;
}
