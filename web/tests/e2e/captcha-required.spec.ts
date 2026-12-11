import {test, expect, type Page} from '@playwright/test';
import {installTestSecurityCheck, TEST_CHECK_LABEL} from './helpers/security-check';

test.use({trace:'off'});
const attempts = new WeakMap<Page,{auth:number;verify:number}>();
test.beforeEach(async ({page}) => {
  attempts.set(page,{auth:0,verify:0});
  await installTestSecurityCheck(page);
  page.on('request', request => { if(new URL(request.url()).pathname === '/api/verify-captcha') attempts.get(page)!.verify++; });
  // These cases never contact Firebase authentication or create a real account.
  await page.route('**/identitytoolkit.googleapis.com/v1/accounts:*', route => {
    const url = route.request().url();
    if(!/accounts:(signInWithPassword|signUp)/.test(url)) return route.continue();
    attempts.get(page)!.auth++;
    return route.fulfill({status:400,json:{error:{code:400,message:'INVALID_LOGIN_CREDENTIALS'}}});
  });
});

async function form(page:Page, mode:'signin'|'signup') {
  await page.goto('/login');
  if(mode==='signup') await page.getByRole('button',{name:/create account/i}).first().click();
  await expect(page.getByRole('checkbox',{name:TEST_CHECK_LABEL})).toBeVisible();
  await page.locator('#email').fill('demo+client@philview.local');
  await page.locator('#password').fill('PhilviewDemoClient123!');
  if(mode==='signup') {
    await page.locator('#firstName').fill('Demo');await page.locator('#lastName').fill('Customer');
    await page.locator('#confirmPassword').fill('PhilviewDemoClient123!');
  }
}
const submit = (page:Page) => page.locator('form button[type="submit"]').click();

for(const mode of ['signin','signup'] as const) {
  test(`${mode}: unchecked verification cannot reach Firebase`,async({page})=>{
    await form(page,mode);await submit(page);
    await expect(page.getByText('Please complete the security check.',{exact:true})).toBeVisible();
    expect(attempts.get(page)).toEqual({auth:0,verify:0});
  });
  test(`${mode}: expired verification cannot reach Firebase`,async({page})=>{
    await form(page,mode);const check=page.getByRole('checkbox',{name:TEST_CHECK_LABEL});
    await check.check();await check.dispatchEvent('qa-expire');await submit(page);
    await expect(page.getByText('Please complete the security check.',{exact:true})).toBeVisible();
    expect(attempts.get(page)).toEqual({auth:0,verify:0});
  });
  test(`${mode}: a successful verification allows one auth attempt`,async({page})=>{
    await form(page,mode);await page.getByRole('checkbox',{name:TEST_CHECK_LABEL}).check();await submit(page);
    await expect.poll(()=>attempts.get(page)!.auth).toBe(1);
    expect(attempts.get(page)!.verify).toBe(1);
    await expect(page.getByRole('checkbox',{name:TEST_CHECK_LABEL})).not.toBeChecked();
  });
}

test('Google sign-in also requires the check',async({page})=>{
  await form(page,'signin');await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
  await expect(page.getByText('Please complete the security check.',{exact:true})).toBeVisible();
  expect(attempts.get(page)).toEqual({auth:0,verify:0});expect(page.context().pages()).toHaveLength(1);
});

for(const mode of ['signin','signup'] as const)test(`${mode}: failed widget blocks entry and can be retried`,async({page})=>{
  const providerUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js*';
  const failProvider = (route: import('@playwright/test').Route) => route.abort();
  await page.route(providerUrl, failProvider);
  await page.goto('/login');if(mode==='signup')await page.getByRole('button',{name:/create account/i}).first().click();
  await expect(page.getByRole('button',{name:'Retry security check',exact:true})).toBeVisible();
  await page.locator('#email').fill('demo+client@philview.local');await page.locator('#password').fill('PhilviewDemoClient123!');
  if(mode==='signup'){await page.locator('#firstName').fill('Demo');await page.locator('#lastName').fill('Customer');await page.locator('#confirmPassword').fill('PhilviewDemoClient123!');}
  await submit(page);await expect(page.getByText('The security check could not load. Retry the security check to continue.',{exact:true})).toBeVisible();
  expect(attempts.get(page)).toEqual({auth:0,verify:0});
  await page.unroute(providerUrl, failProvider);
  await page.getByRole('button',{name:'Retry security check',exact:true}).click();
  await expect(page.getByRole('checkbox',{name:TEST_CHECK_LABEL})).toBeVisible();
  await expect(page.locator('#email')).toHaveValue('demo+client@philview.local');
  await expect(page.locator('#password')).toHaveValue('PhilviewDemoClient123!');
  expect(attempts.get(page)).toEqual({auth:0,verify:0});
});

for(const failure of ['http','malformed'] as const)test(`${failure} verifier response blocks Firebase`,async({page})=>{
  await form(page,'signin');await page.getByRole('checkbox',{name:TEST_CHECK_LABEL}).check();
  await page.route('**/api/verify-captcha',route=>route.fulfill(failure==='http'?{status:503,json:{success:true}}:{contentType:'text/html',body:'Gateway failure'}));
  await submit(page);await expect(page.getByText('We could not verify you are human. Please try again.',{exact:true})).toBeVisible();
  expect(attempts.get(page)).toEqual({auth:0,verify:1});
});
