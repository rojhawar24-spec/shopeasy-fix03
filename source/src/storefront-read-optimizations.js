import { formatMoneyInput, SUPPORTED_CURRENCIES, isValidCurrency, currencyMinorUnitDigits } from './security.js';
import { DEFAULT_STORE_CURRENCY, SUPPORTED_UI_LOCALES } from './store-config.js';

// Cache formatting machinery only, never amounts, prices, cookies or customer data.
// The key space is restricted to the supported currency list. Each localized
// formatter is owned by a request; the English application fallback is reusable.
const currencies=new Set(SUPPORTED_CURRENCIES);
export function createPriceFormatter(locale='en-GB'){
  const formatters=new Map();
  return (minorUnits,currency=DEFAULT_STORE_CURRENCY)=>{
    const candidate=typeof currency==='string'?currency.toUpperCase():'';
    const key=currencies.has(candidate)?candidate:DEFAULT_STORE_CURRENCY;
    let entry=formatters.get(key);
    if(!entry){
      const code=isValidCurrency(key)?key:DEFAULT_STORE_CURRENCY;
      const digits=currencyMinorUnitDigits(code);
      entry={formatter:new Intl.NumberFormat(locale,{style:'currency',currency:code,minimumFractionDigits:digits,maximumFractionDigits:digits}),factor:10**digits};
      formatters.set(key,entry);
    }
    const units=Number(minorUnits||0);
    // Intl accepts an exact decimal string. Avoid binary rounding for large
    // integer amounts where converting to a floating major unit can lose a cent.
    if(Number.isSafeInteger(units)&&Math.abs(units)>=2**51)return entry.formatter.format(formatMoneyInput(units,key));
    return entry.formatter.format(units/entry.factor);
  };
}

const POLICY_LOCALES=SUPPORTED_UI_LOCALES;
export async function readPolicySet(fields,readSetting){
  const entries=await Promise.all(Object.entries(fields).map(async ([field,key])=>[
    field,Object.fromEntries(await Promise.all(POLICY_LOCALES.map(async locale=>[
      locale,await readSetting(locale==='en'?key:key+'_'+locale,'')
    ])))
  ]));
  return Object.fromEntries(entries);
}

// Only for read-only public catalogue records. Join requests waiting to start,
// never an already dispatched query. A later request (e.g. after a manager save)
// always reads again. Keep transaction, shopper and rendered state out of here.
export function createCatalogueBatch(enabled) {
  const waiting = new Map();
  const running = new Map();
  return async function catalogueRead(keyParts, read) {
    if (!enabled) return read();
    const key = JSON.stringify(keyParts);
    const existing = waiting.get(key);
    if (existing) return structuredClone(await existing);
    if (waiting.size + running.size >= 128) return read();
    // Under load, collect the *next* batch while the database is busy.
    // Wait for settlement, never use that earlier result (even on error).
    const previous = running.get(key);
    const start = previous ? new Promise(resolve => {
      const timer = setTimeout(resolve, 40);
      const ready = () => { clearTimeout(timer); resolve(); };
      previous.then(ready, ready);
    }) : new Promise(resolve => setImmediate(resolve));
    const pending = start.then(async () => {
      waiting.delete(key);
      running.set(key, pending);
      try { return await read(); }
      finally { if (running.get(key) === pending) running.delete(key); }
    });
    waiting.set(key, pending);
    return structuredClone(await pending);
  };
}
