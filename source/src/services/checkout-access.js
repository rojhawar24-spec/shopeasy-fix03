// Quote-only previews never create an order. A known demo identity must not
// accept public sales in a production deployment backed by the staging adapter.
export function resolveCheckoutAccess({postgresDeployment=false,environment='',demoIdentity=false,user=null}={}){
  if(!postgresDeployment)return {managerTest:false,quoteOnly:false};
  if(environment!=='production')return {managerTest:false,quoteOnly:true};
  if(!demoIdentity)return {managerTest:false,quoteOnly:false};
  const managerTest=user?.role==='manager'&&Number(user.mfa_enabled)===1;
  return {managerTest,quoteOnly:!managerTest};
}
