'use strict';
const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
(async()=>{
 const [profile,qa,phase]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'ui-endpoint.json'))),checks=[],errors=[],assets={};
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>errors.push(e.message));let plotRequests=0;
  page.on('request',r=>{if(r.url().endsWith('/api/plot'))plotRequests++;});
  await page.goto(ui.url);await page.waitForFunction(()=>uiRegistry.ready&&workspaceState.ready&&presentationReady);
  const apiCall=(p,b)=>page.evaluate(([p,b])=>api(p,b),[p,b]);
  const nav=async id=>{const button=page.locator(`#moduleTabs [data-module="${id}"]`);if(await button.count())await button.click();else await page.locator('#serviceScreens').selectOption(id);await page.waitForFunction(id=>uiRegistry.active.id===id,id);};
  const control=async action=>{await apiCall('control',{id:'charts',action});await page.evaluate(()=>refreshUIModules(true));};
  const saved=()=>page.waitForFunction(()=>!workspaceState.busy&&!workspaceState.dirty&&!annotationState.busy);
  const expectedPath=path.join(qa,'ui-expected.json');
  const capability=await apiCall('ui-host');assert.equal(capability.mode,'managed');assert.equal(capability.pid,ui.pid);assert(!('session' in capability)&&!('token' in capability));
  if(phase==='recovered'){
   const expected=JSON.parse(fs.readFileSync(expectedPath));
   assert.equal((await apiCall('plugins')).plugins.find(p=>p.id==='kern.ui-host').detail,'');
   assert.equal((await apiCall('plugins')).plugins.find(p=>p.id==='charts').state,'stopped');
   assert.equal(await page.evaluate(()=>plots.length),0);assert.equal(await page.locator('#tracks canvas').count(),0);
   assert.deepEqual((await apiCall('chart-workspace')).workspace,expected.workspace);
   assert.deepEqual((await apiCall('chart-annotations')).flags,expected.flags);
   assert.deepEqual((await apiCall('presentation-settings')).charts,expected.appearance);
   await nav('processor');await nav('backup');await page.waitForSelector('#recording-backup .backupPath');await nav('kern.ui-host');
   checks.push('Fresh browser after host recovery keeps charts disabled, saved settings/flags intact and other screens accessible');
  }else{
   for(const [url,source] of Object.entries({'app.js':'crates/ui-host/web/app.js','ui-registry.js':'crates/ui-host/web/ui-registry.js','app-settings.js':'crates/ui-host/web/app-settings.js','chart-renderer.js':'crates/charts/web/chart-renderer.js','chart-settings.js':'crates/charts/web/chart-settings.js','chart.css':'crates/charts/web/chart.css'})){
    const got=(await (await page.request.get(ui.url.split('/#')[0]+'/'+url)).body()).toString().replace(/\r\n/g,'\n');assert.equal(got,fs.readFileSync(source,'utf8').replace(/\r\n/g,'\n'));assets[url]=crypto.createHash('sha256').update(got).digest('hex');
   }
   await page.waitForFunction(()=>plots.length===6&&plots[0].u.data[0].length>0);
   // A normal off/catalog race is not a permanent renderer exception.
   await page.route('**/api/plot',r=>r.fulfill({json:{result:'error',code:'module_disabled',message:'Synthetic catalog transition'}}));
   await page.evaluate(()=>draw());assert.equal(await page.evaluate(()=>uiModule('charts').error),'');await page.unroute('**/api/plot');
   await page.selectOption('#interval','600');await saved();
   await page.evaluate(()=>{const item=plots[0],id=item.ids[0],p=item.points[id].find(p=>p[1]!=null);return addFlag({id,p});});await saved();
   await page.locator('#appSettingsButton').click();await page.locator('#appearance-tile_left').fill('42');await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving&&!appearanceDirty());await page.locator('#cancelAppSettings').click();
   const expected={workspace:(await apiCall('chart-workspace')).workspace,flags:(await apiCall('chart-annotations')).flags,appearance:(await apiCall('presentation-settings')).charts};assert.equal(expected.flags.length,1);fs.writeFileSync(expectedPath,JSON.stringify(expected));
   const initial=(await apiCall('plugins')).plugins,host=initial.find(p=>p.id==='kern.ui-host');assert(host.required&&host.pid);assert.equal(initial.find(p=>p.id==='charts').pid,null);
   await page.locator('#charts [data-control-module="charts"]').click();await page.waitForFunction(()=>uiModule('charts').plugin.state==='stopped'&&plots.length===0);
   await page.waitForTimeout(400);const count=plotRequests;await page.waitForTimeout(1300);assert.equal(plotRequests,count);assert.equal(await page.locator('#tracks canvas').count(),0);
   assert.equal(await page.evaluate(async()=>{try{await api('plot',{});return 'allowed';}catch(e){return e.code;}}),'module_disabled');
   for(const id of ['processor','im2480','backup','csv','kern.ui-host','general'])await nav(id);
   await page.locator('#appSettingsButton').click();await page.locator('[data-settings-section="startup"]').click();
   for(const id of ['kern.shell','kern.ui-host']){assert(await page.locator(`[data-startup-id="${id}"]`).isChecked());assert(await page.locator(`[data-startup-id="${id}"]`).isDisabled());}
   await page.locator('[data-settings-section="kern.ui-host"]').click();assert.match(await page.locator('#settingsContent').textContent(),/Компонент обязателен/);
   await page.locator('#cancelAppSettings').click();
   checks.push('Disabled renderer frees canvases and stops plot requests; common navigation, source/parameter/recording settings and required startup entries remain available');
   await control('start');await nav('charts');await page.waitForFunction(()=>plots.length===6&&plots[0].u.data[0].length>0);
   assert.deepEqual((await apiCall('chart-workspace')).workspace,expected.workspace);assert.deepEqual((await apiCall('chart-annotations')).flags,expected.flags);
   for(let i=0;i<3;i++){await control('stop');await control('start');}
   await nav('charts');await page.waitForFunction(()=>plots.length===6);const before=plotRequests;await page.waitForTimeout(2200);assert(plotRequests-before<10,'Duplicate chart timers');
   await page.evaluate(()=>{const m=uiModule('charts');m.testTick=m.tick;m.tick=()=>{throw Error('Synthetic chart fault');};});await page.waitForFunction(()=>uiModule('charts').error.includes('Synthetic chart fault'));
   assert.equal(await page.evaluate(()=>plots.length),0);await nav('processor');await page.evaluate(()=>uiModule('charts').tick=uiModule('charts').testTick);await nav('charts');await page.getByRole('button',{name:'Повторить экран',exact:true}).click();await page.waitForFunction(()=>plots.length===6);
   checks.push('Enable restores saved workspace/flags; repeated toggles keep bounded timers; renderer exception is isolated and recoverable');
   // Remove/restore only this fixture's package; no working tree/runtime package is touched.
   const folder=path.join(qa,'bundle/plugins/charts'),holding=path.join(qa,'held-charts');
   await page.locator('#appSettingsButton').click();await page.locator('#appearance-tile_left').fill('43');fs.renameSync(folder,holding);
   try{
    await apiCall('control',{id:'charts',action:'rescan'});await page.waitForTimeout(400);await page.evaluate(()=>refreshUIModules(true));
    assert.equal(await page.evaluate(()=>plots.length),0);assert.equal(await page.locator('#appearance-tile_left').inputValue(),'43');assert(await page.locator('#saveAppSettings').isDisabled());
   }finally{fs.renameSync(holding,folder);}
   await apiCall('control',{id:'charts',action:'rescan'});await page.waitForTimeout(400);await page.evaluate(()=>refreshUIModules(true));await page.locator('#cancelAppSettings').click();
   await nav('backup');await page.waitForSelector('#recording-backup .backupPath');await nav('processor');
   assert.equal((await apiCall('plugins')).plugins.find(p=>p.id==='charts').state,'stopped');
   await control('start');await nav('charts');await page.waitForFunction(()=>plots.length===6).catch(async e=>{console.error(await page.evaluate(()=>({charts:{availability:uiModule('charts').availability,error:uiModule('charts').error,active:uiModule('charts').active,mounted:uiModule('charts').mounted,plugin:uiModule('charts').plugin},tab,busy,workspace:workspaceState})));throw e;});
   assert.deepEqual((await apiCall('presentation-settings')).charts,expected.appearance);
   await control('stop');await nav('kern.ui-host');
   checks.push('Package removal releases renderer while preserving an open draft; restoring requires explicit enable and never overwrites saved preferences');
  }
  await page.screenshot({path:path.join(qa,'ui-host-'+phase+'.png')});assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,checks,page_errors:errors,runtime_assets:assets,plot_requests:plotRequests}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
