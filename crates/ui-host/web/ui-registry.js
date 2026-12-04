'use strict';
// Trusted local renderers only. Plugin metadata is data, never a script/HTML URL.
const uiModules=new Map();
const uiRegistry={ready:false,plugins:[],error:'',diagnostic:'',pending:null,seen:0,active:null};
function uiModule(id){return uiModules.get(id);}
function uiForScreen(screen){return [...uiModules.values()].find(m=>m.screen===screen);}
function uiSettingsModules(){return [...uiModules.values()].filter(m=>m.availability!=='absent'||($('#appSettings')?.open&&settingsSection===m.id));}
function uiScope(){
 const cleanup=[];let disposed=false;
 return {event(target,name,fn,options){target.addEventListener(name,fn,options);cleanup.push(()=>target.removeEventListener(name,fn,options));},
  interval(fn,ms){const timer=setInterval(fn,ms);cleanup.push(()=>clearInterval(timer));},
  observe(observer,target){observer.observe(target);cleanup.push(()=>observer.disconnect());},
  add(fn){cleanup.push(fn);},dispose(){if(disposed)return;disposed=true;for(const fn of cleanup.splice(0).reverse())try{fn();}catch{};}};
}
function registerUIModule(spec){
 if(uiModules.has(spec.id)||!/^[A-Za-z0-9_.-]{1,64}$/.test(spec.id))throw Error('Invalid or duplicate UI module');
 const item={...spec,availability:spec.local?'local':'unknown',plugin:null,error:'',mounted:false,active:false,busy:false,epoch:0,scope:uiScope(),activeScope:null};
 uiModules.set(item.id,item);return item;
}
function uiVisible(item){return item.availability!=='absent';}
function uiRendererEnabled(item){return !item?.renderer||item.local||(item.availability==='installed'&&item.plugin?.kind==='builtin_ui'&&item.plugin.state==='running');}
function uiCanUse(id){const item=uiModule(id);return !!item&&uiVisible(item)&&!item.error&&!item.disposed&&uiRendererEnabled(item);}
function uiStateText(item){
 if(item.availability==='absent')return 'Пакет отсутствует';
 if(item.error)return 'Ошибка экрана: '+item.error;
 if(item.local&&!item.plugin)return 'Встроенный интерфейс';
 if(!item.plugin||uiRegistry.error)return 'Состояние процесса неизвестно';
 return ({running:'Работает',stopped:'Остановлен',starting:'Запускается',closed:'Закрыт',failed:'Ошибка процесса',error:'Ошибка процесса'})[item.plugin.state]||item.plugin.state||'Неизвестно';
}
function uiReport(item,error){
 item.error=error.message||String(error);item.epoch++;uiDeactivate(item);item.disable?.();renderUIModuleState(item);renderUINavigation();
}
function uiSync(id,action){const item=uiModule(id);if(!item?.mounted||!uiCanUse(id))return;try{return action();}catch(error){uiReport(item,error);}}
async function uiInvoke(item,phase){
 if(!item||!uiCanUse(item.id)||item.busy)return;
 const epoch=item.epoch;item.busy=true;
 try{await item[phase]?.(item);}
 catch(error){if(epoch===item.epoch)uiReport(item,error);}
 finally{item.busy=false;}
}
function uiMount(item){
 if(item.mounted||item.disposed||!uiVisible(item)||!uiRendererEnabled(item))return;
 item.scope.add(()=>{
  for(const id of [item.screen,...(item.dialogs||[])]){
   const root=document.getElementById(id);if(!root)continue;
   for(const node of [root,...root.querySelectorAll('*')])for(const event of ['onclick','oninput','onchange','onpointerdown','onpointermove','onpointerup','onpointercancel','onlostpointercapture','onauxclick','oncontextmenu'])node[event]=null;
   root.inert=true;
  }
 });
 try{item.mount?.(item);item.mounted=true;}catch(error){item.disposed=true;item.scope.dispose();uiReport(item,error);}
}
function uiDeactivate(item){
 if(!item)return;item.epoch++;item.active=false;item.activeScope?.dispose();item.activeScope=null;
 try{item.deactivate?.(item);}catch(error){item.error=error.message;}
}
function disposeUIModule(id){
 const item=uiModule(id);if(!item)return;uiDeactivate(item);item.scope.dispose();
 try{item.dispose?.(item);}catch(error){item.error=error.message;}
 item.disposed=true;item.error=item.error||'Экран освобождён. Перезагрузите интерфейс для повторного подключения.';renderUIModuleState(item);
}
function uiActivate(item){
 if(!item||document.hidden||!uiCanUse(item.id)||!item.mounted)return;
 item.active=true;item.activeScope=uiScope();
 const epoch=item.epoch;
 try{Promise.resolve(item.activate?.(item)).catch(error=>{if(epoch===item.epoch)uiReport(item,error);});}catch(error){uiReport(item,error);}
}
function renderUINavigation(){
 const root=$('#moduleTabs');if(!root)return;const keep=new Set();let at=0;
 const service=$('#serviceScreens'),extras=[];
 $('#chartTools').classList.toggle('hidden',tab!=='charts'||!uiCanUse('charts'));
 for(const item of uiModules.values()){
  if(item.settingsOnly||!uiVisible(item)||(!uiRegistry.ready&&!item.local))continue;
  if(!['charts','log-charts','processor','im2480'].includes(item.id)){extras.push(item);continue;}
  let button=[...root.children].find(b=>b.dataset.module===item.id);
  if(!button){button=element('button','',item.title);button.dataset.tab=item.screen;button.dataset.module=item.id;button.onclick=()=>navigateUI(item.screen);}
  if(item.id==='im2480')button.id='imTab';button.classList.toggle('active',tab===item.screen);button.setAttribute('aria-selected',String(tab===item.screen));button.title=uiStateText(item);
  if(root.children[at]!==button)root.insertBefore(button,root.children[at]||null);keep.add(button);at++;
 }
 for(const button of [...root.children])if(!keep.has(button))button.remove();
 const options=Array.from(service.options).slice(1);
 if(options.length!==extras.length||extras.some((item,i)=>options[i].value!==item.id||options[i].text!==item.title)){
  service.replaceChildren(service.options[0],...extras.map(item=>new Option(item.title,item.id)));
 }
 service.hidden=!extras.length;
 service.value=extras.find(item=>item.screen===tab)?.id||'';
 service.classList.toggle('active',!!service.value);
}
function renderUIModuleState(item){
 const screen=document.getElementById(item.screen);if(!screen)return;
 let status=screen.querySelector(':scope > .uiModuleState');if(!status){status=element('div','uiModuleState');screen.prepend(status);}
 const blocked=item.availability==='absent'||!!item.error;
 status.hidden=item.local&&!item.error;
 status.dataset.state=item.error?'error':item.availability;
 status.replaceChildren(element('span',blocked?'error':'muted',uiStateText(item)+(item.plugin?.detail?' · '+item.plugin.detail:'')));
 if(item.renderer){const control=uiProcessButton(item);if(control)status.append(control);}
 if(item.error&&!item.disposed){const retry=element('button','','Повторить экран');retry.onclick=()=>{item.error='';renderUIModuleState(item);if(tab===item.screen)uiActivate(item);};status.append(retry);}
 for(const node of screen.children)if(node!==status){node.inert=blocked;node.classList.toggle('uiBlocked',blocked);}
 screen.dataset.moduleState=blocked?'unavailable':item.plugin?.state||item.availability;
}
async function activateUIScreen(screen){
 const next=uiForScreen(screen);if(!next||!uiVisible(next)){note('Экран недоступен: пакет отсутствует');return false;}
 const previous=uiRegistry.active;if(previous!==next||!next.active){uiDeactivate(previous);uiRegistry.active=next;tab=next.screen;
  $$('main>.screen').forEach(s=>s.classList.toggle('hidden',s.id!==tab));renderUINavigation();uiMount(next);uiActivate(next);
 }
 return true;
}
function navigateUI(screen){
 if($('#appSettings')?.open)return leaveSettingsFor(screen);
 return activateUIScreen(screen);
}
function validateUIPlugins(reply){
 if(reply.result!=='plugins'||!Array.isArray(reply.plugins)||reply.plugins.length>34)throw Error('Неверный реестр плагинов');
 const ids=new Set();
 for(const p of reply.plugins){if(!p||typeof p.id!=='string'||!/^[A-Za-z0-9_.-]{1,64}$/.test(p.id)||ids.has(p.id)||typeof p.state!=='string'||p.state.length>64||typeof(p.detail??'')!=='string'||(p.detail||'').length>4096||typeof(p.name??'')!=='string'||(p.name||'').length>128||typeof(p.version??'')!=='string'||(p.version||'').length>32||(p.required!==undefined&&typeof p.required!=='boolean'))throw Error('Неверная запись реестра плагинов');ids.add(p.id);}
 return reply.plugins;
}
async function refreshUIModules(force=false){
 if(uiRegistry.pending)return uiRegistry.pending;
 if(!force&&uiRegistry.ready&&performance.now()-uiRegistry.seen<5000)return;
 uiRegistry.pending=(async()=>{
  try{
   const reply=await api('plugins'),plugins=validateUIPlugins(reply);uiRegistry.plugins=plugins;uiRegistry.error='';uiRegistry.diagnostic=reply.diagnostic||'';
   for(const plugin of plugins)if(!uiModules.has(plugin.id))registerUIModule(genericUIModule(plugin));
   for(const item of [...uiModules.values()])if(item.generic&&!plugins.some(p=>p.id===item.id)&&uiRegistry.active!==item&&!($('#appSettings')?.open&&settingsSection===item.id)){
    disposeUIModule(item.id);document.getElementById(item.screen)?.remove();uiModules.delete(item.id);
   }
   for(const item of uiModules.values()){
    item.plugin=plugins.find(p=>p.id===item.id)||null;item.availability=item.local?'local':item.plugin?'installed':'absent';
    if(!uiVisible(item)||!uiRendererEnabled(item)){uiDeactivate(item);item.disable?.();}else{uiMount(item);if(uiRegistry.active===item&&!item.active)uiActivate(item);}renderUIModuleState(item);
   }
  }catch(error){uiRegistry.error=error.message;for(const item of uiModules.values())renderUIModuleState(item);}
  finally{
   uiRegistry.ready=true;uiRegistry.seen=performance.now();settingsPlugins=uiRegistry.plugins;settingsPluginNotice=uiRegistry.error;
   renderUINavigation();renderPluginManager();renderSettingsSections();
   if(uiRegistry.active&&!uiVisible(uiRegistry.active)&&!$('#appSettings')?.open)activateUIScreen('plugins');
  }
 })();
 try{await uiRegistry.pending;}finally{uiRegistry.pending=null;}
}
async function controlUIModule(item){
 if(!item.controllable||!item.plugin||uiRegistry.error||item.plugin.required||item.controlBusy)return;
 item.controlBusy=true;renderPluginManager();renderUIModuleState(item);
 try{await api('control',{id:item.id,action:item.plugin.state==='running'?'stop':'start'});await refreshUIModules(true);}
 catch(error){note(error.message);}finally{item.controlBusy=false;renderPluginManager();}
}
function uiProcessButton(item){
 if(!item.controllable||!item.plugin||item.plugin.required)return null;
 const button=element('button','',item.renderer?(item.plugin.state==='running'?'Выключить графики':'Включить графики'):(item.plugin.state==='running'?'Остановить сейчас':'Запустить'));button.dataset.controlModule=item.id;button.disabled=!!item.controlBusy||!!uiRegistry.error;button.onclick=()=>controlUIModule(item);return button;
}
function renderPluginManager(){
 const root=$('#pluginRows');if(!root)return;root.replaceChildren();
 if(uiRegistry.error)root.append(element('p','error','Реестр плагинов недоступен: '+uiRegistry.error));
 if(uiRegistry.diagnostic)root.append(element('p','error',uiRegistry.diagnostic));
 for(const item of uiModules.values()){
  if(!item.plugin)continue;const row=element('article'),name=element('div');name.append(element('strong','',item.settingsTitle),element('small','',item.id+' · '+(item.plugin.version||'')));row.append(name,element('span','',uiStateText(item)),element('span','spacer'));
  const control=uiProcessButton(item);if(control)row.append(control);
  const open=element('button','','Открыть');open.onclick=()=>navigateUI(item.screen);row.append(open);root.append(row);
 }
}
function renderModuleOverview(item,extra=''){
 const root=document.getElementById(item.screen)?.querySelector('.moduleOverview');if(!root)return;root.replaceChildren();
 root.append(element('h3','',item.settingsTitle),element('p','',uiStateText(item)));
 if(item.plugin?.detail)root.append(element('p','muted',item.plugin.detail));
 if(extra)root.append(element('p','muted',extra));const control=uiProcessButton(item);if(control)root.append(control);
}
function renderGeneralUISettings(content){
 content.append(element('p','','KERN · Регистрация параметров'),element('p','muted','Выберите плагин слева. Кнопка ⋮ открывает настройки текущего экрана.'),settingsLink('Управление плагинами','plugins'));
 if(uiRegistry.error)content.append(element('p','error','Реестр плагинов недоступен: '+uiRegistry.error));
}
function renderReadOnlyUISettings(item,content){
 content.append(element('p','muted',uiStateText(item)));
 if(item.description)content.append(element('p','',item.description));
 content.append(element('p','muted','Настраиваемых параметров пока нет.'),settingsLink('Открыть рабочий экран',item.screen));
}
function genericUIModule(plugin){return {id:plugin.id,generic:true,title:plugin.name||plugin.id,settingsTitle:plugin.name||plugin.id,screen:'plugin-'+plugin.id,description:'Диагностика установленного плагина. Внешний код интерфейса не загружается.',mount:createOverviewScreen,activate:item=>renderModuleOverview(item,item.description),tick:item=>renderModuleOverview(item,item.description),settings:renderReadOnlyUISettings};}
function createOverviewScreen(item){const screen=element('section','screen hidden');screen.id=item.screen;screen.append(element('div','moduleOverview'));$('main').append(screen);}
function setupUIModuleRegistry(){
 const definitions=[
  chartModuleDescriptor(), ...(typeof logChartModule==='function'?[logChartModule()]:[]),
  {id:'processor',title:'Параметры',settingsTitle:'Интерпретатор',screen:'calibration',dialogs:['editor','libraryDialog','savePresetDialog'],controllable:true,description:'Параметры, наборы, источники, расчёты и карты калибровок.',settings:(m,c)=>{c.append(element('p','',m.description),settingsLink('Настройка параметров…',m.screen));},
   mount:item=>{setupParameterSettings(item.scope);setupParameterLibrary();setupParameterCatalog();},activate:()=>updateParameterLive(),tick:()=>updateParameterLive(),deactivate:()=>{endCalibrationPan();cancelAnimationFrame(calibrationFrame);calibrationFrame=0;}},
  {id:'im2480',title:'Оборудование',settingsTitle:'Модули IM2480',screen:'modules',dialogs:['imConfigDialog','imDetails'],controllable:true,settings:(m,c)=>{c.append(element('p','','Подключение модулей, COM-порт, скорость опроса и диагностика.'),settingsLink('Модули и настройки линии…',m.screen,async()=>{await refreshIM2480();if(!$('#imSettings').disabled)$('#imSettings').click();}));},mount:item=>setupIM2480(item.scope),activate:item=>uiInvoke(item,'tick'),tick:()=>refreshIM2480(),deactivate:()=>{cancelAnimationFrame(imWireFrame);imWireFrame=0;imDrag=null;}},
  {id:'backup',title:'Резерв',settingsTitle:'Восстановительный резерв',screen:'recording-backup',controllable:true,form:settingsForms.backup,settings:(_m,c)=>renderBackupSettings(c),mount:createOverviewScreen,
   activate:item=>uiInvoke(item,'tick'),tick:item=>refreshFileWorkspace(item)},
  {id:'csv',title:'Запись CSV',settingsTitle:'Запись CSV',screen:'recording-csv',controllable:true,description:'Запись всех подтверждённых результатов интерпретатора. Выбор периода пока не поддерживается. Подтверждённая позиция публикуется после sync_all.',settings:renderReadOnlyUISettings,mount:createOverviewScreen,activate:item=>uiInvoke(item,'tick'),tick:item=>refreshFileWorkspace(item)},
  {id:'files',title:'Данные и файлы',settingsTitle:'Данные и файлы',screen:'data-files',local:true,settings:(m,c)=>{c.append(element('p','','Обзор файлов не изменяет параметры писателей.'),settingsLink('Открыть обзор…',m.screen));},mount:createOverviewScreen,activate:item=>uiInvoke(item,'tick'),tick:item=>refreshFileWorkspace(item)},
  {id:'kern.shell',title:'Оболочка',settingsTitle:'Системная оболочка',screen:'system-shell',description:'Обязательная системная оболочка. Закрытие интерфейса не останавливает сбор ядра.',settings:renderReadOnlyUISettings,mount:createOverviewScreen,activate:item=>renderModuleOverview(item,item.description),tick:item=>renderModuleOverview(item,item.description)},
  {id:'kern.ui-host',title:'Интерфейс',settingsTitle:'Интерфейс KERN',screen:'system-ui-host',description:'Обязательный UI-host. Графики выключаются независимо; общие экраны остаются доступны.',settings:renderReadOnlyUISettings,mount:createOverviewScreen,activate:item=>renderModuleOverview(item,item.description),tick:item=>renderModuleOverview(item,item.description)},
  {id:'general',title:'Плагины',settingsTitle:'Приложение',screen:'plugins',local:true,settings:(_m,c)=>renderGeneralUISettings(c),activate:()=>refreshUIModules(true),tick:()=>renderPluginManager()}
 ];
 definitions.push({id:'startup',title:'Автозапуск',settingsTitle:'Автозапуск',screen:'startup-policy',local:true,settingsOnly:true,form:settingsForms.startup,settings:(_m,c)=>renderStartupSettings(c),mount:createOverviewScreen,activate:item=>uiInvoke(item,'tick'),tick:renderStartupWorkspace});
 for(const definition of definitions)registerUIModule(definition);
 for(const item of uiModules.values()){uiMount(item);renderUIModuleState(item);}
 uiRegistry.active=uiModule(uiHostMode==='standalone_charts'?'charts':'general');tab=uiRegistry.active.screen;$$('main>.screen').forEach(s=>s.classList.toggle('hidden',s.id!==tab));renderUINavigation();uiActivate(uiRegistry.active);
 $('#serviceScreens').onchange=async event=>{
  const item=uiModule(event.target.value);
  if(item)await navigateUI(item.screen);
  renderUINavigation();
 };
 $('#refreshPlugins').onclick=()=>refreshUIModules(true);
 document.addEventListener('visibilitychange',()=>{const current=uiRegistry.active;uiDeactivate(current);if(!document.hidden){uiActivate(current);refreshUIModules();}});
}
