(function (global) {
  'use strict';
  const config = global.DIARIO_LICENSE_CONFIG || {};
  const DAY=86400000, SKU='diario_anual', METHOD='https://play.google.com/billing';
  const CACHE='diario_producao_licenca_proof_v1';
  const fromB64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const decode=s=>JSON.parse(new TextDecoder().decode(fromB64(s)));
  async function verify(lease,key=config.publicKey,at=Date.now()) {
    if(typeof lease!=='string'||!key) throw Error('not_configured');
    const parts=lease.split('.');
    if(parts.length!==2) throw Error('invalid_lease');
    const pub=await crypto.subtle.importKey('jwk',key,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,fromB64(parts[1]),new TextEncoder().encode(parts[0]))) throw Error('invalid_lease');
    const p=decode(parts[0]);
    if(p.audience!=='diario-license-prod-v1'||typeof p.subject!=='string'||!p.subject||
      !Number.isFinite(p.serverTime)||!Number.isFinite(p.validUntil)||!Number.isFinite(p.trialEndsAt)||
      p.serverTime>at+300000||p.validUntil>p.serverTime+DAY||p.validUntil<=p.serverTime||
      !['trial','subscription','read_only','lifetime'].includes(p.mode)||
      p.editable!==(p.mode!=='read_only')||
      (p.mode==='lifetime'&&p.expiresAt!==null)||
      (p.editable&&p.mode!=='lifetime'&&(!Number.isFinite(p.expiresAt)||p.validUntil>p.expiresAt))) throw Error('invalid_lease');
    return p;
  }
  function editable(p,at=Date.now()){
    return !!(p?.editable && p.validUntil>at && (p.mode==='lifetime'||p.expiresAt>at) && at>=p.serverTime-300000);
  }
  function load(){try{return JSON.parse(localStorage.getItem(CACHE)||'null');}catch{return null;}}
  function save(lease,verified){try{localStorage.setItem(CACHE,JSON.stringify({lease,seenAt:Math.max(Date.now(),verified.serverTime)}));}catch{}}
  function clear(){try{localStorage.removeItem(CACHE);}catch{}}
  function tick(p,at=Date.now()){
    const c=load();
    if(!c)return false;
    if(c&&(!Number.isFinite(c.seenAt)||at<c.seenAt-300000)){clear();return false;}
    if(c){try{localStorage.setItem(CACHE,JSON.stringify({...c,seenAt:Math.max(c.seenAt,at)}));}catch{}}
    return editable(p,at);
  }
  async function cached(){
    const c=load(); if(!c) return null;
    try{if(Date.now()<c.seenAt-300000) throw Error('clock');const p=await verify(c.lease);return p;}catch{clear();return null;}
  }
  function tokenFresh(token){try{return decode(token.split('.')[1]).exp*1000>Date.now()+30000;}catch{return false;}}
  async function call(path,token,purchaseToken){
    if(!config.publicKey||!config.api) throw Error('not_configured');
    const response=await fetch(config.api+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(purchaseToken?{purchaseToken}:{}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
    const data=await response.json();
    if(!response.ok) throw Object.assign(Error(data.error||'service_unavailable'),{status:response.status});
    const p=await verify(data.lease);
    if(p.subject!==decode(token.split('.')[1]).sub) throw Error('invalid_lease');
    save(data.lease,p); return p;
  }
  async function digitalGoods(){if(!global.getDigitalGoodsService)throw Error('play_unavailable');return global.getDigitalGoodsService(METHOD);}
  async function details(){const service=await digitalGoods();const items=await service.getDetails([SKU]);return items.find(i=>i.itemId===SKU)||null;}
  async function restore(token){const service=await digitalGoods();const purchases=await service.listPurchases();let result=null;for(const p of purchases.filter(p=>p.itemId===SKU)){result=await call('/purchase',token,p.purchaseToken);}return result;}
  async function buy(token,item){
    // show() deve correr diretamente no clique, sem esperar rede antes.
    if(!tokenFresh(token)||!item||item.itemId!==SKU||!global.PaymentRequest)throw Error('sign_in_required');
    const payment=new PaymentRequest([{supportedMethods:METHOD,data:{sku:SKU}}],{total:{label:'Total',amount:{currency:item.price.currency,value:item.price.value}}});
    const response=await payment.show();
    try{const p=await call('/purchase',token,response.details.purchaseToken);await response.complete('success');return p;}
    catch(error){try{await response.complete('fail');}catch{}throw error;}
  }
  global.DiarioLicenca={verify,editable,tick,cached,clear,tokenFresh,call,details,restore,buy,hasCachedProof:()=>!!load(),configured:!!config.publicKey};
})(globalThis);
