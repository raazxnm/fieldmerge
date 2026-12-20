const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const base = new URL(process.env.BASE_URL || 'http://localhost:8000');
const app = new URL(process.env.DASHBOARD_PATH || '/?view=continuity', base);
const forbidden = [];
const sameOrigin = url => !/^https?:/i.test(url) || new URL(url).origin === base.origin;

async function countText(page, id, n) {
  const element = page.getByTestId(id);
  await element.waitFor();
  assert.match((await element.innerText()).trim(), new RegExp('\\b' + n + '\\b'));
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: !process.env.HEADED,
  });
  try {
    const context = await browser.newContext({
      viewport: {width:390,height:844}, deviceScaleFactor:1, isMobile:true, hasTouch:true,
    });
    const observe = async ctx => {
    ctx.on('request', req => {
      if (!sameOrigin(req.url())) forbidden.push(req.url());
    });
    await ctx.route('**/*', route => {
      const url = route.request().url();
      if (sameOrigin(url)) return route.continue();
      forbidden.push(url);
      return route.abort('blockedbyclient');
    });
    };
    await observe(context);

    const repairs = async () => {
      const res = await context.request.get(new URL('/api/tickets/',base).href);
      assert.equal(res.status(), 200, 'repair API available');
      return res.json();
    };
    const before = await repairs();
    const continuity = async () => {
      const res = await context.request.get(new URL('/api/continuity/',base).href);
      assert.equal(res.status(),200,'continuity API available');
      return res.json();
    };
    const fixture = await continuity();
    assert.equal(fixture.committedPlan,null);
    assert.equal(fixture.scenario.sessions.length,2);
    assert.equal(fixture.plans.greedy.accommodated,1);
    assert.equal(fixture.plans.optimized.accommodated,2);
    assert.equal(fixture.plans.optimized.totalDistanceMetres,240);
    assert.equal(new Set(fixture.plans.optimized.assignments.map(a => a.roomId)).size,2);
    for (const assignment of fixture.plans.optimized.assignments) {
      assert.equal(fixture.matrix.find(e => e.roomId === assignment.roomId &&
        e.sessionId === assignment.sessionId)?.eligible,true);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(base.href);
    await page.getByRole('button',{name:'Class continuity',exact:false}).click();
    const dashboard = page.getByTestId('continuity');
    await dashboard.waitFor();
    await countText(page,'greedy-count',1);
    await countText(page,'optimized-count',2);
    await dashboard.getByRole('heading',{name:'Why rooms qualify or fail'}).waitFor();
    const reasonText = await dashboard.innerText();
    for (const entry of fixture.matrix.filter(e => !e.eligible)) {
      for (const reason of entry.reasons) assert(reasonText.includes(reason),
        'reason missing from dashboard: '+reason);
    }
    assert.match(reasonText, /demo|simulat|fictional/i);
    const assertMobile = async () => {
      const width = await page.evaluate(() => ({horizontal:document.documentElement.scrollWidth, viewport:innerWidth}));
      assert.equal(width.viewport,390,'390px layout viewport');
      assert(width.horizontal <= 391, 'mobile horizontal overflow: '+ JSON.stringify(width));
    };
    await assertMobile();

    const confirm = dashboard.getByTestId('confirm-plan');
    const commitResponse = page.waitForResponse(response => response.request().method()==='POST' &&
      new URL(response.url()).pathname === '/api/continuity/confirm/');
    await confirm.click();
    const res = await commitResponse;
    assert.ok(res.ok(),'commit HTTP '+res.status());
    assert.deepEqual(res.request().postDataJSON(),
      {version:fixture.version,planId:fixture.plans.optimized.id});
    const receipt = await res.json();
    assert.equal(receipt.version,fixture.version+1);
    assert.equal(receipt.duplicate,false);
    assert.deepEqual(receipt.committedPlan,fixture.plans.optimized);
    const committed = dashboard.getByTestId('committed-plan');
    await committed.waitFor();
    const msg = (await committed.innerText()).trim();
    assert(msg, 'visible committed demo plan is nonempty');

    await page.reload();
    await committed.waitFor();
    assert.equal((await committed.innerText()).trim(), msg,
      'the committed plan is shown unchanged after page reload');
    const unrelatedContext = await browser.newContext();
    await observe(unrelatedContext);
    const visitor = await unrelatedContext.newPage();
    await visitor.goto(app.href);
    await visitor.getByTestId('committed-plan').waitFor();
    assert.equal((await visitor.getByTestId('committed-plan').innerText()).trim(),msg,
      'an unrelated browser context also reads the durable plan');
    await unrelatedContext.close();
    assert.deepEqual((await continuity()).committedPlan,fixture.plans.optimized);
    await assertMobile();
    assert.deepEqual(await repairs(), before, 'repair ticket state and timeline are unchanged');
    if (process.env.SCREENSHOT_DIR) {
      const dir = process.env.SCREENSHOT_DIR;
      mkdirSync(dir,{recursive:true});
      await dashboard.screenshot({path:join(dir,'continuity-mobile.png')});
      // Use a new non-mobile context for a true desktop viewport.
      const desktop = await browser.newContext({viewport:{width:1440,height:1100}});
      await observe(desktop);
      const view = await desktop.newPage();
      await view.goto(app.href);
      await view.getByTestId('committed-plan').waitFor();
      await view.getByTestId('continuity').screenshot({path:join(dir,'continuity-desktop.png')});
      await desktop.close();
    }
    assert.deepEqual(forbidden, [], 'no outbound browser requests');
    console.log('PASS continuity: nearest-first 1, constrained 2, reasons, persisted confirmation, repairs unchanged, 390px, no external requests');
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
