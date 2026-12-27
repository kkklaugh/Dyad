// Read-only wallet delegation explorer. All results are selected for inspection only;
// this module has no signing/transaction/submit capability.
const API='/api/v2/wallet/stake-directory';
const bech='[qpzry9x8gf2tvdw0s3jn54khce6mua7l]';
const poolPattern=new RegExp('^pool1'+bech+'{51}$');
const drepPattern=new RegExp('^drep1'+bech+'{45,54}$');
const stakePattern=new RegExp('^stake_test1'+bech+'{48,65}$');
const specialDrep=new Set(['drep_always_abstain','drep_always_no_confidence']);
const ownerPattern=/^00[a-f0-9]{112}$/;
const kindOk=x=>x==='pool'||x==='drep';
const idOk=(kind,x)=>typeof x==='string'&&(kind==='pool'?poolPattern:drepPattern).test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0;
const shape=(x,fields)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
function validStatus(x){
 return shape(x,['network','kind','stakeAddress','registered','poolId','drepId','observedAt'])&&x.network==='preprod'&&x.kind==='status'&&typeof x.stakeAddress==='string'&&stakePattern.test(x.stakeAddress)&&typeof x.registered==='boolean'&&(x.poolId===null||idOk('pool',x.poolId))&&(x.drepId===null||idOk('drep',x.drepId)||specialDrep.has(x.drepId))&&stamp(x.observedAt);
}
function validList(x,kind,page){
 return shape(x,['network','kind','items','nextPage','observedAt'])&&x.network==='preprod'&&x.kind===kind&&stamp(x.observedAt)&&Array.isArray(x.items)&&x.items.length<=25&&(x.nextPage===null||Number.isInteger(x.nextPage)&&x.nextPage===page+1&&x.nextPage<=19)&&new Set(x.items.map(y=>y?.id)).size===x.items.length&&x.items.every(y=>shape(y,['id','label'])&&idOk(kind,y.id)&&typeof y.label==='string'&&(y.label===y.id||/^[A-Za-z0-9]{1,8}$/.test(y.label)));
}
export function bindWalletDirectory({request,current,recheck,isWalletView,canReadStatus,canBrowse,t}){
 const $=id=>document.getElementById(id);
 const dialog=$('wallet-delegation-dialog'),input=$('wallet-directory-input'),result=$('wallet-directory-results');
 let active=null,status=null,phase='idle',statusEpoch=0,queryEpoch=0,searchBusy=false,mode=null,query='',page=0,nextPage=null,items=[],selected=null,listPhase='idle',focusBack=null,copyState='',stakeCopyState='';
 const titleKey=()=>mode==='pool'?'walletPoolBrowse':'walletDrepBrowse';
 function syncOwner(){
  const value=current();
  if(value!==active){active=value;status=null;phase='idle';stakeCopyState='';statusEpoch++;if(dialog.open)dialog.close();}
 }
 const set=(id,value)=>{$(id).textContent=value;};
 function delegation(kind){
  if(phase==='checking')return t('checking');
  if(!status)return active?t('walletDelegationNotChecked'):t('noWallet');
  if(!status.registered)return t('walletStakeUnregistered');
  const id=kind==='pool'?status.poolId:status.drepId;
  if(!id)return t('walletNotDelegated');
  if(id==='drep_always_abstain')return t('walletDrepAbstain');
  if(id==='drep_always_no_confidence')return t('walletDrepNoConfidence');
  return id;
 }
 function paintStatus(){
  syncOwner();
  const key=phase==='checking'?'checking':phase==='error'?'walletDirectoryUnavailable':phase==='unsupported'?'walletDelegationUnsupported':status?'walletDelegationVerified':active?'walletDelegationNotChecked':'walletDelegationConnect';
  set('wallet-delegation-status',t(key));
  for(const kind of ['pool','drep']){
   const field=$('wallet-'+kind+'-current'),value=delegation(kind);field.textContent=value;field.title=status?(kind==='pool'?status.poolId:status.drepId)??'':'';
   $('wallet-'+kind+'-open').disabled=!canBrowse();
  }
  $('wallet-stake-address-row').hidden=!status;
  set('wallet-stake-address',status?.stakeAddress??'');$('wallet-stake-address').title=status?.stakeAddress??'';
  $('wallet-stake-copy-status').hidden=!stakeCopyState;set('wallet-stake-copy-status',stakeCopyState?t(stakeCopyState):'');
 }
 async function refreshStatus(){
  syncOwner();const owner=active;
  if(!owner||!isWalletView()||!canReadStatus()||phase==='checking'){paintStatus();return;}
  if(!ownerPattern.test(owner.address??'')){status=null;phase='unsupported';paintStatus();return;}
  const epoch=++statusEpoch;status=null;phase='checking';stakeCopyState='';paintStatus();
  try{
   if(!await recheck(owner)||epoch!==statusEpoch||current()!==owner||!isWalletView())return;
   const x=await request(API,{kind:'status',address:owner.address});
   if(!validStatus(x))throw Error('invalid status');
   if(epoch!==statusEpoch||current()!==owner||!isWalletView())return;
   status=x;phase='ready';
  }catch{if(epoch===statusEpoch&&current()===owner){status=null;phase='error';}}
  finally{if(epoch===statusEpoch&&phase==='checking')phase='idle';paintStatus();}
 }
 function paintList(){
  if(!mode||!dialog.open)return;
  set('wallet-directory-title',t(titleKey()));
  set('wallet-directory-note',t(mode==='pool'?'walletPoolSearchNote':'walletDrepSearchNote'));
  input.placeholder=t(mode==='pool'?'walletPoolSearchPlaceholder':'walletDrepSearchPlaceholder');
  const form=$('wallet-directory-form');input.disabled=searchBusy;form.querySelector('button').disabled=searchBusy;
  $('wallet-directory-progress').dataset.phase=listPhase;
  result.setAttribute('aria-busy',String(searchBusy));
  set('wallet-directory-status',listPhase==='checking'?t('checking'):listPhase==='error'?t('walletDirectoryUnavailable'):listPhase==='invalid'?t('walletDirectoryInvalid'):listPhase==='ready'&&!items.length?t('walletDirectoryEmpty'):'');
  // Keep the list/focus intact during periodic workspace renders and language changes.
  const existing=[...result.children];
  if(existing.length!==items.length||existing.some((row,index)=>row.dataset.directoryId!==items[index].id||row.dataset.directoryLabel!==items[index].label)){
   const rows=items.map(item=>{
    const b=document.createElement('button');b.type='button';b.className='wallet-directory-option';b.dataset.directoryId=item.id;b.dataset.directoryLabel=item.label;
    const mark=document.createElement('span');mark.className='wallet-directory-mark';mark.setAttribute('aria-hidden','true');
    const details=document.createElement('span');details.className='wallet-directory-details';
    if(item.label!==item.id){const label=document.createElement('strong');label.textContent=item.label;details.append(label);}
    const id=document.createElement('code');id.textContent=item.id;details.append(id);
    b.append(mark,details);b.onclick=()=>{if(searchBusy)return;selected=item;copyState='';paintList();};return b;
   });
   result.replaceChildren(...rows);result.scrollTop=0;
  }
  for(const row of result.children)row.setAttribute('aria-pressed',String(row.dataset.directoryId===selected?.id));
  $('wallet-directory-prev').disabled=searchBusy||page===0;
  $('wallet-directory-next').disabled=searchBusy||nextPage===null;
  set('wallet-directory-page',t('walletDirectoryPage')+' '+(page+1));
  $('wallet-directory-selection').hidden=!selected;
  const named=Boolean(selected&&selected.label!==selected.id);
  $('wallet-directory-selected-label').hidden=!named;
  set('wallet-directory-selected-label',named?selected.label:'');
  set('wallet-directory-selected-id',selected?.id??'');
  set('wallet-directory-copy-state',copyState?t(copyState):'');
 }
 async function search(next,searchText=query){
  if(!mode||!dialog.open||!isWalletView()||!canBrowse()||searchBusy||!Number.isInteger(next)||next<0||next>19)return;
  if(typeof searchText!=='string'||!/^[A-Za-z0-9]{0,58}$/.test(searchText)){listPhase='invalid';items=[];selected=null;nextPage=null;page=0;paintList();return;}
  const epoch=++queryEpoch,kind=mode;query=searchText;page=next;items=[];selected=null;nextPage=null;copyState='';searchBusy=true;listPhase='checking';paintList();
  try{
   const x=await request(API,{kind,search:query,page});
   if(!validList(x,kind,next))throw Error('invalid directory');
   if(epoch!==queryEpoch||mode!==kind||!dialog.open||!isWalletView())return;
   items=x.items;nextPage=x.nextPage;listPhase='ready';
  }catch{if(epoch===queryEpoch){listPhase='error';items=[];}}
  finally{if(epoch===queryEpoch){searchBusy=false;paintList();}}
 }
 function open(kind,button){
  if(!kindOk(kind)||!isWalletView()||!canBrowse()||dialog.open)return;
  mode=kind;focusBack=button;query='';input.value='';page=0;nextPage=null;items=[];selected=null;copyState='';listPhase='idle';searchBusy=false;
  dialog.showModal();paintList();$('wallet-directory-title').focus({preventScroll:true});void search(0,'');
 }
 function leave(){statusEpoch++;phase='idle';status=null;stakeCopyState='';if(dialog.open)dialog.close();paintStatus();}
 $('wallet-pool-open').onclick=event=>open('pool',event.currentTarget);
 $('wallet-drep-open').onclick=event=>open('drep',event.currentTarget);
 $('wallet-directory-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{queryEpoch++;mode=null;searchBusy=false;items=[];selected=null;copyState='';result.replaceChildren();if(focusBack?.isConnected&&focusBack.getClientRects().length)focusBack.focus({preventScroll:true});focusBack=null;});
 $('wallet-directory-form').onsubmit=event=>{event.preventDefault();void search(0,input.value.trim());};
 $('wallet-directory-prev').onclick=()=>void search(page-1);
 $('wallet-directory-next').onclick=()=>{if(nextPage!==null)void search(nextPage);};
 $('wallet-directory-copy').onclick=async()=>{const item=selected;if(!item)return;try{await navigator.clipboard.writeText(item.id);if(selected===item)copyState='copied';}catch{if(selected===item)copyState='copyFailed';}paintList();};
 $('wallet-stake-copy').onclick=async()=>{const value=status,owner=active;if(!value||!owner||current()!==owner)return;try{await navigator.clipboard.writeText(value.stakeAddress);if(status===value&&current()===owner)stakeCopyState='copied';}catch{if(status===value&&current()===owner)stakeCopyState='copyFailed';}paintStatus();};
 return {render(){paintStatus();paintList();},refreshStatus,leave,busy:()=>phase==='checking'};
}
