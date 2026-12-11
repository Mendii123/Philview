import {test,expect} from '@playwright/test';
import {PhilipDemoSession} from './helpers/philip-session';
import {waitForAppReady} from './helpers/session';

test.use({trace:'off'});
test('map controls stay beneath the open Philip panel',async({page})=>{
 test.setTimeout(60_000);
 const demo=await PhilipDemoSession.create();
 // Localhost cannot use the production Maps key. Keep its request pending while testing
 // the real controls/stacking DOM; live production checks use the actual SDK and tiles.
 let finishMaps=()=>{};
 const mapsPending=new Promise<void>(resolve=>{finishMaps=resolve;});
 try {
  await demo.open(page);await page.setViewportSize({width:590,height:700});
  const local=['localhost','127.0.0.1'].includes(new URL(page.url()).hostname);
  let mapsDeferred=false;
  if(local)await page.route('https://maps.googleapis.com/**',async route=>{
   mapsDeferred=true;await mapsPending;
   if(!page.isClosed())await route.abort().catch(()=>{});
  });
  await page.goto('/properties');await waitForAppReady(page);
  await expect(page.getByRole('button',{name:'Open Philip, the AI chat assistant'})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Map View',exact:true}).click();
  const zoom=page.getByRole('button',{name:'Zoom in',exact:true}).first();await expect(zoom).toBeVisible({timeout:20000});
  if(local)await expect.poll(()=>mapsDeferred).toBe(true);
  await page.locator('[data-property-map]').scrollIntoViewIfNeeded();
  await page.getByRole('button',{name:'Open Philip, the AI chat assistant'}).click();
  const composer=page.getByRole('textbox',{name:'Message Philip'});await expect(composer).toBeVisible();
  const panel=page.locator('[data-slot="card"]').filter({has:composer});
  // The scroll safe edge may position the map above the panel. Make the control and panel
  // overlap deliberately, so this remains a real stacking hit test at any scroll position.
  const before=(await zoom.boundingBox())!,chat=(await panel.boundingBox())!;
  await page.evaluate(delta=>scrollBy(0,delta),before.y+before.height/2-(chat.y+80));
  const z=(await zoom.boundingBox())!,c=(await panel.boundingBox())!;
  const point={x:z.x+z.width/2,y:z.y+z.height/2};
  expect(point.x).toBeGreaterThan(c.x);expect(point.x).toBeLessThan(c.x+c.width);
  expect(point.y).toBeGreaterThan(c.y);expect(point.y).toBeLessThan(c.y+c.height);
  const hit=await panel.evaluate((el,p)=>{
   const top=document.elementFromPoint(p.x,p.y);
   return {insidePanel:!!top&&el.contains(top),covering:top?.tagName,role:top?.getAttribute('role')};
  },point);
  expect(hit).toMatchObject({insidePanel:true});
  await page.getByRole('button',{name:'Close chat',exact:true}).click();await expect(zoom).toBeVisible();
 } finally {finishMaps();await page.close();await demo.close();}
});

test('the status filters provide the map legend without a second card',async({page})=>{
 let finishMaps=()=>{};
 const mapsPending=new Promise<void>(resolve=>{finishMaps=resolve;});
 try{
  await page.goto('/properties');await waitForAppReady(page);
  if(['localhost','127.0.0.1'].includes(new URL(page.url()).hostname)){
   await page.route('https://maps.googleapis.com/**',async route=>{
    await mapsPending;if(!page.isClosed())await route.abort().catch(()=>{});
   });
  }
  await expect(page.getByRole('button',{name:'Open Philip, the AI chat assistant'})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Map View',exact:true}).click();
  await expect(page.getByRole('group',{name:'Map filters',exact:true})).toBeVisible({timeout:20000});
  await expect(page.getByRole('heading',{name:'Legend',exact:true})).toHaveCount(0);
 }finally{finishMaps();await page.close();}
});

for(const width of [390,1280])test(`public Philip floats above the app dock at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:800});await page.goto('/');await waitForAppReady(page);
 await page.evaluate(()=>scrollTo(0,900));
 const ask=page.getByRole('button',{name:'Open Philip, the AI chat assistant'}),dock=page.getByRole('complementary',{name:'Get the Philview Android app'});
 await expect(ask).toBeVisible();await expect(dock).toBeVisible();
 expect(await ask.evaluate(el=>{for(let p:Element|null=el;p;p=p.parentElement)if(getComputedStyle(p).position==='fixed')return true;return false;})).toBe(true);
 const a=(await ask.boundingBox())!,d=(await dock.boundingBox())!;
 expect(a.y+a.height).toBeLessThanOrEqual(d.y-8);expect(Math.abs(a.x+a.width-d.x-d.width)).toBeLessThanOrEqual(1);
 if(width>=768){await page.getByRole('button',{name:'Minimize the app download',exact:true}).click();const collapsed=(await dock.boundingBox())!,button=(await ask.boundingBox())!;expect(button.y+button.height).toBeLessThanOrEqual(collapsed.y-8);}
});

test('Google authentication rejection shows the live parcel plan and releases its callback',async({page})=>{
 test.setTimeout(60_000);
 let finishMaps=()=>{};
 const mapsPending=new Promise<void>(resolve=>{finishMaps=resolve;});
 try{
  await page.route('https://maps.googleapis.com/**',async route=>{
   await mapsPending;if(!page.isClosed())await route.abort().catch(()=>{});
  });
  await page.goto('/properties');await waitForAppReady(page);
  await expect(page.getByRole('button',{name:'Open Philip, the AI chat assistant'})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Map View',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as Window&{gm_authFailure?:()=>void}).gm_authFailure)).toBe('function');
  await page.evaluate(()=>{(window as Window&{gm_authFailure?:()=>void}).gm_authFailure!();});
  await expect(page.getByRole('status')).toContainText(/interactive map is unavailable/i);
  await expect(page.getByRole('img',{name:/subdivision plan of malolos heights/i})).toBeVisible();
  await expect(page.getByRole('button',{name:/square metres/}).first()).toBeAttached({timeout:20000});
  expect(await page.getByRole('button',{name:/square metres/}).count()).toBeGreaterThan(0);
  await page.getByRole('button',{name:'List View',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as Window&{gm_authFailure?:()=>void}).gm_authFailure)).toBe('undefined');
  await expect(page.getByRole('button',{name:'Open Philip, the AI chat assistant'})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Map View',exact:true}).click();
  // The same rejected SDK/key remains rejected until reload; remounting still exposes the plan.
  await expect(page.getByRole('status')).toContainText(/interactive map is unavailable/i);
 }finally{finishMaps();await page.close();}
});
