/* Telegram-authorized customer state. No local impersonation or fake server persistence. */
(function(root){
  "use strict";
  const URL="https://taiba-bot.msahbanov275.workers.dev/customer";
  const actions=new Set(["state","favorite","wait","read","readAll","remove"]);
  const id=v=>typeof v==="string"&&/^[a-z0-9_-]{1,36}$/.test(v);
  const noteId=v=>typeof v==="string"&&/^[rn]_[a-f0-9]{32}$/.test(v);
  const auth=()=>{const v=root.Telegram?.WebApp?.initData;return typeof v==="string"&&v.trim()?v:""};
  function fail(code,status=0){return Object.assign(new Error(code),{code,status})}
  function parse(value){
    if(!value||value.ok!==true||!Array.isArray(value.favorites)||!Array.isArray(value.waiting)||!Array.isArray(value.notifications)||
       value.favorites.length>200||value.waiting.length>200||value.notifications.length>100||!Number.isSafeInteger(value.unreadCount)||value.unreadCount<0||
       !value.favorites.every(id)||!value.waiting.every(id))throw fail("invalid_response");
    const notes=new Set();
    for(const n of value.notifications){
      if(!n||!noteId(n.id)||notes.has(n.id)||!id(n.itemId)||!["restock","new_product"].includes(n.kind)||n.id[0]!== (n.kind==="restock"?"r":"n")||
         typeof n.name!=="string"||typeof n.message!=="string"||!Number.isSafeInteger(n.createdAt)||n.createdAt<0||typeof n.read!=="boolean"||typeof n.availableNow!=="boolean")throw fail("invalid_response");
      notes.add(n.id);
    }
    return Object.freeze({favorites:[...new Set(value.favorites)],waiting:[...new Set(value.waiting)],notifications:value.notifications,unreadCount:value.unreadCount});
  }
  let chain=Promise.resolve();
  async function execute(action,params={}){
    const initData=auth();
    if(!initData)throw fail("invalid_init_data",401);
    if(!actions.has(action))throw fail("invalid_request");
    const payload={action,initData};
    if(action==="favorite"||action==="wait"){
      if(!id(params.id)||typeof params.enabled!=="boolean")throw fail("invalid_request");
      payload.id=params.id;payload.enabled=params.enabled;
    }else if(action==="read"||action==="remove"){
      if(!noteId(params.id))throw fail("invalid_request");
      payload.id=params.id;
    }
    const control=new AbortController(),timeout=setTimeout(()=>control.abort(),12000);
    try{
      let res;
      try{res=await fetch(URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",mode:"cors",signal:control.signal});}
      catch(_){throw fail("network_error")}
      let data;try{data=await res.json()}catch(_){throw fail("invalid_response",res.status)}
      if(!res.ok){
        const code=typeof data?.error==="string"?data.error:typeof data?.code==="string"?data.code:"customer_unavailable";
        throw fail(code,res.status);
      }
      if(auth()!==initData)throw fail("invalid_init_data",401);
      return parse(data);
    }finally{clearTimeout(timeout)}
  }
  function request(action,params){const job=chain.then(()=>execute(action,params));chain=job.catch(()=>{});return job}
  root.TAIBA_CUSTOMER_API=Object.freeze({request,hasAuthorization:()=>Boolean(auth()),parse});
})(window);
