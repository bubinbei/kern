'use strict';

// A reachable core and a durably recorded input are separate facts. Never clear
// a recorded disk fault because a later display request failed or a notice changed.
const coreHealth={status:null,seenAt:null,connectionError:'',ackAt:null};
const coreStatusLifetime=3500;

function observeCoreStatus(status){
 if(!status||typeof status.raw_batches!=='number'||!('disk_error' in status))throw Error('Неверный ответ состояния ядра');
 const now=performance.now(),previous=coreHealth.status;
 if(previous&&previous.boot===status.boot&&status.raw_batches>previous.raw_batches)coreHealth.ackAt=now;
 else if(!previous||previous.boot!==status.boot)coreHealth.ackAt=null;
 coreHealth.status=status;coreHealth.seenAt=now;coreHealth.connectionError='';renderCoreHealth();
}

function coreUnavailable(error){
 coreHealth.connectionError=error?.message||String(error);renderCoreHealth();
}

function coreHealthView(now=performance.now()){
 const status=coreHealth.status,fresh=status&&coreHealth.seenAt!==null&&now-coreHealth.seenAt<coreStatusLifetime&&!coreHealth.connectionError;
 let connection='● Подключение…',connectionTone='muted';
 if(fresh){connection='● Ядро на связи';connectionTone='good';}
 else if(coreHealth.connectionError){connection='● Нет связи с ядром';connectionTone='error';}
 else if(status)connection='● Статус ядра устарел';
 const diskError=typeof status?.disk_error==='string'?status.disk_error:null;
 let state='unknown',tone='muted',recording='Запись: состояние неизвестно',message='Состояние записи не подтверждено. Ожидается ответ ядра.',detail=coreHealth.connectionError;
 if(diskError!==null){
  state='error';tone='error';recording='Запись остановлена';detail=diskError;
  message=diskError.includes('Prototype database quota reached (4 GiB)')
   ?'Основная база достигла ограничения 4 ГиБ. Приём остановлен. Требуется обслуживание хранилища.'
   :'Основная запись остановлена: '+diskError;
  if(!fresh)message+=' Свежий статус ядра недоступен. Последняя ошибка сохраняется до подтверждения ядром.';
 }else if(fresh){
  message='';detail=`Подтверждено ядром: ${status.raw_batches} пакетов. CSV и резерв записывают собственные копии независимо.`;
  if(status.pending_write){state='pending';recording='Запись: фиксация на диск…';}
  else if(!status.active_sources||!status.raw_batches){state='waiting';recording='Запись: ожидание данных';}
  else if(coreHealth.ackAt!==null&&now-coreHealth.ackAt<Math.max(coreStatusLifetime,status.settings?.stale_after_ms||0)){
   state='confirmed';tone='good';recording='Входы: запись подтверждена';
  }else{state='idle';recording='Запись: нет новых подтверждений';}
 }
 let processing='ожидание статуса';
 if(fresh)processing=!status.last_raw_event?'ожидание входов':!status.interpreter_connected?'нет связи':status.processor_position<status.last_raw_event?'догоняет':'актуален';
 return {state,tone,recording,message,detail,connection,connectionTone,processing};
}

function renderCoreHealth(){
 const view=coreHealthView(),connection=document.querySelector('#connection'),recording=document.querySelector('#recording');
 if(connection){connection.textContent=view.connection;connection.className=view.connectionTone;connection.title=coreHealth.connectionError;}
 if(recording){recording.textContent=view.recording;recording.className=view.tone;recording.dataset.state=view.state;recording.title=view.detail;}
 const counts=document.querySelector('#counts');
 if(counts&&coreHealth.status)counts.textContent=`Пакетов: ${coreHealth.status.raw_batches} · Параметров: ${snapshot.parameters.length} · Расчёт: ${view.processing}`;
 // Native dialogs are in the top layer; a banner behind their backdrop is not
 // sufficient. Mirror the same authoritative state inside each dialog.
 for(const dialog of document.querySelectorAll('dialog')){
  if(!dialog.querySelector(':scope > [data-core-health]')){
   const banner=document.createElement('div');banner.dataset.coreHealth='';banner.className='coreHealthMessage';banner.setAttribute('role','alert');dialog.prepend(banner);
  }
 }
 for(const banner of document.querySelectorAll('[data-core-health]')){
  if(banner.textContent!==view.message)banner.textContent=view.message;
  banner.hidden=!view.message;banner.classList.toggle('critical',view.state==='error');banner.title=view.detail;
 }
}
