// Keep the Vercel build command below the platform's 256-character limit.
// Fail closed on configuration, syntax or regression failures.
import './verify-vercel-preview.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cwd=fileURLToPath(new URL('../',import.meta.url));
// Fetch a pinned OFL-licensed webfont package at build time, never in the browser.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const fontTmp=mkdtempSync(join(tmpdir(),'shopeasy-font-'));
try {
  const packed=spawnSync('npm',['pack','@fontsource-variable/noto-sans-arabic@5.3.0','--ignore-scripts','--json','--registry=https://registry.npmjs.org','--pack-destination',fontTmp],{cwd,encoding:'utf8',timeout:90000,maxBuffer:2*1024*1024});
  if(packed.error||packed.status!==0)throw new Error('Pinned Noto Sans Arabic package could not be fetched');
  const metadata=JSON.parse(packed.stdout)[0];
  if(metadata.name!=='@fontsource-variable/noto-sans-arabic'||metadata.version!=='5.3.0'||!/^[-a-zA-Z0-9.]+\.tgz$/.test(metadata.filename))throw new Error('Unexpected font package');
  const archive=join(fontTmp,metadata.filename);
  const extract=member=>{
    const result=spawnSync('tar',['-xOf',archive,member],{maxBuffer:2*1024*1024,timeout:15000});
    if(result.error||result.status!==0)throw new Error('Missing font asset: '+member);
    return result.stdout;
  };
  const font=extract('package/files/noto-sans-arabic-arabic-wght-normal.woff2');
  if(font.length<10000||font.subarray(0,4).toString('ascii')!=='wOF2')throw new Error('Invalid Arabic webfont');
  const license=extract('package/LICENSE');
  if(!license.toString('utf8').includes('SIL OPEN FONT LICENSE'))throw new Error('Missing OFL license');
  const out=join(cwd,'public','fonts');mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'noto-sans-arabic-5.3.0.woff2'),font);
  writeFileSync(join(out,'noto-sans-arabic-OFL.txt'),license);
  console.info('Pinned Noto Sans Arabic WOFF2 and license prepared.');
} finally {rmSync(fontTmp,{recursive:true,force:true});}

const checks=[
  ['--check','src/server.js'],
  ['--check','src/shared-rate-limiter.js'],
  ['--check','public/js/home-spotlight.js'],
  ['--check','public/js/spotlight-manager.js'],
  ['--check','public/js/admin-settings-ux.js'],
  ['--test','test/admin-settings-browser-state.test.js','test/storefront-branding.test.js','test/manager-storefront-settings.test.js'],
  ['--check','public/js/manager-workspace-easy.js'],
  ['--check','public/js/manager-products-easy.js'],
  ['--check','public/js/manager-categories-easy.js'],
  ['--test','test/manager-categories-easy.test.js','test/catalog-categories.test.js','test/r22-fix3-category-returns-input-regression.test.js'],
  ['--check','public/js/manager-promotions-easy.js'],
  ['--check','public/js/manager-content-easy.js'],
  ['--test','test/manager-content-easy.test.js','test/restock-stories-ux.test.js'],
  ['--test','test/manager-final-review.test.js','test/gdpr-manager-tools.test.js','test/license-metadata.test.js','test/manager-operations-easy.test.js','test/manager-staff-management.test.js','test/manager-ui-audit.test.js','test/2027-financial-integrations.test.js','test/peppol-transport-security.test.js'],
  ['--test','test/manager-promotions-easy.test.js','test/manager-engagement-easy.test.js','test/customer-engagement-regression.test.js'],
  ['--test','test/manager-orders-easy.test.js','test/workflow-order-ux-regression.test.js','test/order-hardening.test.js','test/manager-after-sales.test.js','test/refund-cross-ledger.test.js'],
  ['--test','test/manager-products-easy.test.js','test/product-list-navigation.test.js'],
  ['--test','test/manager-workspace-easy.test.js','test/manager-navigation-regression.test.js'],
  ['--check','public/js/product-news.js'],
  ['--check','public/js/category-scroll.js'],
  ['--check','public/js/shop-category-nav.js'],
  ['--test','test/home-spotlight.test.js','test/home-spotlight-interaction.test.js','test/product-arrival-rail.test.js','test/product-news-interaction.test.js','test/recently-viewed-retirement.test.js','test/home-category-scroll.test.js','test/shop-category-nav.test.js','test/related-products-feature-toggle.test.js'],
  ['--test','postgres/bridge.test.mjs','postgres/settings-batcher.test.mjs','test/preview-performance-assets.test.js','test/product-photo-preview-regression.test.js','test/storefront-performance-regression.test.js','test/fast-search-regression.test.js','test/no-ai-regression.test.js','test/shop-catalog-copy.test.js','test/product-gallery-interaction.test.js','test/home-arrival-interaction.test.js','test/cart-studio-interaction.test.js','test/product-arrival-policy.test.js','test/product-ribbons.test.js','test/login-csrf-recovery.test.js','test/shared-rate-limiter.test.js','test/security-stage2-boundaries.test.js','test/security.test.js','test/admin-route-authorization-contract.test.js','test/fix02-navigation-mfa.test.js','test/mfa.test.js','test/manager-session-cookie-rotation.test.js','test/stored-xss-hardening.test.js','test/r19-image-security-and-quality.test.js','test/multer-security-regression.test.js','test/release-lockfile-security-baseline.test.js','test/security-login-failure-logging.test.js']
];
for(const args of checks){
  const result=spawnSync(process.execPath,args,{cwd,stdio:'inherit',shell:false});
  if(result.error || result.status!==0) throw new Error('Preview build regression check failed: '+args[0]);
}
console.info('Preview performance and upload regression checks passed.');
// The isolated launcher strips deployment credentials and allocates disposable
// per-worker SQLite databases before running real HTTP and database tests.
const securityIntegration=spawnSync(process.execPath,['scripts/run-tests.mjs',"test/catalog-sql-security.integration.test.js","test/credential-issuance-race.test.js","test/manager-dashboard.integration.test.js","test/order-access-http.integration.test.js","test/fix03-security-ops-http.test.js","test/fix03-security-ops-upload.test.js","test/upload-quota.integration.test.js","test/upload-multipart-limits.test.js","test/fix03-security-ops-images.test.js"],{
  cwd,stdio:'inherit',shell:false,timeout:180000
});
if(securityIntegration.error||securityIntegration.status!==0)throw new Error('Preview security integration check failed');
console.info('Isolated security integration checks passed.');
const checkoutIntegration=spawnSync(process.execPath,['scripts/run-tests.mjs',
  'test/sqlite-concurrency.test.js','test/checkout-intent.test.js','test/checkout-success-cart-safety.test.js',
  'test/checkout-template-recovery.test.js','test/order-hardening.test.js','test/payment-providers.test.js',
  'test/order-return-currency-and-discount.test.js','test/cart-coupon-bundle-minimum.test.js',
  'test/checkout-r7-journey.test.js','test/r22-fix4-checkout-variant-regression.test.js',
  'test/checkout-access.test.js','test/checkout-session-revision.integration.test.js','test/checkout-fulfillment.integration.test.js','test/gift-card-commerce.integration.test.js'
],{cwd,stdio:'inherit',shell:false,timeout:180000});
if(checkoutIntegration.error||checkoutIntegration.status!==0)throw new Error('Preview checkout integration check failed');
console.info('Isolated checkout integration checks passed.');
