// Quote-only previews never create an order. A known demo identity must not
// accept public sales in a production deployment backed by the staging adapter.
export function resolveCheckoutAccess({postgresDeployment=false,environment='',demoIdentity=false,user=null}={}){
  if(!postgresDeployment)return {managerTest:false,quoteOnly:false};
  if(environment!=='production')return {managerTest:false,quoteOnly:true};
  if(!demoIdentity)return {managerTest:false,quoteOnly:false};
  const managerTest=mayCreateTestOrder(user);
  return {managerTest,quoteOnly:!managerTest};
}

// The Manager readiness panel must describe access for a PUBLIC customer,
// not the special access granted to an authenticated test-order Manager.
export function resolvePublicCheckoutStatus({postgresDeployment=false,environment='',launch=null}={}){
  const access=resolveCheckoutAccess({postgresDeployment,environment,demoIdentity:launch?.demoIdentity===true,user:null});
  if(postgresDeployment&&environment!=='production')return {ready:false,reason:'preview'};
  if(access.quoteOnly)return {ready:false,reason:'identity'};
  return launch?.ready===true?{ready:true,reason:'ready'}:{ready:false,reason:'setup'};
}

// The prefix is reserved for server-created, explicitly non-fulfillable orders.
// Preserve compatibility with previously stored test orders without a migration.
export const TEST_ORDER_PREFIX='[TEST ORDER - DO NOT SHIP]';
export function isTestOrder(order){
  return typeof order?.customer_note==='string'&&order.customer_note.startsWith(TEST_ORDER_PREFIX);
}
export function testOrderNote(note=''){
  return (TEST_ORDER_PREFIX+' '+String(note)).slice(0,500);
}
export function mayCreateTestOrder(user){
  return user?.role==='manager'&&Number(user.mfa_enabled)===1;
}


// Hosted PostgreSQL payments need an independent deployment acceptance decision.
// Turning off new checkout must not stop settlement of existing live payments.
// Neither preview nor synthetic Manager orders can initiate a real card payment.
export function resolveHostedPaymentPolicy({postgresDeployment=false,environment='',nodeEnvironment='',cardRuntimeApproved=false,apiKey=''}={}){
  const hosted=postgresDeployment===true;
  const production=hosted&&environment==='production'&&nodeEnvironment==='production';
  const liveCredential=typeof apiKey==='string'&&/^live_[A-Za-z0-9]+$/.test(apiKey.trim());
  return Object.freeze({
    cardCheckoutAllowed:!hosted||(production&&cardRuntimeApproved===true),
    webhookAllowed:!hosted||(production&&liveCredential)
  });
}

export function hostedMutationBlocked(method,path,policy){
  if(['GET','HEAD','OPTIONS'].includes(method))return false;
  if(method==='POST'&&path==='/payments/mollie/webhook'&&policy?.webhookAllowed===true)return false;
  return ['/checkout/','/payments/','/admin/peppol','/admin/newsletter/send'].some(prefix=>path.startsWith(prefix));
}

export function cardCheckoutAvailable(status,access){
  return status?.checkoutCardEnabled===true&&access?.quoteOnly===false&&access?.managerTest===false;
}
