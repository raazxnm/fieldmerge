const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const base = process.env.BASE_URL || 'http://localhost:8000';
const order = process.argv[2];
assert(['fixed-first', 'broken-first'].includes(order),
  'Use fixed-first or broken-first against a freshly seeded database.');

async function until(read, passes, label) {
  const end = Date.now() + 20000;
  let last; let lastError;
  while (Date.now() < end) {
    try { last = await read(); if (passes(last)) return last; } catch (error) { lastError = error.message; }
    await new Promise(r => setTimeout(r, 180));
  }
  throw Error(label + ': ' + JSON.stringify(last) + (lastError ? ' (' + lastError + ')' : ''));
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: !process.env.HEADED,
  });
  try {
    const profiles = [];
    for (const [id, status] of [['tech-a','fixed'], ['tech-b','still_broken']]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
        isMobile: true, hasTouch: true,
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      profiles.push({id, status, context, page,
        note: status === 'fixed'
          ? 'Picture returned after reseating the cable.'
          : 'Picture cut out during the second test.'});
      await page.goto(new URL('/?device=' + id, base).href);
      await page.getByTestId('ticket-status').waitFor();
      await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
      assert.equal(await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth), true, 'mobile overflow');
    }
    const [a,b] = profiles;
    assert.equal(await a.page.getByTestId('ticket-status').innerText(),
      await b.page.getByTestId('ticket-status').innerText(), 'same original snapshot');
    const outgoing = [];
    for (const p of profiles) {
      p.page.on('request', req => {
        if (req.method() === 'POST' && /\/events\/$/.test(new URL(req.url()).pathname))
          outgoing.push({url:req.url(),json:req.postDataJSON()});
      });
      await p.context.setOffline(true);
      await p.page.waitForFunction(() => navigator.onLine === false);
      await p.page.getByTestId('report-status').selectOption(p.status);
      await p.page.getByTestId('report-note').fill(p.note);
      await p.page.getByRole('button', {name:'Save report', exact:true}).click();
      await until(() => p.page.getByTestId('queue-count').innerText(),
        t => /\b1\b/.test(t), 'queued offline');
      await p.page.reload();
      await p.page.getByTestId('ticket-status').waitFor();
      await until(() => p.page.getByTestId('queue-count').innerText(),
        t => /\b1\b/.test(t), 'queue survives offline reload');
    }

    const sequence = order === 'fixed-first' ? [a,b] : [b,a];
    for (const p of sequence) {
      await p.context.setOffline(false);
      await p.page.waitForFunction(() => navigator.onLine);
      const sync = p.page.getByRole('button', {name:'Reconnect & sync', exact:true});
      if (await sync.isVisible() && await sync.isEnabled()) await sync.click();
      await until(() => p.page.getByTestId('queue-count').innerText(),
        t => /\b0\b/.test(t), 'reconnection drains queue');
    }
    const page = sequence[1].page;
    await page.getByTestId('conflict').waitFor();
    for (const p of profiles) await page.getByText(p.note, {exact:true}).first().waitFor();
    const reportA = outgoing.find(r => r.json.note === a.note);
    const reportB = outgoing.find(r => r.json.note === b.note);
    assert(reportA && reportB, 'observed both real API POST bodies');
    assert.equal(reportA.json.baseVersion, reportB.json.baseVersion);
    assert.notEqual(reportA.json.actor, reportB.json.actor);
    assert.notEqual(reportA.json.id, reportB.json.id);

    const result = await page.evaluate(async ({url,json}) => {
      const csrf = decodeURIComponent(document.cookie.split('; ')
        .find(v => v.startsWith('csrftoken='))?.slice(10) || '');
      const req = await fetch(url, { method:'POST', headers:{
        'Content-Type':'application/json', 'X-CSRFToken':csrf,
      }, body:JSON.stringify(json) });
      return {status:req.status, body:await req.json()};
    }, reportA);
    assert.equal(result.status,200,'identical retry is acknowledged');
    assert.equal(result.body.duplicate,true);
    assert.equal(result.body.ticket.status,'needs_review');
    assert.equal(result.body.ticket.version,2);
    assert.deepEqual(result.body.ticket.events.map(e => e.note),
      sequence.map(p => p.note),'order and original notes retained');
    assert.deepEqual(new Set(result.body.ticket.conflictIds),
      new Set([reportA.json.id,reportB.json.id]));

    await page.getByRole('button', {name:'Refresh latest', exact:true}).click();
    for (const p of profiles) {
      await page.getByTestId('timeline').getByText(p.note,{exact:true}).first().waitFor();
      assert.equal(await page.getByTestId('timeline').getByText(p.note,{exact:true}).count(),1,
        'report appears exactly once in timeline');
    }
    if (process.env.SCREENSHOT_DIR) {
      const dir = process.env.SCREENSHOT_DIR;
      mkdirSync(dir, { recursive:true });
      await page.screenshot({path:join(dir,order+'-mobile.png'),fullPage:true});
      const desktop = await browser.newContext({viewport:{width:1366,height:970}});
      try {
        const view = await desktop.newPage();
        await view.goto(base);
        await view.getByTestId('conflict').waitFor();
        await view.screenshot({path:join(dir,order+'-desktop.png'),fullPage:true});
      } finally { await desktop.close(); }
    }
    const note = 'Smoke explicit resolution: inspected again';
    await page.getByTestId('resolution-status').selectOption('fixed');
    await page.getByTestId('resolution-note').fill(note);
    const resolveResponse = page.waitForResponse(r =>
      r.request().method() === 'POST' && r.url() === reportA.url);
    await page.getByRole('button',{name:'Save resolution',exact:true}).click();
    const resolved = await resolveResponse;
    assert.equal(resolved.status(),201);
    const ticket = (await resolved.json()).ticket;
    assert.equal(ticket.status,'fixed');
    assert.deepEqual(ticket.conflictIds,[]);
    assert.equal(ticket.version,3);
    assert.deepEqual(ticket.events.map(e => e.note),[...sequence.map(p=>p.note), note]);

    await page.getByTestId('conflict').waitFor({state:'hidden'});
    await page.getByTestId('timeline').getByText(note,{exact:true}).waitFor();
    for (const p of profiles)
      await page.getByTestId('timeline').getByText(p.note,{exact:true}).waitFor();
    assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth),true,'resolved mobile overflow');
    console.log('PASS', order, 'offline reload, real POST, conflict, replay, resolution, 390px');
  } finally { await browser.close(); }
}

main().catch(e => { console.error(e); process.exitCode=1; });
