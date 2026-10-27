const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const [profile,qa,phase]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json')));
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 const checks=[],errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1440,height:960}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  if(phase==='core-restart')await page.addInitScript(()=>localStorage.setItem('kern-flags','{broken'));
  await page.goto(ui.url);await page.waitForFunction(()=>plots.length>0&&plots[0].u.data[0].length>0);
  const apiCall=(name,body)=>page.evaluate(([n,b])=>api(n,b),[name,body]);
  const saved=()=>page.waitForFunction(()=>workspaceState.ready&&!workspaceState.dirty&&!workspaceState.busy&&!workspaceState.error);
  const point=async id=>page.evaluate(id=>{const item=plots.find(p=>p.ids.includes(id)),p=item.points[id].find(p=>p[1]!=null);return {id,p};},id);
  const flag=async candidate=>{assert(await page.evaluate(c=>addFlag(c),candidate));await page.waitForFunction(()=>!annotationState.busy);};
  const expectedPath=path.join(qa,'expected.json');
  await saved();const initial=await apiCall('chart-workspace');assert.equal(initial.result,'chart_workspace');
  if(phase==='prepare'){
   const appearance=await apiCall('presentation-settings');assert.deepEqual(appearance.charts,{tile_left:17,tile_right:83,tile_overall:51});assert.equal(appearance.revision,4);
   assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'presentation-settings.json'))).version,2);
   const ids=await page.evaluate(()=>map.parameters.map(p=>p.id));
   await page.locator('.plot').first().click({button:'right',position:{x:30,y:40}});await page.locator('#addCurve').click();
   await page.locator('.plot').first().click({button:'right',position:{x:30,y:40}});await page.locator('#moveTrackRight').click();
   await page.locator('.plot').last().click({button:'right',position:{x:30,y:40}});await page.locator('#removeTrack').click();
   await page.locator('.plot').first().click({button:'right',position:{x:30,y:40}});await page.locator('#curveChoice').selectOption(ids[5]);await page.locator('#newTrack').click();
   assert.equal(await page.evaluate(()=>tracks.length),6);assert.equal(await page.evaluate(()=>tracks[1].length),2);
   const split=await page.locator('.splitter').first().boundingBox();await page.mouse.move(split.x+4,split.y+180);await page.mouse.down();await page.mouse.move(split.x+64,split.y+180,{steps:8});await page.mouse.up();
   await page.selectOption('#interval','600');await page.locator('#autoScale').click();await page.locator('#paramsMode').click();await saved();
   const anchor=await point(ids[0]),legacy=await point(ids[2]);await flag(anchor);
   const expected={workspace:(await apiCall('chart-workspace')).workspace,flags:(await apiCall('chart-annotations')).flags,legacyCandidate:{id:legacy.id,t:legacy.p[0],value:legacy.p[1],raw:String(legacy.p[2])},anchor};
   fs.writeFileSync(expectedPath,JSON.stringify(expected));
   assert(expected.workspace.layouts[0].tracks[0].width_weight>expected.workspace.layouts[0].tracks[1].width_weight);
   checks.push('v1 gradients survive v2 migration; track composition/order/widths and display options are durably saved','A flag is verified against committed plot data and saved outside browser storage');
  }else{
   let expected=JSON.parse(fs.readFileSync(expectedPath));
   assert.deepEqual((await apiCall('chart-workspace')).workspace,expected.workspace);
   assert.deepEqual((await apiCall('chart-annotations')).flags,expected.flags);
   assert.equal(await page.locator('#interval').inputValue(),String(expected.workspace.interval_seconds));
   assert.equal(await page.evaluate(()=>autoScale),expected.workspace.auto_scale);assert.equal(await page.evaluate(()=>offset),0);
   assert.deepEqual(await page.evaluate(()=>tracks),expected.workspace.layouts[0].tracks.map(t=>t.parameters));
   checks.push('Workspace and flags survive '+phase+' in a fresh browser context; scrolling starts in live mode');
   if(phase==='host-restart'){
    const original=await apiCall('calibration'),without=JSON.parse(JSON.stringify(original.map));without.parameters=without.parameters.filter(p=>p.id!==expected.anchor.id);
    await apiCall('calibration',{expected_revision:original.revision,map:without});
    await page.waitForFunction(id=>!map.parameters.some(p=>p.id===id),expected.anchor.id);
    assert.match(await page.locator('#tracks').textContent(),/Параметр недоступен/);assert.deepEqual((await apiCall('chart-workspace')).workspace,expected.workspace);
    const now=await apiCall('calibration');await apiCall('calibration',{expected_revision:now.revision,map:original.map});
    await page.waitForFunction(id=>map.parameters.some(p=>p.id===id),expected.anchor.id);
    assert.deepEqual(await page.evaluate(()=>tracks),expected.workspace.layouts[0].tracks.map(t=>t.parameters));
    checks.push('Temporarily missing parameters retain their position and widths without replacing the workspace');

    await page.locator('#appSettingsButton').click();await page.locator('#appearance-tile_left').fill('37');
    const before=await apiCall('presentation-settings');await page.evaluate(()=>{$('#interval').value='1800';$('#interval').dispatchEvent(new Event('change'));});await saved();
    assert.equal((await apiCall('presentation-settings')).revision,before.revision);assert.equal(await page.locator('#appearance-tile_left').inputValue(),'37');
    await page.locator('#saveAppSettings').click();await page.waitForFunction(()=>!settingsSaving&&!appearanceDirty());
    assert.equal((await apiCall('chart-workspace')).workspace.interval_seconds,1800);await page.locator('#cancelAppSettings').click();
    checks.push('Workspace autosave and U1 appearance draft/save use independent revisions in the same file');

    const second=await context.newPage();second.on('pageerror',e=>errors.push(e.message));await second.goto(ui.url);await second.waitForFunction(()=>presentationReady&&workspaceState.ready&&workspaceState.draft);
    await second.selectOption('#interval','900');await second.waitForFunction(()=>!workspaceState.dirty&&!workspaceState.busy);
    await page.selectOption('#interval','300');await page.waitForFunction(()=>workspaceState.error&&workspaceState.conflict);
    assert.equal((await apiCall('chart-workspace')).workspace.interval_seconds,900);assert.equal(await page.locator('#interval').inputValue(),'300');
    await page.locator('#workspaceStatus').click();await page.locator('#workspaceReload').click();await saved();assert.equal(await page.locator('#interval').inputValue(),'900');
    await second.selectOption('#interval','600');await second.waitForFunction(()=>!workspaceState.dirty&&!workspaceState.busy);
    await page.selectOption('#interval','1800');await page.waitForFunction(()=>workspaceState.error&&workspaceState.conflict);
    await page.locator('#workspaceStatus').click();await page.locator('#workspaceOverwrite').click();await saved();
    assert.equal((await apiCall('chart-workspace')).workspace.interval_seconds,1800);await second.close();
    checks.push('Two-window autosave conflicts retain the local draft and require an explicit reload or overwrite');

    await page.route('**/api/chart-workspace',r=>r.request().method()==='POST'?r.fulfill({json:{result:'error',code:'disk',message:'Synthetic workspace write failure'}}):r.continue());
    await page.selectOption('#interval','600');await page.waitForFunction(()=>workspaceState.error);assert.equal(await page.locator('#workspaceStatus').getAttribute('data-state'),'error');
    await page.unroute('**/api/chart-workspace');await page.locator('#workspaceStatus').click();await page.locator('#workspaceRetry').click();await saved();
    checks.push('Failed workspace writes remain visible and retry without losing the selected view');

    const beforeLost=await apiCall('chart-workspace');let workspacePosts=0;
    await page.route('**/api/chart-workspace',async r=>{if(r.request().method()!=='POST')return r.continue();workspacePosts++;await r.fetch();await r.abort();});
    await page.selectOption('#interval','300');await saved();await page.unroute('**/api/chart-workspace');
    assert.equal(workspacePosts,1);assert.equal((await apiCall('chart-workspace')).revision,beforeLost.revision+1);
    checks.push('A lost workspace POST response is reconciled by GET without a duplicate write');

    const preserved=await apiCall('chart-workspace');
    await page.evaluate(()=>mutateWorkspace(view=>view.tracks=[]));await saved();
    await page.reload();await page.waitForFunction(()=>presentationReady&&workspaceState.ready);await saved();
    await page.locator('.emptyWorkspace button').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>tracks.length),0);
    await page.evaluate(w=>{workspaceState.draft=w;workspaceEdited();applyWorkspace();layout();refresh();},preserved.workspace);await saved();
    await page.waitForFunction(()=>plots.length>0&&plots[0].u.data[0].length>0);
    checks.push('An explicitly empty layout survives reload without silently adding six default tracks');

    await page.evaluate(()=>removePersistentFlag(flags[0]));await page.waitForFunction(()=>!annotationState.busy&&flags.length===0);
    const newFlag=await point(expected.anchor.id);
    await page.route('**/api/chart-annotations',r=>r.request().method()==='POST'?r.fulfill({json:{result:'error',code:'disk',message:'Synthetic annotation write failure'}}):r.continue());
    assert.equal(await page.evaluate(c=>addFlag(c),newFlag),false);assert.equal(await page.evaluate(()=>flags.length),0);
    assert.equal(await page.locator('#annotationsStatus').getAttribute('data-state'),'error');await page.unroute('**/api/chart-annotations');
    await flag(await point(expected.anchor.id));
    const ann=await apiCall('chart-annotations');let rejected=false;
    try{await apiCall('chart-annotations',{expected_revision:ann.revision,profile_id:ann.profile_id,import_legacy:false,flags:[{...ann.flags[0],value:ann.flags[0].value+1000}]});}catch{rejected=true;}
    assert(rejected,'Invalid anchor must be rejected');assert.deepEqual(await apiCall('chart-annotations'),ann);
    expected.workspace=(await apiCall('chart-workspace')).workspace;expected.flags=ann.flags;
    fs.writeFileSync(expectedPath,JSON.stringify(expected));
    checks.push('Failed flag writes stay visible without optimistic saved flags; deletion/addition is durable and forged anchors are rejected');
   }else{
    assert(await page.locator('#legacyFlags').isVisible());assert.match(await page.locator('#legacyFlags').getAttribute('title'),/JSON|Unexpected|property|старые|Expected/i);
    assert.equal(await page.evaluate(()=>localStorage.getItem('kern-flags')),'{broken');
    const legacy=expected.legacyCandidate;
    await page.evaluate(value=>{localStorage.setItem('kern-flags',JSON.stringify([value]));annotationState.legacy=[];annotationState.legacyError='';readLegacyFlags();renderChartPersistence();},legacy);
    await page.locator('#legacyFlags').click();await page.locator('#importLegacyFlags').click();await page.waitForFunction(()=>annotationState.saved.legacy_imported&&!annotationState.busy);
    assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('kern-flags'))).length,1);
    assert((await apiCall('chart-annotations')).flags.some(f=>f.id===legacy.id&&f.raw===legacy.raw));
    checks.push('Malformed localStorage cannot prevent startup; explicit legacy import verifies anchors and preserves the original browser data');
    const forbidden=await page.evaluate(async()=>{const r=await fetch('/api/chart-workspace');return r.status;});assert.equal(forbidden,403);
    await page.screenshot({path:path.join(qa,'restored-workspace.png')});
    checks.push('New persistence endpoints require the presentation key');
   }
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,phase,checks,page_errors:errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
