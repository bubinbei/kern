'use strict';
const workspaceState={ready:false,saved:{revision:0,workspace:null},draft:null,dirty:false,busy:false,timer:0,generation:0,error:'',conflict:false};
const annotationState={ready:false,saved:null,busy:false,queue:[],error:'',legacy:[],legacyError:''};
let presentationReady=false;
const copyView=v=>JSON.parse(JSON.stringify(v));
const stableView=v=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
function initialWorkspace(){return {interval_seconds:Number($('#interval').value),auto_scale:autoScale,values_mode:['normal','compact','hidden'][mode],active_layout:'default',layouts:[{id:'default',name:'Рабочая',tracks:map.parameters.slice(0,6).map((p,i)=>({id:'track-'+(i+1),parameters:[p.id],width_weight:1}))}]};}
function activeWorkspaceLayout(){return workspaceState.draft?.layouts.find(v=>v.id===workspaceState.draft.active_layout);}
function workspaceTracks(){
 if(!workspaceState.draft&&map.parameters.length){
  if(workspaceState.ready){workspaceState.draft=initialWorkspace();workspaceEdited();}
  else return initialWorkspace().layouts[0].tracks;
 }
 return activeWorkspaceLayout()?.tracks||[];
}
function workspaceOptionsChanged(){
 if(!workspaceState.ready||!workspaceState.draft)return;
 Object.assign(workspaceState.draft,{interval_seconds:Number($('#interval').value),auto_scale:autoScale,values_mode:['normal','compact','hidden'][mode]});workspaceEdited();
}
function workspaceEdited(){
 workspaceState.dirty=true;workspaceState.generation++;clearTimeout(workspaceState.timer);
 if(workspaceState.ready&&!workspaceState.error)workspaceState.timer=setTimeout(flushWorkspace,450);
 renderChartPersistence();
}
function applyWorkspace(){
 const view=workspaceState.draft;if(!view)return;
 $('#interval').value=String(view.interval_seconds);autoScale=view.auto_scale;mode=['normal','compact','hidden'].indexOf(view.values_mode);
 $('#autoScale').classList.toggle('active',autoScale);$('#values').classList.toggle('compact',mode===1);$('#values').classList.toggle('hidden',mode===2);
 offset=0;offsetTarget=0;historyAnchor=0;sizeDirty=true;
}
async function loadWorkspace(){
 const value=await api('chart-workspace');
 if(value.result!=='chart_workspace'||(workspaceState.ready&&value.revision<workspaceState.saved.revision))throw Error('Устаревший или неверный ответ раскладки');
 workspaceState.saved=copyView(value);workspaceState.draft=copyView(value.workspace);workspaceState.ready=true;workspaceState.dirty=false;workspaceState.error='';workspaceState.conflict=false;
 clearTimeout(workspaceState.timer);applyWorkspace();renderChartPersistence();
}
async function flushWorkspace(){
 if(!workspaceState.ready||!workspaceState.dirty||workspaceState.busy||workspaceState.error)return false;
 clearTimeout(workspaceState.timer);workspaceState.busy=true;renderChartPersistence();
 const generation=workspaceState.generation,submitted=copyView(workspaceState.draft),base=workspaceState.saved.revision;
 try{
  let value;
  try{value=await api('chart-workspace',{expected_revision:base,workspace:submitted});}
  catch(error){
   let checked;try{checked=await api('chart-workspace');}catch{throw error;}
   if(checked.revision>base&&stableView(checked.workspace)===stableView(submitted))value=checked;
   else{workspaceState.conflict=checked.revision!==base||error.code==='revision_conflict';throw error;}
  }
  if(value.revision<=base||stableView(value.workspace)!==stableView(submitted))throw Error('Сохранение вида не подтверждено');
  workspaceState.saved=copyView(value);
  if(generation===workspaceState.generation){workspaceState.draft=copyView(value.workspace);workspaceState.dirty=false;}
  return true;
 }catch(error){workspaceState.error=error.message;return false;}
 finally{
  workspaceState.busy=false;renderChartPersistence();
  if(workspaceState.dirty&&!workspaceState.error)workspaceState.timer=setTimeout(flushWorkspace,450);
 }
}
async function retryWorkspace(overwrite=false){
 try{
  if(!workspaceState.ready){await loadWorkspace();layout();refresh();return true;}
  const current=await api('chart-workspace');
  if(current.revision<workspaceState.saved.revision)throw Error('Получен устаревший ответ раскладки');
  if(stableView(current.workspace)===stableView(workspaceState.draft)){
   workspaceState.saved=copyView(current);workspaceState.dirty=false;workspaceState.error='';workspaceState.conflict=false;renderChartPersistence();return true;
  }
  if(current.revision!==workspaceState.saved.revision&&!overwrite){workspaceState.conflict=true;throw Error('Вид изменён в другом окне. Выберите сохранённый вид или явно сохраните свой вариант.');}
  workspaceState.saved=copyView(current);workspaceState.error='';workspaceState.conflict=false;workspaceState.dirty=true;
  return await flushWorkspace();
 }catch(error){workspaceState.error=error.message;renderChartPersistence();return false;}
}
function mutateWorkspace(action){
 if(!workspaceState.ready||!workspaceState.draft){note('Сначала загрузите раскладку графиков');return;}
 action(activeWorkspaceLayout());workspaceEdited();layout();refresh();
}
function captureTrackWidths(){
 if(!workspaceState.ready||!workspaceState.draft)return;
 const specs=activeWorkspaceLayout().tracks,elements=[...$('#tracks').children].filter(e=>e.dataset.trackId),total=elements.reduce((n,e)=>n+e.getBoundingClientRect().width,0);
 if(!total)return;
 for(const element of elements){const item=specs.find(v=>v.id===element.dataset.trackId);if(item)item.width_weight=element.getBoundingClientRect().width/total*elements.length;}
 workspaceEdited();
}
function openCurvePicker(index){
 pickerTrack=index;const specs=activeWorkspaceLayout()?.tracks||[],ids=specs[index]?.parameters||[];
 $('#curveChoice').replaceChildren(...map.parameters.filter(p=>!ids.includes(p.id)).map(p=>new Option(p.name+' · '+p.unit,p.id)));
 const list=$('#curveMembers');list.replaceChildren();
 for(const id of ids){const row=element('div','curveMember'),remove=element('button','','Убрать');row.append(element('span','',definition(id)?.name||id+' · недоступен'),remove);remove.onclick=()=>{mutateWorkspace(view=>{view.tracks[index].parameters=view.tracks[index].parameters.filter(p=>p!==id);if(!view.tracks[index].parameters.length)view.tracks.splice(index,1);});$('#curvePicker').close();};list.append(row);}
 const available=workspaceState.ready&&!!workspaceState.draft,total=specs.reduce((n,t)=>n+t.parameters.length,0);
 $('#addCurve').disabled=!available||index<0||total>=8||!$('#curveChoice').options.length;
 $('#newTrack').disabled=!available||specs.length>=6||total>=8||!map.parameters.length;
 $('#moveTrackLeft').disabled=!available||index<=0;$('#moveTrackRight').disabled=!available||index<0||index>=specs.length-1;
 $('#removeTrack').disabled=!available||index<0;
 $('#curvePicker').showModal();
}
function addWorkspaceCurve(newTrack=false){
 const id=$('#curveChoice').value;if(!id)return;
 mutateWorkspace(view=>{const total=view.tracks.reduce((n,t)=>n+t.parameters.length,0);if(total>=8)return;
  if(newTrack&&view.tracks.length<6){let n=1;while(view.tracks.some(t=>t.id==='track-'+n))n++;view.tracks.push({id:'track-'+n,parameters:[id],width_weight:1});}
  else if(!newTrack&&view.tracks[pickerTrack]&&!view.tracks[pickerTrack].parameters.includes(id))view.tracks[pickerTrack].parameters.push(id);
 });$('#curvePicker').close();
}
function acceptAnnotations(value){
 if(value.result!=='chart_annotations'||(annotationState.saved&&(value.profile_id!==annotationState.saved.profile_id||value.revision<annotationState.saved.revision)))throw Error('Устаревшие флажки или другой профиль');
 annotationState.saved=copyView(value);annotationState.ready=true;flags=copyView(value.flags);for(const p of plots)placeFlags(p);renderChartPersistence();
}
async function loadAnnotations(){acceptAnnotations(await api('chart-annotations'));annotationState.error='';renderChartPersistence();}
function queueAnnotation(build,legacy=false){
 if(!annotationState.ready){annotationState.error='Флажки профиля не загружены';renderChartPersistence();return Promise.resolve(false);}
 if(annotationState.queue.length>=16){note('Дождитесь сохранения флажков');return Promise.resolve(false);}
 return new Promise(resolve=>{annotationState.queue.push({build,legacy,resolve});drainAnnotations();});
}
async function drainAnnotations(){
 if(annotationState.busy)return;annotationState.busy=true;annotationState.error='';renderChartPersistence();
 try{
  while(annotationState.queue.length){
   const operation=annotationState.queue.shift();
   try{
    const next=operation.build(copyView(flags));if(stableView(next)===stableView(flags)&&!operation.legacy){operation.resolve(true);continue;}if(next.length>80)throw Error('Не более 80 флажков. Удалите ненужные; данные не обрезаются.');
    const base=annotationState.saved,body={expected_revision:base.revision,profile_id:base.profile_id,flags:next,import_legacy:operation.legacy};let value;
    try{value=await api('chart-annotations',body);}
    catch(error){
     let checked;try{checked=await api('chart-annotations');}catch{throw error;}
     if(checked.profile_id===base.profile_id&&checked.revision>base.revision&&stableView(checked.flags)===stableView(next)&&(!operation.legacy||checked.legacy_imported))value=checked;
     else{acceptAnnotations(checked);throw error;}
    }
    if(value.revision<=base.revision||stableView(value.flags)!==stableView(next))throw Error('Запись флажков не подтверждена');
    acceptAnnotations(value);operation.resolve(true);
   }catch(error){
    annotationState.error='Флажок не сохранён: '+error.message;operation.resolve(false);
    for(const pending of annotationState.queue)pending.resolve(false);annotationState.queue=[];break;
   }
  }
 }finally{annotationState.busy=false;renderChartPersistence();}
}
function addPersistentFlag(candidate){
 return queueAnnotation(items=>{if(items.some(f=>f.id===candidate.id&&f.raw===String(candidate.p[2])))return items;return [...items,{id:candidate.id,t:candidate.p[0],value:candidate.p[1],raw:String(candidate.p[2])}];});
}
function removePersistentFlag(flag){return queueAnnotation(items=>items.filter(f=>f.id!==flag.id||f.raw!==flag.raw));}
function readLegacyFlags(){
 try{
  const text=localStorage.getItem('kern-flags');if(!text)return;
  if(text.length>64*1024)throw Error('Старые флажки больше 64 КиБ');
  const value=JSON.parse(text);if(!Array.isArray(value)||value.length>80)throw Error('Неверный список старых флажков');
  const seen=new Set();
  for(const f of value){
   if(!f||Object.keys(f).sort().join(',')!=='id,raw,t,value'||typeof f.id!=='string'||!/^[A-Za-z0-9_.-]{1,64}$/.test(f.id)||typeof f.raw!=='string'||!/^[1-9][0-9]{0,19}$/.test(f.raw)||BigInt(f.raw)>18446744073709551615n||!Number.isSafeInteger(f.t)||f.t<0||f.t>253402300799999||!Number.isFinite(f.value)||seen.has(f.id+'|'+f.raw))throw Error('Неверные старые флажки; исходник оставлен в браузере');
   seen.add(f.id+'|'+f.raw);
  }
  annotationState.legacy=value;
 }catch(error){annotationState.legacyError=error.message;}
}
function chartPersistencePending(){return workspaceState.dirty||workspaceState.busy||annotationState.busy||annotationState.queue.length>0;}
function renderChartPersistence(){
 const view=$('#workspaceStatus'),ann=$('#annotationsStatus');if(!view||!ann)return;
 view.dataset.state=workspaceState.error?'error':workspaceState.busy||workspaceState.dirty?'pending':workspaceState.ready?(workspaceState.draft?'saved':'waiting'):'loading';
 view.textContent=workspaceState.error?'Вид: ошибка':workspaceState.busy||workspaceState.dirty?'Вид: сохраняется…':workspaceState.ready?(workspaceState.draft?'Вид: сохранён':'Вид: ждёт параметров'):'Вид: загрузка…';view.title=workspaceState.error||'Раскладка и оформление сохраняются независимо';view.classList.toggle('error',!!workspaceState.error);
 ann.dataset.state=annotationState.error?'error':annotationState.busy?'pending':annotationState.ready?'saved':'loading';
 ann.textContent=annotationState.error?'Флаги: ошибка':annotationState.busy?'Флаги: запись…':'Флаги: '+flags.length;ann.title=annotationState.error||'Флажки в текущем профиле';ann.classList.toggle('error',!!annotationState.error);
 const legacy=$('#legacyFlags');legacy.hidden=!annotationState.legacyError&&(!annotationState.legacy.length||annotationState.saved?.legacy_imported);
 legacy.textContent=annotationState.legacyError?'Старые флаги: ошибка':`Импорт флагов: ${annotationState.legacy.length}`;legacy.title=annotationState.legacyError||'Проверить флажки браузера и добавить в текущий профиль; исходник сохранится';legacy.disabled=!!annotationState.legacyError||!annotationState.ready||annotationState.busy;
 const enabled=workspaceState.ready&&!!workspaceState.draft;for(const id of ['autoScale','paramsMode','interval'])$('#'+id).disabled=!enabled;
 $('#workspaceRecoveryText').textContent=workspaceState.error||'Текущий вид сохранён в профиле.';
 $('#workspaceOverwrite').hidden=!workspaceState.conflict;$('#workspaceRetry').hidden=workspaceState.conflict;
}
function setupChartPersistence(){
 const dialog=element('dialog');dialog.id='workspaceRecovery';dialog.innerHTML='<h3>Раскладка графиков</h3><p id="workspaceRecoveryText"></p><div class="actions"><button id="workspaceRetry">Повторить</button><button id="workspaceOverwrite">Сохранить мой вариант</button><button id="workspaceReload">Загрузить сохранённое</button><button id="workspaceClose">Закрыть</button></div>';document.body.append(dialog);
 $('#workspaceStatus').onclick=()=>{renderChartPersistence();dialog.showModal();};$('#workspaceClose').onclick=()=>dialog.close();
 for(const id of ['workspaceRetry','workspaceOverwrite'])$('#'+id).onclick=async()=>{if(await retryWorkspace(id==='workspaceOverwrite'))dialog.close();};
 $('#workspaceReload').onclick=async()=>{if(workspaceState.busy)return;try{await loadWorkspace();layout();refresh();dialog.close();}catch(error){workspaceState.error=error.message;renderChartPersistence();}};
 $('#annotationsStatus').onclick=async()=>{if(annotationState.busy)return;try{await loadAnnotations();}catch(error){annotationState.error=error.message;renderChartPersistence();}};
 const legacy=element('dialog');legacy.id='legacyFlagsDialog';legacy.innerHTML='<h3>Импорт флажков браузера</h3><p id="legacyFlagsProfile"></p><p>Каждый флажок будет проверен по данным текущего профиля. Исходник в браузере останется.</p><p id="legacyFlagsError" class="error"></p><div class="actions"><button id="cancelLegacyFlags">Отмена</button><button id="importLegacyFlags">Проверить и добавить</button></div>';document.body.append(legacy);
 $('#legacyFlags').onclick=()=>{$('#legacyFlagsProfile').textContent='Профиль: '+annotationState.saved.profile_id;$('#legacyFlagsError').textContent='';legacy.showModal();};$('#cancelLegacyFlags').onclick=()=>legacy.close();
 $('#importLegacyFlags').onclick=async()=>{const button=$('#importLegacyFlags');button.disabled=true;const ok=await queueAnnotation(items=>{for(const f of annotationState.legacy)if(!items.some(v=>v.id===f.id&&v.raw===f.raw))items.push(f);return items;},true);button.disabled=false;if(ok)legacy.close();else $('#legacyFlagsError').textContent=annotationState.error;};
 $('#newTrack').onclick=()=>addWorkspaceCurve(true);
 for(const [id,direction]of [['moveTrackLeft',-1],['moveTrackRight',1]])$('#'+id).onclick=()=>{mutateWorkspace(view=>{const to=pickerTrack+direction;if(to>=0&&to<view.tracks.length)[view.tracks[pickerTrack],view.tracks[to]]=[view.tracks[to],view.tracks[pickerTrack]];});$('#curvePicker').close();};
 $('#removeTrack').onclick=()=>{mutateWorkspace(view=>view.tracks.splice(pickerTrack,1));$('#curvePicker').close();};
 window.addEventListener('beforeunload',event=>{if(chartPersistencePending()){event.preventDefault();event.returnValue='';}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&workspaceState.dirty)flushWorkspace();});
 readLegacyFlags();renderChartPersistence();
}
async function initializeChartPersistence(){
 await Promise.allSettled([
  loadWorkspace().catch(error=>{workspaceState.error=error.message;renderChartPersistence();}),
  loadAnnotations().catch(error=>{annotationState.error=error.message;renderChartPersistence();})
 ]);presentationReady=true;refresh();
}
