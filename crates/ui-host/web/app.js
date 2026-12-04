'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const access=new URLSearchParams(location.hash.slice(1)).get('access');
if(access){sessionStorage.setItem('kern-key',access);history.replaceState(null,'',location.pathname);}
const key=sessionStorage.getItem('kern-key')||'';
let map={parameters:[]},revision=0,activeRevision=0,snapshot={sources:[],parameters:[]},tab='plugins',dirty=false,busy=false,mode=0,editing=-1,uiHostMode='managed';
const fmt=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2});
const time=t=>new Date(t).toLocaleTimeString('ru-RU',{hour12:false});
function note(text){$('#message').textContent=text;}
async function api(path,body){
 const options={headers:{'X-Kern-Key':key}}; if(body!==undefined){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
 for(let n=0;n<20;n++){const r=await fetch('/api/'+path,options);if(!r.ok)throw Error(await r.text());const v=await r.json();if(v.result==='error'){if(v.code==='busy'){await new Promise(r=>setTimeout(r,80));continue;}const error=Error(v.message);error.code=v.code;throw error;}return v;}throw Error('Ядро занято');
}
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function current(id){return snapshot.parameters.find(p=>p.id===id);}
function definition(id){return map.parameters.find(p=>p.id===id);}
function values(){
 const root=$('#values');root.replaceChildren();for(const p of map.parameters.slice(0,8)){const v=current(p.id),a=element('article');a.title=p.name+' · '+p.unit;a.append(element('small','',p.name+' · '+p.unit));const b=element('b','',fmt(v?.value));b.style.color=p.color;b.style.opacity=v?.quality==='good'?'1':'.45';b.title=v?.quality||'missing';a.append(b);root.append(a);}
}
async function refresh(){if(!presentationReady||busy)return;busy=true;try{
 try{const response=await api('status');observeCoreStatus(response.status);}catch(e){coreUnavailable(e);return;}
 snapshot=await api('snapshot');renderCoreHealth();const cal=await api('calibration');
 if(cal.revision!==revision&&!dirty&&!$('#editor').open&&!calibrationDraft){map=cal.map;revision=cal.revision;activeRevision=cal.active_revision;uiSync('charts',layout);uiSync('processor',resetParameterDraft);}else activeRevision=cal.active_revision;
 if(activeRevision===revision&&$('#message').textContent.startsWith('Карты сохранены'))note('Калибровка '+revision+' активна');
 uiSync('processor',updateMapState);values();await uiInvoke(uiRegistry.active,'tick');refreshUIModules();
 }catch(e){note('Ошибка обновления экрана: '+e.message);}finally{busy=false;}}
async function plugins(){return refreshUIModules(true);}
$('#paramsMode').onclick=()=>{mode=(mode+1)%3;$('#values').classList.toggle('compact',mode===1);$('#values').classList.toggle('hidden',mode===2);sizeDirty=true;workspaceOptionsChanged();};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{$('#clock').textContent=time(Date.now());renderCoreHealth();if(!document.hidden)refresh();},1000);
async function bootstrapUI(){try{const host=await api('ui-host');if(host.schema!==1||!['managed','standalone_charts'].includes(host.mode))throw Error('Неподдерживаемая версия UI-host');uiHostMode=host.mode;setupAppSettings();setupChartPersistence();setupUIModuleRegistry();renderCoreHealth();await refreshUIModules(true);await initializeChartPersistence();if(uiCanUse('charts'))await activateUIScreen('charts');}catch(e){note('Ошибка запуска интерфейса: '+e.message);}}
const uiReady = bootstrapUI();
