'use strict';
const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{spawnSync}=require('child_process'),crypto=require('crypto');
(async()=>{
 const [profile,qa]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json'))),key=ui.url.split('#access=')[1],base=ui.url.split('/#')[0];
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'}),checks=[],errors=[];
 const native=(operation,paths,action)=>{const r=spawnSync('target/release/kern-shell.exe',['--storage-helper','1'],{input:JSON.stringify({operation,paths,action}),encoding:'utf8',timeout:6000,windowsHide:true});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});page.on('pageerror',e=>errors.push(e.message));
  const plugins=['charts','processor','backup','csv','kern.shell'].map(id=>({id,name:id,state:'running',version:'0.1.0',required:id==='kern.shell'}));
  await page.route('**/api/plugins',r=>r.fulfill({json:{result:'plugins',plugins}}));
  let actionRequests=[];await page.route('**/api/file-action',async r=>{actionRequests.push(r.request().postDataJSON());await r.fulfill({json:{result:'file_action',native:{opened:true}}});});
  await page.goto(ui.url);await page.waitForFunction(()=>uiRegistry.ready&&plots.length===6);
  const runtime_assets={};
  for(const [url,file] of [['/app-files.js','app-files.js'],['/ui-registry.js','ui-registry.js'],['/app-settings.js','app-settings.js'],['/app.js','app.js'],['/app.css','app.css'],['/','index.html']]){
   const response=await page.request.get(base+url),bytes=(await response.body()).toString('utf8').replace(/\r\n/g,'\n'),source=fs.readFileSync(path.join('crates/ui-host/web',file),'utf8').replace(/\r\n/g,'\n');assert.equal(bytes,source,'Served asset differs from source: '+file);runtime_assets[file]=crypto.createHash('sha256').update(bytes).digest('hex');
  }
  const api=(route,body)=>page.evaluate(([route,body])=>api(route,body),[route,body]);
  const nav=async id=>{const button=page.locator(`#moduleTabs [data-module="${id}"]`);if(await button.count())await button.click();else await page.locator('#serviceScreens').selectOption(id);await page.waitForFunction(id=>uiRegistry.active.id===id,id);};
  await nav('files');await page.waitForSelector('[data-artifact-id="backup"] .filePath');
  await page.waitForFunction(()=>fileInventory.reply?.artifacts.find(r=>r.artifact_id==='csv')?.recording?.position>'0');
  let dto=await api('storage-status'),find=id=>dto.artifacts.find(r=>r.artifact_id===id);
  fs.writeFileSync(path.join(qa,'inventory-initial.json'),JSON.stringify(dto,null,2));
  const primary=find('primary'),manifest=JSON.parse(fs.readFileSync(path.join(profile,'history-manifest.json'))).body;
  assert(primary.collection_bytes>0);assert.equal(primary.details.segment_bytes,manifest.segment_bytes);assert.equal(primary.details.segments,manifest.segments.length);assert(BigInt(primary.recording.position)>0n);
  assert.equal(find('backup').pair_bytes,find('backup').bytes+find('backup_tail').bytes);
  for(const id of ['primary','backup','backup_tail','csv']){const row=find(id);assert(row.bytes>0);assert(row.free_bytes>0);assert(row.volume_id);assert(fs.statSync(row.actual_path).isFile());}
  assert.equal(find('csv').recording.state,'reported');assert(BigInt(find('csv').recording.position)>0n);
  assert.equal(new Set(dto.artifacts.filter(r=>r.volume_id).map(r=>r.volume_id)).size,1);
  checks.push('Real primary manifest/active paths, backup pair byte arithmetic and CSV acknowledgments; live sizes are timestamped estimates, exact stationary sums have a separate Rust oracle');

  const first=dto.updated_at;const replies=await Promise.all(Array.from({length:12},()=>api('storage-status')));assert(replies.every(r=>r.updated_at===first));
  assert.equal(find('presets').actual_path,path.join(profile,'parameter-presets'));assert(!JSON.stringify(dto).includes(key));
  checks.push('Repeated requests reuse one cached snapshot; profile files are allowlisted metadata, without endpoint tokens or a recursive profile total');

  await page.locator('[data-artifact-id="primary"] [data-file-action="show_file"]').click();
  assert.deepEqual(actionRequests,[{artifact_id:'primary',action:'show_file'}]);
  await nav('backup');await page.waitForSelector('#recording-backup [data-artifact-id="backup"]');assert.equal(await page.locator('#recording-backup [data-artifact-id="primary"]').count(),0);
  await nav('csv');await page.waitForSelector('#recording-csv [data-artifact-id="csv"]');assert.equal(await page.locator('#recording-csv tbody tr').count(),1);
  await page.locator('#appSettingsButton').click();await page.locator('[data-settings-section="csv"].active').waitFor();await page.locator('#cancelAppSettings').click();
  checks.push('The system screen and writer tabs use the same rows; the single contextual settings menu remains; file actions send IDs only (Explorer launch mocked)');

  await page.unroute('**/api/file-action');
  for(const body of [{artifact_id:'../secret',action:'show_file'},{artifact_id:'profile',action:'execute'},{artifact_id:'profile',action:'open_folder',path:'C:\\Windows'}]){await assert.rejects(()=>api('file-action',body));}
  const forbidden=await page.request.post(base+'/api/file-action',{data:{artifact_id:'profile',action:'open_folder'}});assert.equal(forbidden.status(),403);
  await assert.rejects(()=>api('file-action',{artifact_id:'annotations',action:'show_file'}));assert(!fs.existsSync(path.join(profile,'chart-annotations.json')));
  checks.push('Real HTTP bridge rejects unauthenticated requests, arbitrary paths/actions, unknown IDs and missing artifacts without creating them');

  const fixture=path.join(qa,'native space ; &.txt');fs.writeFileSync(fixture,'test');
  assert(!native('validate',[fixture],'show_file').error);assert(!native('validate',[fixture],'open_folder').error);assert(native('validate',[qa],'show_file').error);
  assert(native('validate',[path.join(qa,'\u0434\u0430\u0442\u0447\u0438\u043a.txt')],'show_file').error); // Unicode input, no non-ASCII project filename created.
  const probe=native('probe',[fixture,'Z:\\kern-unavailable-volume-test']);assert(probe.volumes[0].free_bytes>0);assert(probe.volumes[1].error);assert.equal(probe.volumes[1].free_bytes,undefined);
  const link=path.join(qa,'junction');fs.symlinkSync(qa,link,'junction');try{assert(native('validate',[path.join(link,path.basename(fixture))],'show_file').error);}finally{fs.unlinkSync(link);}
  checks.push('Native helper validates spaces, shell punctuation, missing Unicode path/volume and junction rejection; no non-ASCII filename is created');

  await nav('files');const external=path.join(qa,'external space');fs.mkdirSync(external);
  const previous=await api('backup-settings');await api('backup-settings',{expected_revision:previous.settings.revision,directory:external,compression:'fast',layout:'hourly_v2'});
  await page.waitForFunction(external=>fileInventory.reply?.artifacts.find(r=>r.artifact_id==='backup')?.actual_path?.startsWith(external),external,{timeout:25000});
  dto=await api('storage-status');assert(find('backup_configured').actual_path.startsWith(external));assert(find('backup').actual_path.startsWith(external));assert(find('backup_collection').collection_bytes>0);
  assert(!native('validate',[find('backup').actual_path],'show_file').error);
  if(process.env.KERN_VALIDATE_EXPLORER==='1'){
   assert.equal((await api('file-action',{artifact_id:'profile',action:'open_folder'})).native.opened,true);
   assert.equal((await api('file-action',{artifact_id:'csv',action:'show_file'})).native.opened,true);
   checks.push('Real authenticated bridge handed a QA folder and CSV selection to Win32 Explorer successfully; visual selection was not inspected');
  }
  checks.push('A real backup destination/compression change appears from saved settings and the writer independently; new external identity folder remains revealable');

  const fixtureReply=structuredClone(dto),stale=fixtureReply.artifacts.find(r=>r.artifact_id==='csv');fixtureReply.updated_at++;stale.recording.state='stale';stale.recording.error='Synthetic write error';
  const missing=fixtureReply.artifacts.find(r=>r.artifact_id==='backup_tail');missing.bytes=null;missing.state='missing';missing.can_reveal=false;
  const collection=fixtureReply.artifacts.find(r=>r.artifact_id==='backup_collection');collection.collection_bytes=null;collection.scan={state:'counting',entries:400,measured_bytes:999};
  const logs=fixtureReply.artifacts.find(r=>r.artifact_id==='logs');logs.actual_path='<img src=x onerror="window.injected=true">';logs.free_bytes=null;logs.volume_id=null;logs.volume_error='Synthetic volume unavailable';
  await page.route('**/api/storage-status',r=>r.fulfill({json:fixtureReply}));await page.evaluate(()=>{fileInventory.seen=0;});await nav('csv');await page.waitForSelector('#recording-csv .error');assert.match(await page.locator('#recording-csv').textContent(),/отчёт устарел/);
  await nav('files');await page.waitForFunction(()=>document.querySelector('#data-files [data-artifact-id="backup_tail"] [data-file-action]').disabled);
  assert.match(await page.locator('#data-files [data-artifact-id="backup_collection"]').textContent(),/Подсчитывается/);assert.match(await page.locator('#data-files [data-artifact-id="logs"]').textContent(),/неизвестно/);assert.equal(await page.evaluate(()=>!!window.injected),false);
  await page.screenshot({path:path.join(qa,'data-files-faults.png'),fullPage:true});
  await page.route('**/api/file-action',r=>r.fulfill({json:{result:'error',code:'file_action',message:'Artifact moved before click'}}));await page.locator('#data-files [data-artifact-id="primary"] [data-file-action="show_file"]').click();await page.waitForSelector('.fileActionError');
  checks.push('Stale/error writer reports, partial scans, missing tail, unavailable volume, escaped paths and action races stay explicit in the UI (API fault injection)');
  await page.unroute('**/api/storage-status');await page.evaluate(()=>{fileInventory.seen=0;});await nav('charts');await nav('files');await page.waitForTimeout(1500);await page.screenshot({path:path.join(qa,'data-files.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks,page_errors:errors,runtime_assets,hardware_ports_used:false,native_explorer_launched:process.env.KERN_VALIDATE_EXPLORER==='1'}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
