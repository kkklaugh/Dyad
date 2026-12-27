// A retained legacy join is not forever pending, but its absence/expiry alone
// is never authorization. Only a positively confirmed, exact historical
// member-owned join may stop blocking the owner-global product fence.
export function createStpLegacyFence({joinKey,walletIdentity,verifyRetainedJoin}){
 if(![joinKey,walletIdentity,verifyRetainedJoin].every(f=>typeof f==='function'))return null;
 return async(state,member)=>{
  for(const shop of state.shops??[]){
   const row=(state.joins??[]).find(r=>r.key===joinKey(shop.id,member));if(!row)continue;
   try{
    const merchant=walletIdentity(shop.address);
    if(!merchant||await verifyRetainedJoin(row,merchant,member)!==true)return true;
   }catch{return true;}
  }
  return false;
 };
}
