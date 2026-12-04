const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const [profile,qa]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json')));
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 const errors=[],checks=[];
 try{
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  async function page(){const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/plugins',r=>r.fulfill({json:{result:'plugins',plugins:[{id:'processor',state:'running'},{id:'backup',state:'running'},{id:'im2480',state:'stopped'}]}}));
   await p.goto(ui.url);await p.waitForFunction(()=>plots.length===6);return p;}
  const a=await page(),b=await page();
  const section=(p,id)=>p.locator(`[data-settings-section="${id}"]`).click();
  const slider=(p,n)=>p.locator('#appearance-tile_left').fill(String(n));
  const dirtyPrompt=p=>p.locator('#settingsUnsaved');
  const choose=async(p,choice)=>{await p.locator('#settingsUnsaved[open]').waitFor();await p.locator('#settingsUnsaved-'+choice).click();await p.locator('#settingsUnsaved').waitFor({state:'hidden'});await p.waitForFunction(()=>!settingsTransitioning&&!settingsSaving);};
  const save=async p=>{await p.locator('#saveAppSettings').click();await p.waitForFunction(()=>!settingsSaving&&document.querySelector('#appearanceError').textContent.includes('сохранены'));};
  const open=async(p,id)=>{await p.evaluate(id=>openAppSettings(id),id);await p.locator(`#appSettings[open] [data-settings-section="${id}"]`).waitFor();};
  await open(a,'charts');const original=await a.evaluate(()=>api('presentation-settings')),backupOriginal=await a.evaluate(()=>api('backup-settings'));
  await slider(a,10);await section(a,'backup');await dirtyPrompt(a).waitFor({state:'visible',timeout:6000});
  await a.keyboard.press('Escape');await a.waitForFunction(()=>!settingsTransitioning);assert.equal(await a.evaluate(()=>settingsSection),'charts');assert.equal(await a.locator('#appearance-tile_left').inputValue(),'10');
  await section(a,'backup');await choose(a,'discard');assert.equal(await a.evaluate(()=>settingsSection),'backup');
  assert.equal((await a.evaluate(()=>api('presentation-settings'))).revision,original.revision);
  assert.equal(await a.evaluate(()=>chartAppearance.tile_left),original.charts.tile_left);
  checks.push('Dirty section switch offers save/discard/stay; discard rolls back preview without a disk write');

  await a.locator('#backupCompression').selectOption('fast');await section(a,'charts');await choose(a,'save');
  const backed=await a.evaluate(()=>api('backup-settings'));assert.equal(backed.settings.compression,'fast');
  assert.equal((await a.evaluate(()=>api('presentation-settings'))).revision,original.revision);
  await slider(a,11);await save(a);
  assert.equal((await a.evaluate(()=>api('backup-settings'))).settings.revision,backed.settings.revision);
  await a.evaluate(()=>{backupDraft.compression='compact';});
  await slider(a,12);await save(a);
  assert.equal((await a.evaluate(()=>api('backup-settings'))).settings.revision,backed.settings.revision);
  await a.evaluate(()=>{backupDraft.compression=backupSaved.settings.compression;});
  checks.push('Save affects only the selected owner; navigation saves that owner before switching');

  for(const exit of ['close','escape','context','tab','link']){
   if(!await a.locator('#appSettings').isVisible())await open(a,'charts');else if(await a.evaluate(()=>settingsSection)!=='charts')await section(a,'charts');
   await slider(a,20);
   if(exit==='close')await a.locator('#closeAppSettings').click();
   if(exit==='escape')await a.keyboard.press('Escape');
   if(exit==='context')await a.evaluate(()=>document.querySelector('#appSettingsButton').click());
   if(exit==='tab')await a.evaluate(()=>{const menu=document.querySelector('#serviceScreens');menu.value='general';menu.dispatchEvent(new Event('change'));});
   if(exit==='link')await a.evaluate(()=>{leaveSettingsFor('plugins');});
   // The context button targets the current chart screen; route to another section to leave it.
   if(exit==='context'&&!await dirtyPrompt(a).isVisible())await a.evaluate(()=>{openAppSettings('backup');});
   await choose(a,'stay');assert(await a.locator('#appSettings').isVisible());assert.equal(await a.locator('#appearance-tile_left').inputValue(),'20');
   await a.locator('#cancelAppSettings').click();assert.equal((await a.evaluate(()=>api('presentation-settings'))).charts.tile_left,12);
  }
  checks.push('Close, Escape, contextual entry, external tab and programmatic links preserve drafts; explicit Cancel restores saved values');

  await open(a,'charts');await open(b,'charts');await slider(a,30);await save(a);
  await slider(b,31);await b.locator('#saveAppSettings').click();
  await b.waitForFunction(()=>!settingsSaving&&document.querySelector('#appearanceError').textContent.includes('другом окне'));
  assert.equal(await b.locator('#appearance-tile_left').inputValue(),'31');assert.equal((await b.evaluate(()=>api('presentation-settings'))).charts.tile_left,30);
  await b.locator('#reloadAppSettings').click();await choose(b,'discard');assert.equal(await b.locator('#appearance-tile_left').inputValue(),'30');
  await b.locator('#cancelAppSettings').click();
  checks.push('Two-window conflict never overwrites another save; reload requires explicit draft discard');

  // A committed write with a missing response must be reconciled, not posted twice.
  let posts=0;
  await a.route('**/api/presentation-settings',async r=>{if(r.request().method()!=='POST')return r.continue();posts++;await r.fetch();return r.abort('failed');});
  await slider(a,32);await save(a);assert.equal(posts,1);assert.equal((await a.evaluate(()=>api('presentation-settings'))).charts.tile_left,32);
  await a.unroute('**/api/presentation-settings');
  await a.route('**/api/presentation-settings',r=>r.request().method()==='POST'?r.fulfill({json:{result:'error',code:'write_failed',message:'Synthetic settings disk failure'}}):r.continue());
  await slider(a,33);await a.locator('#closeAppSettings').click();await choose(a,'save');
  assert(await a.locator('#appSettings').isVisible());assert.equal(await a.locator('#appearance-tile_left').inputValue(),'33');
  assert.match(await a.locator('#appearanceError').textContent(),/Synthetic settings disk failure/);
  await a.unroute('**/api/presentation-settings');await a.locator('#cancelAppSettings').click();
  checks.push('A lost successful response is verified by GET without a second POST; a failed save preserves the draft and blocks departure');

  await open(a,'backup');await a.locator('#backupCompression').selectOption('compact');
  await a.waitForTimeout(1800);assert.equal(await a.locator('#backupCompression').inputValue(),'compact');
  await save(a);await a.waitForFunction(()=>document.querySelector('#backupApplyState')?.dataset.state==='applied');
  assert.match(await a.locator('#appearanceError').textContent(),/резерва сохранены/);
  await a.route('**/api/backup-settings',async r=>{const response=await r.fetch(),v=await response.json();if(r.request().method()==='GET'){v.status={...v.status,active_revision:v.settings.revision-1,updated_unix_ms:Date.now(),error:'Synthetic apply failure'};}return r.fulfill({json:v});});
  await a.waitForFunction(()=>document.querySelector('#backupApplyState').dataset.state==='error');
  assert.match(await a.locator('#backupApplyState').textContent(),/Synthetic apply failure/);
  assert.equal(await a.locator('#backupCompression').inputValue(),'compact');
  await a.unroute('**/api/backup-settings');
  await a.route('**/api/backup-settings',r=>r.fulfill({status:503,body:'Synthetic writer status unavailable'}));
  await a.waitForFunction(()=>document.querySelector('#backupApplyState').dataset.state==='unknown');
  assert.match(await a.locator('#backupApplyState').textContent(),/status unavailable/);
  await a.unroute('**/api/backup-settings');
  await a.evaluate(()=>{settingsPlugins.find(p=>p.id==='backup').state='stopped';updateBackupStatus(backupStatusValue);});
  assert.equal(await a.locator('#backupApplyState').getAttribute('data-state'),'not_running');
  await a.evaluate(()=>{settingsPlugins.find(p=>p.id==='backup').state='running';});
  await a.locator('#cancelAppSettings').click();
  checks.push('Backup polling preserves edits; saved/applied/error/unknown/stopped states remain distinct');

  await open(a,'backup');const oldBackup=await a.evaluate(()=>api('backup-settings'));let releaseOldBackup;
  await a.route('**/api/backup-settings',async r=>{if(r.request().method()==='GET'&&!releaseOldBackup){await new Promise(resolve=>releaseOldBackup=resolve);return r.fulfill({json:oldBackup});}return r.continue();});
  for(let i=0;i<100&&!releaseOldBackup;i++)await new Promise(resolve=>setTimeout(resolve,50));assert(releaseOldBackup);
  await a.locator('#backupCompression').selectOption('none');await save(a);
  const newBackupRevision=await a.evaluate(()=>backupSaved.settings.revision);releaseOldBackup();await a.waitForTimeout(250);
  assert.equal(await a.evaluate(()=>backupSaved.settings.revision),newBackupRevision);
  assert.equal(await a.locator('#backupCompression').inputValue(),'none');
  assert.match(await a.locator('#backupApplyState').textContent(),new RegExp(String(newBackupRevision)));
  await a.unroute('**/api/backup-settings');await a.locator('#cancelAppSettings').click();
  checks.push('An old in-flight backup GET cannot replace a newly saved revision or applied status');

  await a.reload();await a.waitForFunction(()=>appearanceSaved.charts.tile_left===32);await open(a,'charts');
  assert(await a.locator('#saveAppSettings').isDisabled());
  assert(await a.locator('#saveAppSettings').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
  await a.screenshot({path:path.join(qa,'scoped-settings.png')});
  checks.push('Saved appearance survives reload; current-section form fits at 1280x720');

  await a.locator('#cancelAppSettings').click();
  const c=await context.newPage();c.on('pageerror',e=>errors.push(e.message));let releaseInitial,initialRequest=true,posted=0;
  await c.route('**/api/presentation-settings',async r=>{
   if(r.request().method()==='POST'){posted++;await new Promise(resolve=>setTimeout(resolve,100));return r.fulfill({response:await r.fetch()});}
   if(initialRequest){initialRequest=false;await new Promise(resolve=>releaseInitial=resolve);return r.fulfill({json:original});}
   return r.continue();
  });
  await c.goto(ui.url);await c.waitForFunction(()=>document.querySelector('#appSettings')&&uiRegistry.ready);await open(c,'charts');
  await slider(c,34);await c.evaluate(()=>{document.querySelector('#saveAppSettings').click();document.querySelector('#saveAppSettings').click();});
  await c.waitForFunction(()=>!settingsSaving&&document.querySelector('#appearanceError').textContent.includes('сохранены'));
  assert.equal(posted,1);const latestRevision=await c.evaluate(()=>appearanceSaved.revision);
  releaseInitial();await c.waitForTimeout(250);assert.equal(await c.evaluate(()=>appearanceSaved.revision),latestRevision);assert.equal(await c.locator('#appearance-tile_left').inputValue(),'34');
  await c.locator('#cancelAppSettings').click();await c.close();
  checks.push('Late initial GET does not roll back a newer save; double-click issues one POST');

  await a.route('**/api/presentation-settings',r=>r.fulfill({json:{result:'error',code:'invalid_schema',message:'Synthetic unsupported appearance schema'}}));
  await open(a,'backup');assert(await a.locator('#backupCompression').isVisible());
  await section(a,'charts');assert.match(await a.locator('#settingsContent').textContent(),/unsupported appearance schema/);assert(await a.locator('#saveAppSettings').isDisabled());
  await a.unroute('**/api/presentation-settings');await a.locator('#cancelAppSettings').click();
  assert.equal((await a.evaluate(()=>api('presentation-settings'))).charts.tile_left,34);
  checks.push('Invalid appearance load does not block backup settings or overwrite a damaged/unsupported document with defaults');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks,page_errors:errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
