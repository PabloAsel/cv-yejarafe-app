// Pruebas de la app en un navegador de verdad, con la hoja de Google simulada (se ejecuta el Codigo.gs real).
// Uso: node tests/app.test.js      (necesita Playwright)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), SHOT = process.env.SHOT;
const URL_GS = 'https://script.google.com/macros/s/TEST/exec';

function fakeSheet() {
  const sheets = {}, props = {};
  const mk = () => ({ rows: [], hid: false,
    getLastRow() { return this.rows.length; }, clear() { this.rows = []; }, isSheetHidden() { return this.hid; }, hideSheet() { this.hid = true; }, setFrozenRows() {},
    getRange(r, c, n, w) { const S = this; const o = { getValues: () => S.rows.slice(r - 1, r - 1 + n), setNumberFormat: () => o, setFontWeight: () => o, setBackground: () => o,
      setValues: v => { v.forEach((x, i) => S.rows[r - 1 + i] = x); return o; }, clearContent: () => { S.rows.splice(r - 1, n); return o; } }; return o; } });
  const ss = { getSheetByName: n => sheets[n], insertSheet: n => sheets[n] = mk() };
  const ctx = vm.createContext({ SpreadsheetApp: { getActive: () => ss }, PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => props[k] = v }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: {} },
    Utilities: { formatDate: d => d.toISOString().slice(0, 10) }, console });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'Codigo.gs'), 'utf8'), ctx);
  return { sheets, get: q => ctx.doGet({ parameter: q }).t, post: b => ctx.doPost({ postData: { contents: b } }).t, db: () => vm.runInContext('readDb()', ctx) };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const tests = []; const test = (n, f) => tests.push([n, f]);

(async () => {
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const override = {}; let down = false;
  const srv = http.createServer((q, r) => { if (down) return q.socket.destroy(); let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'text/plain' }); r.end(override[p] || fs.readFileSync(f)); });
  await new Promise(r => srv.listen(0, r)); const BASE = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch(); const errs = [];
  async function phone(G, o = {}) {
    const c = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Atlantic/Canary', deviceScaleFactor: SHOT ? 2 : 1, serviceWorkers: o.sw ? 'allow' : 'block', ...o.ctx });
    const st = { delay: 0, fail: false };
    await c.route('https://script.google.com/**', async rt => { if (st.fail) return rt.abort(); const q = rt.request(); if (q.method() !== 'POST' && st.getDelay) { const b = G.get(Object.fromEntries(new URL(q.url()).searchParams)); await wait(st.getDelay); return rt.fulfill({ body: b, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' } }); }
      const b = q.method() === 'POST' ? G.post(q.postData()) : G.get(Object.fromEntries(new URL(q.url()).searchParams)); await wait(st.delay); await rt.fulfill({ body: b, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await c.route('https://api.leverade.com/**', rt => rt.abort());
    const p = await c.newPage(); p.st = st; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    if (o.db) await c.addInitScript(d => { if (!localStorage.getItem('voleibol-app-v1')) { localStorage.setItem('voleibol-app-v1', d); localStorage.setItem('voleibol-seeded', '1'); } }, JSON.stringify(o.db));
    await p.goto(BASE + (o.q || '')); await wait(300); return p;
  }
  const DB = () => ({ team: 'CV Yejarafe', players: [...Array(8)].map((_, i) => ({ id: 'p' + i, name: ['Ana Uno', 'Bea Dos', 'Cris Tres', 'Dani Cuatro', 'Eva Cinco', 'Fani Seis', 'Gala Siete', 'Hugo Ocho'][i], number: '', pos: 'Otro', phone: '' })),
    sessions: [{ id: 's1', date: '2026-01-05', type: 'entreno', title: '', att: {}, rsvp: {}, ev: [], plan: [] }], videos: [], exercises: [], notes: [{ id: 'n1', date: '2026-01-01', text: 'vieja', title: '' }], fees: [], money: [], tests: [], leagues: [], leaguesInit: 1, lvInit: 1, plays: [], systems: [], lineups: [], teams: [{ id: 't0', cat: 'Sénior', gen: 'Masculino', sub: '' }], updatedAt: 1000 });
  const idle = p => p.waitForFunction(() => !busy && !sync.dirty && !sync.err, null, { timeout: 15000 });
  async function two() { const G = fakeSheet(); const A = await phone(G, { db: DB() }); await A.evaluate(u => connect(u), URL_GS); await idle(A); const k = await A.evaluate(() => sync.k);
    const B = await phone(G, { q: `?sync=${encodeURIComponent(URL_GS)}&k=${k}`, db: { ...DB(), players: [], sessions: [], notes: [], teams: [] } }); await idle(B); assert.equal(await B.evaluate(() => db.players.length), 8); assert.deepEqual([G.db().teams.length, G.db().teams[0].gen], [1, 'Masculino'], 'un móvil vacío no pisa la hoja'); return { G, A, B }; }

  test('dos móviles: cada uno conserva lo suyo y los borrados se respetan', async () => {
    const { G, A, B } = await two();
    await A.evaluate(() => { db.players[0].number = '7'; db.players[0].pos = 'Central'; sess('s1').att.p0 = 'P'; db.notes = []; raw().alumni = [{ id: 'x1', name: 'Yeneví' }]; save(); }); await idle(A);
    await B.evaluate(() => { db.players[1].number = '9'; db.players[0].phone = '600'; sess('s1').att.p1 = 'A'; save(); }); await idle(B);
    const d = G.db(); assert.equal(d.players.find(p => p.id === 'p0').number, '7'); assert.equal(d.players.find(p => p.id === 'p0').phone, '600'); assert.equal(d.players.find(p => p.id === 'p1').number, '9');
    assert.deepEqual(d.sessions[0].att, { p0: 'P', p1: 'A' }); assert.equal(d.notes.length, 0, 'la nota borrada no vuelve'); assert.equal(d.alumni.length, 1);
    await B.evaluate(() => { raw().alumni.push({ id: 'x2', name: 'Erika' }); save(); }); await idle(B); await A.evaluate(() => { raw().alumni.push({ id: 'x3', name: 'Otra' }); save(); }); await idle(A);
    assert.equal(G.db().alumni.length, 3);
  });
  test('lo que se toca mientras se está guardando no se pierde', async () => {
    const { G, A } = await two(); A.st.delay = 1200;
    await A.evaluate(() => { sess('s1').att.p0 = 'P'; save(); }); await A.waitForFunction(() => busy); await wait(200);
    await A.evaluate(() => { sess('s1').att.p5 = 'T'; save(); }); await wait(300); A.st.delay = 0; await idle(A);
    assert.equal(G.db().sessions[0].att.p5, 'T'); await A.reload(); await wait(500); assert.equal(await A.evaluate(() => sess('s1').att.p5), 'T');
  });
  test('lo que se toca mientras se está leyendo no pisa lo de la hoja', async () => {
    const { G, A, B } = await two(); await B.evaluate(() => { db.players[2].number = '22'; save(); }); await idle(B);
    A.st.getDelay = 800; await A.evaluate(() => { pull(false); }); await wait(200); await A.evaluate(() => { db.players[3].number = '33'; save(); }); await wait(1200); await idle(A);
    const d = G.db(); assert.equal(d.players.find(p => p.id === 'p2').number, '22'); assert.equal(d.players.find(p => p.id === 'p3').number, '33');
  });
  test('la confirmación de un jugador llega y no pisa nada', async () => {
    const { G, A } = await two(); G.post(JSON.stringify({ a: 'rsvp', sid: 's1', pid: 'p4', v: 'si' }));
    await A.evaluate(() => { db.players[4].number = '4'; save(); }); await idle(A);
    const d = G.db(); assert.equal(d.sessions[0].rsvp.p4, 'si'); assert.equal(d.players.find(p => p.id === 'p4').number, '4'); assert.equal(await A.evaluate(() => sess('s1').rsvp.p4), 'si');
  });
  test('una sesión borrada no vuelve porque otro móvil la abriera', async () => {
    const { G, A, B } = await two(); await A.evaluate(() => { tab = 'cal'; openSession('s1'); go('home'); }); await B.evaluate(() => dropSessions(['s1'])); await idle(B);
    await A.evaluate(() => { db.players[0].number = '5'; save(); }); await idle(A); assert.equal(G.db().sessions.length, 0); assert.equal(G.db().players[0].number, '5');
  });
  test('sin cobertura se guarda en el móvil y sube al volver', async () => {
    const { G, A } = await two(); A.st.fail = true; await A.evaluate(() => { db.players[6].number = '66'; save(); }); await A.waitForFunction(() => sync.err);
    A.st.fail = false; await A.evaluate(() => dispatchEvent(new Event('online'))); await idle(A); assert.equal(G.db().players.find(p => p.id === 'p6').number, '66');
  });
  test('una ventana abierta no pierde lo escrito al llegar datos nuevos', async () => {
    const { G, A, B } = await two(); await B.evaluate(() => { db.players[1].number = '11'; save(); }); await idle(B);
    await A.evaluate(() => { editPlayer('p0'); pull(false); }); await wait(500); await A.fill('#ef [name=name]', 'Ana Nueva'); await A.click('#ef button[value=ok]'); await wait(900); await idle(A);
    const d = G.db(); assert.equal(d.players.find(p => p.id === 'p0').name, 'Ana Nueva'); assert.equal(d.players.find(p => p.id === 'p1').number, '11');
  });
  test('botón atrás', async () => {
    const p = await phone(fakeSheet(), { db: DB() }); await p.click('#tabs [data-t=roster]'); await p.click('text=Ana Uno'); assert(await p.evaluate(() => selPlayer === 'p0'));
    await p.goBack(); await wait(150); assert(await p.evaluate(() => tab === 'roster' && !selPlayer)); await p.click('text=Bea Dos'); await p.click('text=‹ Plantilla'); await wait(150); await p.goBack(); await wait(150); assert.equal(await p.evaluate(() => tab), 'home');
    await p.click('#tabs [data-t=roster]'); await p.click('text=Ana Uno'); await p.click('button:has-text("Editar")'); await p.fill('#ef [name=name]', 'NO'); await p.goBack(); await wait(150);
    assert(await p.evaluate(() => !$('#dlg').open && selPlayer === 'p0' && player('p0').name === 'Ana Uno'));
  });
  test('entrenos de toda la temporada', async () => {
    const p = await phone(fakeSheet(), { db: DB() }); await p.evaluate(() => go('cal')); await p.click('text=Nuevo entreno o partido'); await p.fill('[name=date]', '2027-01-04'); await p.fill('[name=time]', '20:30'); await p.click('text=Repetir todas las semanas');
    await p.click('[aria-label=martes]'); await p.click('[aria-label=jueves]'); await p.fill('[name=until]', '2027-01-31'); if (SHOT) await p.screenshot({ path: SHOT + '/repetir.png' }); await p.click('button:has-text("Crear 8 entrenos")');
    const S = await p.evaluate(() => db.sessions.filter(s => s.rep).map(s => s.date + s.time)); assert.deepEqual(S.slice(0, 2), ['2027-01-0520:30', '2027-01-0720:30']); assert.equal(S.length, 8);
    await p.evaluate(() => openSession(db.sessions.filter(s => s.rep)[4].id)); await p.click('text=Eliminar sesión'); await p.click('text=Este y los 3 siguientes'); await wait(200); assert.equal(await p.evaluate(() => db.sessions.filter(s => s.rep).length), 4);
  });
  test('dorsales y posiciones', async () => {
    const p = await phone(fakeSheet(), { db: DB() }); if (SHOT) await p.screenshot({ path: SHOT + '/pendiente.png' }); await p.click('text=Completar'); await p.fill('[aria-label="Dorsal de Ana Uno"]', '7'); await p.click('li[data-id=p0] [aria-label=Colocador]'); await p.fill('[aria-label="Dorsal de Bea Dos"]', '7');
    assert.match(await p.textContent('#reMsg'), /1 de 8 completos.*Ana y Bea tienen el 7/); if (SHOT) await p.screenshot({ path: SHOT + '/dorsales.png' });
    assert.deepEqual(await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('voleibol-app-v1')); const q = d.players.find(x => x.id === 'p0'); return [q.number, q.pos]; }), ['7', 'Colocador']);
  });
  test('modo partido', async () => {
    const d = DB(); d.players.forEach((p, i) => { p.number = String(i + 1); p.pos = ['Colocador', 'Receptor', 'Central', 'Opuesto', 'Receptor', 'Central', 'Líbero', 'Otro'][i]; }); d.sessions.push({ id: 'm1', date: new Date().toISOString().slice(0, 10), type: 'partido', title: 'vs CV Rival', att: {}, rsvp: {}, ev: [], plan: [] });
    const p = await phone(fakeSheet(), { db: d }); await p.click('text=Modo partido'); await p.click('.mm-score .us'); await p.click('.mm-score .them'); await p.click('.mm-p:has-text("Ana")'); await p.click('.mm-acts >> text=Ataque');
    assert.equal(await p.textContent('.mm-score .us b'), '2'); if (SHOT) await p.screenshot({ path: SHOT + '/partido-sin-rotacion.png' });
    await p.click('text=Rotación'); for (let i = 0; i < 6; i++) await p.selectOption(`#alf [name=p${i}]`, 'p' + i); await p.selectOption('#alf [name=lib]', 'p6'); await p.click('#alf button[value=ok]');
    for (const w of 'uuttuuuttuuttuutttt') await p.click(w === 'u' ? '.mm-score .us' : '.mm-score .them'); await p.waitForSelector('text=El rival lleva 4 seguidos'); await wait(2200); if (SHOT) await p.screenshot({ path: SHOT + '/partido.png' });
    const n = await p.textContent('.mm-score .them b'); await p.click('text=Deshacer'); assert.equal(+await p.textContent('.mm-score .them b'), +n - 1);
    const o = await p.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.querySelector('.mm').scrollHeight - innerHeight, m: document.querySelector('.mm-mid').scrollHeight - document.querySelector('.mm-mid').clientHeight })); assert(o.w <= 390 && o.h <= 0 && o.m <= 0, JSON.stringify(o));
    while (await p.evaluate(() => !setDone({ n: 1, ...(l => ({ us: l.filter(x => x === 'us').length, them: l.filter(x => x === 'them').length }))(setLog(sess('m1'), 1)) }))) await p.click('.mm-score .us');
    await p.click('text=Empezar set 2'); await p.click('#alf button[value=ok]'); assert.equal(await p.evaluate(() => sess('m1').set), 2); await p.goBack(); await wait(200); assert(await p.evaluate(() => !mm && !document.body.classList.contains('mmode')));
  });
  test('abre sin conexión y avisa de versiones nuevas', async () => {
    const p = await phone(fakeSheet(), { sw: true, db: DB() }); await p.waitForFunction(() => navigator.serviceWorker.controller); await wait(300); down = true; await p.reload(); await p.waitForSelector('text=Pendiente'); assert(await p.evaluate(() => document.fonts.load('italic 800 20px "Barlow Condensed"').then(f => f.length > 0))); down = false;
    await p.mouse.click(5, 5); override['/sw.js'] = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').replace(/voleibol-v\d+/, 'voleibol-v999'); override['/index.html'] = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace('</body>', '<i id=nueva></i></body>');
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await p.click('#newver button'); await p.waitForSelector('#nueva', { state: 'attached' }); delete override['/sw.js']; delete override['/index.html'];
  });
  test('todas las pantallas abren sin errores, en sencillo y en avanzado', async () => {
    const p = await phone(fakeSheet()); for (const v of ['1', '0']) { await p.evaluate(v => setSimple(v === '1'), v); for (const t of ['home', 'cal', 'roster', 'rot', 'board', 'ex', 'more', 'stats', 'leagues', 'videos', 'notes', 'money', 'settings', 'guide', 'alumni']) { await p.evaluate(t => go(t), t); assert((await p.textContent('#app')).length > 20, t); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'se sale de ancho: ' + t); } }
    await p.evaluate(() => { go('cal'); openSession(db.sessions.find(s => s.ev.length).id); }); await p.click('text=Cómo fue cada set'); await wait(500); if (SHOT) await (await p.$('details:has(.flowrow)')).screenshot({ path: SHOT + '/sets.png' });
  });
  const only = process.argv[2]; let bad = 0;
  for (const [n, f] of tests) { if (only && !n.includes(only)) continue; errs.length = 0; try { await f(); assert.deepEqual(errs, []); console.log('✓', n); } catch (e) { bad++; console.log('✗', n, '\n  ', String(e.message).slice(0, 700)); } down = false; for (const c of browser.contexts()) await c.close(); }
  await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
