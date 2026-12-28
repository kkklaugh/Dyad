import {createHash} from 'node:crypto';
import {passkeyStateFromSnapshot} from './passkey-management-store.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
export function nativeStore(pool){
 const rows=async(q,args)=>(await pool.query(q,args)).rows;
 const result=async(q,args)=>(await rows(q,args))[0]??null;
 const locked=async(subject,address,fn,authorize)=>{
  const c=await pool.connect();try{await c.query('begin');if(authorize&&!await authorize(c)){await c.query('rollback');return false;}await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[address]);const x=await c.query('select address from dyad_native.bindings where subject=$1 and address=$2',[subject,address]);if(x.rows.length!==1||authorize&&!await authorize(c)){await c.query('rollback');return false;}const r=await fn(c);await c.query('commit');return r;}catch(e){try{await c.query('rollback');}catch{}throw e;}finally{c.release();}
 };
 const subjectBinding=async subject=>(await result('select address from dyad_native.bindings where subject=$1',[subject]))?.address??null;
 return {
  async createFlow(r){await rows('delete from dyad_native.flows where id in (select id from dyad_native.flows where expires<=$1 limit 100)',[r.expires-300000]);await rows('insert into dyad_native.flows(id,browser_hash,origin,nonce,verifier,expires) values($1,$2,$3,$4,$5,$6)',[hash(r.state),hash(r.browser),r.origin,r.nonce,r.verifier,r.expires]);},
  async consumeFlow(r){const x=await result('delete from dyad_native.flows where id=$1 and browser_hash=$2 and origin=$3 and expires>$4 returning nonce,verifier,expires',[hash(r.state),hash(r.browser),r.origin,r.now]);return x&&{...r,...x,expires:Number(x.expires)};},
  async createSession(r){await rows('delete from dyad_native.sessions where bearer_hash in (select bearer_hash from dyad_native.sessions where expires<=$1 limit 100)',[r.expires-900000]);await rows('insert into dyad_native.sessions(bearer_hash,session_id,subject,origin,expires) values($1,$2,$3,$4,$5)',[hash(r.bearer),r.sessionId,r.subject,r.origin,r.expires]);},
  // One read-only SQL snapshot, one scoped checkout. No auth cache and no
  // connection held across network I/O. Existing write guards remain separate.
  async getSessionContext(bearer,origin,now,management){
   const common=`select s.session_id as "sessionId",s.subject,s.origin,s.expires,b.address`;
   const joins=` from dyad_native.sessions s left join dyad_native.bindings b on b.subject=s.subject
    where s.bearer_hash=$1 and s.origin=$2 and s.expires>greatest($3::bigint,floor(extract(epoch from statement_timestamp())*1000)::bigint)`;
   const recovery=management?`,
    coalesce((select jsonb_agg(row_to_json(a) order by a.created_at,a.id) from (
      select p.credential_id as id,p.address,p.created_at,exists(select 1 from dyad_native.passkey_recoveries r where r.credential_id=p.credential_id) as "recoveryVerified"
      from dyad_native.passkey_credentials p where p.subject=s.subject and not exists(select 1 from dyad_native.passkey_revocations v where v.credential_id=p.credential_id)
      order by p.created_at,p.credential_id limit 6) a),'[]'::jsonb) as records,
    (select jsonb_build_object('id',p.credential_id,'version',p.proof_version) from dyad_native.passkey_session_proofs p
     where p.subject=s.subject and p.session_id=s.session_id and p.origin=s.origin and p.expires>greatest($3::bigint,floor(extract(epoch from statement_timestamp())*1000)::bigint)) as proof`:'';
   const x=await result(common+recovery+joins,[hash(bearer),origin,now]);if(!x)return null;
   const {sessionId,subject,origin:sessionOrigin,expires,address,records,proof}=x;
   return {session:{sessionId,subject,origin:sessionOrigin,expires:Number(expires)},address:address??null,recovery:management?passkeyStateFromSnapshot(records,proof):null};
  },
  async getSession(bearer,origin,now){const x=await result('select session_id as "sessionId",subject,origin,expires from dyad_native.sessions where bearer_hash=$1 and origin=$2 and expires>$3',[hash(bearer),origin,now]);return x&&{...x,expires:Number(x.expires)};},
  async revokeSession(bearer,origin){
   const c=await pool.connect();try{await c.query('begin');
    const x=(await c.query('select subject from dyad_native.sessions where bearer_hash=$1 and origin=$2',[hash(bearer),origin])).rows[0];
    if(x){await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['dyad-native-passkey:'+x.subject]);await c.query('delete from dyad_native.sessions where bearer_hash=$1 and origin=$2',[hash(bearer),origin]);}
    await c.query('commit');
   }catch(e){try{await c.query('rollback');}catch{}throw e;}finally{c.release();}
  },
  getBinding:subjectBinding,
  async createChallenge(r){await rows('delete from dyad_native.challenges where nonce in (select nonce from dyad_native.challenges where expires<=$1 limit 100)',[r.expires-120000]);await rows('insert into dyad_native.challenges(nonce,subject,session_id,origin,address,expires) values($1,$2,$3,$4,$5,$6)',[r.nonce,r.subject,r.session,r.origin,r.address,r.expires]);},
  async consumeChallenge(r){const x=await result('delete from dyad_native.challenges where nonce=$1 and subject=$2 and session_id=$3 and origin=$4 and address=$5 and expires>$6 and exists(select 1 from dyad_native.sessions s where s.session_id=$3 and s.subject=$2 and s.origin=$4 and s.expires>$6) returning expires',[r.nonce,r.subject,r.session,r.origin,r.address,r.now]);return x&&{...r,expires:Number(x.expires)};},
  async bindOnce(subject,address,sessionId,origin,now){try{const ok=await result('select 1 as ok from dyad_native.sessions where session_id=$1 and subject=$2 and origin=$3 and expires>$4',[sessionId,subject,origin,now]);if(!ok)return false;await rows('insert into dyad_native.bindings(subject,address) select $1,$2 where exists(select 1 from dyad_native.sessions where session_id=$3 and subject=$1 and origin=$4 and expires>$5) on conflict(subject) do nothing',[subject,address,sessionId,origin,now]);return await subjectBinding(subject)===address;}catch(e){if(e.code==='23505')return false;throw e;}},
  async journalRead(subject,address){return result('select address,hash,unsigned_cbor as unsigned,attempted from dyad_native.signing_journal where subject=$1 and address=$2',[subject,address]);},
  async journalReserve(subject,r,authorize){return locked(subject,r.address,async c=>{
   if((await c.query('select 1 from dyad_native.signing_terminal where subject=$1 and address=$2 and hash=$3',[subject,r.address,r.hash])).rows.length)return false;
   return (await c.query('insert into dyad_native.signing_journal(subject,address,hash,unsigned_cbor) values($1,$2,$3,$4) on conflict(address) do nothing returning address',[subject,r.address,r.hash,r.unsigned])).rows.length===1;
  },authorize);},
  async journalMark(subject,address,h,authorize){return locked(subject,address,async c=>(await c.query('update dyad_native.signing_journal set attempted=true where subject=$1 and address=$2 and hash=$3 and attempted=false returning address',[subject,address,h])).rows.length===1,authorize);},
  async journalTerminal(subject,address,h,terminal){
   if(!['confirmed','confirmed-invalid','expired-unconfirmed'].includes(terminal))return false;
   return locked(subject,address,async c=>{
    const r=await c.query('delete from dyad_native.signing_journal where subject=$1 and address=$2 and hash=$3 returning address',[subject,address,h]);if(r.rows.length!==1)return false;
    await c.query('insert into dyad_native.signing_terminal(address,subject,hash,terminal) values($1,$2,$3,$4)',[address,subject,h,terminal]);return true;
   });
  },
 };
}
