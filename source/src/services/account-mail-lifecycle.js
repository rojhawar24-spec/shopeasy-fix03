// Keep auth email work alive for the lifetime of a Vercel invocation.
// Compatibility contract: Vercel's open-source @vercel/functions waitUntil
// uses Symbol.for('@vercel/request-context') (packages/functions/src/get-context.ts
// and wait-until.ts). If this runtime bridge is unavailable, do NOT silently
// detach on serverless: await delivery with the same minimum response duration
// for existing, unknown and cooldown-limited accounts. Provider calls already
// have an 8-second abort deadline. No credentials or recipient data are logged.
import { setTimeout as delay } from 'node:timers/promises';

export async function finishAccountEmail(task, {
  hosted=false,
  getContext=()=>globalThis[Symbol.for('@vercel/request-context')]?.get?.(),
  sleep=delay
}={}) {
  const work=Promise.resolve(task).catch(()=>undefined);
  if(!hosted) { void work; return 'local'; }
  try {
    const context=getContext();
    if(typeof context?.waitUntil==='function'){
      context.waitUntil(work);
      return 'runtime';
    }
  } catch {
    // The compatibility bridge is not guaranteed in every runtime.
  }
  await Promise.all([work,sleep(8500)]);
  return 'awaited';
}
