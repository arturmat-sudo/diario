(function(global){
  'use strict';
  const LEGACY='diario_escolar_dinamico_v2', OWNER='diario_producao_legacy_owner_v1';
  const keyFor=subject=>'diario_producao_conta:'+encodeURIComponent(subject)+':diario_producao_escolar_dinamico_v2';
  const object=raw=>{
    const value=JSON.parse(raw);
    if(!value||Array.isArray(value)||typeof value!=='object')throw Error('invalid_data');
    return value;
  };
  function inspect(storage,subject){
    const owner=storage.getItem(OWNER);
    if(owner&&owner!==subject)return {state:'claimed_elsewhere'};
    if(owner===subject)return {state:'claimed'};
    const raw=storage.getItem(LEGACY);
    if(raw===null)return {state:'empty'};
    try{
      const data=object(raw);
      if(!Object.keys(data).length)return {state:'empty'};
      return {state:'pending',count:Object.keys(data).length};
    }catch{return {state:'invalid'};}
  }
  async function copy(storage,subject,authorize,locks=global.navigator?.locks){
    if(!subject||!authorize())throw Error('identity_required');
    if(!locks?.request)throw Error('lock_unavailable');
    return locks.request('diario-producao-migracao-v1',async()=>{
      if(!authorize())throw Error('identity_required');
      const info=inspect(storage,subject);
      if(info.state!=='pending')return info;
      const raw=storage.getItem(LEGACY);
      object(raw);
      const target=keyFor(subject), old=storage.getItem(target);
      if(old!==null&&old!==raw&&Object.keys(object(old)).length)throw Error('target_not_empty');
      // Keep the legacy data intact. No merge, overwrite, upload or deletion here.
      storage.setItem(target,raw);
      if(storage.getItem(target)!==raw)throw Error('copy_failed');
      if(!authorize())throw Error('identity_required');
      storage.setItem(OWNER,subject);
      if(storage.getItem(OWNER)!==subject)throw Error('copy_failed');
      return {state:'claimed',count:info.count};
    });
  }
  global.DiarioMigracao={inspect,copy,keyFor};
})(globalThis);
