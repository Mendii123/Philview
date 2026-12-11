import {test,expect} from '@playwright/test';
import {waitForAppReady} from './helpers/session';

test('public navigation keeps both original logos and every control reachable at narrow widths',async({page},info)=>{
 test.setTimeout(120_000);
 for(const dark of [false,true])for(const width of [320,360,390,1280]){
  await page.setViewportSize({width,height:900});
  await page.addInitScript(value=>localStorage.setItem('philview-dark-mode',String(value)),dark);
  await page.goto('/properties');await waitForAppReady(page);
  await expect(page.getByRole('button',{name:'Open Philip, the AI chat assistant'})).toBeVisible({timeout:15000});
  const nav=page.getByRole('navigation',{name:'Primary',exact:true});
  await expect.poll(()=>nav.locator('img:visible').evaluateAll(nodes=>nodes.length===2&&nodes.every(node=>(node as HTMLImageElement).complete&&(node as HTMLImageElement).naturalWidth>0))).toBe(true);
  const screenshot=info.outputPath(`navigation-${width}-${dark?'dark':'light'}.png`);
  await nav.screenshot({path:screenshot});await info.attach(`${width}-${dark?'dark':'light'}`,{path:screenshot,contentType:'image/png'});
  const bounds=await nav.evaluate(el=>({width:document.documentElement.clientWidth,controls:[...el.querySelectorAll('a,button,img')].flatMap(node=>{
   const r=node.getBoundingClientRect();return r.width&&r.height?[{label:node.getAttribute('aria-label')??node.getAttribute('alt')??node.textContent,x:r.x,right:r.right}]:[];
  })}));
  for(const control of bounds.controls){expect(control.x,`${control.label} left at ${width}px`).toBeGreaterThanOrEqual(-1);expect(control.right,`${control.label} right at ${width}px`).toBeLessThanOrEqual(bounds.width+1);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(nav.getByRole('img',{name:'PhilView',exact:true})).toHaveAttribute('src',dark?'/philview-logo-light.png':'/philview-logo.png');
  await expect(nav.getByRole('img',{name:'Philstar Marketing Development Inc.',exact:true})).toHaveAttribute('src','/philstar-logo.png');
  if(width<1280){
   await nav.getByRole('button',{name:'Open menu',exact:true}).click();
   const menu=page.getByRole('dialog',{name:'Menu',exact:true});await expect(menu).toBeVisible();
   await menu.getByRole('link',{name:'Features',exact:true}).click();await expect(menu).toHaveCount(0);
  }else await nav.getByRole('link',{name:'Features',exact:true}).click();
  await expect(page).toHaveURL(/\/features$/);
 }
});
