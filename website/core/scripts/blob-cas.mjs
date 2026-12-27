// A GET through the Blob delivery edge can expose a weak representation ETag.
// Conditional writes use the storage API's canonical, strong metadata ETag.
// Never substitute an unrelated metadata version for the data that was read.
export function canonicalWriteETag(readTag, headTag) {
  if (typeof readTag !== 'string' || typeof headTag !== 'string' || !readTag || !headTag ||
      headTag.startsWith('W/') || /[\r\n]/.test(readTag+headTag)) return null;
  const unweak = tag => tag.startsWith('W/') ? tag.slice(2) : tag;
  const unquote = tag => tag.startsWith('"') && tag.endsWith('"') ? tag.slice(1,-1) : tag;
  return unquote(unweak(readTag))===unquote(headTag) ? headTag : null;
}

export function createRequestBlobStore(sdk,connection,{path,initial,validate}) {
  // Scope exactly one incoming request. GET's opaque representation tag is
  // enough for version comparisons; HEAD is necessary only before a PUT.
  const observed=new Map();
  return {
    async read({forWrite=false}={}) {
      const current = await sdk.get(path,{...connection,useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:AbortSignal.timeout(6000)});
      if (current===null) return {state:initial(),version:null};
      if (current?.statusCode !== 200 || !current.stream || !current.blob?.etag) throw Error('directory-state-unavailable');
      const reader=current.stream.getReader();
      const chunks=[];
      let size=0;
      try {
        for (;;) {
          const {done,value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 196608) throw Error('directory-state-too-large');
          chunks.push(value);
        }
        const state=validate(JSON.parse(Buffer.concat(chunks).toString()));
        const version=current.blob.etag;
        // Legacy directory also passes a normal read version to its writer.
        // Record the tag only when a real exact delivery URL was observed.
        if(typeof version!=='string'||!version||typeof current.blob.url!=='string'||!current.blob.url)throw Error('directory-state-unavailable');
        observed.set(version,current.blob.url);
        return {state,version};
      } finally {
        await reader.cancel().catch(()=>{});
        reader.releaseLock();
      }
    },
    async write(version,state) {
      let conditional={allowOverwrite:false};
      if(version!==null){
        const url=observed.get(version);
        if(!url)throw Error('catalog-write-version-unobserved');
        const metadata=await sdk.head(url,{...connection,abortSignal:AbortSignal.timeout(6000)});
        const strong=canonicalWriteETag(version,metadata.etag);
        if(!strong)return false;
        conditional={allowOverwrite:true,ifMatch:strong};
      }
      try {
        await sdk.put(path,JSON.stringify(state),{...connection,...conditional,addRandomSuffix:false,
          contentType:'application/json',abortSignal:AbortSignal.timeout(6000)});
        return true;
      } catch (error) {
        if(error instanceof sdk.BlobPreconditionFailedError){console.warn('[catalog] conditional write conflict');return false;}
        if (version===null) {
          const latest = await sdk.get(path,{...connection,useCache:false,abortSignal:AbortSignal.timeout(4000)});
          if (latest?.statusCode===200 && latest.stream && latest.blob?.etag) {
            await latest.stream.cancel().catch(()=>{});
            return false;
          }
        }
        throw error;
      }
    }
  };
}
