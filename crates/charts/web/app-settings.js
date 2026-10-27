'use strict';
const defaultChartAppearance=Object.freeze({tile_left:0,tile_right:35,tile_overall:100});
let chartAppearance={...defaultChartAppearance},appearanceSaved={revision:0,charts:{...defaultChartAppearance}},appearanceDraft=null,settingsSection='general',settingsPlugins=[],settingsPluginNotice='',settingsSaving=false,appearanceTimer=0,previewTracks=[];
let backupSaved=null,backupDraft=null,backupLoadError='',backupStatusTimer=0,backupStatusValue=null;
let appearanceLoadError='',settingsOpening=false,settingsTransitioning=false,settingsGeneration=0,settingsDecision=null;
const settingsFeedback={};
let startupSaved=null,startupDraft=null,startupLoadError='';
function startupEqual(a,b){const keys=[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])];return keys.every(k=>a?.[k]===b?.[k]);}
function acceptStartup(value){if(startupSaved&&value.policy.revision<startupSaved.policy.revision)return false;startupSaved=value;startupDraft={...value.policy.plugins};startupLoadError='';return true;}
async function loadStartupSettings(){try{return acceptStartup(await api('startup-policy'));}catch(e){startupLoadError=e.message;return false;}}
function renderStartupSettings(content){
 if(!startupDraft){content.append(element('p','error',startupLoadError||'Политика автозапуска недоступна'));return;}
 content.append(element('p','muted','Флажки действуют при следующем запуске ядра. Сохранение не запускает и не останавливает процессы. «Остановить сейчас» не меняет автозапуск.'),element('p','','Сохранённая версия: '+startupSaved.policy.revision+' · '+(startupSaved.policy.origin==='legacy'?'импорт прежнего поведения':'новый профиль: аппаратный источник выключен по умолчанию')));
 const table=element('table'),body=element('tbody');
 for(const item of uiModules.values())if(item.plugin||item.id==='kern.shell'){
  const row=element('tr'),choice=element('td'),input=element('input');input.type='checkbox';input.dataset.startupId=item.id;input.checked=item.id==='kern.shell'||startupDraft[item.id]===true;input.disabled=item.id==='kern.shell';input.setAttribute('aria-label','Запускать с KERN: '+item.settingsTitle);input.onchange=()=>{startupDraft[item.id]=input.checked;settingsEdited('startup');};choice.append(input,document.createTextNode(item.id==='kern.shell'?' Обязательная оболочка':' Запускать с KERN'));row.append(element('td','',item.settingsTitle),choice,element('td','muted',uiStateText(item)));body.append(row);
 }
 table.append(body);content.append(table);
}
async function renderStartupWorkspace(item){const epoch=item.epoch;try{const value=await api('startup-policy');if(epoch!==item.epoch)return;const root=document.getElementById(item.screen).querySelector('.moduleOverview');renderModuleOverview(item,'Автозапуск и состояние процессов независимы. Настройки применяются при следующем запуске ядра.');root.append(element('p','',Object.entries(value.policy.plugins).map(([id,on])=>id+': '+(on?'да':'нет')).join(' · ')));const b=element('button','','Настроить автозапуск…');b.onclick=()=>openAppSettings('startup');root.append(b);}catch(e){const root=document.getElementById(item.screen).querySelector('.moduleOverview');renderModuleOverview(item);root.append(element('p','error',e.message));}}
const backupProfiles={none:['Без сжатия','Без сжатия блоков. Минимум вычислений, больше места на диске.'],fast:['Быстрое · слабый ПК','Zstd −3, один поток. Начальный выбор для Celeron J4125; нагрузку нужно проверить на самом ПК.'],balanced:['Сбалансированное','Zstd 1, один поток. Меньше размер при умеренной работе процессора.'],compact:['Компактное','Zstd 3, один поток. Больше вычислений ради уменьшения файла.']};
function acceptBackupSettings(value){
 if(backupSaved&&value.settings.revision<backupSaved.settings.revision)return false;
 backupSaved=value;backupDraft={...value.settings};backupLoadError='';backupStatusValue=value;return true;
}
async function loadBackupSettings(){try{if(!acceptBackupSettings(await api('backup-settings')))throw Error('Получен устаревший ответ настроек резерва');return true;}catch(e){backupLoadError=e.message;setSettingsFeedback('backup',e.message);return false;}}
function backupDirty(){return backupDraft&&backupSaved&&(backupDraft.directory!==backupSaved.settings.directory||backupDraft.compression!==backupSaved.settings.compression||backupDraft.layout!==backupSaved.settings.layout);}
function updateBackupStatus(value,connectionError=''){
 const output=$('#backupActual');if(!output||!backupSaved)return;
 const older=value.settings.revision<backupSaved.settings.revision||(backupStatusValue&&(value.settings.revision<backupStatusValue.settings.revision||
  (value.settings.revision===backupStatusValue.settings.revision&&(value.status?.updated_unix_ms||0)<(backupStatusValue.status?.updated_unix_ms||0))));
 if(older)value=backupStatusValue||backupSaved;else backupStatusValue=value;
 const s=value.status,fresh=s&&Date.now()-s.updated_unix_ms<5000&&!connectionError,plugin=settingsPlugins.find(p=>p.id==='backup');
 output.textContent=s?.file||value.file;$('#backupDesired').textContent=value.file;
 $('#backupProgress').textContent=s?`Последний отчёт: ${s.position} / ${s.through} событий · архив ${((s.archive_bytes??s.bytes)/1048576).toFixed(2)} МиБ`:'Плагин ещё не сообщил о записи.';
 const state=$('#backupApplyState');if(!state)return;
 const revision=value.settings.revision;
 let kind='pending',text=`Сохранено: версия ${revision}. Ожидается применение плагином.`;
 if(plugin&&plugin.state!=='running'){kind='not_running';text=`Сохранено: версия ${revision}. Плагин остановлен; применение не подтверждено.`;}
 else if(!fresh){kind='unknown';text=`Сохранено: версия ${revision}. Свежего подтверждения применения нет.`;}
 else if(s.error){kind='error';text=`Сохранено: версия ${revision}. Ошибка плагина: ${s.error}`;}
 else if(s.active_revision===revision){kind='applied';text=`Сохранено и применено: версия ${revision}.`;}
 if(revision>backupSaved.settings.revision)text+=` В форме версия ${backupSaved.settings.revision}; настройки изменены в другом окне. Перечитайте раздел.`;
 if(connectionError)text+=' '+connectionError;
 state.dataset.state=kind;state.textContent=text;state.classList.toggle('error',kind==='error');
}
function renderBackupSettings(content){
 clearInterval(backupStatusTimer);
 if(!backupDraft){content.append(element('p','',backupLoadError||'Настройки резерва недоступны'));return;}
 content.append(element('p','muted','Сырые данные и изменения настроек сохраняются полностью. Новая папка получит всю доступную историю ядра.'));
 const formatLabel=element('label','backupLabel','Состав резерва'),format=element('select');format.id='backupLayout';format.setAttribute('aria-label','Состав резерва');for(const [id,text]of [['hourly_v2','Сырые данные + параметры раз в 10 с · часовые файлы'],['legacy','Полный журнал v1 · совместимость']]){const o=element('option','',text);o.value=id;format.append(o);}format.value=backupDraft.layout;format.onchange=()=>{backupDraft.layout=format.value;settingsEdited('backup');};formatLabel.append(format);content.append(formatLabel,element('p','muted','Часовые файлы: новая папка каждые сутки, новый файл также при активации калибровки. Сырые данные сохраняются полностью; промежуточные результаты проверяются по контрольным суммам при восстановлении. Смена состава перезапустит управляемый плагин.'));
 const label=element('label','backupLabel','Папка сохранения'),row=element('div','backupFolderRow'),input=element('input'),choose=element('button','','Выбрать…'),reset=element('button','','Папка профиля');input.id='backupDirectory';input.type='text';input.value=backupDraft.directory;input.placeholder='Папка backup внутри профиля';input.setAttribute('aria-label','Папка сохранения резерва');input.oninput=()=>{backupDraft.directory=input.value;settingsEdited('backup');};
 choose.id='backupChoose';choose.onclick=async()=>{settingsSaving=true;updateAppearanceActions();try{const v=await api('backup-folder',{});if(v.folder!==null){backupDraft.directory=v.folder;input.value=v.folder;setSettingsFeedback('backup','');}}catch(e){setSettingsFeedback('backup',e.message);}finally{settingsSaving=false;updateAppearanceActions();}};
 reset.id='backupDefault';reset.onclick=()=>{backupDraft.directory='';input.value='';settingsEdited('backup');};row.append(input,choose,reset);label.append(row);content.append(label,element('p','muted','Во внешней папке создаётся отдельная подпапка этого профиля KERN. Старые файлы остаются на месте.'));
 const compression=element('label','backupLabel','Сжатие'),select=element('select'),hint=element('p','muted',backupProfiles[backupDraft.compression][1]);select.id='backupCompression';select.setAttribute('aria-label','Сжатие резерва');for(const [key,[text]]of Object.entries(backupProfiles)){const o=element('option','',text);o.value=key;select.append(o);}select.value=backupDraft.compression;select.onchange=()=>{backupDraft.compression=select.value;hint.textContent=backupProfiles[select.value][1];settingsEdited('backup');};compression.append(select);content.append(compression,hint);
 content.append(element('p','muted','Фактический файл записи'),Object.assign(element('div','backupPath'),{id:'backupActual'}),element('p','muted','Путь по сохранённым настройкам'),Object.assign(element('div','backupPath'),{id:'backupDesired'}),Object.assign(element('p','muted'),{id:'backupProgress'}),Object.assign(element('p','muted'),{id:'backupApplyState',role:'status'}),settingsLink('Управление плагином','plugins'));updateBackupStatus(backupStatusValue||backupSaved);
 const generation=settingsGeneration;let polling=false;
 const timer=setInterval(async()=>{if(!$('#appSettings').open||settingsSection!=='backup'||generation!==settingsGeneration){clearInterval(timer);return;}if(polling)return;polling=true;try{const value=await api('backup-settings');if(generation===settingsGeneration&&$('#appSettings').open&&settingsSection==='backup')updateBackupStatus(value);}catch(e){if(generation===settingsGeneration&&$('#backupProgress'))updateBackupStatus(backupStatusValue||backupSaved,e.message);}finally{polling=false;}},1500);backupStatusTimer=timer;
}
function settingsContext(){return uiForScreen(tab)?.id||'general';}
function redrawAppearance(){
 if(appearanceTimer)return;
 appearanceTimer=setTimeout(()=>{appearanceTimer=0;if(tab==='charts'&&!document.hidden)for(const p of plots)p.u.redraw(false,false);drawAppearancePreview();},32);
}
function appearanceDirty(){return appearanceDraft&&Object.keys(defaultChartAppearance).some(k=>appearanceDraft[k]!==appearanceSaved.charts[k]);}
function acceptAppearance(value,replaceDraft=false){
 if(value.revision<appearanceSaved.revision||(!replaceDraft&&appearanceDirty()))return false;
 const hadDraft=appearanceDraft!==null;
 appearanceSaved={revision:value.revision,charts:{...value.charts}};
 if(hadDraft||replaceDraft)appearanceDraft={...value.charts};
 chartAppearance={...(appearanceDraft||value.charts)};appearanceLoadError='';redrawAppearance();return true;
}
async function loadAppearance(){acceptAppearance(await api('presentation-settings'));}
async function loadAppearanceForm(){try{if(!acceptAppearance(await api('presentation-settings'),true))throw Error('Получен устаревший ответ оформления');return true;}catch(e){appearanceLoadError=e.message;setSettingsFeedback('charts',e.message);return false;}}
const settingsForms={
 charts:{label:'графиков',title:'Графики',dirty:appearanceDirty,available:()=>appearanceDraft!==null,
  revision:v=>v.revision,saved:()=>appearanceSaved,values:v=>v.charts,draft:()=>({...appearanceDraft}),
  equal:(a,b)=>Object.keys(defaultChartAppearance).every(k=>a[k]===b[k]),
  read:()=>api('presentation-settings'),write:(revision,charts)=>api('presentation-settings',{expected_revision:revision,charts}),
  accept:v=>acceptAppearance(v,true),load:loadAppearanceForm,reset:()=>{appearanceDraft={...appearanceSaved.charts};chartAppearance={...appearanceDraft};redrawAppearance();}},
 backup:{label:'резерва',title:'Восстановительный резерв',dirty:backupDirty,available:()=>backupDraft!==null,
  revision:v=>v.settings.revision,saved:()=>backupSaved,values:v=>v.settings,
  draft:()=>({directory:backupDraft.directory,compression:backupDraft.compression,layout:backupDraft.layout}),
  equal:(a,b)=>['directory','compression','layout'].every(k=>a[k]===b[k]),
  read:()=>api('backup-settings'),write:(revision,values)=>api('backup-settings',{expected_revision:revision,...values}),
  accept:acceptBackupSettings,load:loadBackupSettings,reset:()=>{if(backupSaved)backupDraft={...backupSaved.settings};}},
 startup:{label:'автозапуска',title:'Автозапуск',dirty:()=>startupDraft&&startupSaved&&!startupEqual(startupDraft,startupSaved.policy.plugins),available:()=>startupDraft!==null,
  revision:v=>v.policy.revision,saved:()=>startupSaved,values:v=>v.policy.plugins,draft:()=>({...startupDraft}),equal:startupEqual,
  read:()=>api('startup-policy'),write:(revision,plugins)=>api('startup-policy',{expected_revision:revision,plugins}),accept:acceptStartup,load:loadStartupSettings,reset:()=>{startupDraft=startupSaved?{...startupSaved.policy.plugins}:null;}}
};
function setSettingsFeedback(section,text){settingsFeedback[section]=text;if(section===settingsSection&&$('#appearanceError'))$('#appearanceError').textContent=text;}
function settingsEdited(section){setSettingsFeedback(section,'');updateAppearanceActions();}
function dirtySettingsSection(){return uiModule(settingsSection)?.form?.dirty()?settingsSection:[...uiModules.values()].find(m=>m.form?.dirty())?.id;}
function updateAppearanceActions(){
 const form=uiModule(settingsSection)?.form,blocked=settingsSaving||settingsTransitioning,unavailable=uiModule(settingsSection)?.availability==='absent'||!!uiModule(settingsSection)?.settingsError;
 $('#saveAppSettings').disabled=blocked||unavailable||!form?.available()||!form.dirty();
 $('#saveAppSettings').textContent=form?`Сохранить: ${form.title}`:'Сохранить';
 $('#resetAppSettings').disabled=blocked||!form?.available();$('#cancelAppSettings').disabled=blocked;$('#closeAppSettings').disabled=blocked;
 $('#reloadAppSettings').disabled=blocked||!form;
 $('#settingsSections').inert=blocked;$('#settingsContent').inert=blocked||unavailable;
}
async function saveSettingsSection(section=settingsSection){
 const item=uiModule(section),form=item?.form;if(settingsSaving||item.availability==='absent'||item.settingsError||!form?.available())return false;if(!form.dirty())return true;
 const base=form.revision(form.saved()),submitted=form.draft();settingsSaving=true;updateAppearanceActions();
 try{
  let value;
  try{value=await form.write(base,submitted);}
  catch(error){
   // A lost POST reply does not prove that the durable write failed. Verify the
   // current document without issuing a second mutation or replacing the draft.
   let checked;try{checked=await form.read();}catch{throw error;}
   if(form.revision(checked)>base&&form.equal(form.values(checked),submitted))value=checked;else throw error;
  }
  if(form.revision(value)<=base||!form.equal(form.values(value),submitted)||!form.accept(value))throw Error('Сохранение не подтверждено. Перечитайте раздел; черновик сохранён в окне.');
  setSettingsFeedback(section,`Настройки ${form.label} сохранены`);
  if(section==='backup')updateBackupStatus(value);redrawAppearance();return true;
 }catch(error){setSettingsFeedback(section,error.message);return false;}
 finally{settingsSaving=false;updateAppearanceActions();}
}
function chooseSettingsDeparture(section){
 const dialog=$('#settingsUnsaved');$('#settingsUnsavedText').textContent=`В разделе «${uiModule(section).settingsTitle}» есть несохранённые изменения.`;
 $('#settingsUnsaved-save').disabled=uiModule(section)?.availability==='absent'||!!uiModule(section)?.settingsError;dialog.returnValue='stay';dialog.showModal();$('#settingsUnsaved-stay').focus();
 return new Promise(resolve=>{settingsDecision=resolve;});
}
async function requestSettingsTransition(action,allSections=false){
 if(settingsSaving||settingsTransitioning||settingsOpening)return false;
 settingsTransitioning=true;updateAppearanceActions();
 try{
  let section=allSections?dirtySettingsSection():(uiModule(settingsSection)?.form?.dirty()?settingsSection:null);
  while(section){
   if(section!==settingsSection){settingsSection=section;renderAppSettings();}
   const choice=await chooseSettingsDeparture(section);
   if(choice==='stay')return false;
   if(choice==='save'){if(!await saveSettingsSection(section))return false;}
   else{uiModule(section).form.reset();setSettingsFeedback(section,'');}
   section=allSections?dirtySettingsSection():null;
  }
  await action();return true;
 }catch(error){if($('#appSettings').open)setSettingsFeedback(settingsSection,error.message);else note(error.message);return false;}
 finally{settingsTransitioning=false;updateAppearanceActions();}
}
function selectSettingsSection(section){
 if(section===settingsSection)return Promise.resolve(true);
 return requestSettingsTransition(()=>{settingsSection=section;renderAppSettings();});
}
async function openAppSettings(section='general'){
 if($('#appSettings').open)return selectSettingsSection(section);
 if(settingsOpening)return false;settingsOpening=true;
 try{
  appearanceDraft=null;backupDraft=null;backupStatusValue=null;startupDraft=null;
  for(const id of Object.keys(settingsFeedback))delete settingsFeedback[id];
  await Promise.all([loadAppearanceForm(),loadBackupSettings(),loadStartupSettings(),refreshUIModules(true)]);
  settingsSection=uiModule(section)?section:'general';settingsGeneration++;
  $('#appSettings').showModal();renderAppSettings();renderCoreHealth();return true;
 }catch(error){note(error.message);return false;}finally{settingsOpening=false;}
}
function closeSettingsNow(){
 for(const item of uiModules.values())if(item.form?.available())item.form.reset();
 appearanceDraft=null;backupDraft=null;startupDraft=null;settingsGeneration++;clearInterval(backupStatusTimer);previewTracks=[];
 chartAppearance={...appearanceSaved.charts};redrawAppearance();$('#appSettings').close();
}
function requestCloseAppSettings(){return requestSettingsTransition(closeSettingsNow,true);}
function leaveSettingsFor(tabName,action){
 if(!uiForScreen(tabName)||!uiVisible(uiForScreen(tabName))){setSettingsFeedback(settingsSection,'Экран недоступен: пакет отсутствует');return Promise.resolve(false);}
 return requestSettingsTransition(async()=>{closeSettingsNow();if(await activateUIScreen(tabName))if(action)await action();},true);
}
function settingsLink(text,tabName,action){const b=element('button','',text);b.onclick=()=>leaveSettingsFor(tabName,action);return b;}
async function reloadSettingsSection(){
 const section=settingsSection,form=uiModule(section)?.form;if(!form)return;
 return requestSettingsTransition(async()=>{settingsSaving=true;updateAppearanceActions();try{const ok=await form.load();if(ok)setSettingsFeedback(section,'Настройки перечитаны');renderAppSettings();}finally{settingsSaving=false;updateAppearanceActions();}});
}
function renderSettingsSections(){
 const root=$('#settingsSections');if(!root)return;root.replaceChildren();
 for(const item of uiSettingsModules()){
  const button=element('button','settingsSection',item.settingsTitle);button.classList.toggle('active',item.id===settingsSection);button.setAttribute('aria-current',item.id===settingsSection?'page':'false');button.onclick=()=>selectSettingsSection(item.id);button.dataset.settingsSection=item.id;root.append(button);
 }
 const status=$('#settingsModuleState'),item=uiModule(settingsSection);if(status&&item){status.textContent=uiStateText(item);status.classList.toggle('error',item.availability==='absent');updateAppearanceActions();}
}
function renderChartSettings(content){
 if(!appearanceDraft){content.append(element('p','error',appearanceLoadError||'Настройки графиков недоступны'));return;}
  content.append(element('p','muted','Плитка и границы дорожек. Изменения видны сразу; сохранение — отдельной кнопкой.'));
  const preview=element('canvas');preview.id='appearancePreview';preview.setAttribute('aria-label','Предпросмотр двух соседних графиков');content.append(preview);
  for(const [id,label,hint] of [['tile_left','Градиент слева','Яркость левого края'],['tile_right','Градиент справа','Яркость правого края'],['tile_overall','Общий градиент','Интенсивность перехода и оттенков плитки']]){
   const row=element('label','appearanceSlider'),caption=element('span'),output=element('output','',appearanceDraft[id]+'%'),input=element('input');input.type='range';input.min='0';input.max='100';input.step='1';input.value=appearanceDraft[id];input.id='appearance-'+id;input.setAttribute('aria-label',label);output.htmlFor=input.id;caption.append(element('span','',label),output);input.oninput=()=>{appearanceDraft[id]=Number(input.value);chartAppearance={...appearanceDraft};output.textContent=input.value+'%';settingsEdited('charts');redrawAppearance();};row.append(caption,input,element('small','muted',hint));content.append(row);
  }

}
function renderAppSettings(){
 clearInterval(backupStatusTimer);settingsGeneration++;
 const item=uiModule(settingsSection)||uiModule('general');settingsSection=item.id;item.settingsError='';
 const content=$('#settingsContent');content.replaceChildren(element('h3','',item.settingsTitle));const status=element('p','muted',uiStateText(item));status.id='settingsModuleState';content.append(status);previewTracks=[];
 try{item.settings(item,content);if(item.plugin||item.id==='kern.shell'){const text=item.id==='kern.shell'?'Оболочка обязательна':startupSaved?'Запускать с KERN: '+(startupSaved.policy.plugins[item.id]?'да':'нет'):'Автозапуск: неизвестно';const link=element('button','',text+' · Настроить…');link.onclick=()=>selectSettingsSection('startup');content.append(element('p',''),link);}}catch(error){item.settingsError=error.message;content.replaceChildren(element('h3','',item.settingsTitle),element('p','error','Ошибка раздела настроек: '+error.message));}
 renderSettingsSections();$('#appearanceError').textContent=settingsFeedback[settingsSection]||'';
 $('#resetAppSettings').classList.toggle('hidden',settingsSection!=='charts');updateAppearanceActions();redrawAppearance();
}
function drawAppearancePreview(){
 const canvas=$('#appearancePreview');if(!canvas||!$('#appSettings').open)return;
 const ratio=uPlot.pxRatio,width=Math.round(canvas.clientWidth*ratio),height=Math.round(canvas.clientHeight*ratio);if(width<1||height<1)return;
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const ctx=canvas.getContext('2d');previewTracks=previewTracks.length?previewTracks:[{from:1700000000000,to:1700000300000,tileSeed:17},{from:1700000000000,to:1700000300000,tileSeed:18}];
 previewTracks.forEach((item,i)=>{const left=i*width/2,w=width/2;tileGrid(item,{ctx,bbox:{left,top:0,width:w,height},valToPos:t=>(t-item.from)/(item.to-item.from)*height});ctx.strokeStyle=i?'#83a598':'#fabd2f';ctx.lineWidth=1.5*ratio;ctx.beginPath();for(let y=0;y<=height;y+=4*ratio){const x=left+w*(.45+.12*Math.sin(y/ratio/24+i));if(y===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();});
}
function setupAppSettings(){
 const dialog=element('dialog');dialog.id='appSettings';dialog.innerHTML='<div class="appSettingsHeading"><h2>Настройки</h2><span class="spacer"></span><button id="reloadAppSettings">Перечитать</button><button id="closeAppSettings" class="iconButton" aria-label="Закрыть настройки">×</button></div><div class="appSettingsBody"><aside id="settingsSections" aria-label="Разделы настроек"></aside><section id="settingsContent"></section></div><p id="appearanceError" role="status"></p><div class="settingsFooter"><button id="resetAppSettings">По умолчанию</button><span class="spacer"></span><button id="cancelAppSettings">Отмена</button><button id="saveAppSettings" class="primary" disabled>Сохранить</button></div>';document.body.append(dialog);
 const prompt=element('dialog');prompt.id='settingsUnsaved';prompt.innerHTML='<h3>Несохранённые настройки</h3><p id="settingsUnsavedText"></p><div class="actions"><button id="settingsUnsaved-save">Сохранить</button><button id="settingsUnsaved-discard">Не сохранять</button><button id="settingsUnsaved-stay">Остаться</button></div>';document.body.append(prompt);
 for(const choice of ['save','discard','stay'])$('#settingsUnsaved-'+choice).onclick=()=>prompt.close(choice);
 prompt.addEventListener('cancel',event=>{event.preventDefault();prompt.close('stay');});
 prompt.addEventListener('close',()=>{const resolve=settingsDecision;settingsDecision=null;if(resolve)resolve(['save','discard'].includes(prompt.returnValue)?prompt.returnValue:'stay');});
 $('#appSettingsButton').onclick=()=>openAppSettings(settingsContext());
 $('#closeAppSettings').onclick=requestCloseAppSettings;
 // Explicit Cancel discards the form; closing with X/Escape/navigation is guarded.
 $('#cancelAppSettings').onclick=()=>{if(!settingsSaving&&!settingsTransitioning)closeSettingsNow();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();requestCloseAppSettings();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;appearanceDraft=null;backupDraft=null;settingsGeneration++;clearInterval(backupStatusTimer);chartAppearance={...appearanceSaved.charts};previewTracks=[];redrawAppearance();});
 $('#resetAppSettings').onclick=()=>{appearanceDraft={...defaultChartAppearance};chartAppearance={...appearanceDraft};setSettingsFeedback('charts','');renderAppSettings();};
 $('#reloadAppSettings').onclick=reloadSettingsSection;
 $('#saveAppSettings').onclick=()=>saveSettingsSection();
 window.addEventListener('beforeunload',event=>{if(dialog.open&&(dirtySettingsSection()||settingsSaving)){event.preventDefault();event.returnValue='';}});
 new ResizeObserver(()=>{if(dialog.open)redrawAppearance();}).observe($('#settingsContent'));
 loadAppearance().catch(e=>note(e.message));
}
