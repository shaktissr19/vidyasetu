const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.env.UI_TEST_URL || 'http://127.0.0.1:3108';
const browserPath = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const roles = [
  ['PARENT','/parent/dashboard'], ['TEACHER','/school/overview'],
  ['SCHOOL_ADMIN','/school/overview'], ['SUPER_ADMIN','/admin/analytics'], ['STUDENT','/student'],
];
async function createPage(browser, role, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((accountRole) => {
    const now = Date.now();
    const user = { id:'00000000-0000-0000-0000-000000000001', name:'Saraswati Vidya Mandir', role:accountRole, schoolId:'10000000-0000-0000-0000-000000000001' };
    localStorage.setItem('vidyasetu-auth', JSON.stringify({ state:{user,accessToken:'test',refreshToken:'test',isLoggedIn:true},version:0 }));
    localStorage.setItem('vs_access_token','test');
    localStorage.setItem('vidyasetu-lang',JSON.stringify({state:{lang:'en'},version:0}));
    ['vs_session_started_at','vs_session_last_activity_at','vs_session_last_presence_at'].forEach(key=>localStorage.setItem(key,String(now)));
  }, role);
  const page = await context.newPage();
  await page.route('**/api/v1/**', route => route.fulfill({ status:503, contentType:'application/json', body:JSON.stringify({success:false,error:{message:'Fixture unavailable'}}) }));
  return {context,page};
}
(async () => {
 const browser=await chromium.launch({headless:true,executablePath:browserPath,args:['--no-sandbox']});
 try {
  for (const [role,path] of roles) {
   const {context,page}=await createPage(browser,role,{width:1440,height:900});
   await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:90000});
   await page.locator('aside').first().waitFor({state:'visible',timeout:30000});
   const result=await page.evaluate(()=>({root:parseFloat(getComputedStyle(document.documentElement).fontSize), sidebar:document.querySelector('aside').getBoundingClientRect().width, links:Array.from(document.querySelectorAll('aside a')).map(x=>x.textContent.trim()), overflow:document.documentElement.scrollWidth>innerWidth}));
   assert.ok(Math.abs(result.root-13.6)<0.1,`${role} root font ${result.root}`);
   assert.ok(result.sidebar >= 200 && result.sidebar <= 260,`${role} sidebar width ${result.sidebar}`);
   assert.equal(result.overflow,false,`${role} horizontal overflow`);
   if(role==='PARENT') {
    assert.match(result.links[0],/Overview/);
    const index=result.links.findIndex(label=>label.includes('Teacher connections'));
    assert.ok(index>4,'Teacher connections should follow the daily-work links');
    const colors=await page.evaluate(()=>{const main=document.querySelector('.parent-main');const grid=document.createElement('div');main.append(grid);let result=[];for(let i=0;i<4;i++){let card=document.createElement('div');card.className='card stat-card';grid.append(card);result.push(getComputedStyle(card).backgroundColor);}let card=document.createElement('div');card.className='card';main.append(card);const generic=getComputedStyle(card).backgroundColor;grid.remove();card.remove();return {result,generic,page:getComputedStyle(main).backgroundColor};});
    assert.equal(new Set(colors.result).size,4,'Summary cards should use four distinct colors');
    assert.notEqual(colors.generic,colors.page,'Cards must remain distinct from page background');
   }
   if(role==='TEACHER') {
    const handle=page.getByRole('separator',{name:'Resize sidebar'});
    await handle.focus();await page.keyboard.press('ArrowRight');
    await page.waitForFunction(value=>document.querySelector('[aria-label=\"Resize sidebar\"]')?.getAttribute('aria-valuenow')===String(value),result.sidebar+16);
    assert.equal(await handle.getAttribute('aria-valuenow'),String(result.sidebar+16));
    await page.reload({waitUntil:'domcontentloaded'});await page.locator('aside').first().waitFor({state:'visible'});
    await page.waitForFunction(width=>Math.abs(document.querySelector('aside').getBoundingClientRect().width-width)<1,result.sidebar+16);
   }
   console.log(`${role} desktop layout passed`);await context.close();
  }
  for (const [role,path] of [['PARENT','/parent/dashboard'],['STUDENT','/student']]) {
    const {context,page}=await createPage(browser,role,{width:390,height:844});
    await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:90000});
    await page.waitForFunction(()=>!!document.querySelector('main')||!!document.querySelector('aside'),null,{timeout:30000});
    const result=await page.evaluate(()=>({root:parseFloat(getComputedStyle(document.documentElement).fontSize),overflow:document.documentElement.scrollWidth>innerWidth}));
    assert.ok(Math.abs(result.root-13.6)<0.1,`${role} mobile root font ${result.root}`);
    assert.equal(result.overflow,false,`${role} mobile horizontal overflow`);
    console.log(`${role} mobile layout passed`);await context.close();
  }
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
