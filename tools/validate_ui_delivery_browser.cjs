'use strict';
const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const [profile,qa,phase]=process.argv.slice(2),endpoint=JSON.parse(fs.readFileSync(path.join(profile,'ui-endpoint.json'))),checks=[],errors=[];
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});page.on('pageerror',e=>errors.push(e.message));await page.goto(endpoint.url);
  await page.waitForFunction(()=>uiRegistry.ready&&workspaceState.ready&&plots.length===6&&plots[0].u.data[0].length>0);
  const state=await page.locator('#charts>.uiModuleState').boundingBox();
  for(const title of await page.locator('#charts .trackHeader .title').all()){
   const box=await title.boundingBox();assert(box&&(!state||box.y>=state.y+state.height-1),'Module status overlaps a curve title');
  }
  const apiCall=(p,b)=>page.evaluate(([p,b])=>api(p,b),[p,b]),saved=()=>page.waitForFunction(()=>!workspaceState.busy&&!workspaceState.dirty&&!annotationState.busy);
  const open=async id=>{await page.locator('#appSettingsButton').click();await page.locator(`[data-settings-section="${id}"]`).click();};
  const save=async()=>{await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving);assert(!(await page.evaluate(()=>!!dirtySettingsSection())));};
  const expectedPath=path.join(qa,'delivery-settings.json');
  if(phase==='prepare'){
   await page.selectOption('#interval','900');await page.locator('#autoScale').click();await saved();
   const split=await page.locator('.splitter').first().boundingBox();await page.mouse.move(split.x+3,split.y+120);await page.mouse.down();await page.mouse.move(split.x+40,split.y+120,{steps:6});await page.mouse.up();await saved();
   await page.evaluate(()=>{const item=plots[0],id=item.ids[0],p=item.points[id].find(p=>p[1]!=null);return addFlag({id,p});});await saved();
   await open('charts');for(const [id,value] of [['tile_left','31'],['tile_right','69'],['tile_overall','55']])await page.locator('#appearance-'+id).fill(value);await save();await page.locator('#cancelAppSettings').click();
   const file=path.join(profile,'presentation-settings.json'),original=fs.readFileSync(file);fs.chmodSync(file,0o444);
   try{await open('charts');await page.locator('#appearance-tile_left').fill('32');await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving);assert(await page.evaluate(()=>appearanceDirty()));assert(await page.locator('#appearanceError').textContent());assert.deepEqual(fs.readFileSync(file),original);}
   finally{fs.chmodSync(file,0o666);}
   await page.locator('#cancelAppSettings').click();checks.push('All gradients, interval, scale, widths and flag save; actual Windows read-only failure preserves file/draft and reports failure');
   await open('backup');await page.locator('#backupDirectory').fill(path.join(qa,'external backup'));await page.locator('#backupCompression').selectOption('fast');await save();await page.locator('#cancelAppSettings').click();
   await open('startup');await page.locator('[data-startup-id="csv"]').uncheck();await save();await page.locator('#cancelAppSettings').click();
   const expected={workspace:(await apiCall('chart-workspace')).workspace,appearance:(await apiCall('presentation-settings')).charts,flags:(await apiCall('chart-annotations')).flags,backup:(await apiCall('backup-settings')).settings,startup:(await apiCall('startup-policy')).policy};
   assert.equal(expected.flags.length,1);fs.writeFileSync(expectedPath,JSON.stringify(expected));checks.push('Backup destination/compression and desired startup save separately from current process intent');
  }else{
   const expected=JSON.parse(fs.readFileSync(expectedPath));assert.deepEqual((await apiCall('chart-workspace')).workspace,expected.workspace);assert.deepEqual((await apiCall('presentation-settings')).charts,expected.appearance);assert.deepEqual((await apiCall('chart-annotations')).flags,expected.flags);assert.deepEqual((await apiCall('backup-settings')).settings,expected.backup);assert.deepEqual((await apiCall('startup-policy')).policy,expected.startup);
   assert.equal(await page.locator('#interval').inputValue(),'900');await open('charts');assert.equal(await page.locator('#appearance-tile_left').inputValue(),'31');await page.locator('#cancelAppSettings').click();
   assert(await page.locator('#appSettingsButton').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));checks.push('New browser after full packaged core restart restores all supported profile documents and controls at 1280x720');
  }
  await page.screenshot({path:path.join(qa,'delivery-'+phase+'.png')});assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks,page_errors:errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
