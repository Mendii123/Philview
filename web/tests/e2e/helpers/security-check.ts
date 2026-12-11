import type {Page} from '@playwright/test';

const installed = new WeakSet<Page>();
export const TEST_CHECK_LABEL = 'Verify human (isolated test widget)';
export const isLocalTestPage = (page: Page) => ['localhost', '127.0.0.1'].includes(new URL(page.url()).hostname);

/** Local browser tests isolate the third-party provider; production requests are never mocked. */
export async function installTestSecurityCheck(page: Page): Promise<void> {
  if (installed.has(page)) return;
  installed.add(page);
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', route => {
    if (!isLocalTestPage(page)) return route.continue();
    return route.fulfill({contentType:'application/javascript', body:`
      (() => {
        let serial = 0;
        const widgets = new Map();
        window.turnstile = {
          render(container, options) {
            const id = 'qa-' + (++serial);
            const label = document.createElement('label');
            const input = document.createElement('input'); input.type = 'checkbox';
            input.setAttribute('aria-label', ${JSON.stringify(TEST_CHECK_LABEL)});
            input.addEventListener('change', () => options.callback(input.checked ? 'qa-isolated-token' : ''));
            input.addEventListener('qa-expire', () => { input.checked = false; options['expired-callback']?.(); });
            label.append(input, document.createTextNode(' Isolated verification provider'));
            container.append(label); widgets.set(id, {container, options, input}); return id;
          },
          reset(id) { const widget = widgets.get(id); if (widget) { widget.input.checked = false; widget.options['expired-callback']?.(); } },
          remove(id) { const widget = widgets.get(id); if (widget) widget.container.replaceChildren(); widgets.delete(id); }
        };
      })();
    `});
  });
  await page.route('**/api/verify-captcha', route => {
    if (!isLocalTestPage(page)) return route.continue();
    const body = route.request().postDataJSON();
    return route.fulfill({json:{success:body.token === 'qa-isolated-token' && ['signin','signup'].includes(body.action)}});
  });
}
