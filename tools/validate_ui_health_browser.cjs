// U0 faults are injected at the browser API boundary, never into a real profile.
const {chromium}=require('../target/browser-tools/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const [profile,qa]=process.argv.slice(2),ui=JSON.parse(fs.readFileSync(path.join(profile,'charts-endpoint.json')));
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));
  let fault='quota',failSnapshot=false,releaseStatus=null;
  const quota='Prototype database quota reached (4 GiB); intake stopped explicitly';
  await page.route('**/api/status',async route=>{
   if(fault==='unreachable')return route.fulfill({status:503,body:'Synthetic core unreachable'});
   if(fault==='held')await new Promise(resolve=>releaseStatus=resolve);
   const response=await route.fetch(),value=await response.json();
   // Keep unrelated transient commits deterministic in this UI status fixture.
   value.status.pending_write=false;
   if(fault==='quota')value.status.disk_error=quota;
   if(fault==='generic')value.status.disk_error='Synthetic write failure <img src=x onerror=alert(1)>';
   if(fault==='pending')value.status.pending_write=true;
   if(fault==='waiting'){value.status.active_sources=0;value.status.pending_write=false;}
   if(fault==='lag'){value.status.interpreter_connected=true;value.status.processor_position=0;}
   return route.fulfill({json:value});
  });
  await page.route('**/api/snapshot',route=>failSnapshot?route.fulfill({status:503,body:'Synthetic snapshot unavailable'}):route.continue());
  await page.route('**/api/plugins',route=>route.fulfill({json:{result:'plugins',plugins:[
   {id:'processor',name:'Интерпретатор',state:'running',version:'0.1.0'},
   {id:'im2480',name:'IM2480',state:'stopped',version:'0.1.0'},
   {id:'backup',name:'Резерв',state:'stopped',version:'0.1.0'}]}}));
  await page.goto(ui.url);
  await page.waitForFunction(()=>document.querySelector('#recording')?.dataset.state==='error',null,{timeout:7000});
  await page.waitForFunction(()=>plots.length===6&&plots[0].u.data[0].length>0);
  assert.equal(await page.locator('#connection').textContent(),'● Ядро на связи');
  await page.locator('#healthBanner').waitFor({state:'visible'});
  assert.match(await page.locator('#healthBanner').textContent(),/4 ГиБ/);
  await page.evaluate(()=>note('Настройки сохранены'));
  for(const screen of ['calibration','plugins','modules','charts']){
   await page.locator(`nav [data-tab="${screen}"]`).click();
   assert(await page.locator('#healthBanner').isVisible());
   assert.equal(await page.locator('#recording').getAttribute('data-state'),'error');
  }
  checks.push('Reachable core with quota fault shows a persistent recording error on every workspace; notices cannot clear it');

  await page.locator('#appSettingsButton').click();
  await page.locator('#appSettings [data-core-health]').waitFor({state:'visible'});
  await page.locator('[data-settings-section="charts"]').click();
  const prior=await page.locator('#appearance-tile_left').inputValue();
  await page.locator('#appearance-tile_left').fill(prior==='70'?'71':'70');
  await page.locator('#appearance-tile_left').dispatchEvent('input');
  await page.locator('#saveAppSettings').click();
  await page.waitForFunction(()=>document.querySelector('#appearanceError').textContent.includes('графиков сохранены'));
  assert(await page.locator('#appSettings [data-core-health]').isVisible());
  assert(await page.locator('#saveAppSettings').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
  await page.screenshot({path:path.join(qa,'quota-settings.png')});
  await page.locator('#cancelAppSettings').click();
  checks.push('Disk failure remains visible inside settings after a successful independent appearance save; 1280x720 footer fits');

  await page.route('**/api/calibration',route=>route.request().method()==='POST'
   ?route.fulfill({json:{result:'error',code:'disk_error',message:quota}}):route.continue());
  await page.locator('nav [data-tab="calibration"]').click();
  await page.locator('#mapRows tr[data-index="0"]').dblclick();
  await page.locator('#edit-name').fill('Unsaved synthetic draft');
  await page.locator('#acceptEdit').click();await page.locator('#saveMap').click();
  await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('quota'));
  assert.equal(await page.evaluate(()=>parameterDraft.parameters[0].name),'Unsaved synthetic draft');
  assert.equal(await page.evaluate(()=>dirty),true);
  assert(await page.locator('#healthBanner').isVisible());
  checks.push('Rejected calibration save preserves the draft and recording fault');

  fault='unreachable';
  await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Нет связи'));
  assert.equal(await page.locator('#recording').getAttribute('data-state'),'error');
  assert(await page.locator('#healthBanner').isVisible());
  fault='healthy';
  await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='confirmed');
  assert.equal(await page.locator('#healthBanner').isVisible(),false);
  checks.push('Loss of connection keeps the last disk fault; only a new successful clean status clears it');

  failSnapshot=true;
  await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('snapshot'));
  assert.equal(await page.locator('#connection').textContent(),'● Ядро на связи');
  assert.equal(await page.locator('#recording').getAttribute('data-state'),'confirmed');
  failSnapshot=false;
  fault='pending';await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='pending');
  fault='waiting';await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='waiting');
  fault='lag';await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('догоняет'));
  checks.push('Display request errors do not fake lost core connectivity; pending/waiting/processing lag remain distinct');

  fault='generic';await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='error');
  assert.equal(await page.locator('#healthBanner img').count(),0);
  assert.match(await page.locator('#healthBanner').textContent(),/Synthetic write failure/);
  fault='healthy';await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='confirmed');
  fault='held';await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='unknown',null,{timeout:9000});
  assert.match(await page.locator('#connection').textContent(),/устарел/);
  fault='healthy';if(releaseStatus)releaseStatus();
  await page.waitForFunction(()=>document.querySelector('#recording').dataset.state==='confirmed');
  checks.push('Error text is inert; a hung status expires using a separate monotonic deadline and recovers');
  await page.screenshot({path:path.join(qa,'healthy-parameters.png')});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,checks,page_errors:errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
