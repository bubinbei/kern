'use strict';
// One renderer/DTO for the system inventory and each writer's own workspace.
const fileInventory={reply:null,pending:null,seen:0,error:'',actionBusy:false};
function fileBytes(value){if(value==null)return 'неизвестно';let n=Number(value),i=0;const units=['Б','КиБ','МиБ','ГиБ','ТиБ'];while(n>=1024&&i<4){n/=1024;i++;}return n.toLocaleString('ru-RU',{maximumFractionDigits:i?2:0})+' '+units[i];}
function fileSize(value,label){const e=element('span','fileSize',label+fileBytes(value));if(value!=null)e.title=value+' байт';return e;}
function fileState(row){return ({available:'Доступен',missing:'Файл / папка отсутствует',unavailable:'Недоступен',unknown:'Неизвестно',included:'Уже учтено в текущей коллекции'})[row.state]||row.state;}
async function refreshFileInventory(){
 if(fileInventory.pending)return fileInventory.pending;
 if(performance.now()-fileInventory.seen<1000)return;
 fileInventory.pending=(async()=>{try{const value=await api('storage-status');if(value.result!=='storage_status'||!Array.isArray(value.artifacts)||value.artifacts.length>32)throw Error('Неверный обзор файлов');fileInventory.reply=value;fileInventory.error='';fileInventory.seen=performance.now();}catch(e){fileInventory.error=e.message;}finally{fileInventory.pending=null;}})();
 return fileInventory.pending;
}
async function performFileAction(row,action,button){
 if(fileInventory.actionBusy)return;fileInventory.actionBusy=true;button.disabled=true;
 try{await api('file-action',{artifact_id:row.artifact_id,action});note('Команда передана Проводнику');}
 catch(e){note('Не удалось открыть: '+e.message);const cell=button.closest('td');let error=cell.querySelector('.fileActionError');if(!error){error=element('p','error fileActionError');cell.append(error);}error.textContent=e.message;}
 finally{fileInventory.actionBusy=false;button.disabled=false;}
}
function renderFileRows(root,owner){
 const reply=fileInventory.reply,rows=(reply?.artifacts||[]).filter(r=>!owner||(owner==='csv'?r.artifact_id==='csv':r.artifact_id.startsWith('backup')));
 root.append(element('p','muted fileInventoryTime',(reply?.updated_at?'Замер: '+new Date(reply.updated_at).toLocaleString('ru-RU'):'Ожидается первый замер')+(reply?.pending?' · подсчитывается…':'')+' · размеры папок — оценка, общий итог не складывается.'));
 if(fileInventory.error||reply?.error)root.append(element('p','error',fileInventory.error||reply.error));
 if(!rows.length){root.append(element('p','muted','Сведения ещё не получены.'));return;}
 const wrap=element('div','fileTableWrap'),table=element('table','fileTable'),head=element('thead'),tr=element('tr');
 for(const title of ['Назначение / путь','Размер','Состояние записи','Действия'])tr.append(element('th','',title));head.append(tr);table.append(head);const body=element('tbody');
 for(const row of rows){
  const tr=element('tr');tr.dataset.artifactId=row.artifact_id;
  const place=element('td');place.append(element('b','',row.kind),element('div','backupPath filePath',row.actual_path||'Путь неизвестен'));
  const normalized=p=>String(p||'').replaceAll('\\','/').toLowerCase(),sameDestination=row.artifact_id==='backup'&&normalized(row.actual_path).startsWith(normalized(row.configured_path)+'/');
  if(row.configured_path&&row.configured_path!==row.actual_path&&!sameDestination)place.append(element('div','muted filePath','Сохранено в настройках: '+row.configured_path));
  if(row.note)place.append(element('div','muted',row.note));
  const size=element('td');
  if(!row.is_dir)size.append(fileSize(row.bytes,'Файл: '));
  if(row.collection_bytes!=null)size.append(fileSize(row.collection_bytes,'Коллекция: '));
  if(row.pair_bytes!=null)size.append(fileSize(row.pair_bytes,'Файл + хвост: '));
  if(row.scan){size.append(element('div','muted',({counting:'Подсчитывается',incomplete:'Неполный подсчёт',estimate:'Оценка'})[row.scan.state]+' · '+row.scan.entries+' записей'));if(row.scan.bytes==null)size.append(fileSize(row.scan.measured_bytes,'Учтено: ≥ '));if(row.scan.error)size.append(element('div','error',row.scan.error));}
  if(!size.children.length)size.append(element('div','muted',row.artifact_id==='backup_configured'?'Объём — в строке коллекции':row.artifact_id==='profile'?'Общий размер не суммируется':'Размер: неизвестно'));
  size.append(element('div','muted','Том: '+(row.volume_id?.replace('\\\\?\\','')||'неизвестен')),fileSize(row.free_bytes,'Свободно на томе: '));if(row.volume_error)size.append(element('div','muted',row.volume_error));
  const state=element('td');state.append(element('div',row.error?'error':'',fileState(row)));
  if(row.error)state.append(element('div','error',row.error));
  const r=row.recording;
  if(r){
   const stale=r.state==='stale'||(r.updated_at&&Date.now()-r.updated_at>5000)||(reply?.updated_at&&Date.now()-reply.updated_at>8000);
   state.append(element('div',stale?'error':'',stale?'Последний отчёт устарел':r.state==='reported'?'Свежий отчёт писателя':r.state==='unknown'?'Подтверждение записи неизвестно':r.pending_write?'Фиксация на диск…':'Ответ ядра'));
   if(r.position!=null)state.append(element('div','','Подтверждённая позиция: '+r.position+(r.through!=null?' / '+r.through:'')));
   if(r.lag!=null)state.append(element('div','','Отставание: '+r.lag+' событий'));
   if(r.active_revision!=null)state.append(element('div','','Версия писателя: '+r.active_revision));
   if(r.updated_at)state.append(element('div','muted',new Date(r.updated_at).toLocaleString('ru-RU')));
   if(r.error)state.append(element('div','error',r.error));
  }
  if(row.revisions)state.append(element('div','','Сохранённая версия: '+(row.revisions.saved??'неизвестна')+(row.revisions.workspace!=null?' · раскладка: '+row.revisions.workspace:'')));
  if(row.details){const d=row.details;if(d.segment_bytes)state.append(fileSize(d.segment_bytes,'Порог сегмента: '),element('div','','Сегментов: '+d.segments));if(d.compression)state.append(element('div','','Сжатие: '+d.compression+' · '+d.layout),element('div','','Все входы; параметры каждые '+d.parameters_seconds+' с'),element('div','','Сохранённая версия: '+d.saved_revision));}
  const actions=element('td','fileActions');
  for(const [action,label] of [['open_folder','Открыть папку'],...(!row.is_dir?[['show_file','Показать файл']]:[])]){const b=element('button','',label);b.dataset.fileAction=action;b.disabled=!row.can_reveal;b.onclick=()=>performFileAction(row,action,b);actions.append(b);}
  const copy=element('button','','Копировать путь');copy.disabled=!row.actual_path;copy.onclick=async()=>{try{await navigator.clipboard.writeText(row.actual_path);note('Путь скопирован');}catch{note('Копирование недоступно; выделите текст пути.');}};actions.append(copy);
  tr.append(place,size,state,actions);body.append(tr);
 }
 table.append(body);wrap.append(table);root.append(wrap);
 root.append(element('p','muted','Резерв: активные .kbk и .tail переносятся согласованно. Открытие папки не создаёт переносимую копию. Содержимое настроек и ключи доступа здесь не показываются.'));
}
async function refreshFileWorkspace(item){
 const epoch=item.epoch;await refreshFileInventory();if(epoch!==item.epoch||tab!==item.screen||document.hidden)return;
 const root=document.getElementById(item.screen).querySelector('.moduleOverview'),stamp=JSON.stringify([fileInventory.reply?.updated_at,fileInventory.reply?.pending,fileInventory.error,(fileInventory.reply?.artifacts||[]).map(r=>r.recording?.updated_at?Date.now()-r.recording.updated_at>5000:false),fileInventory.reply?.updated_at?Date.now()-fileInventory.reply.updated_at>8000:false]);
 if(root.dataset.inventoryStamp===stamp)return;
 const focused=document.activeElement?.closest('[data-artifact-id]'),focusId=focused?.dataset.artifactId,focusAction=document.activeElement?.dataset.fileAction;
 renderModuleOverview(item,item.description||'Размеры, расположение и состояние файлов текущего профиля.');
 root.dataset.inventoryStamp=stamp;renderFileRows(root,item.id==='files'?null:item.id);
 if(focusId&&focusAction)root.querySelector(`[data-artifact-id="${focusId}"] [data-file-action="${focusAction}"]`)?.focus();
}
