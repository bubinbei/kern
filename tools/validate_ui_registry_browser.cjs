const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const [profile,qa]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json')));
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'}),checks=[],errors=[];
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});page.on('pageerror',e=>errors.push(e.message));
  let catalogFault=false,imFault=false,controlRequests=[],plotRequests=0,imRequests=0;
  let plugins=[{id:'charts',state:'running'},{id:'processor',state:'running'},{id:'backup',state:'running'},{id:'csv',state:'stopped'},{id:'kern.shell',state:'running',required:true}].map(p=>({...p,name:p.id,version:'0.1.0',detail:''}));
  await page.route('**/api/plugins',r=>r.fulfill({json:catalogFault?{result:'plugins',plugins:[{id:'invalid / id',state:'running'}]}:{result:'plugins',plugins}}));
  await page.route('**/api/im2480/status',r=>{imRequests++;return imFault?r.fulfill({status:503,body:'Synthetic IM UI fault'}):r.fulfill({json:{result:'im2480',installed:true,running:false,state:null}});});
  await page.route('**/api/control',r=>{const body=r.request().postDataJSON();controlRequests.push(body);const p=plugins.find(p=>p.id===body.id);if(p)p.state=body.action==='start'?'running':'stopped';return r.fulfill({json:{result:'accepted'}});});
  page.on('request',r=>{if(r.url().endsWith('/api/plot'))plotRequests++;});
  await page.goto(ui.url);await page.waitForFunction(()=>uiRegistry.ready&&plots.length===6&&plots[0].u.data[0].length>0);
  const nav=async id=>{const button=page.locator(`#moduleTabs [data-module="${id}"]`);if(await button.count())await button.click();else await page.locator('#serviceScreens').selectOption(id);await page.waitForFunction(id=>uiRegistry.active.id===id,id);};
  const settings=async id=>{await page.locator('#appSettingsButton').click();await page.locator(`#appSettings[open] [data-settings-section="${id}"].active`).waitFor();};
  const close=()=>page.locator('#cancelAppSettings').click();
  assert.equal(await page.locator('#appSettingsButton').count(),1);assert.equal(await page.locator('#imTab').count(),0);
  await settings('charts');
  assert.deepEqual(await page.locator('#settingsSections button').evaluateAll(bs=>bs.map(b=>b.dataset.settingsSection)),await page.evaluate(()=>uiSettingsModules().map(m=>m.id)));
  await close();assert.equal(controlRequests.length,0);
  checks.push('One registry supplies installed screens, settings and contextual menu; absent IM2480 has no tab');

  await nav('backup');await page.waitForSelector('#recording-backup .backupPath');await settings('backup');assert(await page.locator('#backupCompression').isVisible());await close();
  await nav('csv');await settings('csv');assert.match(await page.locator('#settingsContent').textContent(),/Настраиваемых параметров пока нет/);await close();
  await nav('kern.shell');assert.equal(await page.locator('#system-shell [data-control-module]').count(),0);await settings('kern.shell');await close();
  assert.equal(controlRequests.length,0);
  checks.push('Backup, CSV and required shell have their own screens/settings; navigation never starts or stops a process');

  plugins.push({id:'im2480',name:'IM2480',state:'stopped',detail:'Synthetic stopped source',version:'0.1.0'});
  await page.evaluate(()=>refreshUIModules(true));await nav('im2480');await page.waitForSelector('#modules[data-module-state="stopped"]');
  await settings('im2480');await close();
  plugins.find(p=>p.id==='im2480').state='failed';await page.evaluate(()=>refreshUIModules(true));assert.match(await page.locator('#modules .uiModuleState').textContent(),/Ошибка процесса/);
  await nav('general');await page.locator('[data-control-module="im2480"]').click();await page.waitForFunction(()=>uiModule('im2480').plugin.state==='running');
  assert.deepEqual(controlRequests,[{id:'im2480',action:'start'}]);
  checks.push('Installing a known module adds both entries; stopped/failed processes keep diagnostics and require an explicit control action');

  imFault=true;await nav('im2480');await page.waitForSelector('#modules[data-module-state="unavailable"]');
  await nav('backup');await page.waitForSelector('#recording-backup .backupPath');
  imFault=false;await nav('im2480');await page.locator('#modules .uiModuleState button').click();await page.waitForFunction(()=>!uiModule('im2480').error&&uiModule('im2480').active);
  await nav('charts');const imBefore=imRequests;await page.waitForTimeout(2200);assert.equal(imRequests,imBefore);
  await nav('csv');await page.waitForTimeout(300);const plotBefore=plotRequests;await page.waitForTimeout(2200);assert.equal(plotRequests,plotBefore);
  checks.push('A failed IM screen is contained and explicitly recoverable; inactive screens stop their polling/rendering');

  await page.evaluate(()=>{const m=uiModule('backup');m.testTick=m.tick;m.tick=()=>{throw Error('Synthetic renderer failure');};});
  await nav('backup');await page.waitForFunction(()=>uiModule('backup').error.includes('Synthetic renderer failure'));
  await page.evaluate(()=>{const m=uiModule('backup');m.tick=m.testTick;});await page.locator('#recording-backup .uiModuleState button').click();await page.waitForFunction(()=>!uiModule('backup').error);
  await nav('charts');await page.waitForFunction(()=>plots[0].u.data[0].length>0);
  await page.evaluate(()=>{const m=uiModule('csv');m.testSettings=m.settings;m.settings=()=>{throw Error('Synthetic settings failure');};});
  await nav('csv');await settings('csv');assert.match(await page.locator('#settingsContent').textContent(),/Synthetic settings failure/);
  await page.locator('[data-settings-section="backup"]').click();assert(await page.locator('#backupCompression').isVisible());await close();
  await page.evaluate(()=>uiModule('csv').settings=uiModule('csv').testSettings);
  checks.push('Renderer and settings faults remain within their module; neighboring screens/forms and raw ingestion continue');

  await nav('backup');await settings('backup');await page.locator('#backupCompression').selectOption('fast');
  plugins=plugins.filter(p=>p.id!=='backup');await page.evaluate(()=>refreshUIModules(true));
  assert.equal(await page.locator('#backupCompression').inputValue(),'fast');assert(await page.locator('#saveAppSettings').isDisabled());assert.match(await page.locator('#settingsModuleState').textContent(),/Пакет отсутствует/);
  await page.locator('[data-settings-section="charts"]').click();await page.locator('#settingsUnsaved-stay').click();await page.waitForFunction(()=>!settingsTransitioning);
  assert.equal(await page.locator('#backupCompression').inputValue(),'fast');
  plugins.push({id:'backup',name:'Backup',state:'running',version:'0.1.0'});await page.evaluate(()=>refreshUIModules(true));
  assert.equal(await page.locator('#backupCompression').inputValue(),'fast');await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving&&!backupDirty());await close();
  checks.push('Package removal never drops an open settings draft; reappearance permits saving the same draft with U1 guards');

  plugins.push({id:'test.viewer',name:'<img src=x onerror="window.injected=true">',state:'stopped',version:'1',script:'https://invalid.example/evil.js'});
  await page.evaluate(()=>refreshUIModules(true));await nav('test.viewer');await settings('test.viewer');assert.match(await page.locator('#settingsContent').textContent(),/<img/);assert.equal(await page.evaluate(()=>!!window.injected),false);await close();
  assert.equal(await page.locator('script[src*="invalid.example"]').count(),0);assert.equal(await page.locator('[data-control-module="test.viewer"]').count(),0);
  catalogFault=true;await page.evaluate(()=>refreshUIModules(true));assert.equal(await page.locator('#serviceScreens option[value=backup]').count(),1);await nav('general');assert.match(await page.locator('#pluginRows').textContent(),/Реестр плагинов недоступен/);catalogFault=false;await page.evaluate(()=>refreshUIModules(true));
  plugins=plugins.filter(p=>p.id!=='test.viewer');await page.evaluate(()=>refreshUIModules(true));await page.waitForFunction(()=>!uiModules.has('test.viewer'));
  checks.push('Unknown plugin metadata gets a text-only diagnostics adapter; malformed catalog retains the last known registry and never loads external UI code');

  await nav('charts');await page.waitForFunction(()=>!workspaceState.busy&&!workspaceState.dirty);const saved=await page.evaluate(()=>api('chart-workspace'));
  for(let i=0;i<5;i++){await nav('csv');await nav('charts');}
  const start=plotRequests;await page.waitForTimeout(2200);assert(plotRequests-start<10,'Duplicate chart polling timers');
  await page.evaluate(()=>disposeUIModule('charts'));await nav('processor');await page.locator('#reloadMap').click();assert.equal(await page.evaluate(()=>plots.length),0);assert.deepEqual(await page.evaluate(()=>api('chart-workspace')),saved);await nav('backup');await page.waitForSelector('#recording-backup .backupPath');
  assert(await page.locator('#appSettingsButton').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));await page.screenshot({path:path.join(qa,'plugin-workspace.png')});
  checks.push('Repeated activation has bounded timers; dispose releases the renderer without deleting saved workspace; controls fit at 1280x720');

  const unknown=await browser.newPage();unknown.on('pageerror',e=>errors.push(e.message));await unknown.route('**/api/plugins',r=>r.fulfill({status:503,body:'Synthetic catalog unavailable'}));await unknown.goto(ui.url);await unknown.waitForFunction(()=>uiRegistry.ready&&plots.length===6);
  assert.equal(await unknown.evaluate(()=>uiModule('backup').availability),'unknown');assert.equal(await unknown.locator('[data-control-module]').count(),0);await unknown.close();
  checks.push('Initial catalog failure is reported as unknown, without fake installed/running states or process controls');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks,page_errors:errors,process_controls:controlRequests,hardware_ports_used:false}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
