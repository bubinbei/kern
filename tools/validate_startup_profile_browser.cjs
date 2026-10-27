'use strict';
const {chromium}=require('../target/browser-tools/node_modules/playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
(async()=>{
 const [profile,qa]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json'))),checks=[],errors=[],assets={};
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});page.on('pageerror',e=>errors.push(e.message));await page.goto(ui.url);await page.waitForFunction(()=>uiRegistry.ready&&workspaceState.ready);
  for(const file of ['app-settings.js','im2480.js','ui-registry.js']){const got=(await (await page.request.get(ui.url.split('/#')[0]+'/'+file)).body()).toString().replace(/\r\n/g,'\n');assert.equal(got,fs.readFileSync(path.join('crates/ui-host/web',file),'utf8').replace(/\r\n/g,'\n'));assets[file]=crypto.createHash('sha256').update(got).digest('hex');}
  const api=(p,b)=>page.evaluate(([p,b])=>api(p,b),[p,b]);
  const nav=async id=>{await page.locator(`#moduleTabs [data-module="${id}"]`).click();await page.waitForFunction(id=>uiRegistry.active.id===id,id);};
  const startup=async()=>{await page.locator('#appSettingsButton').click();await page.waitForSelector('#appSettings[open]');await page.locator('[data-settings-section="startup"]').click();};
  await nav('im2480');await page.waitForFunction(()=>imConfig?.port==='COM211');assert.equal(await page.evaluate(()=>imData.running),false);
  await page.locator('#appSettingsButton').click();await page.getByRole('button',{name:'Модули и настройки линии…',exact:true}).click();await page.waitForSelector('#imConfigDialog[open]');await page.locator('#imCfgInterval').fill('1250');await page.locator('#imCfgAccept').click();assert(await page.locator('#imRun').isDisabled());await page.locator('#imApply').click();await page.waitForFunction(()=>!imConfigDirty&&!imBusy&&imBaseConfig.poll_interval_ms===1250);
  assert.equal((await api('im2480/status')).running,false);assert.equal((await api('calibration')).revision,0);
  const stopDraft=await page.evaluate(async()=>{
   const oldApi=api,oldRefresh=refreshIM2480,oldData=imData,oldDirty=imConfigDirty,calls=[];let command;
   try{imData={...imData,running:true};imConfigDirty=true;api=async(p,b)=>p==='control'?(command=b,{result:'accepted'}):oldApi(p,b);refreshIM2480=async force=>calls.push(force);await $('#imRun').onclick();await new Promise(r=>setTimeout(r,420));return {command,calls};}
   finally{api=oldApi;refreshIM2480=oldRefresh;imData=oldData;imConfigDirty=oldDirty;}
  });assert.equal(stopDraft.command.action,'stop');assert(stopDraft.calls.includes(false));assert(!stopDraft.calls.includes(true));
  checks.push('Stopped settings save without acquisition/calibration edits; a Stop-with-draft handler uses non-replacing refresh (synthetic control boundary)');

  await startup();assert(await page.locator('[data-startup-id="kern.shell"]').isChecked());assert(await page.locator('[data-startup-id="kern.shell"]').isDisabled());assert(!(await page.locator('[data-startup-id="im2480"]').isChecked()));
  await page.locator('[data-startup-id="csv"]').uncheck();await page.locator('[data-settings-section="charts"]').click();await page.locator('#settingsUnsaved-stay').click();assert(await page.locator('[data-settings-section="startup"].active').count());
  await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving&&!settingsForms.startup.dirty());assert.equal((await api('startup-policy')).policy.plugins.csv,false);
  // Desired policy does not stop the CSV process in the current run.
  assert.equal((await api('plugins')).plugins.find(p=>p.id==='csv').state,'running');await page.locator('#cancelAppSettings').click();
  await startup();assert(!(await page.locator('[data-startup-id="csv"]').isChecked()));await page.locator('[data-startup-id="csv"]').check();await page.locator('#cancelAppSettings').click();assert.equal((await api('startup-policy')).policy.plugins.csv,false);
  checks.push('The U1 form adapter guards departure/cancel, persists startup separately from current process state, and keeps the mandatory shell enabled');

  const second=await browser.newPage();second.on('pageerror',e=>errors.push(e.message));await second.goto(ui.url);await second.waitForFunction(()=>uiRegistry.ready);await second.locator('#appSettingsButton').click();await second.locator('[data-settings-section="startup"]').click();
  await startup();await page.locator('[data-startup-id="csv"]').check();await second.locator('[data-startup-id="backup"]').uncheck();await second.locator('#saveAppSettings').click();await second.waitForFunction(()=>!settingsSaving&&!settingsForms.startup.dirty());
  await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving);assert(await page.evaluate(()=>settingsForms.startup.dirty()));assert.match(await page.locator('#appearanceError').textContent(),/changed|измен/);
  await page.locator('#cancelAppSettings').click();await second.locator('#cancelAppSettings').click();await second.close();
  checks.push('Two windows cannot overwrite a newer startup revision; the losing window retains its draft');

  await startup();await page.locator('[data-startup-id="csv"]').check();let posts=0;
  await page.route('**/api/startup-policy',async route=>{if(route.request().method()!=='POST')return route.continue();posts++;await route.fetch();await route.abort('failed');});
  await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving&&!settingsForms.startup.dirty());assert.equal(posts,1);await page.unroute('**/api/startup-policy');await page.locator('#cancelAppSettings').click();
  await page.reload();await page.waitForFunction(()=>uiRegistry.ready);await nav('im2480');await page.waitForFunction(()=>imConfig?.poll_interval_ms===1250);await startup();assert(await page.locator('[data-startup-id="csv"]').isChecked());await page.screenshot({path:path.join(qa,'startup-settings.png')});await page.locator('#cancelAppSettings').click();
  checks.push('Lost POST reply is reconciled with GET without duplicate mutation; startup and source settings survive a fresh page');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks,page_errors:errors,runtime_assets:assets,hardware_ports_used:false}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
