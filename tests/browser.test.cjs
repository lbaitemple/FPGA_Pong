// Run with a locally installed Playwright and Chromium:
// PONG_URL=http://localhost:8000/ CHROMIUM_PATH=/usr/bin/chromium node tests/browser.test.cjs
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
   let stream,received=[],replies=true,openOptions;
   const serial=new EventTarget();
   const port={async open(opts){openOptions=opts;this.readable=new ReadableStream({start(c){stream=c;}});this.writable=new WritableStream({write(data){const s=new TextDecoder().decode(data);received.push(s);if(replies){stream.enqueue(new TextEncoder().encode('0'));stream.enqueue(new TextEncoder().encode('\n'));}}});},async close(){},};
   serial.requestPort=async()=>port;Object.defineProperty(navigator,'serial',{value:serial,configurable:true});
   window.mock={received,get openOptions(){return openOptions;},stopReplies(){replies=false;},invalid(){stream.enqueue(new TextEncoder().encode('8\n'));},cancel(){serial.requestPort=async()=>{throw new DOMException('Canceled','NotFoundError');};}};
 });
 await page.goto(process.env.PONG_URL||'http://localhost:8000/');
 await page.waitForSelector('#observations tr');
 const readObs=async()=>Number(await page.locator('#observations tr').last().locator('td').nth(1).innerText());
 assert.equal(await page.locator('#mode').inputValue(),'human');
 assert.equal(await page.locator('#observations tr').count(),5);
 await page.click('#pause');const y=await readObs();await page.keyboard.down('ArrowDown');await page.waitForTimeout(240);await page.keyboard.up('ArrowDown');assert.ok(await readObs()>y+20);
 await page.click('#pause');
 await page.selectOption('#mode','baseline');await page.click('#pause');await page.waitForTimeout(140);await page.click('#pause');
 await page.selectOption('#mode','arduino');await page.click('#pause');assert.match(await page.locator('#status').innerText(),/Connect/);
 await page.click('#connect');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('ready'));
 const opts=await page.evaluate(()=>mock.openOptions);assert.equal(opts.baudRate,115200);assert.equal(opts.dataBits,8);
 await page.click('#pause');await page.waitForTimeout(1100);
 const packets=await page.evaluate(()=>mock.received);
 assert.ok(packets.length>=42 && packets.length<=60,'Expected ~50 Hz, received '+packets.length);
 assert.ok(packets.every(s=>/^\d+,\d+,\d+,\d+,\d+\n$/.test(s)&&s.trim().split(',').every(v=>+v>=0&&+v<=255)));
 assert.ok(Number(await page.locator('#rx-count').innerText())>30);
 assert.equal(await page.locator('#action').innerText(),'UP');
 await page.evaluate(()=>mock.invalid());await page.waitForTimeout(140);assert.ok(Number(await page.locator('#bad-count').innerText())>=1);
 await page.selectOption('#mode','fpga');await page.click('#serve');await page.waitForTimeout(100);await page.click('#pause');await page.waitForTimeout(140);assert.equal(await page.locator('#action').innerText(),'UP');
 await page.evaluate(()=>mock.stopReplies());await page.waitForTimeout(450);assert.match(await page.locator('#status').innerText(),/No action reply/);assert.equal(await page.locator('#pause').innerText(),'Start game');assert.equal(await page.locator('#action').innerText(),'STAY');
 await page.click('#disconnect');await page.waitForFunction(()=>document.querySelector('#status').textContent==='Serial disconnected');
 await page.evaluate(()=>mock.cancel());await page.click('#connect');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('No port selected'));
 await page.selectOption('#mode','human');await page.click('#reset');await page.click('#clear-log');await page.waitForTimeout(140);
 assert.equal(await page.locator('#tx-count').innerText(),'0');
 await page.screenshot({path:'/tmp/pong-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/pong-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: keyboard, baseline, Arduino and FPGA mocked serial, ~50 Hz ('+packets.length+' packets/1.1s), framing, fragment parsing, invalid replies, timeout, disconnect, cancel, reset, mobile layout, no browser errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
