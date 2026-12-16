import crypto from 'node:crypto';
import { makeD1 } from './d1mock.mjs';
const W = (await import('../src/index.js')).default;
const T = (await import('../src/index.js')).__test;
const TOKEN = '123:ABC';
const env = { DB: makeD1(new URL('../schema.sql', import.meta.url)), BOT_TOKEN: TOKEN, SYNC_KEY: 'k3y', APP_URL: 'https://vovayounglife.github.io/MyYL-mini-app/' };
const sent = [];
globalThis.fetch = async (url, opt) => {
  const m = String(url).split('/').pop();
  let b;
  if (opt.body instanceof FormData) { b = {}; for (const [k, v] of opt.body.entries()) b[k] = typeof v === 'string' ? v : { name: v.name, text: await v.text() }; }
  else b = JSON.parse(opt.body || '{}');
  sent.push({ m, ...b });
  const result = m === 'getMe' ? { username: 'yl_bot' } : true;
  return new Response(JSON.stringify({ ok: true, result }));
};
const waits = [];
const ectx = { waitUntil: (p) => waits.push(p) };
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('❌', msg); } else console.log('✅', msg); };
function initData(user) {
  const p = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'q', user: JSON.stringify(user) };
  const dcs = Object.keys(p).sort().map((k) => k + '=' + p[k]).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return Object.entries({ ...p, hash }).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}
async function req(path, body, headers) {
  const r = await W.fetch(new Request('https://yl.example.workers.dev' + path, { method: 'POST', body: JSON.stringify(body), headers: headers || {} }), env, ectx);
  await Promise.all(waits.splice(0));
  return r;
}
async function api(user, action, data) { const r = await req('/', { initData: initData(user), action, data }); return r.json(); }
const admin = (p, b) => req('/admin/' + p, b || {}, { 'x-sync-key': 'k3y' }).then((r) => r.json());

const VOVA = { id: 1, first_name: 'Вова', username: 'vova' };
const RD = { id: 2, first_name: 'Рег', last_name: 'Дир' };
const AD = { id: 3, first_name: 'Ерія', last_name: 'Дир' };
const CAP = { id: 4, first_name: 'Кап' };
const LEAD = { id: 5, first_name: 'Лід' };
const SUG = { id: 6, first_name: 'Цукор' };

// seed regions like menuSetup
await admin('import', { regions: ['West', 'Kyiv', 'Central', 'North', 'South', 'East', 'Office'].map((n, i) => ({ id: 'r' + i, name: n })), areas: [{ id: 'a1', region_id: 'r0', name: 'Тернопіль' }, { id: 'a2', region_id: 'r0', name: 'Львів' }] });
const setup = await admin('setup');
ok(setup.ok && setup.bot === 'yl_bot', 'setup бота');
const sw = sent.find((s) => s.m === 'setWebhook');
ok(sw && sw.url.endsWith('/tg') && sw.secret_token, 'вебхук з секретом');
const bad = await req('/admin/sync', {}, { 'x-sync-key': 'wrong' });
ok(bad.status === 403, 'адмін без ключа — 403');

// claim
const link = await admin('admin-link');
const code = link.link.split('admin_')[1];
let r = await req('/tg', { message: { chat: { id: 1, type: 'private' }, from: VOVA, text: '/start admin_' + code } }, { 'X-Telegram-Bot-Api-Secret-Token': sw.secret_token });
ok(r.status === 200, 'вебхук прийнято');
r = await req('/tg', { message: { chat: { id: 1, type: 'private' }, from: VOVA, text: 'hi' } }, { 'X-Telegram-Bot-Api-Secret-Token': 'nope' });
ok(r.status === 403, 'вебхук без секрету — 403');
let me = await api(VOVA, 'me');
ok(me.ok && me.data.status === 'active' && me.data.caps.isSuper && !me.data.roles.some((x) => x.key === 'SUPER') && !me.data.roleDefs.some((x) => x.key === 'SUPER') && !JSON.stringify(me.data).includes('Раб'), 'Вова — повний доступ, роль ніде не показується');
ok(me.data.structure.regions.length === 7, '7 регіонів');
const bogus = await W.fetch(new Request('https://x/', { method: 'POST', body: JSON.stringify({ initData: 'user=%7B%22id%22%3A1%7D&hash=00', action: 'me' }) }), env, ectx).then((x) => x.json());
ok(!bogus.ok && bogus.error === 'auth', 'підроблений initData відхилено');

// team creation by super, Vova adds himself a role
let t = await api(VOVA, 'teamSave', { areaId: 'a1', name: 'Тернопіль-Центр' });
ok(t.ok, 'власник створює команду');
const teamId = t.data.id;
r = await api(VOVA, 'requestRoles', { roles: ['CAPTAIN'], teamId, areaId: 'a1' });
ok(r.ok && r.data.status === 'active', 'власник додає собі роль без підтвердження');

// RD registers
sent.length = 0;
r = await api(RD, 'register', { name: 'Рег Дир', roles: ['REGIONAL_DIRECTOR'], regionId: 'r0', email: 'rd@gmail.com' });
ok(r.ok && r.data.status === 'pending', 'РД — заявка');
ok(sent.some((s) => s.chat_id === '1' && /Нова заявка/.test(s.text)), 'Вова отримав сповіщення про РД');
let reqs = await api(VOVA, 'requests');
await api(VOVA, 'decide', { roleIds: reqs.data[0].roles.map((x) => x.id), approve: true });
me = await api(RD, 'me');
ok(me.data.status === 'active', 'РД активний');

// AD registers -> RD + super notified
sent.length = 0;
await api(AD, 'register', { name: 'Ерія Дир', roles: ['AREA_DIRECTOR'], areaId: 'a1', email: 'ad@gmail.com' });
ok(sent.some((s) => s.chat_id === '2') && sent.some((s) => s.chat_id === '1'), 'Еріа Директор: сповіщення РД і Вові');
reqs = await api(RD, 'requests');
await api(RD, 'decide', { roleIds: reqs.data[0].roles.map((x) => x.id), approve: true });

// captain proposes new team
sent.length = 0;
r = await api(CAP, 'register', { name: 'Кап Тан', roles: ['CAPTAIN'], areaId: 'a1', newTeamName: 'Нова команда', email: 'cap@gmail.com' });
ok(r.ok, 'Капітан пропонує нову команду');
ok(sent.some((s) => s.chat_id === '3') && !sent.some((s) => s.chat_id === '1'), 'Капітан: сповіщення Еріа Директору, не Вові');
me = await api(VOVA, 'me');
ok(!me.data.structure.teams.some((x) => x.name === 'Нова команда'), 'нова команда ще неактивна');
reqs = await api(AD, 'requests');
await api(AD, 'decide', { roleIds: reqs.data[0].roles.map((x) => x.id), approve: true });
me = await api(CAP, 'me');
const capTeam = me.data.myTeams[0];
ok(me.data.status === 'active' && capTeam.name === 'Нова команда', 'команда активувалась після підтвердження');

// leader & sugar
await api(LEAD, 'register', { name: 'Лід Ер', roles: ['LEADER'], teamId: capTeam.id, areaId: 'a1' });
await api(SUG, 'register', { name: 'Цукор', roles: ['SUGAR'], teamId: capTeam.id, areaId: 'a1' });
reqs = await api(CAP, 'requests');
ok(reqs.data.length === 2, 'Капітан бачить 2 заявки');
for (const p of reqs.data) await api(CAP, 'decide', { roleIds: p.roles.map((x) => x.id), approve: true });

// reports
me = await api(CAP, 'me');
ok(me.data.week.items.some((x) => x.type === 'club' && x.status === 'missing'), 'клуб ще не здано');
r = await api(CAP, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'event', date: T.kyivDay(new Date()), teens: 12, newT: 3, leaders: 4 });
ok(r.ok && r.data.week.items.find((x) => x.type === 'club').status === 'ok', 'клуб здано');
r = await api(LEAD, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'event', teens: 1 });
ok(!r.ok && r.error === 'forbidden', 'лідер не може здати клуб');
r = await api(LEAD, 'saveReport', { type: 'mg', teamId: capTeam.id, mode: 'week', teens: 5, topic: 'Віра' });
ok(r.ok, 'лідер здає МГ');
r = await api(LEAD, 'saveReport', { type: 'kr', teamId: capTeam.id, mode: 'none' });
ok(r.ok && r.data.week.items.find((x) => x.type === 'kr').status === 'none', 'лідер: КР «не було»');

// known
r = await api(LEAD, 'knownSave', { teamId: capTeam.id, item: { name: 'Оля Підліток', phone: '0991112233' } });
ok(r.ok, 'знані: додано');
r = await api(SUG, 'knownList', { teamId: capTeam.id });
ok(!r.ok, 'сахарок не бачить знаних');
r = await api(AD, 'knownList', { teamId: capTeam.id });
ok(r.ok && r.data.length === 1, 'Еріа Директор бачить знаних');

// finance
r = await api(CAP, 'financeSave', { teamId: capTeam.id, month: T.kyivDay(new Date()).slice(0, 7), prev: 100, office: 500, church: 0, team: 50, spent: 300 });
ok(r.ok && r.data.balance === 350, 'фінанси: баланс 350');
r = await api(LEAD, 'financeGet', { teamId: capTeam.id });
ok(!r.ok, 'лідер не бачить фінанси');
r = await api(RD, 'financeGet', { teamId: capTeam.id });
ok(r.ok && r.data.current.balance === 350, 'РД бачить фінанси');

// events
const day = T.kyivDay(new Date(Date.now() + 86400000 * 3));
r = await api(LEAD, 'eventSave', { level: 'team', unitId: capTeam.id, title: 'Табір', date: day, time: '10:00' });
ok(r.ok, 'лідер додає подію команди');
r = await api(LEAD, 'eventSave', { level: 'region', unitId: 'r0', title: 'X', date: day });
ok(!r.ok, 'лідер не додає подію регіону');
r = await api(VOVA, 'eventSave', { level: 'region', unitId: 'r3', title: 'Північ', date: day });
ok(r.ok, 'власник додає подію в будь-який регіон');
me = await api(SUG, 'me');
const ev = me.data.events.find((e) => e.title === 'Табір');
ok(ev && ev.going === 1, 'сахарок бачить подію, 1 йде');
await api(SUG, 'rsvp', { id: ev.id, going: true });
me = await api(SUG, 'me');
ok(me.data.events.find((e) => e.title === 'Табір').isGoing, 'сахарок: «Йду»');
{
  const evT = me.data.events.find((e) => e.title === 'Табір');
  r = await api(CAP, 'rsvp', { id: evT.id, ans: 'maybe' });
  ok(r.ok && r.data.ans === 'maybe', 'капітан: «Можливо»');
  r = await api(AD, 'rsvp', { id: evT.id, ans: 'no' });
  me = await api(LEAD, 'me');
  let e2 = me.data.events.find((e) => e.title === 'Табір');
  ok(e2.going === 2 && e2.maybe === 1 && e2.notGoing === 1 && e2.people.length === 4, 'йдуть 2, можливо 1, не йде 1');
  sent.length = 0;
  const day2 = T.kyivDay(new Date(Date.now() + 86400000 * 5));
  r = await api(LEAD, 'eventSave', { id: evT.id, level: 'team', unitId: capTeam.id, title: 'Табір', date: day2, time: '11:00' });
  const ids = sent.filter((x) => /Зміни в події/.test(x.text || '')).map((x) => String(x.chat_id));
  ok(r.ok && ids.length === 2 && ids.indexOf(String(SUG.id)) >= 0 && ids.indexOf(String(CAP.id)) >= 0, 'зміну дати/часу отримали «йду» і «можливо», не автор і не «не йду»');
  me = await api(SUG, 'me');
  e2 = me.data.events.find((e) => e.title === 'Табір');
  ok(e2.chg && /час: 10:00 → 11:00/.test(e2.chg.txt) && e2.isGoing, 'сахарок бачить у події, що змінилось');
  await api(SUG, 'rsvp', { id: evT.id, ans: 'yes' });
  me = await api(SUG, 'me');
  ok(!me.data.events.find((e) => e.title === 'Табір').chg, 'після повторної відповіді позначка зникає');
  sent.length = 0;
  await api(LEAD, 'eventSave', { id: evT.id, level: 'team', unitId: capTeam.id, title: 'Табір — уточнено', date: day2, time: '11:00' });
  ok(!sent.some((x) => /Зміни в події/.test(x.text || '')), 'зміна лише назви — без сповіщення');
  await api(LEAD, 'eventSave', { id: evT.id, level: 'team', unitId: capTeam.id, title: 'Табір', date: day, time: '10:00' });
  await api(CAP, 'rsvp', { id: evT.id, ans: '' });
  await api(AD, 'rsvp', { id: evT.id, ans: '' });
}

// stats
r = await api(VOVA, 'stats', { scope: 'nat', cat: 'club', period: 'month' });
ok(r.ok && r.data.kpis[1].v === '12', 'статистика: 12 підлітків по Україні');
r = await api(RD, 'stats', { scope: 'r:r0', cat: 'finance', period: 'month' });
ok(r.ok && /550/.test(r.data.kpis[0].v) && /250/.test(r.data.kpis[2].v), 'статистика фінансів регіону');
r = await api(AD, 'stats', { scope: 'a:a1', cat: 'known', period: 'month' });
ok(r.ok && r.data.kpis[0].v === '1', 'статистика знаних ерії');
r = await api(AD, 'stats', { scope: 'r:r0', cat: 'finance', period: 'month' });
ok(r.ok && /550/.test(r.data.kpis[0].v) && r.data.scope.key === 'r:r0', 'директор ерії: статистика всього регіону (і фінанси)');
r = await api(AD, 'stats', { scope: 'r:r1', cat: 'club' });
ok(!r.ok || r.data.scope.key !== 'r:r1', 'директор ерії: чужий регіон — ні');
me = await api(AD, 'me');
ok(me.data.statScopes && me.data.statScopes.some((x) => x.key === 'r:r0') && !me.data.scopes.some((x) => x.key === 'r:r0'), 'директор ерії: регіон лише у статистиці');
r = await api(SUG, 'stats', {});
ok(r.ok && r.data.cats.length === 1 && r.data.cats[0].key === 'club', 'сахарок — лише клуби');

// structure
r = await api(AD, 'areaSave', { regionId: 'r0', name: 'Нова ерія' });
ok(!r.ok, 'Еріа Директор не додає ерії');
r = await api(RD, 'areaSave', { regionId: 'r0', name: 'Луцьк' });
ok(r.ok, 'РД додає ерію');
r = await api(AD, 'teamSave', { id: capTeam.id, state: 'closed' });
ok(r.ok, 'Еріа Директор закриває команду');
await api(AD, 'teamSave', { id: capTeam.id, state: 'active' });
r = await api(AD, 'structureTree');
ok(r.ok && r.data[0].areas.length === 1, 'дерево структури для ЕД');

// nudge
sent.length = 0;
r = await api(AD, 'nudge', { scope: 'a:a1', type: 'club' });
ok(r.ok && r.data.sent === 1, 'нагадування: Вові (капітан Тернопіль-Центр)');

// sync
r = await admin('sync', { cursor: {} });
ok(r.ok && r.reports.length === 3 && r.grants.length >= 3 && r.known[capTeam.id].length === 1 && r.finance.length === 1, 'sync віддає звіти, доступи, знаних, фінанси');
const r2 = await admin('sync', { cursor: r.cursor });
ok(r2.reports.length === 0 && Object.keys(r2.known).length === 0, 'sync з курсором — нічого нового');

// cron
sent.length = 0;
await T.resetBase();
const wk = { scheduledTime: Date.now() };
await W.scheduled(wk, env, ectx); await Promise.all(waits.splice(0));
console.log('   cron надіслав:', sent.length);


// Моя команда в MyYL
let tr = await api(VOVA, 'myylTree');
ok(tr.ok && tr.data.roots[0] === 'nat' && tr.data.units.nat.children.length === 7, 'MyYL: власник бачить Україну і 7 регіонів');
ok(tr.data.units['r:r0'].peopleCount >= 5 && tr.data.units['r:r0'].people.some((p) => p.tgId === '2'), 'MyYL: у West видно РД і людей гілки');
tr = await api(AD, 'myylTree');
ok(tr.ok && tr.data.roots.length === 1 && tr.data.roots[0] === 'a:a1' && tr.data.units['a:a1'].children.length === 2 && !tr.data.units['r:r0'], 'MyYL: Еріа Директор бачить лише свою ерію і її команди');
const capKey = 't:' + capTeam.id;
ok(tr.data.units[capKey].people.length === 3 && tr.data.units[capKey].people[0].roles[0] === 'Капітан', 'MyYL: склад команди в гілці, капітан першим');
tr = await api(SUG, 'myylTree');
ok(tr.ok && tr.data.roots[0] === capKey && Object.keys(tr.data.units).length === 1, 'MyYL: сахарок бачить лише свою команду');

// Написати (власник … Капітан, у своїх межах)
r = await api(LEAD, 'broadcastInfo', {});
ok(!r.ok, 'розсилка: лідер не може');
r = await api(VOVA, 'broadcastInfo', { units: ['nat'] });
ok(r.ok && r.data.count === 5, 'розсилка: Україна — усі з роллю, крім себе (' + (r.data && r.data.count) + ')');
r = await api(VOVA, 'broadcastInfo', { units: ['nat'], pending: true });
ok(r.ok && r.data.count === 5, 'розсилка: + ті, хто чекає');
r = await api(VOVA, 'broadcastInfo', { units: ['nat'], roles: ['CAPTAIN', 'AREA_DIRECTOR', 'REGIONAL_DIRECTOR'] });
ok(r.ok && r.data.count === 3, 'розсилка: лише керівні ролі (' + (r.data && r.data.count) + ')');
r = await api(CAP, 'broadcastInfo', { units: ['r:r0'] });
ok(!r.ok, 'розсилка: капітан не може писати регіону');
r = await api(CAP, 'broadcastInfo', {});
ok(r.ok && r.data.count === 2, 'розсилка: капітан — своя команда (без себе)');
r = await api(AD, 'broadcastInfo', { units: ['a:a1'], roles: ['LEADER'] });
ok(r.ok && r.data.count === 1, 'розсилка: ЕД — лідерам своєї ерії');
r = await api(AD, 'broadcastInfo', { units: ['a:a1'], roles: ['AREA_DIRECTOR', 'AREA_ADMIN'] });
ok(r.ok && r.data.count === 0 && r.data.canRoles && r.data.canRoles.indexOf('AREA_DIRECTOR') < 0 && r.data.canRoles.indexOf('CAPTAIN') >= 0, 'розсилка: лише ролям нижче своєї');
r = await api(CAP, 'broadcastInfo', { units: ['t:' + capTeam.id], roles: ['CAPTAIN'] });
ok(r.ok && r.data.count === 0, 'розсилка: капітан не пише іншим капітанам');
sent.length = 0;
r = await api(CAP, 'broadcast', { units: ['t:' + capTeam.id], text: 'Молимось за табір <3' });
const bmsg = sent.filter((s) => /Молимось за табір &lt;3/.test(s.text || ''));
ok(r.ok && r.data.sent === 2 && bmsg.length === 2 && /📣 <b>Кап Тан<\/b> · Капітан · Нова команда/.test(bmsg[0].text) && bmsg[0].reply_markup, 'розсилка: капітан своїй команді, з підписом');
// велика розсилка — через чергу
for (let i = 100; i < 140; i++) await api({ id: i, first_name: 'Т' + i }, 'register', { name: 'Тест ' + i, roles: ['VOLUNTEER'], teamId: capTeam.id, areaId: 'a1' });
for (let i = 100; i < 140; i++) { const q = await api(CAP, 'requests'); if (!q.data.length) break; await api(CAP, 'decide', { roleIds: q.data[0].roles.map((x) => x.id), approve: true }); }
sent.length = 0;
r = await api(VOVA, 'broadcast', { units: ['nat'], text: 'Велика розсилка', button: false });
const first = sent.filter((s) => /Велика розсилка/.test(s.text || '')).length;
let left = env.DB.raw.prepare('SELECT COUNT(*) AS n FROM outbox').get().n;
ok(r.ok && r.data.sent === 45 && first === 25 && left === 20, 'велика розсилка: 25 одразу, 21 у черзі (' + (r.data && r.data.sent) + '/' + first + '/' + left + ')');
const notFive = new Date(); notFive.setUTCMinutes(7);
await W.scheduled({ scheduledTime: notFive.getTime() }, env, ectx);
left = env.DB.raw.prepare('SELECT COUNT(*) AS n FROM outbox').get().n;
ok(left === 0 && sent.filter((s) => /Велика розсилка/.test(s.text || '')).length === 45, 'cron дослав решту, без дублів');
r = await api(VOVA, 'broadcastInfo', { units: ['nat'] });
ok(r.data.history.length === 2 && r.data.queued === 0, 'історія розсилок (власник бачить усі)');
r = await api(CAP, 'broadcastInfo', {});
ok(r.data.history.length === 1, 'історія: капітан бачить свої');


// фінанси вносять лише капітан / адмін команди
r = await api(RD, 'financeSave', { teamId: capTeam.id, month: T.kyivDay(new Date()).slice(0, 7), prev: 0, office: 1, church: 0, team: 0, spent: 0 });
ok(!r.ok && /лише Капітан/.test(r.message), 'фінанси: РД не може вносити');
r = await api(VOVA, 'financeGet', { teamId: capTeam.id });
ok(r.ok && r.data.canEdit === false && r.data.current.balance === 350, 'фінанси: власник бачить, але не редагує');
r = await api(CAP, 'financeGet', { teamId: capTeam.id });
ok(r.ok && r.data.canEdit === true, 'фінанси: капітан редагує');

// подія з датою кінця
const d1 = T.kyivDay(new Date(Date.now() - 864e5)), d2 = T.kyivDay(new Date(Date.now() + 2 * 864e5));
r = await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'Табір триває', date: d1, end: d2 });
ok(r.ok, 'подія на кілька днів');
r = await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'X', date: d2, end: d1 });
ok(!r.ok, 'кінець раніше за початок — помилка');
r = await api(LEAD, 'events');
const camp = r.data.find((e) => e.title === 'Табір триває');
ok(camp && camp.end === d2 && camp.date === d1, 'подія, що вже йде, видна з датою кінця');

// рівні статистики: батьківські ключі
r = await api(VOVA, 'stats', { scope: 't:' + capTeam.id });
ok(r.data.scopes.find((x) => x.key === 't:' + capTeam.id).parent === 'a:a1' && r.data.scopes.find((x) => x.key === 'a:a1').parent === 'r:r0', 'статистика: є батьківські ключі');

// звіт
const today = T.kyivDay(new Date()), monthAgo = T.kyivDay(new Date(Date.now() - 30 * 864e5));
me = await api(AD, 'me');
ok(me.data.caps.reportItems.join() === 'club,mg,kr,known,finance,names', 'звіт: пункти для Еріа Директора');
r = await api(AD, 'report', { units: ['r:r0'], items: ['club'], from: monthAgo, to: today });
ok(!r.ok, 'звіт: ЕД не може замовити регіон (вище за свій рівень)');
r = await api(AD, 'report', { units: ['a:a1', 't:' + capTeam.id], items: ['club', 'finance', 'known'], from: monthAgo, to: today, split: true });
ok(r.ok && r.data.rows.length === 1 + 2 + 1 && r.data.total, 'звіт: ерія з розбивкою + команда + разом');
const capRow = r.data.rows.find((x) => x.child && x.name === 'Нова команда');
ok(capRow && capRow.values.club.v === '12' && capRow.values.finance.inc === '550' && capRow.values.known.total === '1', 'звіт: цифри команди вірні');
ok(r.data.total.values.club.v === '12', 'звіт: «Разом» без подвійного рахунку');
r = await api(AD, 'report', { units: ['a:a1'], items: ['names'], from: monthAgo, to: today, send: true });
ok(r.ok && r.data.names.length >= 1 && r.data.names[0].name && r.data.names[0].stage && r.data.sections.length === 0, 'звіт: підлітки по іменах (лише список)');
let ndoc = sent.filter((x) => x.m === 'sendDocument').pop();
ok(ndoc && /Підлітки по іменах/.test(ndoc.document.text) && /Стадія/.test(ndoc.document.text), 'звіт: список імен у файлі');
r = await api(SUG, 'report', { units: ['t:' + capTeam.id], items: ['names'], from: monthAgo, to: today });
ok(!r.ok, 'звіт: сахарок не витягує імена');
r = await api(CAP, 'knownExport', { units: ['t:' + capTeam.id] });
ndoc = sent.filter((x) => x.m === 'sendDocument').pop();
ok(r.ok && r.data.count >= 1 && ndoc && ndoc.chat_id === String(CAP.id) && /Знані по імені/.test(ndoc.document.text), 'знані: витягти список файлом');
r = await api(SUG, 'knownExport', { units: ['t:' + capTeam.id] });
ok(!r.ok, 'знані: без доступу — не витягує');
r = await api(VOVA, 'report', { units: ['nat', 'r:r0'], items: ['club', 'kr'], from: monthAgo, to: today });
ok(r.ok, 'звіт: власник — Україна і регіон');
r = await api(VOVA, 'report', { units: ['a:a1'], items: ['club'], from: monthAgo, to: today });
ok(r.ok, 'звіт: власник замовляє будь-яку одиницю (ерію)');
r = await api(AD, 'report', { units: ['t:' + capTeam.id], items: ['club'], from: monthAgo, to: today });
ok(r.ok, 'звіт: ЕД — команда (рівень нижче)');
r = await api(SUG, 'report', { units: ['t:' + capTeam.id], items: ['club', 'finance'], from: monthAgo, to: today });
ok(!r.ok, 'звіт: сахарок (нижче лідера) звітів не готує');
sent.length = 0;
r = await api(AD, 'report', { units: ['a:a1'], items: ['club', 'mg'], from: monthAgo, to: today, send: true });
const doc = sent.find((x) => x.m === 'sendDocument');
ok(r.ok && doc && doc.chat_id === '3' && /<table>/.test(doc.document.text) && /Тернопіль/.test(doc.document.text), 'звіт: HTML-файл надіслано в Telegram');


// знані: масове додавання й етапи
r = await api(LEAD, 'knownBulk', { teamId: capTeam.id, names: '1. Марко Іванюк\nСофія Бойко\n\nоля підліток\n• Денис, Тарас', stage: 'friends' });
ok(r.ok && r.data.added === 4, 'знані: додано 4 нових, дубль «Оля» пропущено (' + (r.data && r.data.added) + ')');
r = await api(LEAD, 'knownList', { teamId: capTeam.id });
const marko = r.data.find((x) => x.name === 'Марко Іванюк');
ok(r.data.length === 5 && marko && marko.stage === 'friends' && r.data.find((x) => x.name === 'Оля Підліток').stage === 'meet', 'знані: етапи збережено');
r = await api(LEAD, 'knownStage', { teamId: capTeam.id, id: marko.id, stage: 'grow' });
ok(r.ok, 'знані: зміна етапу');
// ── знані: кілька галочками ──
{
  let r = await api(LEAD, 'knownBulk', { teamId: capTeam.id, names: 'Тимчасовий Один\nТимчасовий Два', stage: 'meet' });
  r = await api(LEAD, 'knownList', { teamId: capTeam.id });
  const ids = r.data.filter((x) => /^Тимчасовий/.test(x.name)).map((x) => x.id);
  r = await api(LEAD, 'knownMany', { teamId: capTeam.id, ids: ids, op: 'stage', stage: 'grow' });
  ok(r.ok && r.data.n === 2, 'знані: двох перенесено в іншу колонку');
  r = await api(LEAD, 'knownList', { teamId: capTeam.id });
  ok(r.data.filter((x) => /^Тимчасовий/.test(x.name)).every((x) => x.stage === 'grow'), 'знані: етап змінено обом');
  r = await api(LEAD, 'knownMany', { teamId: capTeam.id, ids: ids, op: 'leader', leader: 'Кап Тан' });
  ok(r.ok && r.data.n === 2, 'знані: перекинуто іншому лідеру');
  r = await api(LEAD, 'knownList', { teamId: capTeam.id });
  ok(r.data.filter((x) => /^Тимчасовий/.test(x.name)).every((x) => x.leader === 'Кап Тан'), 'знані: тепер їх веде інший лідер');
  r = await api(CAP, 'knownList', { mine: true });
  ok(r.ok && r.data.filter((x) => /^Тимчасовий/.test(x.name)).length === 2, 'знані: у «Мій список» підтягуються ті, кого я веду');
  r = await api(SUG, 'knownMany', { teamId: capTeam.id, ids: ids, op: 'archive' });
  r = await api(LEAD, 'knownMany', { teamId: capTeam.id, ids: ids, op: 'archive' });
  ok(r.ok && r.data.n === 2, 'знані: двох прибрано разом');
  r = await api(LEAD, 'knownList', { teamId: capTeam.id });
  ok(!r.data.some((x) => /^Тимчасовий/.test(x.name)), 'знані: їх більше немає в списку');
}

r = await api(LEAD, 'knownSave', { teamId: capTeam.id, item: Object.assign({}, marko, { phone: '0501112233', stage: 'own' }) });
r = await api(LEAD, 'knownList', { teamId: capTeam.id });
ok(r.data.find((x) => x.id === marko.id).stage === 'own' && r.data.find((x) => x.id === marko.id).phone === '0501112233', 'знані: редагування контактів і етапу');
r = await api(SUG, 'knownBulk', { teamId: capTeam.id, names: 'Хтось' });
ok(!r.ok, 'знані: сахарок не додає');
r = await api(AD, 'knownList', { units: ['a:a1'] });
ok(r.ok && r.data.length === 5 && r.data[0].team, 'знані: по всій ерії, з назвою команди');
r = await api(AD, 'stats', { units: ['a:a1'], cat: 'known' });
ok(r.ok && r.data.kpis[0].v === '5' && r.data.kpis.find((k) => k.l === 'Дружимо').v === '3' && r.data.kpis.find((k) => k.l === 'Йдуть самі').v === '1', 'статистика знаних по етапах');
ok(r.data.trend && r.data.trend.to === 5 && r.data.trend.points.length === r.data.chart.bars.length && r.data.trend.delta === 5 - r.data.trend.from && r.data.trend.points.every((p, i, a) => !i || p.v >= a[i - 1].v), 'знані: точкова діаграма — скільки було на кінець тижня (' + JSON.stringify(r.data.trend.points.map((p) => p.v)) + ')');
r = await api(AD, 'report', { units: ['a:a1'], items: ['known'], from: monthAgo, to: today });
ok(r.ok && r.data.rows[0].values.known.friends === '3', 'звіт знаних по етапах');

// кілька одиниць
r = await api(VOVA, 'stats', { units: ['t:' + capTeam.id, 't:' + teamId], cat: 'club' });
ok(r.ok && r.data.scope.level === 'multi' && r.data.breakdown.rows.length === 2 && r.data.kpis[1].v === '12', 'статистика: дві команди разом');
r = await api(VOVA, 'stats', { units: ['r:r0', 'r:r1'], cat: 'overview' });
ok(r.ok && r.data.breakdown.title === 'Вибрані', 'статистика: два регіони');
ok(r.data.compare && r.data.compare.length === 2 && r.data.compare[0].kpis.length > 0 && Array.isArray(r.data.compare[0].bars), 'статистика: порівняння вибраних поруч');
ok(Array.isArray(r.data.alerts), 'статистика: блок «на що звернути увагу» є');
r = await api(VOVA, 'stats', { units: ['t:' + capTeam.id, 't:' + teamId], cat: 'club' });
ok(r.data.kpis.some((k) => k.d != null) && r.data.cmpLabel, 'статистика: динаміка біля цифр (' + r.data.cmpLabel + ')');
ok(r.data.breakdown.rows.every((x) => Array.isArray(x.spark)), 'статистика: міні-графік у рядках');
ok(r.data.chart.bars.some((b) => b.n > 0), 'статистика: кількість клубів у стовпчику — для середнього');
r = await api(LEAD, 'stats', { units: ['r:r0'] });
ok(r.ok && r.data.scope.key === 't:' + capTeam.id, 'статистика: чужа одиниця → своя');
r = await api(AD, 'teamMembers', { units: ['a:a1'] });
ok(r.ok && r.data.some((p) => p.team === 'Нова команда') && r.data.some((p) => p.team === 'Тернопіль-Центр'), 'склад: по ерії, з назвами команд');
r = await api(LEAD, 'teamMembers', { units: ['a:a1'] });
ok(!r.ok, 'склад: лідер не може відкрити ерію');
r = await api(RD, 'financeGet', { units: ['r:r0'] });
ok(r.ok && r.data.mode === 'overview' && r.data.rows.length === 2 && r.data.total.done === 1 && r.data.total.inc === 550, 'фінанси: огляд регіону');
r = await api(RD, 'financeGet', { units: ['t:' + capTeam.id] });
ok(r.ok && !r.data.mode && r.data.current.balance === 350 && r.data.canEdit === false, 'фінанси: одна команда через units');


// «Мої» знані: хто вніс
r = await api(CAP, 'knownBulk', { teamId: capTeam.id, names: 'Капітанів Підліток' });
r = await api(LEAD, 'knownList', { teamId: capTeam.id });
ok(r.data.find((x) => x.name === 'Марко Іванюк').authorId === '5' && r.data.find((x) => x.name === 'Капітанів Підліток').authorId === '4', 'знані: видно, хто вніс');


// окремий застосунок: вхід через бота
const auth = async (path, b) => (await W.fetch(new Request('https://w/auth/' + path, { method: 'POST', body: JSON.stringify(b || {}) }), env, ectx)).json();
let st0 = await auth('start');
ok(st0.ok && /^https:\/\/t\.me\/yl_bot\?start=login_[a-f0-9]{40}$/.test(st0.link), 'вхід: посилання на бота');
let pl = await auth('poll', { nonce: st0.nonce });
ok(pl.ok && pl.pending, 'вхід: поки чекаємо');
sent.length = 0;
await req('/tg', { message: { chat: { id: 4, type: 'private' }, from: CAP, text: '/start login_' + st0.nonce } }, { 'X-Telegram-Bot-Api-Secret-Token': sw.secret_token });
ok(sent.some((x) => /Вхід у MyYL підтверджено/.test(x.text || '')), 'вхід: бот підтвердив');
pl = await auth('poll', { nonce: st0.nonce });
ok(pl.ok && pl.session && pl.user.id === 4, 'вхід: отримано сесію');
const pl2 = await auth('poll', { nonce: st0.nonce });
ok(!pl2.ok, 'вхід: повторно токен не видається');
let rs = await req('/', { session: pl.session, action: 'me' }); rs = await rs.json();
ok(rs.ok && rs.data.status === 'active' && rs.data.user.id === '4', 'вхід: API працює з сесією');
rs = await (await req('/', { session: pl.session.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), action: 'me' })).json();
ok(!rs.ok && rs.error === 'auth', 'вхід: підроблена сесія відхилена');
sent.length = 0;
await req('/tg', { message: { chat: { id: 5, type: 'private' }, from: LEAD, text: '/start login_' + st0.nonce } }, { 'X-Telegram-Bot-Api-Secret-Token': sw.secret_token });
ok(sent.some((x) => /застаріло/.test(x.text || '')), 'вхід: використане посилання не спрацює вдруге');


// знані: права й «Без команди»
r = await api(AD, 'knownSave', { teamId: capTeam.id, item: { name: 'Чужий' } });
ok(!r.ok && /лише її учасники/.test(r.message), 'знані: ЕД не додає в команду');
r = await api(AD, 'knownSave', { teamId: '', item: { name: 'Мій підліток', stage: 'friends' } });
ok(r.ok, 'знані: ЕД додає «Без команди»');
const noTeamId = r.data.id;
r = await api(AD, 'knownBulk', { teamId: '', names: 'Мій підліток\nЩе один' });
ok(r.ok && r.data.added === 1, 'знані: список без команди, дубль пропущено');
r = await api(AD, 'knownList', { mine: true });
ok(r.ok && r.data.length === 2 && r.data.every((x) => x.team === 'Без команди' && x.canEdit), 'знані: «Мій список» з «Без команди»');
r = await api(VOVA, 'knownStage', { id: noTeamId, stage: 'own' });
ok(!r.ok, 'знані: чужий особистий список не змінити');
r = await api(AD, 'knownList', { units: ['a:a1'] });
ok(r.ok && !r.data.some((x) => x.name === 'Мій підліток') && r.data.every((x) => x.canEdit === false), 'знані: перегляд ерії — без «Без команди», ЕД лише дивиться');
r = await api(LEAD, 'knownList', { mine: true });
ok(r.ok && r.data.length >= 4 && r.data.every((x) => x.canEdit), 'знані: «Мій список» лідера');
const lm = r.data.find((x) => x.name === 'Софія Бойко');
r = await api(AD, 'knownSave', { teamId: capTeam.id, item: Object.assign({}, lm, { phone: '1' }) });
ok(!r.ok, 'знані: ЕД не редагує знаних команди');
r = await api(CAP, 'knownStage', { id: lm.id, stage: 'own' });
ok(r.ok, 'знані: капітан (учасник команди) змінює етап');
me = await api(AD, 'me');
ok(me.data.caps.knownNoTeam === true && me.data.caps.knownEditTeams.length === 0, 'caps: ЕД — лише «Без команди»');

// події: для кого + редагування
const evDay = T.kyivDay(new Date(Date.now() + 5 * 864e5));
r = await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'Нарада капітанів', date: evDay, roles: ['CAPTAIN', 'AREA_DIRECTOR'] });
const capEv = r.data.id;
ok(r.ok, 'подія для капітанів');
ok((await api(CAP, 'events')).data.some((e) => e.id === capEv && e.rolesLabel === 'Капітан, Еріа Директор'), 'капітан бачить подію для капітанів');
ok(!(await api(LEAD, 'events')).data.some((e) => e.id === capEv), 'лідер не бачить подію для капітанів');
r = await api(VOVA, 'eventSave', { id: capEv, level: 'nat', unitId: '', title: 'Нарада всіх', date: evDay, roles: [] });
ok(r.ok && (await api(LEAD, 'events')).data.some((e) => e.id === capEv && e.title === 'Нарада всіх'), 'редагування: тепер для всіх');
r = await api(LEAD, 'eventSave', { id: capEv, level: 'team', unitId: capTeam.id, title: 'Хак', date: evDay });
ok(!r.ok, 'редагування: лідер не змінює чужу подію');

// бот: посилання на окремий застосунок
sent.length = 0;
await req('/tg', { message: { chat: { id: 9, type: 'private' }, from: { id: 9, first_name: 'Гість' }, text: '/start' } }, { 'X-Telegram-Bot-Api-Secret-Token': sw.secret_token });
const wel = sent.find((x) => x.m === 'sendMessage');
ok(wel && /^https:\/\/t\.me\/\w+\?startapp=home$/.test(wel.reply_markup.inline_keyboard[0][0].url), 'бот: «Відкрити MyYL» — головний застосунок');
ok(wel && /\?startapp=home&addToHomeScreen$/.test(wel.reply_markup.inline_keyboard[1][0].url), 'бот: кнопка «Додати на головний екран»');
sent.length = 0;
await req('/tg', { message: { chat: { id: 9, type: 'private' }, from: { id: 9, first_name: 'Гість' }, text: '/app' } }, { 'X-Telegram-Bot-Api-Secret-Token': sw.secret_token });
ok(sent.some((x) => /Окремий застосунок/i.test(x.text || '') && x.reply_markup.inline_keyboard[1][0].url === 'https://vovayounglife.github.io/MyYL-mini-app/?app=1'), 'бот: /app з інструкцією');


// подія: де (одиниці) + ролі
r = await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'West керівники', date: evDay, aud: ['r:r0'], roles: ['AREA_DIRECTOR', 'REGIONAL_DIRECTOR'] });
const wEv = r.data.id;
ok((await api(AD, 'events')).data.some((e) => e.id === wEv && e.audLabel === 'West'), 'подія West: ЕД з West бачить');
ok((await api(RD, 'events')).data.some((e) => e.id === wEv), 'подія West: РД з West бачить');
ok(!(await api(CAP, 'events')).data.some((e) => e.id === wEv), 'подія West: капітан не бачить');
r = await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'Kyiv', date: evDay, aud: ['r:r1'], roles: ['AREA_DIRECTOR'] });
ok(!(await api(AD, 'events')).data.some((e) => e.title === 'Kyiv'), 'подія Kyiv: ЕД з West не бачить');
r = await api(AD, 'eventSave', { level: 'area', unitId: 'a1', title: 'Чужа', date: evDay, aud: ['r:r1'] });
ok(r.ok && (await api(VOVA, 'events')).data.some((e) => e.title === 'Чужа' && !e.audLabel), 'подія: одиниця поза своєю ерією ігнорується');


// сповіщення
me = await api(VOVA, 'me');
ok(me.data.profile.notif.bc === false && me.data.profile.notif.requests === true, 'сповіщення: власник за замовчуванням без чужих розсилок');
sent.length = 0;
await api(AD, 'broadcast', { units: ['a:a1'], text: 'Від ЕД' });
ok(!sent.some((x) => x.chat_id === '1' && /Від ЕД/.test(x.text || '')) && !sent.some((x) => x.chat_id === '3' && /Від ЕД/.test(x.text || '')), 'сповіщення: власник і автор не отримують');
await api(LEAD, 'saveProfile', { notif: { bc: false } });
sent.length = 0;
r = await api(AD, 'broadcast', { units: ['a:a1'], text: 'Ще раз' });
ok(!sent.some((x) => x.chat_id === '5'), 'сповіщення: лідер вимкнув розсилки');
me = await api(LEAD, 'me');
ok(me.data.profile.notif.bc === false && me.data.profile.notif.remind === true, 'сповіщення: збережено');
// статистика «Команда»
r = await api(AD, 'stats', { units: ['a:a1'], cat: 'people' });
ok(r.data.trend && r.data.trend.to === Number(r.data.kpis.find((k) => k.l === 'У командах').v) && r.data.trend.points.length === 8, 'команда: точкова діаграма кількості людей (' + JSON.stringify(r.data.trend.points.map((p) => p.v)) + ')');
ok(r.ok && r.data.cats.some((x) => x.key === 'people' && x.label === 'Команда') && r.data.kpis[0].l === 'Людей усього' && r.data.breakdown.rows.length === 2 && r.data.chart.bars.length === 8 && r.data.chart.bars[7].label === 'Офіс', 'статистика «Команда» по ерії');
r = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'people' });
ok(r.ok && r.data.breakdown.title === 'Ролі' && r.data.breakdown.rows.some((x) => x.name === 'Волонтер'), 'статистика «Команда» по команді — ролі');


// хто вносить: клуб — Капітан, Адмін команди, Еріа Директор; МГ і КР — кожен за себе
r = await api(RD, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'week', teens: 3 });
ok(!r.ok && /Еріа Директор/.test(r.message), 'клуб: РД не вносить');
r = await api(AD, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'week', teens: 3 });
ok(r.ok, 'клуб: Еріа Директор вносить');
me = await api(AD, 'me');
ok(me.data.caps.report.club.length === 2 && me.data.caps.report.kr.length === 0, 'caps: ЕД — клуби своєї ерії, КР — не за команду');
const krA0 = (await api(VOVA, 'stats', { units: ['a:a1'], cat: 'kr', period: 'week' })).data;
r = await api(AD, 'saveReport', { type: 'kr', mode: 'week', hours: 2 });
ok(r.ok && r.data.week.items.some((x) => x.type === 'kr' && x.status === 'ok' && x.hours === 2), 'КР: ЕД вносить за себе');
const krA1 = (await api(VOVA, 'stats', { units: ['a:a1'], cat: 'kr', period: 'week' })).data;
const krR1 = (await api(VOVA, 'stats', { units: ['r:r0'], cat: 'kr', period: 'week' })).data;
ok(Number(String(krA1.kpis[0].v).replace(',', '.')) - Number(String(krA0.kpis[0].v).replace(',', '.')) === 2, 'КР ЕД: зараховано в ерію');
const repAD = await api(AD, 'report', { units: ['a:a1'], items: ['kr'], from: T.kyivDay(new Date(Date.now() - 7 * 864e5)), to: T.kyivDay(new Date()) });
ok(repAD.ok && Number(String(repAD.data.rows[0].values.kr.h).replace(',', '.')) >= 2, 'КР ЕД: є у звіті ерії');
me = await api(AD, 'me');
ok(me.data.caps.reportSelf.kr && me.data.caps.reportSelf.unit === 'Ерія Тернопіль', 'caps: ЕД може вносити за себе (Ерія Тернопіль)');
const DUO = { id: 77, first_name: 'Дует' };
await api(DUO, 'register', { name: 'Дует Лідер', roles: ['LEADER'], teamId: capTeam.id, areaId: 'a1' });
await api(DUO, 'requestRoles', { roles: ['LEADER'], teamId: teamId, areaId: 'a1' });
reqs = await api(VOVA, 'requests');
for (const p of reqs.data.filter((x) => x.tgId === '77')) await api(VOVA, 'decide', { roleIds: p.roles.map((x) => x.id), approve: true });
me = await api(DUO, 'me');
ok(me.data.caps.report.kr.length === 2 && me.data.week.items.filter((x) => x.type === 'kr').length === 1, 'КР: одна позиція тижня для людини у двох командах');
const before = (await api(VOVA, 'stats', { units: ['a:a1'], cat: 'kr', period: 'week' })).data;
r = await api(DUO, 'saveReport', { type: 'kr', mode: 'week', hours: 3, teamId: 'будь-яка' });
ok(r.ok && r.data.week.items.find((x) => x.type === 'kr').hours === 3, 'КР: внесено за себе (3 год, не 6)');
const after = (await api(VOVA, 'stats', { units: ['a:a1'], cat: 'kr', period: 'week' })).data;
const hrs = (d) => Number(String(d.kpis[0].v).replace(',', '.'));
ok(Math.abs(hrs(after) - hrs(before) - 3) < 0.01, 'КР: в ерії +3 год без подвійного рахунку (' + hrs(before) + '→' + hrs(after) + ')');
const tA = (await api(VOVA, 'stats', { units: ['t:' + capTeam.id], cat: 'kr', period: 'week' })).data, tB = (await api(VOVA, 'stats', { units: ['t:' + teamId], cat: 'kr', period: 'week' })).data;
ok(hrs(tA) >= 3 && hrs(tB) >= 3, 'КР: зараховано в обидві команди');


// видалення команди / обʼєднання дубля
r = await api(AD, 'teamSave', { areaId: 'a1', name: 'Порожня' });
const emptyT = r.data.id;
r = await api(AD, 'teamDelete', { id: emptyT, dry: true });
ok(r.ok && r.data.empty && r.data.targets.length >= 2, 'видалення: порожня команда');
r = await api(CAP, 'teamDelete', { id: emptyT });
ok(!r.ok, 'видалення: капітан не може');
r = await api(AD, 'teamDelete', { id: emptyT });
ok(r.ok && !(await api(AD, 'structureTree')).data[0].areas[0].teams.some((x) => x.id === emptyT), 'видалення: порожню видалено');
r = await api(AD, 'teamSave', { areaId: 'a1', name: 'Дубль' });
const dup = r.data.id;
await api({ id: 88, first_name: 'Д' }, 'register', { name: 'Дубль Капітан', roles: ['CAPTAIN'], teamId: dup, areaId: 'a1', email: 'd@gmail.com' });
reqs = await api(AD, 'requests'); for (const p of reqs.data.filter((x) => x.tgId === '88')) await api(AD, 'decide', { roleIds: p.roles.map((x) => x.id), approve: true });
await api({ id: 88, first_name: 'Д' }, 'saveReport', { type: 'club', teamId: dup, mode: 'week', teens: 4 });
await api({ id: 88, first_name: 'Д' }, 'knownSave', { teamId: dup, item: { name: 'Дублів Підліток' } });
r = await api(AD, 'teamDelete', { id: dup, dry: true });
ok(r.ok && !r.data.empty && r.data.usage.people === 1 && r.data.usage.reports === 1 && r.data.usage.known === 1, 'видалення: дубль з даними');
r = await api(AD, 'teamDelete', { id: dup });
ok(!r.ok, 'видалення: з даними без перенесення — не можна');
r = await api(AD, 'teamDelete', { id: dup, mergeInto: teamId });
ok(r.ok && r.data.merged, 'обʼєднання виконано');
const mm = await api({ id: 88, first_name: 'Д' }, 'me');
ok(mm.data.myTeams[0].id === teamId && mm.data.week.items.find((x) => x.type === 'club').status === 'ok', 'обʼєднання: людина й звіт перейшли');
r = await api(AD, 'knownList', { units: ['t:' + teamId] });
ok(r.data.some((x) => x.name === 'Дублів Підліток'), 'обʼєднання: знані перейшли');


// знані «Без команди» в статистиці рівня автора
const kA = (await api(VOVA, 'stats', { units: ['a:a1'], cat: 'known' })).data;
const kT = (await api(VOVA, 'stats', { units: ['t:' + capTeam.id, 't:' + teamId], cat: 'known' })).data;
ok(Number(kA.kpis[0].v) - Number(kT.kpis[0].v) === 2, 'знані «Без команди» ЕД рахуються в його ерії (+2): ' + kA.kpis[0].v + ' vs ' + kT.kpis[0].v);
const kR = (await api(VOVA, 'stats', { units: ['r:r0'], cat: 'known' })).data;
ok(kR.breakdown.rows.find((x) => x.name === 'Тернопіль').value === Number(kA.kpis[0].v), 'знані: розбивка регіону враховує «Без команди»');
const rk = await api(VOVA, 'report', { units: ['a:a1'], items: ['known'], from: monthAgo, to: today });
ok(rk.data.rows[0].values.known.total === kA.kpis[0].v, 'знані «Без команди» — і у звіті');
// напрям команди
r = await api(AD, 'teamSave', { areaId: 'a1', name: 'Мами', dir: 'YoungMoms' });
const momT = r.data.id;
let tree = (await api(AD, 'structureTree')).data;
ok(tree[0].areas[0].teams.find((x) => x.id === momT).dir === 'YoungMoms', 'напрям: YoungMoms при створенні');
await api(AD, 'teamSave', { id: momT, dir: 'College' });
tree = (await api(AD, 'structureTree')).data;
ok(tree[0].areas[0].teams.find((x) => x.id === momT).dir === 'College', 'напрям: змінено на College');
r = await api(AD, 'teamSave', { id: momT, dir: 'Хакер' });
tree = (await api(AD, 'structureTree')).data;
ok(tree[0].areas[0].teams.find((x) => x.id === momT).dir === 'College', 'напрям: невідомий ігнорується');


// основна роль: особисті знані рахуються там
await api(VOVA, 'requestRoles', { roles: ['REGIONAL_DIRECTOR'], regionId: 'r0' });
await api(VOVA, 'knownBulk', { teamId: '', names: 'Вовин 1\nВовин 2\nВовин 3' });
const kr0 = Number((await api(VOVA, 'stats', { units: ['r:r0'], cat: 'known' })).data.kpis[0].v);
me = await api(VOVA, 'me');
const rdRole = me.data.roles.find((x) => x.key === 'REGIONAL_DIRECTOR' && x.unitId === 'r0');
r = await api(VOVA, 'saveProfile', { main: rdRole.id });
ok(r.ok && r.data.main === rdRole.id, 'основна роль збережена');
const kr1 = Number((await api(VOVA, 'stats', { units: ['r:r0'], cat: 'known' })).data.kpis[0].v);
ok(kr1 - kr0 === 3, 'основна роль West: особисті знані рахуються в West (' + kr0 + '→' + kr1 + ')');
r = await api(VOVA, 'saveProfile', { main: 'чужа' });
ok(!r.ok, 'основна роль: лише своя');
// склад: усі ролі людини, можна зняти
r = await api(RD, 'teamMembers', { units: ['t:' + teamId] });
const vv = r.data.find((p) => p.tgId === '1');
ok(vv && !vv.all.some((x) => /Раб|Адміністратор/.test(x.label)) && vv.all.some((x) => x.label === 'Капітан'), 'склад: видно ролі людини, службова роль Вови не показується');
const duo = r.data.find((p) => p.tgId === '77');
const duoOther = duo && duo.all.find((x) => x.label === 'Лідер' && x.unit !== 'Команда «Тернопіль-Центр»');
ok(duoOther && duoOther.canRemove, 'склад: РД може зняти роль в іншій команді');
// видалення без перенесення
r = await api(AD, 'teamSave', { areaId: 'a1', name: 'Тимчасова' });
const tmpT = r.data.id;
await api({ id: 91, first_name: 'Т' }, 'register', { name: 'Тимч', roles: ['CAPTAIN'], teamId: tmpT, areaId: 'a1', email: 't@gmail.com' });
reqs = await api(AD, 'requests'); for (const p of reqs.data.filter((x) => x.tgId === '91')) await api(AD, 'decide', { roleIds: p.roles.map((x) => x.id), approve: true });
await api({ id: 91, first_name: 'Т' }, 'saveReport', { type: 'club', teamId: tmpT, mode: 'week', teens: 9 });
r = await api(AD, 'teamDelete', { id: tmpT, dry: true });
ok(r.data.targets.every((x) => x.same), 'видалення: перенести можна лише в межах ерії');
r = await api(AD, 'teamDelete', { id: tmpT, drop: true });
ok(r.ok && (await api({ id: 91, first_name: 'Т' }, 'me')).data.status !== 'active', 'видалення без перенесення: ролі зняті, команда зникла');


// офіс ерії / регіону з власною назвою ролі
const OFF = { id: 220, first_name: 'Офіс' };
r = await api(OFF, 'register', { name: 'Ірина Бух', roles: ['AREA_OFFICE'], regionId: 'r0', areaId: 'a1', titles: { AREA_OFFICE: 'Бухгалтер' } });
ok(r.ok, 'офіс ерії: заявка');
reqs = await api(AD, 'requests');
const offReq = reqs.data.find((p) => p.tgId === '220');
ok(offReq && offReq.primary && offReq.roles[0].label === 'Бухгалтер (офіс ерії)' && offReq.roles[0].titled, 'офіс ерії: ЕД бачить заявку з назвою ролі');
r = await api(AD, 'decide', { roleIds: [offReq.roles[0].id], approve: true, titles: { [offReq.roles[0].id]: 'Головний бухгалтер' } });
me = await api(OFF, 'me');
ok(me.data.status === 'active' && me.data.roles.find((x) => x.key === 'AREA_OFFICE').label === 'Головний бухгалтер (офіс ерії)', 'офіс ерії: підтверджено з відредагованою назвою');
r = await api(AD, 'teamMembers', { units: ['a:a1'] });
ok(r.ok && r.data.some((p) => p.tgId === '220' && p.team === 'Офіс ерії Тернопіль') && r.data[0].office, 'склад ерії: офіс ерії першим');
r = await api(AD, 'stats', { units: ['a:a1'], cat: 'people' });
ok(r.data.kpis.find((k) => k.l === 'В офісі ерій і регіонів').v === '2', 'статистика: офіс ерії враховано (ЕД + бухгалтер)');
r = await api(RD, 'roleTitle', { roleId: offReq.roles[0].id, title: 'Фінансист' });
ok(r.ok && r.data.label === 'Фінансист (офіс ерії)', 'назву ролі змінює керівник');
r = await api(CAP, 'roleTitle', { roleId: offReq.roles[0].id, title: 'Хак' });
ok(!r.ok, 'капітан не змінює назву офісної ролі');


// ── повторювані події ──
const tday = T.kyivDay(new Date());
const addD = (k, n) => { const q = k.split('-').map(Number); return new Date(Date.UTC(q[0], q[1] - 1, q[2] + n)).toISOString().slice(0, 10); };
r = await api(AD, 'eventSave', { level: 'area', unitId: 'a1', title: 'Молитва щосереди', date: tday, time: '19:00', rep: 'week', until: addD(tday, 28) });
ok(r.ok, 'повтор: подію створено');
const serId = r.data.id;
let evs = (await api(CAP, 'events')).data.filter((e) => e.seriesId === serId);
ok(evs.length === 5 && evs[0].id === serId + '@' + tday && evs[1].date === addD(tday, 7) && evs[0].repLabel === 'щотижня', 'повтор: 5 дат щотижня до кінця');
r = await api(CAP, 'rsvp', { id: evs[1].id, going: true });
evs = (await api(CAP, 'events')).data.filter((e) => e.seriesId === serId);
ok(r.ok && evs[1].isGoing && !evs[0].isGoing, 'повтор: «Йду» лише на одну дату');
r = await api(CAP, 'rsvp', { id: serId + '@' + addD(tday, 3), going: true });
ok(!r.ok, 'повтор: неіснуюча дата відхиляється');
r = await api(AD, 'eventDelete', { id: evs[2].id, only: true });
evs = (await api(CAP, 'events')).data.filter((e) => e.seriesId === serId);
ok(r.ok && evs.length === 4 && !evs.some((e) => e.date === addD(tday, 14)), 'повтор: скасовано одну дату');
r = await api(AD, 'eventSave', { id: evs[0].id, level: 'area', unitId: 'a1', title: 'Молитва', date: tday, time: '19:00', rep: 'month' });
evs = (await api(CAP, 'events')).data.filter((e) => e.seriesId === serId);
ok(r.ok && evs.length === 12 && evs[0].title === 'Молитва' && evs[0].repLabel === 'щомісяця', 'повтор: редагування серії → щомісяця, 12 найближчих');
r = await api(AD, 'eventDelete', { id: evs[3].id });
ok(r.ok && !(await api(CAP, 'events')).data.some((e) => e.seriesId === serId), 'повтор: видалено всю серію');

// ── задачі ──
r = await api(LEAD, 'taskSave', { title: 'X', units: ['a:a1'] });
ok(!r.ok, 'задачі: лідер не створює');
r = await api(AD, 'audCount', { units: ['a:a1'], roles: ['CAPTAIN', 'LEADER'] });
ok(r.ok && r.data.count >= 2, 'задачі: лічильник аудиторії');
sent.length = 0;
r = await api(AD, 'taskSave', { title: 'Здати списки на табір', desc: 'До п’ятниці', due: addD(tday, 5), units: ['a:a1'], roles: ['CAPTAIN', 'LEADER'] });
ok(r.ok && r.data.count >= 2 && sent.some((m) => m.chat_id === '4' && /Нова задача/.test(m.text)), 'задачі: створено і надіслано');
const taskId = r.data.id;
let tl = await api(CAP, 'tasks');
let tk = tl.data.list.find((t) => t.id === taskId);
ok(tk && tk.mine && tk.mine.status === 'todo' && !tk.oversee && !tk.people, 'задачі: капітан бачить свою, без чужих статусів');
me = await api(CAP, 'me');
ok(me.data.todo.tasks === 1, 'задачі: лічильник на головній');
r = await api(CAP, 'taskStatus', { id: taskId, status: 'doing', note: 'Зібрав половину' });
ok(r.ok && r.data.mine.status === 'doing', 'задачі: статус «в процесі» з нотаткою');
tk = (await api(AD, 'tasks')).data.list.find((t) => t.id === taskId);
ok(tk.oversee && tk.people.find((p) => p.tgId === '4').note === 'Зібрав половину' && tk.doing === 1, 'задачі: автор бачить стан і нотатки');
tk = (await api(RD, 'tasks')).data.list.find((t) => t.id === taskId);
ok(!tk, 'задачі: інші (навіть вищі ролі) не бачать чужу задачу');
r = await api(RD, 'taskNudge', { id: taskId });
ok(!r.ok, 'задачі: нагадує лише автор');
r = await api(AD, 'taskPeopleFind', { q: '' });
ok(r.ok && r.data.some((p) => p.id === '4') && !r.data.some((p) => p.id === '3'), 'задачі: поіменно — люди з моєї зони');
r = await api(AD, 'taskSave', { title: 'Подзвонити батькам', people: ['4', '999999'] });
ok(r.ok && r.data.count === 1, 'задачі: доручено конкретній людині (чужих відкинуто)');
let tk2 = (await api(CAP, 'tasks')).data.list.find((t) => t.title === 'Подзвонити батькам');
ok(tk2 && tk2.mine && tk2.audience === 'Кап Тан', 'задачі: людина бачить задачу, «Кому» — її імʼя');
ok(!(await api(LEAD, 'tasks')).data.list.some((t) => t.title === 'Подзвонити батькам'), 'задачі: інші не бачать');
r = await api(SUG, 'taskStatus', { id: taskId, status: 'done' });
ok(!r.ok, 'задачі: не виконавець не змінює статус');
sent.length = 0;
r = await api(AD, 'taskNudge', { id: taskId });
ok(r.ok && r.data.sent >= 2, 'задачі: нагадати тим, хто не виконав');
for (const u of [CAP, LEAD]) await api(u, 'taskStatus', { id: taskId, status: 'done' });
tk = (await api(AD, 'tasks')).data.list.find((t) => t.id === taskId);
const allDone = tk.done === tk.total;
ok(!allDone || sent.some((m) => m.chat_id === '3' && /виконали задачу/.test(m.text)), 'задачі: автору — коли всі виконали');
r = await api(CAP, 'taskClose', { id: taskId });
ok(!r.ok, 'задачі: завершує лише автор');
r = await api(AD, 'taskClose', { id: taskId });
ok(r.ok && r.data.closed, 'задачі: автор завершив');
r = await api(AD, 'taskDelete', { id: taskId });
ok(r.ok && !(await api(AD, 'tasks')).data.list.some((t) => t.id === taskId), 'задачі: видалено');

// ── опитування ──
r = await api(AD, 'pollSave', { question: 'Коли збори?', options: ['Субота', 'Неділя', ''], units: ['a:a1'] });
ok(r.ok && r.data.count >= 2, 'опитування: створено');
const pollId = r.data.id;
let pq = (await api(LEAD, 'polls')).data.list.find((p) => p.id === pollId);
ok(pq && pq.canVote && pq.options.length === 2 && !pq.counts && !pq.who, 'опитування: учасник бачить варіанти, без результатів');
r = await api(LEAD, 'pollVote', { id: pollId, opts: [1] });
ok(r.ok && r.data.mine[0] === 1 && !r.data.who, 'опитування: голос прийнято');
r = await api(CAP, 'pollVote', { id: pollId, opts: [0, 1] });
ok(r.ok && r.data.mine.length === 1 && r.data.mine[0] === 0, 'опитування: один варіант, якщо не множинний');
pq = (await api(AD, 'polls')).data.list.find((p) => p.id === pollId);
ok(pq.counts[0] === 1 && pq.counts[1] === 1 && pq.who[1].includes('Лід Ер') && pq.voted === 2 && Array.isArray(pq.notVoted), 'опитування: автор бачить кількість і хто за що');
pq = (await api(RD, 'polls')).data.list.find((p) => p.id === pollId);
ok(pq && pq.who, 'опитування: вища роль бачить, хто за що');
r = await api(AD, 'pollClose', { id: pollId });
r = await api(LEAD, 'pollVote', { id: pollId, opts: [0] });
ok(!r.ok, 'опитування: після завершення голосувати не можна');
r = await api(AD, 'pollSave', { question: 'Відкрите?', options: ['Так', 'Ні'], units: ['a:a1'], open: true, multi: true });
r = await api(LEAD, 'pollVote', { id: r.data.id, opts: [0, 1] });
ok(r.ok && r.data.mine.length === 2 && r.data.counts && !r.data.who, 'опитування: відкриті результати — кількість без імен; кілька варіантів');


// ── дозволи й доступ ──
r = await api(LEAD, 'permsGet', {});
ok(!r.ok, 'дозволи: лідер не налаштовує');
r = await api(RD, 'permsGet', {});
ok(r.ok && r.data.unit === 'r:r0' && r.data.roles[0].key === 'REGIONAL_ADMIN' && r.data.cells.LEADER['rep.mg'].on && !r.data.cells.SUGAR['rep.kr'].on, 'дозволи: регіональний бачить ролі нижче з типовими значеннями');
r = await api(AD, 'permSet', { unit: 'a:a1', role: 'LEADER', perm: 'rep.mg', on: false });
ok(r.ok && r.data.cells.LEADER['rep.mg'].on === false && r.data.cells.LEADER['rep.mg'].custom, 'дозволи: ЕД заборонив лідерам МГ');
me = await api(LEAD, 'me');
ok(me.data.caps.report.mg.length === 0 && !me.data.caps.reportSelf.mg, 'дозволи: у лідера зникла МГ');
r = await api(LEAD, 'saveReport', { type: 'mg', mode: 'week', count: 3 });
ok(!r.ok, 'дозволи: сервер не приймає МГ від лідера');
const capPerm = (await api(CAP, 'permsGet', {})).data;
ok(capPerm.unit.indexOf('t:') === 0 && capPerm.cells.LEADER['rep.mg'].locked && !capPerm.roles.some((x) => x.key === 'CAPTAIN'), 'дозволи: капітан бачить замок від ерії, себе не налаштовує');
r = await api(CAP, 'permSet', { unit: capPerm.unit, role: 'LEADER', perm: 'rep.mg', on: true });
ok(!r.ok, 'дозволи: нижча ланка не знімає заборону вищої');
r = await api(CAP, 'permSet', { unit: capPerm.unit, role: 'SUGAR', perm: 'rep.kr', on: true });
me = await api(SUG, 'me');
ok(r.ok && me.data.caps.report.kr.length === 1, 'дозволи: капітан дозволив сахаркам КР');
r = await api(CAP, 'permSet', { unit: 'a:a1', role: 'SUGAR', perm: 'rep.kr', on: true });
ok(!r.ok, 'дозволи: капітан не налаштовує ерію');
r = await api(RD, 'permSet', { unit: 'r:r0', role: 'SUGAR', perm: 'part.polls', on: false });
const pollN = (await api(AD, 'audCount', { units: ['a:a1'], kind: 'poll' })).data.count, allN = (await api(AD, 'audCount', { units: ['a:a1'] })).data.count;
ok(r.ok && pollN === allN - 1, 'дозволи: сахарок не отримує опитувань');
r = await api(AD, 'permSet', { unit: 'a:a1', role: 'CAPTAIN', perm: 'see.stats', on: false });
me = await api(CAP, 'me');
r = await api(CAP, 'stats', {});
ok(me.data.caps.stats === false && !r.ok, 'дозволи: капітан без статистики');
r = await api(AD, 'permReset', { unit: 'a:a1', role: 'CAPTAIN' });
r = await api(AD, 'permReset', { unit: 'a:a1', role: 'LEADER' });
me = await api(LEAD, 'me');
ok(me.data.caps.report.mg.length === 1 && (await api(CAP, 'stats', {})).ok, 'дозволи: скинуто до типових');
await api(RD, 'permReset', { unit: 'r:r0', role: 'SUGAR' });
await api(CAP, 'permReset', { unit: capPerm.unit, role: 'SUGAR' });


// ── каса команди ──
const curM = T.kyivDay(new Date()).slice(0, 7);
let fx = await api(CAP, 'finTx', { teamId: capTeam.id });
const bal0 = fx.data.balance;
ok(fx.ok && typeof bal0 === 'number', 'каса: поточний баланс ' + bal0);
r = await api(LEAD, 'finTx', { teamId: capTeam.id });
ok(!r.ok, 'каса: лідер не веде касу');
r = await api(RD, 'finTxAdd', { teamId: capTeam.id, kind: 'in', amount: 10 });
ok(!r.ok, 'каса: регіональний лише переглядає');
fx = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'in', src: 'office', amount: 200 });
ok(fx.ok && fx.data.balance === bal0 + 200 && fx.data.items[0].srcLabel === 'Дав офіс', 'каса: дохід від офісу');
r = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'out', amount: 120 });
ok(!r.ok, 'каса: витрата без опису не приймається');
fx = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'out', amount: 120.5, note: 'Піца на клуб' });
ok(fx.ok && fx.data.balance === bal0 + 79.5 && fx.data.month.spent > 0, 'каса: витрата зменшила баланс');
let fg = await api(RD, 'financeGet', { teamId: capTeam.id, month: curM });
ok(fg.data.current.balance === bal0 + 79.5, 'каса: місячний звіт оновився');
fx = await api(CAP, 'finTxDelete', { teamId: capTeam.id, id: fx.data.items.find((x) => x.kind === 'out').id });
ok(fx.ok && fx.data.balance === bal0 + 200 && !fx.data.items.some((x) => x.kind === 'out'), 'каса: видалення повертає баланс');
const prevMonthDay = (() => { const q = curM.split('-').map(Number); return new Date(Date.UTC(q[0], q[1] - 2, 15)).toISOString().slice(0, 10); })();
fg = await api(CAP, 'financeGet', { teamId: capTeam.id, month: curM });
const curNoPrev = fg.data.current.balance - fg.data.current.prev;
fx = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'in', src: 'church', amount: 50, date: prevMonthDay });
fg = await api(CAP, 'financeGet', { teamId: capTeam.id, month: curM });
ok(fx.ok && fg.data.current.prev === 50 && fx.data.balance === 50 + curNoPrev, 'каса: запис минулим місяцем переносить залишок');


// ── національний офіс ──
const NO = { id: 230, first_name: 'Нац' };
sent.length = 0;
r = await api(NO, 'register', { name: 'Наталія Офіс', roles: ['OFFICE'], titles: { OFFICE: 'Фандрейзер, HR' } });
ok(r.ok && sent.some((m) => m.chat_id === '1' && /Нова заявка/.test(m.text)), 'нац. офіс: заявка без регіону, власник отримав');
me = await api(VOVA, 'me');
const defOff = me.data.roleDefs.find((x) => x.key === 'OFFICE');
ok(defOff.level === 'nat' && defOff.titles[0].items.includes('Операційний директор') && defOff.titles[1].group === 'Експерти', 'нац. офіс: список посад');
reqs = await api(RD, 'requests');
const noReqRd = [].concat(reqs.data || []).find((p) => p.tgId === '230');
ok(!noReqRd || !noReqRd.primary, 'нац. офіс: регіональний не основний підтверджувач');
reqs = await api(VOVA, 'requests');
const noReq = reqs.data.find((p) => p.tgId === '230');
ok(noReq && noReq.roles[0].label === 'Фандрейзер, HR (національний офіс)', 'нац. офіс: власник бачить заявку з посадою');
r = await api(RD, 'decide', { roleIds: [noReq.roles[0].id], approve: true });
ok(!r.ok, 'нац. офіс: регіональний не підтверджує');
r = await api(VOVA, 'decide', { roleIds: [noReq.roles[0].id], approve: true });
r = await api(VOVA, 'teamMembers', { units: ['nat'] });
ok(r.ok && r.data.some((p) => p.tgId === '230' && p.team === 'Національний офіс'), 'нац. офіс: у складі окремою групою');
{
  const dayN = T.kyivDay(new Date(Date.now() + 86400000 * 4));
  await api(VOVA, 'eventSave', { level: 'nat', unitId: '', title: 'Нацзустріч', date: dayN });
  await api(VOVA, 'eventSave', { level: 'region', unitId: 'r0', title: 'Захід для всіх', date: dayN });
  r = await api(VOVA, 'eventSave', { level: 'region', unitId: 'r0', title: 'Керівництво West', date: dayN, roles: ['NATIONAL_ADMIN', 'OFFICE', 'REGIONAL_DIRECTOR', 'AREA_DIRECTOR'] });
  const evK = (await api(VOVA, 'me')).data.events.find((e) => e.title === 'Керівництво West');
  ok(evK && !/Національн/.test(evK.rolesLabel) && /Регіональний Директор/.test(evK.rolesLabel), 'регіональна подія: національні ролі не запрошуються');
  const evN = (await api(NO, 'me')).data.events.map((e) => e.title);
  ok(evN.includes('Нацзустріч') && !evN.includes('Захід для всіх') && !evN.includes('Табір') && !evN.includes('Керівництво West'), 'нац. офіс бачить події країни, але не регіону/команд');
}


// ── люди в складі без MyYL ──
const audBefore = (await api(AD, 'audCount', { units: ['a:a1'] })).data.count;
r = await api(LEAD, 'memberAdd', { teamId: capTeam.id, names: 'Хтось Інший', role: 'HELPER' });
ok(!r.ok, 'склад: лідер не додає людей');
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, names: 'Олег Тестовий\n2) Марія Нова', role: 'HELPER' });
ok(r.ok && r.data.added === 2, 'склад: капітан додав двох');
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, names: 'Тестовий Олег', role: 'LEADER' });
ok(r.ok && r.data.dup === 1, 'склад: дубль (інший порядок слів) пропущено');
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, names: 'Новий Капітан', role: 'CAPTAIN' });
ok(!r.ok, 'склад: капітан не дає роль капітана');
me = await api(CAP, 'me');
const capAdd = me.data.caps.addTeams.find((x) => x.id === capTeam.id);
ok(capAdd && capAdd.roles.includes('HELPER') && !capAdd.roles.includes('CAPTAIN'), 'склад: caps.addTeams');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
const olegRow = r.data.find((p) => p.name === 'Олег Тестовий');
ok(olegRow && olegRow.registered === false && r.data.find((p) => p.tgId === '4').registered === true, 'склад: позначка «в MyYL»');
ok((await api(AD, 'audCount', { units: ['a:a1'] })).data.count === audBefore, 'склад: люди без MyYL не отримують розсилок');
const OLEG = { id: 240, first_name: 'Олег' };
r = await api(OLEG, 'claimFind', { teamId: capTeam.id, name: 'Олег Тестовийй' });
ok(r.ok && r.data.length >= 1 && r.data[0].name === 'Олег Тестовий' && r.data[0].roles[0] === 'Помічник', 'реєстрація: знайдено схоже імʼя в команді');
sent.length = 0;
r = await api(OLEG, 'register', { name: 'Олег Тестовийй', teamId: capTeam.id, areaId: 'a1', claim: r.data[0].id, roles: [] });
me = await api(OLEG, 'me');
ok(r.ok && me.data.status === 'active' && me.data.roles.some((x) => x.key === 'HELPER' && x.status === 'активна') && sent.some((m) => m.chat_id === '4' && /обрав\(ла\) себе/.test(m.text)), 'реєстрація: обрав себе — роль одразу, капітан отримав повідомлення');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
ok(!r.data.some((p) => p.name === 'Олег Тестовий' && !p.registered) && r.data.some((p) => p.tgId === '240' && p.registered), 'склад: запис без MyYL став зареєстрованим');
// імпорт з табличок
const seed = [{ area: ['Тернопіль'], team: 'Імпорт Тест', people: [['Лід Ер', 'HELPER'], ['Петро Новий', 'LEADER'], ['Хтось', 'BOSS']] }];
r = await admin('members', { teams: seed });
ok(r.ok && r.totals.teamsCreated === 1 && r.totals.linked === 1 && r.totals.added === 1 && r.totals.bad === 1, 'імпорт: команда створена, зареєстрований привʼязаний, новий доданий');
r = await admin('members', { teams: seed });
ok(r.ok && r.skipped, 'імпорт: повторно не виконується');
const keyE = crypto.createHash('sha256').update('k3y').digest(), ivE = crypto.randomBytes(12);
const ciph = crypto.createCipheriv('aes-256-gcm', keyE, ivE);
const encB = Buffer.concat([ivE, ciph.update(JSON.stringify([{ area: ['Невідома'], team: 'X', people: [] }]), 'utf8'), ciph.final(), ciph.getAuthTag()]).toString('base64');
r = await admin('members', { enc: encB });
ok(r.ok && r.missingAreas[0] === 'Невідома', 'імпорт: зашифровані дані розшифровано');


// ── історія з табличок ──
const encOf = (obj) => { const iv = crypto.randomBytes(12), c2 = crypto.createCipheriv('aes-256-gcm', keyE, iv); return Buffer.concat([iv, c2.update(JSON.stringify(obj), 'utf8'), c2.final(), c2.getAuthTag()]).toString('base64'); };
const hist = [{ area: ['Тернопіль'], team: 'Імпорт Тест', club: [['2025-10-03', 12, 4, 'Тема', 'Проповідник: Оля'], ['2025-10-10', 0, 0, '', '']],
  mg: [['2025-10-05', 5, 'Петро Новий', ''], ['2025-10-05', 5, 'Петро Новий', '']], kr: [['2025-10-06', 2, 'Лід Ер']], known: [['Аня', 'Петро Новий'], ['аня', 'Лід Ер'], ['Макс', '']],
  fin: [['2025-09', 0, 500, 100, 200, 400], ['2025-10', 400, 0, 0, 100, 300]] }, { area: ['Тернопіль'], team: 'Немає такої', club: [] }];
const encH = encOf(hist);
r = await admin('history', { enc: encH, index: 0 });
ok(r.ok && r.n === 2 && r.club === 2 && r.mg === 1 && r.kr === 1 && r.known === 2 && r.fin === 2 && r.unknownAuthors === 0, 'історія: імпорт команди ' + JSON.stringify(r));
r = await admin('history', { enc: encH, index: 0 });
ok(r.ok && r.skipped, 'історія: повторно не імпортується');
r = await admin('history', { enc: encH, index: 1 });
ok(r.ok && r.missing, 'історія: невідома команда пропущена');
r = await admin('history', { enc: encH, index: 2 });
ok(r.ok && r.done, 'історія: кінець списку');
const impTeam = (await api(VOVA, 'me')).data.scopes.find((x) => x.name === 'Імпорт Тест');
r = await api(VOVA, 'financeGet', { teamId: impTeam.unitId, month: '2025-10' });
ok(r.ok && r.data.current.balance === 300 && r.data.current.prev === 400, 'історія: фінанси місяця');
r = await api(VOVA, 'knownList', { units: [impTeam.key] });
ok(r.ok && JSON.stringify(r.data).includes('Макс'), 'історія: знані');


// ── звірка балансу каси ──
let fz = await api(CAP, 'finTx', { teamId: capTeam.id });
const balZ = fz.data.balance;
fz = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'adj', balance: '1234,5', note: 'перерахували гаманець' });
ok(fz.ok && fz.data.balance === 1234.5 && fz.data.items[0].kind === 'adj' && fz.data.items[0].amount === Math.round((1234.5 - balZ) * 100) / 100, 'каса: звірка балансу');
r = await api(CAP, 'finTxAdd', { teamId: capTeam.id, kind: 'adj', balance: 1234.5 });
ok(!r.ok, 'каса: звірка без змін відхиляється');
fz = await api(CAP, 'finTxDelete', { teamId: capTeam.id, id: fz.data.items[0].id });
ok(fz.ok && fz.data.balance === balZ, 'каса: скасування звірки');
r = await api(VOVA, 'nudge', { units: ['a:a1'], type: 'mg' });
ok(!r.ok, 'нагадати можна лише про клуб');


// ── свій період і напрямки ──
r = await api(VOVA, 'stats', { units: [impTeam.key], cat: 'club', period: 'custom', from: '2025-10-01', to: '2025-10-31' });
ok(r.ok && r.data.period === 'custom' && r.data.kpis[0].v === '1' && r.data.kpis[1].v === '12' && r.data.range.from === '2025-10-01', 'статистика: свій період');
r = await api(VOVA, 'stats', { units: [impTeam.key], cat: 'club', period: 'custom', from: '2024-01-01', to: '2025-12-31' });
ok(r.ok && r.data.chart.bars.length === 24, 'статистика: довгий період — по місяцях');
r = await api(VOVA, 'teamSave', { id: impTeam.unitId, name: 'Імпорт Тест', areaId: 'a1', dir: 'WyldLife' });
r = await api(VOVA, 'dirStats', { units: ['a:a1'], period: 'custom', from: '2025-10-01', to: '2025-10-31' });
const wy = r.ok && r.data.rows.find((x) => x.dir === 'WyldLife');
ok(wy && wy.clubs === 1 && wy.teens === 12 && wy.teams === 1 && r.data.rows.length >= 5, 'напрямки: статистика за напрямком ' + JSON.stringify(wy));
r = await api(LEAD, 'dirStats', {});
ok(!r.ok, 'напрямки: лідеру команди недоступно');


// ── корисні ресурси ──
r = await api(LEAD, 'resList', {});
ok(r.ok && r.data.list.some((x) => /Будні лідера/.test(x.title)) && !r.data.canAdd, 'ресурси: подкаст видно всім; лідер не додає');
r = await api(LEAD, 'resSave', { title: 'X', url: 'x.com' });
ok(!r.ok, 'ресурси: лідер не може додати');
sent.length = 0;
r = await api(RD, 'resSave', { title: 'Посібник для лідерів', url: 'drive.google.com/x', aud: 'all' });
ok(r.ok && r.data.pending && sent.some((m) => m.chat_id === '1' && /чекає підтвердження/.test(m.text)), 'ресурси: «для всіх» від РД чекає власника');
const resAll = r.data.id;
ok(!(await api(LEAD, 'resList', {})).data.list.some((x) => x.id === resAll), 'ресурси: непідтверджене не видно іншим');
r = await api(RD, 'resDecide', { id: resAll, approve: true });
ok(!r.ok, 'ресурси: РД не підтверджує «для всіх»');
r = await api(VOVA, 'resDecide', { id: resAll, approve: true });
ok(r.ok && !r.data.pending && (await api(LEAD, 'resList', {})).data.list.some((x) => x.id === resAll), 'ресурси: власник підтвердив — бачать усі');
r = await api(RD, 'resSave', { title: 'Для West', url: 'https://w.example', aud: 'r:r0' });
ok(r.ok && !r.data.pending, 'ресурси: РД для свого регіону — одразу');
r = await api(LEAD, 'resList', {});
ok(r.data.list.some((x) => x.title === 'Для West'), 'ресурси: людина з West бачить ресурс регіону');
r = await api(NO, 'resSave', { title: 'Матеріали College', url: 'https://c.example', aud: 'dir:College' });
ok(r.ok && r.data.pending, 'ресурси: напрямок — чекає експерта');
r = await api(VOVA, 'resDecide', { id: r.data.id, approve: true });
r = await api(LEAD, 'resList', {});
ok(!r.data.list.some((x) => x.title === 'Матеріали College'), 'ресурси: напрямок не для цієї команди — не видно');
r = await api(LEAD, 'resDelete', { id: resAll });
ok(!r.ok, 'ресурси: видаляє лише автор або власник');


{
  const fd = new FormData(); fd.append('initData', initData(LEAD)); fd.append('file', new Blob(['hi']), 'a.txt');
  const ru = await (await W.fetch(new Request('https://yl.example.workers.dev/upload', { method: 'POST', body: fd }), env, ectx)).json();
  ok(!ru.ok && ru.error === 'forbidden', 'файли: лідер не завантажує');
  const rf = await W.fetch(new Request('https://yl.example.workers.dev/f/res0budni?k=x'), env, ectx);
  ok(rf.status === 404, 'файли: без ключа — 404');
}


// ── встановили MyYL ──
r = await api(AD, 'installStats', { units: ['a:a1'] });
ok(r.ok && r.data.total > r.data.reg && r.data.reg > 0 && r.data.rows.length >= 1 && r.data.users.some((u) => u.name === 'Кап Тан') && r.data.notYet.some((u) => u.name === 'Марія Нова'), 'встановили: ерія — X з Y, імена ' + r.data.reg + '/' + r.data.total);
r = await api(VOVA, 'installStats', {});
ok(r.ok && r.data.title === 'Регіони' && r.data.rows.some((x) => x.name === 'West'), 'встановили: Україна → регіони');


// ── людина з бота збігається з записом «без MyYL» ──
await api(CAP, 'memberAdd', { teamId: capTeam.id, names: 'Вадим Гарань', role: 'LEADER' });
const VG = { id: 270, first_name: 'Вадим' };
r = await api(VG, 'register', { name: 'Гарань Вадим', roles: ['LEADER'], teamId: capTeam.id, areaId: 'a1' });
me = await api(VG, 'me');
ok(r.ok && r.data.status === 'active' && me.data.status === 'active' && me.data.roles.filter((x) => x.key === 'LEADER').length === 1, 'обʼєднання: зареєструвався без вибору — роль зі складу активна, дубля немає');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
ok(r.data.filter((p) => /Гарань/.test(p.name)).length === 1 && r.data.find((p) => /Гарань/.test(p.name)).registered, 'обʼєднання: у складі один, з позначкою YL');

// ── імпорт з YL Pray: склад, нові команди, анкета; привʼязка за юзернеймом Telegram ──
r = await admin('pray', { list: [
  { name: 'Тарас Новенький', unit: 'team', area: ['Тернопіль'], team: capTeam.name, key: 'LEADER', bday: '2001-05-03', ig: '@taras_n', tg: '@Taras_TG', phone: '0991112233' },
  { name: 'Петро Зновуновий', unit: 'team', area: ['Львів'], team: 'Зовсім Нова', key: 'HELPER', title: 'Друг служіння' },
  { name: 'Гарань Вадим', unit: 'team', area: ['Тернопіль'], team: capTeam.name, key: 'LEADER', ig: 'instagram.com/vadym.h' },
  { name: 'Хтось Безерійний', unit: 'team', area: ['Нема'], team: 'X', key: 'LEADER' },
] });
ok(r.ok && r.people.created === 2 && r.people.found === 1 && r.roles.added === 2 && r.roles.had === 1 && r.teamsCreated.length === 1 && r.missing.indexOf('ерія Нема') >= 0, 'YL Pray: нові люди й команда, наявні — без дублів');
ok(r.fields.ig === 2 && r.fields.bday === 1 && r.fields.username === 1 && r.fields.title === 1, 'YL Pray: анкета дописана');
r = await admin('pray', { list: [{ name: 'Тарас Новенький', unit: 'team', area: ['Тернопіль'], team: capTeam.name, key: 'LEADER' }] });
ok(r.ok && r.people.found === 1 && r.roles.had === 1, 'YL Pray: повторний імпорт нічого не дублює');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
const vg = r.data.find((p) => /Гарань/.test(p.name));
ok(vg && (vg.profile || {}).ig === '@vadym.h', 'YL Pray: Instagram у картці (посилання → @юзернейм)');
// команда з іншою назвою: ті самі люди → переносимо в наявну
r = await admin('pray', { list: [
  { name: 'Вадим Гарань', unit: 'team', area: ['Тернопіль'], team: 'Glyna Інакше', key: 'LEADER' },
  { name: 'Тарас Новенький', unit: 'team', area: ['Тернопіль'], team: 'Glyna Інакше', key: 'LEADER' },
  { name: 'Зовсім Новенька', unit: 'team', area: ['Тернопіль'], team: 'Glyna Інакше', key: 'HELPER', ig: '@zn' },
] });
ok(r.teamsCreated.length === 1, 'YL Pray: створено команду з іншою назвою');
r = await admin('prayFix', { teams: ['Тернопіль · Glyna Інакше'] });
const pfx = r.teams[0];
ok(r.ok && pfx.into === capTeam.name && pfx.merged === 2 && pfx.moved === 1, 'YL Pray: команду обʼєднано з наявною, дублі прибрано');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
ok(r.data.filter((p) => /Гарань/.test(p.name)).length === 1 && r.data.filter((p) => /Новенький/.test(p.name)).length === 1 && r.data.some((p) => /Зовсім Новенька/.test(p.name)), 'YL Pray: у складі без дублів, нова людина перенесена');
// обʼєднання за назвою (латиниця ↔ кирилиця) і зашифрований звіт про дублі
await admin('pray', { list: [{ name: 'Остап Латинський', unit: 'team', area: ['Тернопіль'], team: 'Svitlo Kopiya', key: 'HELPER' }] });
await admin('import', { teams: [{ id: 'tSv', area_id: 'a1', name: 'Світло Копія', state: 'active', known: 0 }] });
r = await admin('teams', { merge: [{ from: 'Тернопіль · Svitlo Kopiya', into: 'Тернопіль · Svitlo Kopiya' }], audit: true });
ok(r.ok && r.merged[0].into === 'Світло Копія' && r.merged[0].moved === 1 && typeof r.audit === 'string' && !/Остап/.test(JSON.stringify(r)), 'команди: обʼєднано за транслітом, звіт зашифровано');
// видалити зі складу: лідер не може, капітан може; запис без MyYL зникає повністю
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
const zn = r.data.find((p) => /Зовсім Новенька/.test(p.name));
ok(zn && zn.canDrop && !r.data.find((p) => p.tgId === '4').canDrop, 'склад: можна видалити інших, себе — ні');
r = await api(LEAD, 'memberRemove', { roleIds: zn.roles.map((x) => x.id) });
ok(!r.ok && r.error !== 'bad_action', 'склад: лідер не видаляє людей');
r = await api(CAP, 'memberRemove', { roleIds: zn.roles.map((x) => x.id) });
ok(r.ok && r.data.deleted === true, 'склад: капітан видалив запис без MyYL');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
ok(!r.data.some((p) => /Зовсім Новенька/.test(p.name)), 'склад: людини більше немає');
// одна людина двома записами в різних командах ерії → один запис з обома ролями; перейменування команди
await api(VOVA, 'memberAdd', { teamId: 'tSv', names: 'Суботін Данило', role: 'HELPER' });
await api(VOVA, 'memberAdd', { teamId: capTeam.id, names: 'Данило Субботін', role: 'LEADER' });
await admin('pray', { list: [{ name: 'Суботін Данило', unit: 'team', area: ['Тернопіль'], team: 'Світло Копія', key: 'HELPER', ig: '@ds' }] });
r = await admin('teams', { people: [{ area: 'Тернопіль', name: 'Данило Субботін' }], rename: [{ team: 'Тернопіль · Світло Копія', name: 'Світло Друге' }] });
ok(r.ok && r.people[0].found === 2 && r.people[0].moved === 1 && r.renamed[0].to === 'Світло Друге', 'дублі людей: обʼєднано, команду перейменовано');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
const dsb = r.data.find((p) => /Субот|Суббот/.test(p.name));
ok(dsb && dsb.all.length === 2 && dsb.profile.ig === '@ds', 'дублі людей: обидві ролі й анкета в одному записі');
// «Оля Дума» і «Ольга Дума» — одна людина
await api(VOVA, 'memberAdd', { teamId: 'tSv', names: 'Ольга Дума', role: 'HELPER' });
await api(VOVA, 'memberAdd', { teamId: capTeam.id, names: 'Оля Дума\nОля Інша', role: 'LEADER' });
r = await admin('teams', { autoPeople: true });
ok(r.ok && r.autoMerged === 1 && typeof r.autoEnc === 'string', 'дублі: «Оля» = «Ольга» обʼєднано автоматично');
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
ok(r.data.filter((p) => /Дума/.test(p.name)).length === 1 && r.data.find((p) => /Дума/.test(p.name)).all.length === 2 && r.data.some((p) => /Оля Інша/.test(p.name)), 'дублі: один запис з двома ролями, інші не зачеплено');
await api(VOVA, 'memberAdd', { teamId: 'tSv', names: 'Ковальчук Степанида\nКовальчук Віктор', role: 'HELPER' });
r = await admin('teams', { people: [{ names: ['Ковальчук Степанида', 'Ковальчук Степанида'] }, { names: ['Невідома Людина', 'Ковальчук Віктор'] }], namesakes: true });
ok(r.ok && r.people[0].error && r.people[1].error === 'не знайдено' && typeof r.namesakes === 'string', 'однофамільці: зашифрований список, явне обʼєднання перевіряє імена');
await api(VOVA, 'memberAdd', { teamId: 'tSv', names: 'Панєва Настя', role: 'HELPER' });
await api(VOVA, 'memberAdd', { teamId: capTeam.id, names: 'Анастасія Панєва', role: 'LEADER' });
r = await admin('teams', { people: [{ all: 'Анастасія Панєва' }] });
ok(r.ok && r.people[0].merged === 2, 'дублі: обʼєднання всіх записів людини');
// ── мій тиждень і моя статистика ──
me = await api(LEAD, 'me');
ok(me.data.myWeek && me.data.myWeek.items.length === 3 && (await api(AD, 'me')).data.myWeek, 'мій тиждень: у членів команди і вищих ролей');
r = await api(LEAD, 'checkin', { kind: 'club', on: true });
ok(r.ok && r.data.myWeek.items.find((x) => x.key === 'club').on, 'мій тиждень: відмітив клуб');
r = await api(LEAD, 'checkin', { kind: 'kr', on: true });
ok(!r.ok, 'мій тиждень: КР — не галочка, а звіт');
const mwKr0 = (await api(LEAD, 'me')).data.myWeek.items.find((x) => x.key === 'kr').n;
await api(LEAD, 'saveReport', { type: 'kr', mode: 'event', hours: 1.5 });
r = await api(LEAD, 'saveReport', { type: 'kr', mode: 'event', hours: 2 });
ok(r.ok && r.data.myWeek.items.find((x) => x.key === 'kr').n === mwKr0 + 2 && r.data.myWeek.items.find((x) => x.key === 'club').on, 'мій тиждень: КР кілька разів за тиждень рахується');
r = await api(LEAD, 'checkin', { kind: 'zzz', on: true });
ok(!r.ok, 'мій тиждень: невідома відмітка');
r = await api(LEAD, 'myStats', { period: 'all' });
ok(r.ok && r.data.kpi.clubs >= 1 && r.data.kpi.streak >= 1 && r.data.ach.find((a) => a.key === 'first').done && r.data.cats.length === 10 && r.data.cats.some((x) => x.key === 'camp') && r.data.trail.length === 12, 'моя статистика: клуби, серія, ачівка «Перший крок»');
{
  const A = r.data.ach, by = (k) => A.find((a) => a.key === k);
  ok(A.length >= 80, 'ачівок стало багато: ' + A.length);
  ok(by('comeback') && (by('comeback').done || (by('comeback').secret && by('comeback').title === 'Секретна ачівка' && by('comeback').have === 0)), 'секретна ачівка прихована до отримання');
  console.log('   отримано:', A.filter((a) => a.done).map((a) => a.key).join(' '));
  ok(by('mgNew1') && by('rsvp1') && by('prof3') && by('clubRep1') && A.every((a) => typeof a.have === 'number' && a.need > 0), 'нові ачівки: МГ, спільнота, профіль, клуби');
}
// ── «Відобразити як для» ──
const asView = async (user, action, data, viewAs) => (await req('/', { initData: initData(user), action, data, viewAs })).json();
me = await api(CAP, 'me');
ok(me.data.viewRoles && me.data.viewRoles.some((x) => x.key === 'LEADER') && !me.data.viewRoles.some((x) => x.key === 'CAPTAIN' || x.key === 'AREA_DIRECTOR'), 'перегляд: капітан бачить лише нижчі ролі');
r = await asView(CAP, 'me', {}, { key: 'SUGAR' });
ok(r.ok && r.data.viewAs && r.data.viewAs.key === 'SUGAR' && r.data.roles.every((x) => x.key === 'SUGAR') && !r.data.viewRoles, 'перегляд: «я» очима Сахарка');
ok(r.data.caps.club === false || !(r.data.caps.clubTeams || []).length, 'перегляд: Сахарок не вносить клуб');
r = await asView(CAP, 'saveReport', { type: 'kr', mode: 'event', hours: 1 }, { key: 'LEADER' });
ok(!r.ok && r.error === 'preview', 'перегляд: зміни вимкнені');
r = await asView(CAP, 'me', {}, { key: 'AREA_DIRECTOR' });
ok(!r.ok, 'перегляд: вищу роль — ні');
r = await asView(VOVA, 'stats', { units: [], cat: 'overview', period: 'month' }, { key: 'LEADER' });
ok(r.ok, 'перегляд: статистика очима лідера');
r = await api(AD, 'myylTree', {});
{ const tu = r.data.units['t:' + capTeam.id], au = r.data.units['a:a1'];
  ok(tu && tu.people.some((p) => p.dropIds && p.dropIds.length) && au.people.filter((p) => p.tgId === String(AD.id)).every((p) => !p.dropIds), 'дерево: директор ерії може видаляти людей у своїх командах, себе — ні'); }
r = await api(LEAD, 'myylTree', {});
ok(!r.ok || Object.values(r.data.units).every((u) => u.people.every((p) => !p.dropIds)), 'дерево: лідер нікого не видаляє');
// заявка з помилкою: капітан виправляє роль, директор ерії — ще й команду
await api({ id: 290, first_name: 'Помил' }, 'register', { name: 'Помилкова Заявка', roles: ['LEADER'], teamId: capTeam.id, areaId: 'a1' });
let pr = (await api(CAP, 'requests')).data.find((p) => p.tgId === '290');
let prr = pr.roles[0];
r = await api(CAP, 'roleEdit', { roleId: prr.id, key: 'HELPER', unit: 't:' + capTeam.id });
ok(r.ok && r.data.role.key === 'HELPER', 'заявка: капітан змінив роль на Помічника');
r = await api(CAP, 'roleEdit', { roleId: prr.id, key: 'AREA_ADMIN', unit: 'a:a1' });
ok(!r.ok, 'заявка: капітан не дає ролі ерії');
r = await api(CAP, 'roleEdit', { roleId: prr.id, key: 'HELPER', unit: 'a:a1' });
ok(!r.ok && /команду/.test(r.message), 'заявка: роль і ланка мають збігатися');
r = await api(AD, 'roleEdit', { roleId: prr.id, key: 'LEADER', unit: 't:tSv' });
ok(r.ok && r.data.role.unitId === 'tSv', 'заявка: директор ерії переніс у іншу команду');
r = await api(AD, 'decide', { roleIds: [prr.id], approve: true });
me = await api({ id: 290, first_name: 'Помил' }, 'me');
ok(me.data.roles.some((x) => x.key === 'LEADER' && x.unitId === 'tSv' && x.status === 'активна'), 'заявка: підтверджено з виправленням');
ok((await api(CAP, 'me')).data.editRoles.some((x) => x.key === 'HELPER'), 'заявка: список ролей для виправлення');
// додати роль людині нижче
r = await api(AD, 'roleGrant', { tgId: '290', key: 'HELPER', unit: 't:' + capTeam.id });
ok(r.ok && (await api({ id: 290, first_name: 'Помил' }, 'me')).data.roles.some((x) => x.key === 'HELPER' && x.unitId === capTeam.id && x.status === 'активна'), 'роль: директор ерії додав роль людині');
r = await api(AD, 'roleGrant', { tgId: '290', key: 'HELPER', unit: 't:' + capTeam.id });
ok(!r.ok, 'роль: без дублів');
r = await api(CAP, 'roleGrant', { tgId: '290', key: 'AREA_ADMIN', unit: 'a:a1' });
ok(!r.ok, 'роль: капітан не дає ролей ерії');
r = await api(LEAD, 'roleGrant', { tgId: '290', key: 'SUGAR', unit: 't:' + capTeam.id });
ok(!r.ok, 'роль: лідер не додає ролей');
const TN = { id: 281, first_name: 'Тарас', username: 'taras_tg' };
r = await api(TN, 'register', { name: 'Тарас', roles: ['LEADER'], teamId: capTeam.id, areaId: 'a1' });
me = await api(TN, 'me');
ok(me.data.status === 'active' && me.data.roles.filter((x) => x.key === 'LEADER').length === 1 && me.data.profile.ig === '@taras_n' && me.data.profile.bday === '2001-05-03', 'YL Pray: юзернейм Telegram привʼязав людину й анкету');

// ── клуби: батьки (Capernaum), історія, зміна, остання дата; звіт — кожен клуб ──
{
  const d0 = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  r = await api(CAP, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'event', date: d0, teens: 9, newT: 1, leaders: 3, parents: 4, note: 'тест' });
  ok(r.ok, 'клуб: звіт із батьками');
  let st = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'club', period: 'month' });
  const h0 = st.ok && st.data.club && st.data.club.history.find((x) => x.note === 'тест');
  ok(h0 && h0.parents === 4 && h0.leaders === 3 && st.data.club.canEdit && st.data.club.last, 'клуб: історія команди з батьками й датою останнього звіту');
  r = await api(LEAD, 'clubEdit', { id: h0.id, teens: 1 });
  ok(!r.ok, 'клуб: лідер не змінює звіт');
  r = await api(CAP, 'clubEdit', { id: h0.id, teens: 11, newT: 2, leaders: 4, parents: 5, note: 'змінено', date: d0 });
  st = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'club', period: 'month' });
  const h1 = st.data.club.history.find((x) => x.id === h0.id);
  ok(r.ok && h1.teens === 11 && h1.parents === 5 && h1.note === 'змінено', 'клуб: капітан змінив звіт');
  st = await api(AD, 'stats', { units: ['a:a1'], cat: 'club', period: 'month' });
  ok(st.ok && st.data.breakdown.rows.some((x) => x.teamId === capTeam.id && x.last), 'статистика: біля команди — дата останнього звіту');
  r = await api(CAP, 'report', { units: ['t:' + capTeam.id], items: ['club', 'mg'], from: d0, to: new Date().toISOString().slice(0, 10) });
  ok(r.ok && (r.data.clubList || []).some((x) => x.teens === 11 && x.leaders === 4) && r.data.sections[0].cols.some((c) => c.key === 'l'), 'звіт: кожен клуб окремо, лідери й підлітки');
  r = await api(LEAD, 'clubDelete', { id: h0.id });
  ok(!r.ok, 'клуб: лідер не видаляє звіт');
  r = await api(AD, 'clubDelete', { id: h0.id });
  st = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'club', period: 'month' });
  ok(r.ok && !st.data.club.history.some((x) => x.id === h0.id), 'клуб: директор ерії видалив звіт');
  r = await api(LEAD, 'report', { units: ['t:' + capTeam.id], items: ['club'], from: d0, to: d0 });
  ok(!r.ok, 'звіт: лідер не готує звітів');
}
// ── задача собі ──
r = await api(LEAD, 'taskSave', { self: true, title: 'Подзвонити Максу' });
ok(r.ok && r.data.count === 1, 'задача собі: лідер може');
r = await api(LEAD, 'tasks');
ok(r.data.list.some((x) => x.self && x.title === 'Подзвонити Максу') && r.data.canSelf, 'задача собі: видно в списку');
r = await api(VOVA, 'tasks');
ok(!r.data.list.some((x) => x.title === 'Подзвонити Максу'), 'задача собі: інші не бачать');
// ── «Відобразити як» Національний офіс — лише власник ──
me = await api(AD, 'me');
ok(!(me.data.viewRoles || []).some((x) => x.key === 'OFFICE'), 'перегляд: ЕД не бачить «Національний офіс»');
me = await api(VOVA, 'me');
ok((me.data.viewRoles || []).some((x) => x.key === 'OFFICE'), 'перегляд: власник бачить «Національний офіс»');

// ── можливі дублікати: латиниця = кирилиця ──
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, role: 'VOLUNTEER', names: 'Ольга Дума' });
const OD = { id: 401, first_name: 'Olya' };
r = await api(OD, 'register', { name: 'Olya Duma', roles: ['VOLUNTEER'], teamId: capTeam.id, areaId: 'a1' });
r = await api(VOVA, 'dupes');
let dp = r.ok && r.data.list.find((x) => x.people.some((p) => p.name === 'Olya Duma'));
ok(dp || (r.ok && !r.data.list.some((x) => x.people.some((p) => p.name === 'Ольга Дума'))), 'дублі: Olya Duma ↔ Ольга Дума знайдено або вже обʼєднано при реєстрації');
r = await api(CAP, 'dupes');
ok(!r.ok, 'дублі: лише власник');
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, role: 'VOLUNTEER', names: 'Khrystyna Melnyk' });
r = await api(CAP, 'teamMembers', { teamId: capTeam.id });
r = await api(CAP, 'memberAdd', { teamId: capTeam.id, role: 'VOLUNTEER', names: 'Христина Мельник' });
r = await api(VOVA, 'dupes');
ok(r.ok && !r.data.list.some((x) => x.people.some((p) => /Khrystyna|Христина/.test(p.name))), 'дублі: «Христина Мельник» латиницею не задвоюється в складі');
// дві команди — дубль видно в списку
me = await api(VOVA, 'me');
const otherT = me.data.structure.teams.find((x) => x.id !== capTeam.id && x.state !== 'closed');
r = await api(VOVA, 'memberAdd', { teamId: otherT.id, role: 'VOLUNTEER', names: 'Mykola Savchenko' });
r = await api(VOVA, 'memberAdd', { teamId: capTeam.id, role: 'VOLUNTEER', names: 'Микола Савченко' });
r = await api(VOVA, 'dupes');
dp = r.data.list.find((x) => x.people.some((p) => p.name === 'Mykola Savchenko'));
ok(dp && dp.people.some((p) => p.name === 'Микола Савченко'), 'дублі: Mykola Savchenko ↔ Микола Савченко (різні команди)');
r = await api(VOVA, 'dupSkip', { ids: dp.people.map((p) => p.id) });
r = await api(VOVA, 'dupes');
ok(!r.data.list.some((x) => x.key === dp.key), 'дублі: «не дубль» ховає пару');

// ── повідомлення про помилки ──
r = await api(LEAD, 'bugSend', { text: 'Не відкривається календар', screen: 'calendar' });
ok(r.ok, 'помилка: лідер надсилає');
r = await api(LEAD, 'bugs');
ok(!r.ok, 'помилка: список — лише власник');
me = await api(VOVA, 'me');
ok(me.data.bugsOpen >= 1, 'помилка: лічильник нових');
r = await api(VOVA, 'bugs');
const bg = r.ok && r.data.list.find((x) => x.text === 'Не відкривається календар');
ok(bg && !bg.done && bg.screen === 'calendar', 'помилка: власник бачить');
r = await api(VOVA, 'bugDone', { id: bg.id });
r = await api(VOVA, 'bugs');
ok(r.data.list.find((x) => x.id === bg.id).done, 'помилка: позначено виправленим');

// ── власник: не в національній команді; підпис розсилки ──
r = await api(VOVA, 'myylTree');
ok(r.ok && !(r.data.units.nat.people || []).some((p) => p.tgId === '1'), 'дерево: власник не в «Національній команді»');
r = await api(VOVA, 'broadcast', { units: ['nat'], text: 'Привіт усім' });
const ob = (re) => env.DB.raw.prepare('SELECT text FROM outbox').all().map((x) => x.text).concat(sent.map((x) => x.text || '')).filter((t) => re.test(t || ''));
const bcAll = ob(/Привіт усім/);
ok(r.ok && bcAll.length && bcAll.every((t) => !/📣/.test(t) && !/Вова/.test(t)), 'розсилка: власник на всю Україну — без підпису');
r = await api(VOVA, 'broadcast', { units: ['a:a1'], text: 'Привіт ерії' });
const bcA = ob(/Привіт ерії/);
ok(r.ok && bcA.length && bcA.every((t) => /📣 <b>Вова/.test(t) && !/власник/.test(t)), 'розсилка: власник у межах регіону — підпис його роллю ' + (bcA[0] || '').slice(0, 80));

// ── останній внесений клуб над формою ──
me = await api(CAP, 'me');
ok(me.data.lastClubs && me.data.lastClubs[capTeam.id] && me.data.lastClubs[capTeam.id].date, 'клуб: останній внесений клуб у «me» ' + JSON.stringify(me.data.lastClubs && me.data.lastClubs[capTeam.id]));
r = await api(CAP, 'saveReport', { type: 'club', teamId: capTeam.id, mode: 'week', teens: 5, leaders: 2 });
const wkRow = env.DB.raw.prepare("SELECT mode FROM reports WHERE type = 'club' ORDER BY seq DESC LIMIT 1").get();
ok(r.ok && wkRow.mode === 'подія', 'клуб: «підсумок тижня» для клубу не приймається — лише подія');

// ── Національний офіс: особиста статистика, знані, статистика офісу й України, звіт лише по офісу ──
me = await api(NO, 'me');
ok(me.data.caps.reportSelf.mg && me.data.caps.reportSelf.kr && me.data.caps.knownNoTeam && me.data.caps.stats, 'нац. офіс: може вносити МГ, КР, знаних; бачить статистику');
ok(me.data.myWeek && !me.data.myWeek.items.some((x) => x.key === 'club') && me.data.myWeek.items.some((x) => x.key === 'mg'), 'нац. офіс: «Мій тиждень» без клубу');
ok((me.data.statScopes || []).map((x) => x.key).join(',') === 'nat,office', 'нац. офіс: статистика — Україна і Національний офіс ' + JSON.stringify((me.data.statScopes || []).map((x) => x.key)));
r = await api(NO, 'saveReport', { type: 'mg', mode: 'event', teens: 4, newT: 1, leaders: 1 });
ok(r.ok, 'нац. офіс: вніс малу групу');
r = await api(NO, 'saveReport', { type: 'kr', mode: 'event', hours: 2 });
ok(r.ok, 'нац. офіс: вніс КР');
r = await api(NO, 'knownBulk', { teamId: '', stage: 'meet', names: 'Марта Тест' });
ok(r.ok, 'нац. офіс: додав знаного');
let so = await api(NO, 'stats', { units: ['office'], cat: 'mg', period: 'month' });
ok(so.ok && so.data.kpis[0].v === '1', 'нац. офіс: статистика офісу рахує його МГ ' + JSON.stringify(so.data && so.data.kpis));
so = await api(NO, 'stats', { units: ['nat'], cat: 'overview', period: 'month' });
ok(so.ok && !so.data.breakdown.rows.length && !so.data.report.length, 'нац. офіс: Україна — лише загальні цифри');
so = await api(NO, 'stats', { units: ['r:r0'], cat: 'overview', period: 'month' });
ok(so.ok && so.data.scope.key !== 'r:r0', 'нац. офіс: регіон окремо не відкривається');
r = await api(NO, 'report', { units: ['nat'], items: ['club', 'mg'], split: true, from: '2026-01-01', to: '2026-12-31' });
ok(r.ok && r.data.rows.length === 1 && !r.data.clubList, 'нац. офіс: звіт по всій Україні — без розбивки ' + JSON.stringify(r.data && r.data.rows && r.data.rows.map((x) => x.name)));
r = await api(NO, 'report', { units: ['office'], items: ['mg', 'kr'], from: '2026-01-01', to: '2026-12-31' });
ok(r.ok && r.data.sections.length === 2, 'нац. офіс: звіт по Національному офісу');
r = await api(NO, 'myStats', { period: 'all' });
ok(r.ok, 'нац. офіс: моя статистика ' + JSON.stringify(r).slice(0, 200));
r = await api(AD, 'report', { units: ['r:r0'], items: ['club'], from: '2026-01-01', to: '2026-12-31' });
ok(!r.ok, 'звіт: директор ерії — не по всьому регіону, лише своя ерія');

// ── «За кого вношу клуб» ──
me = await api(VOVA, 'me');
const allClub = me.data.caps.clubAll.length;
ok(allClub > 0 && me.data.caps.report.club.length === allClub, 'клуб: за замовчуванням — усі команди');
r = await api(VOVA, 'clubPick', { teams: [] });
me = await api(VOVA, 'me');
ok(r.ok && me.data.caps.report.club.length === 0 && me.data.caps.clubAll.length === allClub, 'клуб: власник — лише за себе');
r = await api(VOVA, 'clubPick', { teams: [capTeam.id] });
me = await api(VOVA, 'me');
ok(me.data.caps.report.club.join() === capTeam.id, 'клуб: обрана одна команда');
r = await api(VOVA, 'clubPick', { all: true });
me = await api(VOVA, 'me');
ok(me.data.caps.report.club.length === allClub, 'клуб: знову всі');

// ── «Останні внесені» у статистиці ──
r = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'overview', period: 'month' });
ok(r.ok && Array.isArray(r.data.recent) && r.data.recent.length > 0 && r.data.recent[0].type, 'статистика: «Останні внесені»');
r = await api(NO, 'stats', { units: ['nat'], cat: 'overview', period: 'month' });
ok(r.ok && !r.data.recent.length, 'статистика: офіс по Україні — без останніх записів');

// ── зміни з таблиці доступів (25.11) ──
{
  const AA = { id: 501, first_name: 'Ерія', last_name: 'Адмін' }, TA = { id: 502, first_name: 'Адмін', last_name: 'Команди' }, HL = { id: 503, first_name: 'Нова', last_name: 'Помічниця' };
  await api(AA, 'register', { name: 'Анна Адмін', roles: ['VOLUNTEER'], teamId: capTeam.id, areaId: 'a1' });
  await api(TA, 'register', { name: 'Тетяна Адмін', roles: ['VOLUNTEER'], teamId: capTeam.id, areaId: 'a1' });
  await api(VOVA, 'roleGrant', { tgId: '501', key: 'AREA_ADMIN', unit: 'a:a1' });
  await api(VOVA, 'roleGrant', { tgId: '502', key: 'TEAM_ADMIN', unit: 't:' + capTeam.id });
  let m = await api(AA, 'me');
  ok(m.data.caps.report.club.indexOf(capTeam.id) >= 0, 'доступи: Еріа адмін вносить клуб');
  ok(m.data.caps.financeEdit.indexOf(capTeam.id) >= 0, 'доступи: Еріа адмін вносить касу команди');
  ok(m.data.caps.manage, 'доступи: Еріа адмін керує командами');
  ok((m.data.statScopes || []).some((x) => x.key === 'r:r0'), 'доступи: Еріа адмін бачить статистику регіону');
  m = await api(AD, 'me');
  ok(m.data.caps.financeEdit.indexOf(capTeam.id) >= 0, 'доступи: Еріа директор вносить касу команди');
  m = await api(RD, 'me');
  ok(m.data.caps.report.club.indexOf(capTeam.id) < 0, 'доступи: Регіональний директор клуб не вносить');
  m = await api(TA, 'me');
  ok(m.data.caps.approve && m.data.caps.broadcast, 'доступи: Адмін команди підтверджує заявки й робить розсилки');
  await api(HL, 'register', { name: 'Ніна Помічниця', roles: ['HELPER'], teamId: capTeam.id, areaId: 'a1' });
  const rq = await api(TA, 'requests');
  const hp = [].concat(rq.data || []).find((p) => p.tgId === '503');
  ok(hp && hp.roles.length, 'доступи: Адмін команди бачить заявку помічниці');
  r = await api(TA, 'decide', { roleIds: [hp.roles[0].id], approve: true });
  ok(r.ok, 'доступи: Адмін команди підтвердив помічницю');
  r = await api(TA, 'roleGrant', { tgId: '503', key: 'CAPTAIN', unit: 't:' + capTeam.id });
  ok(!r.ok, 'доступи: Адмін команди не дає роль Капітана');
}

// ── Національний адмін (посада в офісі): повноваження на всю Україну ──
{
  const NA = { id: 520, first_name: 'Нац', last_name: 'Адмін' };
  await api(NA, 'register', { name: 'Ніна Адмін', roles: ['OFFICE'], titles: { OFFICE: 'Національний адмін' } });
  const rq = await api(VOVA, 'requests');
  const na = rq.data.find((p) => p.tgId === '520');
  await api(VOVA, 'decide', { roleIds: [na.roles[0].id], approve: true });
  const m = await api(NA, 'me');
  ok(m.data.caps.eventUnits.some((u) => u.level === 'nat') && m.data.caps.broadcast && m.data.caps.approve, 'нац. адмін: події на всю Україну, розсилки, заявки');
  ok((m.data.statScopes || m.data.scopes).some((x) => x.key === 'nat') && m.data.scopes.some((x) => x.level === 'region'), 'нац. адмін: статистика України з регіонами');
  r = await api(NA, 'eventSave', { level: 'nat', unitId: '', title: 'Національна конференція', date: '2026-12-20', time: '10:00', place: 'Київ', desc: '' });
  ok(r.ok, 'нац. адмін: створив національну подію');
}


// ── «Наш клуб»: план, кошик ідей, архів ──
{
  const tid = capTeam.id, today = T.kyivDay(new Date());
  const plus = (k, n) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  let p = await api(SUG, 'clubPage', { teamId: tid });
  ok(p.ok && p.data.can.view && !p.data.can.edit && !p.data.can.idea && p.data.plan.id === '' && p.data.plan.date >= today, 'наш клуб: сахарок бачить, але не редагує (' + (p.data && p.data.plan.date) + ')');
  r = await api(SUG, 'clubPlanSave', { teamId: tid, topic: 'x' }); ok(!r.ok, 'наш клуб: сахарок не планує');
  r = await api(SUG, 'clubIdeaAdd', { teamId: tid, cat: 'game', text: 'x' }); ok(!r.ok, 'кошик ідей: сахарок не додає');
  const d0 = p.data.plan.date;
  r = await api(LEAD, 'clubPlanSave', { teamId: tid, date: d0, topic: 'Блудний син', preacher: 'Олена', scripture: 'Лк 15:11-32', roles: [{ name: 'Ведучий', who: ['5', 'чужий'] }, { name: 'Гра', text: 'Марта' }, { name: '' }] });
  ok(r.ok && r.data.date === d0, 'наш клуб: лідер планує клуб ' + JSON.stringify(r.error || ''));
  r = await api(LEAD, 'clubPlanSave', { teamId: tid, date: plus(d0, 1), topic: 'Блудний син' }); ok(!r.ok, 'наш клуб: дату змінює лише капітан/адмін');
  let m = await api(LEAD, 'me');
  const cp = m.data.clubPlans.find((x) => x.teamId === tid);
  ok(cp && cp.plan && cp.plan.topic === 'Блудний син' && cp.plan.mine.join() === 'Ведучий' && cp.plan.roles === 2 && cp.plan.filled === 2, 'головна: блок «Наш клуб» з моєю роллю');
  r = await api(LEAD, 'clubIdeaAdd', { teamId: tid, cat: 'game', text: 'Крокодил' });
  const idea = r.data && r.data.id;
  await api(LEAD, 'clubIdeaAdd', { teamId: tid, cat: 'song', text: 'Пісня 1' });
  await api(LEAD, 'clubIdeaAdd', { teamId: tid, cat: 'song', text: 'Пісня 2' });
  r = await api(LEAD, 'clubIdeaDel', { teamId: tid, id: idea }); ok(!r.ok, 'кошик ідей: лідер не видаляє');
  r = await api(CAP, 'clubIdeaDel', { teamId: tid, id: idea }); ok(r.ok, 'кошик ідей: капітан видаляє ідею');
  r = await api(CAP, 'clubIdeaDel', { teamId: tid, all: true, cat: 'song' });
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(r.ok && p.data.ideas.length === 0 && p.data.plan.roles[0].who.length === 1 && p.data.plan.roles[0].who[0].name && p.data.plan.roles[1].text === 'Марта', 'кошик ідей: очищено категорію; ролі з відповідальними');
  r = await api(LEAD, 'clubPlanDone', { teamId: tid, teens: 5 }); ok(!r.ok, 'звіт за клуб з плану — не лідер');
  r = await api(CAP, 'clubPlanSave', Object.assign({}, p.data.plan, { teamId: tid, date: plus(today, 30), roles: p.data.plan.roles.map((x) => ({ name: x.name, text: x.text, who: x.who.map((w) => w.id) })) }));
  r = await api(CAP, 'clubPlanDone', { teamId: tid, teens: 9 }); ok(!r.ok, 'звіт за майбутній клуб — не можна');
  r = await api(CAP, 'clubPlanSave', Object.assign({}, p.data.plan, { teamId: tid, date: today, sermon: 'Батько чекає', roles: p.data.plan.roles.map((x) => ({ name: x.name, text: x.text, who: x.who.map((w) => w.id) })),
    program: [{ kind: 'song', name: 'Way Maker' }, { kind: 'game', name: 'Крокодил', desc: 'Показуєш слово без слів, команда вгадує' }, { kind: 'game', name: 'Мафія', desc: '' }, { kind: 'game', name: 'Х', desc: 'щось дуже довге і зрозуміле' }, { kind: 'song', name: '' }, { kind: 'xxx', name: 'Перекус' }] }));
  ok(r.ok && r.data.date === today, 'наш клуб: капітан змінив дату');
  r = await api(CAP, 'clubPlanDone', { teamId: tid, teens: 20, newT: 2, leaders: 5, note: 'Було класно' });
  ok(r.ok && r.data.next.date === plus(today, 7), 'клуб проведено: звіт → архів, наступний через тиждень');
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(p.data.archive[0].program.map((x) => x.kind + ':' + x.name).join('|') === 'song:Way Maker|game:Крокодил|game:Мафія|game:Х|other:Перекус', 'програма клубу: порядок збережено, порожні прибрано (' + p.data.archive[0].program.map((x) => x.name).join(', ') + ')');
  ok(p.data.archive[0].report.teens === 20 && p.data.archive[0].topic === 'Блудний син' && p.data.plan.topic === '' && p.data.plan.roles.length === 2 && p.data.plan.roles[0].who.length === 1 && p.data.plan.id,
    'архів клубу; ролі й відповідальні підтягнулись на наступний');
  const st2 = await api(CAP, 'stats', { units: ['t:' + tid], cat: 'club' });
  ok(st2.data.club && st2.data.club.history.some((h) => h.date === today && h.teens === 20 || h.count === 20), 'звіт із плану потрапив у статистику клубів');
  // звіт через «Внести» за дату плану — план сам іде в архів
  const nd = p.data.plan.date;
  await api(CAP, 'clubPlanSave', { teamId: tid, id: p.data.plan.id, date: nd, topic: 'Блудний син!', program: [{ kind: 'game', name: 'крокодил', desc: 'Те саме' }, { kind: 'game', name: 'Квач', desc: 'Хтось ловить, інші тікають' }] });
  await api(CAP, 'saveReport', { type: 'club', teamId: tid, mode: 'event', date: nd, teens: 11 });
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(p.data.archive.length === 2 && p.data.archive[0].date === nd && p.data.archive[0].report.teens === 11 && p.data.plan.date === plus(nd, 7), 'звіт через «Внести» → план сам в архіві');
  r = await api(CAP, 'clubPlanSave', { teamId: tid, id: 'старий', topic: 'x' }); ok(!r.ok, 'наш клуб: застарілий план не перезаписує');
  // план наступного клубу заповнили темою вже проведеного й дали звіт на ту саму дату — в архіві без дубля
  {
    const nA = p.data.archive.length, d0 = today;
    await api(CAP, 'clubPlanSave', { teamId: tid, id: p.data.plan.id, date: d0, topic: 'Блудний син (виправлено)' });
    r = await api(CAP, 'clubPlanDone', { teamId: tid, teens: 21, leaders: 6 });
    const q = await api(CAP, 'clubPage', { teamId: tid });
    const a0 = q.data.archive.filter((x) => x.date === d0);
    ok(r.ok && q.data.archive.length === nA && a0.length === 1 && a0[0].topic === 'Блудний син (виправлено)' && a0[0].report.teens === 21 && a0[0].program.length === 5 && q.data.plan.date === plus(nd, 7),
      'архів клубу: той самий тиждень — один запис, тему доповнено, програма лишилась; наступний — після останнього');
    // редагування запису в архіві
    r = await api(LEAD, 'clubPlanSave', Object.assign({}, a0[0], { teamId: tid, archId: a0[0].id, topic: 'Блудний син', preacher: 'Петро', roles: a0[0].roles.map((x) => ({ name: x.name, text: x.text, who: x.who.map((w) => w.id) })) }));
    const q2 = await api(CAP, 'clubPage', { teamId: tid });
    const e0 = q2.data.archive.filter((x) => x.id === a0[0].id)[0];
    ok(r.ok && e0 && e0.preacher === 'Петро' && e0.date === d0 && e0.report.teens === 21 && q2.data.plan.id === q.data.plan.id, 'архів клубу: зміст можна виправити, звіт і дата лишаються');
    p = q2;
  }
  // оцінка клубу і тематичний клуб
  ok(p.data.rate && p.data.rate.planId === p.data.archive[0].id && p.data.rate.games.length === 2, 'оцінити клуб: останній проведений, дві гри');
  r = await api(LEAD, 'clubRate', { teamId: tid, planId: p.data.rate.planId, club: 5, games: { 0: 5, 1: 3 }, note: 'Більше часу на гру' });
  ok(r.ok, 'оцінити клуб: лідер оцінив');
  r = await api(SUG, 'clubRate', { teamId: tid, planId: p.data.rate.planId, club: 4, games: { 0: 4 } });
  ok(r.ok, 'оцінити клуб: сахарок оцінив');
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(p.data.rate.n === 2 && p.data.rate.club === 4.5 && p.data.rate.gamesAvg['0'].avg === 4.5 && p.data.rate.notes.length === 1, 'оцінити клуб: середні й коментар бачить капітан');
  let ps = await api(SUG, 'clubPage', { teamId: tid });
  ok(ps.data.rate.mine.club === 4 && !ps.data.rate.notes.length, 'оцінити клуб: сахарок бачить свою оцінку, без чужих коментарів');
  r = await api(CAP, 'clubPlanSave', { teamId: tid, id: p.data.plan.id, date: p.data.plan.date, topic: 'Різдвяний клуб', special: 'christmas', program: [{ kind: 'game', name: 'Сніжки з паперу', desc: 'Кидаємо паперові сніжки в коло' }] });
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(r.ok && p.data.plan.special === 'christmas', 'тематичний клуб: Різдво');
  await api(CAP, 'saveReport', { type: 'club', teamId: tid, mode: 'event', date: p.data.plan.date, teens: 15 });
  await api(CAP, 'clubPage', { teamId: tid });
  p = await api(CAP, 'clubPage', { teamId: tid });
  await api(CAP, 'clubPlanSave', { teamId: tid, id: p.data.plan.id, date: p.data.plan.date, topic: 'Звичайний', program: [{ kind: 'game', name: 'qwerty123', desc: 'Якісь правила гри для перевірки' }] });
  await api(CAP, 'saveReport', { type: 'club', teamId: tid, mode: 'event', date: p.data.plan.date, teens: 12 });
  await api(CAP, 'clubPage', { teamId: tid });
  const bank = await api(SUG, 'ideaBank', {});
  const B = bank.data.items, has = (cat, t) => B.filter((x) => x.cat === cat && x.text.toLowerCase().replace(/[^а-яіїєґa-z ]/g, '') === t);
  ok(bank.ok && has('game', 'крокодил').length === 1 && !has('game', 'мафія').length && !B.some((x) => x.text === 'Х') && has('game', 'квач').length === 1, 'банк ідей: ігри без повторів і без незрозумілих (' + B.map((x) => x.cat + ':' + x.text).join(', ') + ')');
  ok(has('topic', 'блудний син').length === 1 && has('sermon', 'батько чекає').length === 1 && has('sermon', 'батько чекає')[0].desc === 'Лк 15:11-32' && has('song', 'way maker').length === 1 && B[0].team, 'банк ідей: теми, проповіді з місцем Біблії, пісні, назва команди');
  ok(has('game', 'сніжки з паперу').length === 1 && has('game', 'сніжки з паперу')[0].themes.indexOf('christmas') >= 0, 'банк ідей: ідеї тематичного клубу з темою');
  ok(has('game', 'крокодил')[0].rating > 0, 'банк ідей: оцінка гри ' + JSON.stringify(has('game', 'крокодил')[0]));
  ok(!B.some((x) => x.text === 'qwerty123'), 'банк ідей: підозріла гра не потрапила одразу');
  let sus = await api(VOVA, 'bankSuspects', {});
  const sx = sus.ok && sus.data.items.find((x) => x.text === 'qwerty123');
  ok(sx, 'підозрілі ідеї: є на модерації');
  ok(!(await api(SUG, 'bankSuspects', {})).ok, 'підозрілі ідеї: лише власник');
  await api(VOVA, 'bankModerate', { keys: [sx.key], op: 'ok' });
  ok((await api(SUG, 'ideaBank', {})).data.items.some((x) => x.text === 'qwerty123') && !(await api(VOVA, 'bankSuspects', {})).data.items.some((x) => x.text === 'qwerty123'), 'підозрілі ідеї: пропущено в банк');
}

// ── «Переглянути, як» (лише власник) ──
{
  const as = async (user, who, action, data) => (await req('/', { initData: initData(user), action, data, actAs: who })).json();
  let f = await api(VOVA, 'actAsFind', { q: 'лід' });
  ok(f.ok && f.data.list.some((x) => x.id === '5' && /Лідер/.test(x.role)) && !f.data.list.some((x) => x.id === '1'), 'переглянути як: пошук за імʼям (' + f.data.list.map((x) => x.name).join(', ') + ')');
  f = await api(CAP, 'actAsFind', { q: 'лід' }); ok(!f.ok, 'переглянути як: пошук лише для власника');
  let m = await as(VOVA, '5', 'me');
  ok(m.ok && m.data.user.id === '5' && m.data.actAs && m.data.actAs.id === '5' && !m.data.caps.isSuper, 'переглянути як: застосунок очима лідера');
  const before = (await api(LEAD, 'knownList', { teamId: capTeam.id })).data.length;
  r = await as(VOVA, '5', 'knownSave', { teamId: capTeam.id, item: { name: 'Нова Знайома' } });
  const after = await api(LEAD, 'knownList', { teamId: capTeam.id });
  ok(r.ok && after.data.length === before + 1, 'переглянути як: можна вносити зміни від імені людини');
  r = await as(CAP, '5', 'me'); ok(!r.ok && r.error === 'forbidden', 'переглянути як: іншим заборонено');
  r = await as(VOVA, '999999', 'me'); ok(!r.ok && r.error === 'act_as', 'переглянути як: невідома людина');
  r = await as(VOVA, '5', 'actAsFind', { q: 'кап' }); ok(!r.ok, 'переглянути як: зсередини режиму пошук недоступний');
}

{
  const o = await api(CAP, 'stats', { units: ['t:' + capTeam.id], cat: 'overview', period: 'custom', from: '2026-09-01', to: '2026-12-31' });
  const keys = (o.data.sections || []).map((x) => x.key);
  ok(o.ok && keys.indexOf('club') >= 0 && keys.indexOf('mg') >= 0 && keys.indexOf('known') >= 0 && keys.indexOf('overview') < 0 && o.data.sections.every((x) => x.kpis.length && Array.isArray(x.bars)), 'огляд: коротко по кожному розділу (' + keys.join(', ') + ')');
}

{
  let b = await api(VOVA, 'ideaBank', {});
  const it = b.data.items[0], n = b.data.items.length;
  ok(b.data.canDel && it && it.key, 'банк ідей: власник може прибирати');
  r = await api(CAP, 'ideaBankDel', { keys: [it.key] }); ok(!r.ok, 'банк ідей: іншим прибирати не можна');
  ok(!(await api(CAP, 'ideaBank', {})).data.canDel, 'банк ідей: у капітана немає галочок');
  r = await api(VOVA, 'ideaBankDel', { keys: [it.key] });
  b = await api(CAP, 'ideaBank', {});
  ok(r.ok && b.data.items.length === n - 1 && !b.data.items.some((x) => x.key === it.key), 'банк ідей: вибране прибрано для всіх');
}

// ── архів видалень ──
{
  let a = await api(VOVA, 'trashList', {});
  const n = (k) => (a.data.cats.find((x) => x.key === k) || {}).n || 0;
  ok(a.ok && n('ideas') >= 3 && n('bank') >= 1 && n('reports') >= 0, 'архів видалень: кошик ідей і банк потрапили в архів (' + a.data.cats.filter((x) => x.n).map((x) => x.key + ':' + x.n).join(', ') + ')');
  r = await api(CAP, 'trashList', {}); ok(!r.ok, 'архів видалень: бачить лише власник');
{
  const tid = capTeam.id;
  let p = await api(CAP, 'clubPage', { teamId: tid });
  const last = p.data.archive[p.data.archive.length - 1];
  let r = await api(SUG, 'clubPlanDel', { teamId: tid, id: last.id }); ok(!r.ok, 'архів клубу: сахарок не прибирає');
  r = await api(CAP, 'clubPlanDel', { teamId: tid, id: last.id });
  p = await api(CAP, 'clubPage', { teamId: tid });
  ok(r.ok && !p.data.archive.some((x) => x.id === last.id) && (await api(VOVA, 'trashList', { cat: 'plans' })).data.cats.find((x) => x.key === 'plans').n === 1, 'архів клубу: капітан прибрав запис (в архів видалень)');
  // «Я був(ла) на клубі»: автор звіту відмічає себе сам
  r = await api(CAP, 'saveReport', { type: 'club', teamId: tid, mode: 'event', teens: 4, iWas: false });
  ok(r.ok && !r.data.myWeek.items.find((x) => x.key === 'club').on, 'клуб: вніс звіт, але не був — у «Мій тиждень» не відмічено');
  r = await api(CAP, 'saveReport', { type: 'club', teamId: tid, mode: 'event', teens: 5, iWas: true });
  ok(r.ok && r.data.myWeek.items.find((x) => x.key === 'club').on, 'клуб: вніс звіт і був — відмічено');
  // знані: підлітка з команди — у свій список зі своїм етапом
  const kl = (await api(CAP, 'knownList', { units: ['t:' + tid] })).data;
  const mineBefore = (await api(CAP, 'knownList', { mine: true })).data.map((x) => x.id);
  const kx = kl.find((x) => mineBefore.indexOf(x.id) < 0) || kl[0];
  r = await api(CAP, 'knownMy', { ids: [kx.id], stage: 'friends' });
  let mm = (await api(CAP, 'knownList', { mine: true })).data.find((x) => x.id === kx.id);
  const tm = (await api(CAP, 'knownList', { units: ['t:' + tid] })).data.find((x) => x.id === kx.id);
  ok(r.ok && mm && mm.stage === 'friends' && mm.link && tm.stage === kx.stage && tm.myStage === 'friends', 'знані: додано в «Мій список» зі своїм етапом, у команді етап не змінився');
  await api(VOVA, 'knownMy', { ids: [kx.id], stage: 'meet' });
  const tm2 = (await api(CAP, 'knownList', { units: ['t:' + tid] })).data.find((x) => x.id === kx.id);
  ok(tm2.mates.length === 2 && tm2.mates[0].me && tm2.mates.some((x) => !x.me && x.stage === 'meet'), 'знані: у команді видно всіх, хто з підлітком контактує (' + JSON.stringify(tm2.mates) + ')');
  r = await api(CAP, 'knownMy', { ids: [kx.id], stage: '' });
  mm = (await api(CAP, 'knownList', { mine: true })).data.find((x) => x.id === kx.id);
  ok(r.ok && (!mm || !mm.link), 'знані: прибрано з «Мого списку»');
}
  const kl = await api(LEAD, 'knownList', { teamId: capTeam.id });
  const kx = kl.data.find((x) => x.name === 'Нова Знайома');
  r = await api(LEAD, 'knownArchive', { teamId: capTeam.id, id: kx && kx.id });
  a = await api(VOVA, 'trashList', { cat: 'known' });
  ok(r.ok && a.data.rows[0] && a.data.rows[0].title === 'Нова Знайома' && a.data.rows[0].by && a.data.rows.every((x) => x.cat === 'known') && /"name":"Нова Знайома"/.test(a.data.rows[0].data), 'архів видалень: знаний з усіма даними, хто й коли');
}

// ── адмінка: усі розсилки ──
{
  const b = await api(VOVA, 'bcAll', {});
  const kinds = (b.data.list || []).map((x) => x.kind);
  ok(b.ok && b.data.list.length && b.data.list.every((x) => x.author && x.created && x.text) && kinds.indexOf('task') >= 0 && kinds.indexOf('poll') >= 0 && (kinds.indexOf('bc') >= 0 || kinds.indexOf('bot') >= 0),
    'адмінка: розсилки з автором, датою й текстом (' + uniqK(kinds) + ')');
  r = await api(CAP, 'bcAll', {}); ok(!r.ok, 'адмінка: розсилки бачить лише власник');
  const bt = await api(VOVA, 'bcAll', { kind: 'task' });
  ok(bt.data.list.length && bt.data.list.every((x) => x.kind === 'task'), 'адмінка: фільтр за видом');
}
function uniqK(a) { return [...new Set(a)].join(', '); }

// ── статистика йде за людиною ──
{
  const nt = (await api(VOVA, 'teamSave', { areaId: 'a1', name: 'Нова команда Лідера' })).data;
  const ntId = nt.id || (nt.team && nt.team.id);
  await api(LEAD, 'knownSave', { teamId: capTeam.id, item: { name: 'Тест Перехід' } });
  await api(LEAD, 'saveReport', { type: 'mg', teamId: capTeam.id, mode: 'week', teens: 7, topic: 'Перехід' });
  const myBefore = (await api(LEAD, 'myStats', { period: 'all' })).data.kpi;
  const ids = (await api(LEAD, 'me')).data.roles.filter((x) => x.unitId === capTeam.id && x.status === 'активна').map((x) => x.id);
  r = await api(CAP, 'memberRemove', { roleIds: ids });
  const capKnown = (await api(CAP, 'knownList', { teamId: capTeam.id })).data.map((x) => x.name);
  const myAfter = (await api(LEAD, 'myStats', { period: 'all' })).data.kpi;
  ok(r.ok && capKnown.indexOf('Тест Перехід') < 0 && JSON.stringify(myAfter) === JSON.stringify(myBefore), 'видалили з команди: доступ і дані йдуть з людиною, її статистика ціла');
  // лідер ще в іншій команді — дані пішли туди; прибираємо й звідти, тоді дані лишаються лише з людиною
  const other = (await api(LEAD, 'me')).data.roles.filter((x) => x.level === 'team' && x.status === 'активна');
  const otherKnown = other.length ? (await api(VOVA, 'knownList', { teamId: other[0].unitId })).data.map((x) => x.name) : [];
  ok(!other.length || otherKnown.indexOf('Тест Перехід') >= 0, 'людина ще в іншій команді — її знані перейшли туди');
  if (other.length) await api(VOVA, 'memberRemove', { roleIds: other.map((x) => x.id) });
  r = await api(VOVA, 'roleGrant', { tgId: '5', key: 'LEADER', unit: 't:' + ntId });
  const newKnown = (await api(VOVA, 'knownList', { teamId: ntId })).data.map((x) => x.name);
  const st = await api(VOVA, 'stats', { units: ['t:' + ntId], cat: 'mg', period: 'custom', from: '2020-01-01', to: '2030-01-01' });
  ok(r.ok && newKnown.indexOf('Тест Перехід') >= 0 && st.ok && Number(st.data.kpis[0].v) >= 1, 'нова команда: уся статистика людини перейшла туди (' + newKnown.length + ' знаних, МГ ' + (st.data && st.data.kpis[0].v) + ')');
}
// людина з іншого регіону пропонує нову ерію й команду — ерія зʼявляється лише після підтвердження
{
  const NEWA = { id: 601, first_name: 'Нова', last_name: 'Ерія' }, NEWB = { id: 602, first_name: 'Друга' };
  sent.length = 0;
  r = await api(NEWA, 'register', { name: 'Нова Ерія', roles: ['LEADER'], regionId: 'r1', newAreaName: 'Хмельницький', newTeamName: 'Світанок' });
  let st = (await api(VOVA, 'me')).data.structure;
  ok(r.ok && r.data.status === 'pending' && r.data.proposed.length === 2 && !st.areas.some((a) => a.name === 'Хмельницький') && !st.teams.some((t) => t.name === 'Світанок'), 'нова ерія: запропонована, у структурі ще немає');
  ok(sent.some((x) => x.chat_id === '1' && /Пропонує додати: нова ерія «Хмельницький»/.test(x.text)), 'нова ерія: власнику прийшло повідомлення');
  let q = (await api(VOVA, 'requests')).data.find((x) => x.tgId === '601');
  ok(q && q.roles[0].proposed.length === 2 && q.roles[0].unitPath === 'Хмельницький', 'нова ерія: у заявках видно, що пропонує ' + JSON.stringify(q && q.roles));
  await api(VOVA, 'decide', { roleIds: q.roles.map((x) => x.id), approve: true });
  st = (await api(VOVA, 'me')).data.structure;
  const na = st.areas.find((a) => a.name === 'Хмельницький');
  ok(na && na.regionId === 'r1' && st.teams.some((t) => t.name === 'Світанок' && t.areaId === na.id) && (await api(NEWA, 'me')).data.status === 'active', 'нова ерія: підтвердив — створено ерію, команду й роль');
  // відхилено — запропонована ерія зникає
  r = await api(NEWB, 'register', { name: 'Друга Людина', roles: ['LEADER'], regionId: 'r1', newAreaName: 'Рівне', newTeamName: 'Ранок' });
  q = (await api(VOVA, 'requests')).data.find((x) => x.tgId === '602');
  await api(VOVA, 'decide', { roleIds: q.roles.map((x) => x.id), approve: false });
  r = await api(NEWB, 'register', { name: 'Друга Людина', roles: ['LEADER'], regionId: 'r1', newAreaName: 'Рівне', newTeamName: 'Ранок' });
  q = (await api(VOVA, 'requests')).data.find((x) => x.tgId === '602');
  ok(q && q.roles[0].proposed.length === 2, 'нова ерія: після відмови можна запропонувати знову (стара прибрана)');
  await api(VOVA, 'decide', { roleIds: q.roles.map((x) => x.id), approve: false });
  ok(!(await api(VOVA, 'me')).data.structure.areas.some((a) => a.name === 'Рівне'), 'нова ерія: відхилено — у структурі не зʼявилась');
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL OK');
// cron at 9:05 Kyiv today, weekly reminder set to today 9h
const DAYS = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
const kd = T.kyivDay(new Date());
const dow = new Date(kd + 'T12:00:00Z').getUTCDay();
await admin('import', { settings: [{ key: 'REMINDER_DAY', value: DAYS[dow] }, { key: 'REMINDER_HOUR', value: '9' }] });
// 09:05 Kyiv = find UTC by trying offsets
let ts; for (const off of [2, 3]) { const d = new Date(kd + 'T' + String(9 - off).padStart(2, '0') + ':05:00Z'); if (new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hour:'2-digit',hour12:false}).format(d) === '09') ts = d.getTime(); }
sent.length = 0;
await W.scheduled({ scheduledTime: ts }, env, ectx); await Promise.all(waits.splice(0));
const rem = sent.filter((s) => /Нагадування/.test(s.text || ''));
const evr = sent.filter((s) => /Табір/.test(s.text || ''));
console.log('   тижневих нагадувань:', rem.length, rem.map((s) => s.chat_id).join(','), '| про подію:', evr.length);
const capMsg = rem.find((s) => s.chat_id === '4');
ok(!capMsg && !rem.some((s) => /Мала група|Контактна/.test(s.text)) && rem.every((s) => /Клуб/.test(s.text)), 'тижневе нагадування: лише клуб, і лише якщо не здано');
ok(evr.length === 0, 'за 3 дні до події не нагадуємо — лише за 1 день');
// ── мої останні внесені: виправити й видалити ──
{
  let r = await api(LEAD, 'saveReport', { type: 'mg', mode: 'event', date: T.kyivDay(new Date()), teens: 3, newT: 0, leaders: 1, topic: 'Тест-виправлення' });
  r = await api(LEAD, 'myReports', {});
  const m = r.data.find((x) => x.topic === 'Тест-виправлення');
  ok(r.ok && m && m.teens === 3 && m.canEdit, 'мої внесені: мала група в списку');
  r = await api(LEAD, 'reportEdit', { id: m.id, mode: 'event', date: m.date, teens: 7, newT: 2, leaders: 2, topic: 'Тест-виправлено', note: 'ok' });
  ok(r.ok, 'мої внесені: виправив');
  r = await api(LEAD, 'myReports', {});
  const m2 = r.data.find((x) => x.id === m.id);
  ok(m2 && m2.teens === 7 && m2.newT === 2 && m2.topic === 'Тест-виправлено', 'мої внесені: зміни збереглись');
  r = await api(SUG, 'reportEdit', { id: m.id, teens: 1 });
  ok(!r.ok, 'мої внесені: чужий запис не змінити');
  r = await api(LEAD, 'reportDelete', { id: m.id });
  r = await api(LEAD, 'myReports', {});
  ok(!r.data.some((x) => x.id === m.id), 'мої внесені: видалив');
}

// ── питання до запису у звіті ──
{
  await api(LEAD, 'saveReport', { type: 'kr', mode: 'event', date: T.kyivDay(new Date()), hours: 24 });
  const st = await api(VOVA, 'stats', { units: ['nat'], cat: 'kr' });
  const rec = (st.data.recent || []).find((x) => x.type === 'kr' && x.hours === 24);
  ok(rec && rec.canAsk && rec.id, 'питання: вища роль може спитати про 24 год КР ' + JSON.stringify((st.data.recent || []).slice(0, 3)) + JSON.stringify(st.error || ''));
    sent.length = 0;
  let r = await api(VOVA, 'reportAsk', { id: rec.id, text: 'Чи точно 24 години?' });
  ok(r.ok && sent.some((m) => /питання щодо твого запису/.test(m.text) && /24 год/.test(m.text)), 'питання: надіслано автору в бот');
  r = await api(SUG, 'reportAsk', { id: rec.id, text: 'А правда?' });
  ok(!r.ok, 'питання: нижча роль не питає');
  r = await api(LEAD, 'myReports', {});
  const g = r.data.find((x) => x.id === rec.id || (x.questions || []).length);
  ok(g && g.questions.length === 1 && g.questions[0].text === 'Чи точно 24 години?', 'питання: автор бачить питання біля запису');
  sent.length = 0;
  r = await api(LEAD, 'reportAnswer', { id: g.questions[0].id, text: 'Так, це був табір' });
  ok(r.ok && sent.some((m) => /відповідає на твоє питання/.test(m.text)), 'питання: відповідь полетіла тому, хто питав');
  const gone = (await api(LEAD, 'myReports', {})).data.find((x) => x.type === 'kr' && x.hours === 24);
  if (gone) await api(LEAD, 'reportDelete', { id: gone.id });
}

// ── MCP: підключити свій ШІ ──
{
  let r = await api(LEAD, 'mcpKey', { op: 'new' });
  const key = r.data && r.data.key;
  ok(r.ok && /^yl_/.test(key), 'MCP: ключ створено');
  const rpc = async (k, method, params, id) => (await req('/mcp/' + k, { jsonrpc: '2.0', id: id == null ? 1 : id, method: method, params: params || {} })).json();
  let x = await rpc(key, 'initialize', { protocolVersion: '2025-06-18' });
  ok(x.result && x.result.serverInfo.name === 'MyYL', 'MCP: initialize');
  x = await rpc(key, 'tools/list');
  ok(x.result && x.result.tools.some((t) => t.name === 'add_report') && x.result.tools.length >= 10, 'MCP: список інструментів');
  x = await rpc(key, 'tools/call', { name: 'my_info', arguments: {} });
  ok(x.result && /Користувач:/.test(x.result.content[0].text), 'MCP: my_info');
  x = await rpc(key, 'tools/call', { name: 'add_report', arguments: { type: 'mg', teens: 4, new_teens: 1, topic: 'Через ШІ' } });
  ok(x.result && !x.result.isError && /Внесено/.test(x.result.content[0].text), 'MCP: внесено малу групу ' + JSON.stringify(x.result && x.result.content));
  r = await api(LEAD, 'myReports', {});
  ok(r.data.some((y) => y.topic === 'Через ШІ'), 'MCP: звіт видно в застосунку');
  x = await rpc(key, 'tools/call', { name: 'add_report', arguments: { type: 'mg' } });
  ok(x.result && x.result.isError, 'MCP: без кількості — перепитує');
  x = await rpc(key, 'tools/call', { name: 'add_known', arguments: { names: ['Тест Шіенко'], stage: 'friends' } });
  ok(x.result && !x.result.isError, 'MCP: додано знаного ' + JSON.stringify(x.result && x.result.content));
  x = await rpc(key, 'tools/call', { name: 'my_known', arguments: {} });
  ok(/Тест Шіенко — Дружимо/.test(x.result.content[0].text), 'MCP: знаний у моєму списку');
  const del = (await api(LEAD, 'knownList', { mine: true })).data.find((y) => y.name === 'Тест Шіенко');
  if (del) await api(LEAD, 'knownMany', { ids: [del.id], op: 'archive' });
  const gone = (await api(LEAD, 'myReports', {})).data.find((y) => y.topic === 'Через ШІ');
  if (gone) await api(LEAD, 'reportDelete', { id: gone.id });
  const tmN = (await api(LEAD, 'mcpInfo', {})).data.teams[0].name;
  x = await rpc(key, 'tools/call', { name: 'edit_club_plan', arguments: { team: tmN, topic: 'Тема від ШІ', special: 'thanks' } });
  ok(x.result && !x.result.isError, 'MCP: план клубу змінено ' + JSON.stringify(x.result && x.result.content));
  x = await rpc(key, 'tools/call', { name: 'set_club_program', arguments: { team: tmN, items: [{ kind: 'game', name: 'Крокодил', desc: 'Показуємо слова без слів' }, { kind: 'song', name: 'Way Maker' }] } });
  ok(x.result && /1\. Крокодил; 2\. Way Maker/.test(x.result.content[0].text), 'MCP: програма клубу');
  x = await rpc(key, 'tools/call', { name: 'assign_club_role', arguments: { team: tmN, role: 'Ведучий', people: ['Лід Ер'] } });
  ok(x.result && /Ведучий»: Лід Ер/.test(x.result.content[0].text), 'MCP: роль у клубі ' + JSON.stringify(x.result && x.result.content));
  x = await rpc(key, 'tools/call', { name: 'club_plan', arguments: { team: tmN } });
  ok(/Тема від ШІ/.test(x.result.content[0].text) && /Ведучий — Лід Ер/.test(x.result.content[0].text) && /Крокодил/.test(x.result.content[0].text), 'MCP: план видно з усіма змінами');
  r = await api(LEAD, 'mcpKey', { op: 'revoke' });
  x = await rpc(key, 'tools/list');
  ok(x.error && /недійсний/.test(x.error.message), 'MCP: відкликаний ключ не працює');
  x = await rpc('yl_bad', 'tools/list');
  ok(x.error, 'MCP: чужий ключ не працює');
}

// ── картка команди ──
{
  let r = await api(CAP, 'teamCardSave', { teamId: capTeam.id, founded: '2019', phase: 'growing', info: { day: 'Пʼятниця', time: '18:00', place: 'Школа №5', note: 'Перша команда в місті' } });
  ok(r.ok, 'капітан заповнив картку');
  r = await api(SUG, 'teamCard', { teamId: capTeam.id });
  ok(r.ok && r.data.founded === '2019' && r.data.phase === 'growing' && r.data.info.place === 'Школа №5' && r.data.years >= 7 && !r.data.canEdit, 'сахарок бачить картку, але не редагує');
  r = await api(SUG, 'teamCardSave', { teamId: capTeam.id, phase: 'paused' });
  ok(!r.ok, 'сахарок не змінює картку');
  r = await api(CAP, 'teamCardSave', { teamId: capTeam.id, founded: '1800' });
  ok(!r.ok, 'неправильний рік');
}
console.log(fails ? fails + ' FAILED' : 'ALL OK (cron)');
if (fails) process.exit(1);
