const fs = require('fs');
const { JSDOM } = require('jsdom');
const code = fs.readFileSync(__dirname + '/../js/forum.js', 'utf8');

let failures = 0;
function check(name, cond) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) failures++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function scenario(name, payloadData, afterReadData) {
  const calls = [];
  const dom = new JSDOM(`<!doctype html><html><head></head><body>
    <script id="flarum-json-payload" type="application/json">{"session":{"csrfToken":"tok"}}</script>
    <div class="DiscussionPage-stream"><div class="PostStream"><article>post</article></div></div>
    </body></html>`, { url: 'https://example.test/d/48-slug', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (path, opts) => {
    calls.push({ path, method: (opts && opts.method) || 'GET' });
    const data = path.endsWith('/read') && afterReadData ? afterReadData : payloadData;
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
  };
  dom.window.confirm = () => true;
  dom.window.eval(code.replace('module.exports = {};', ''));
  await sleep(120);
  return { dom, calls, html: () => (dom.window.document.getElementById('ar-root') || {}).innerHTML || '' };
}

const base = { enabled: true, discussion_id: 48, is_announcement: true, can_manage: false,
  logged_in: false, is_certified: false, my_read: false, is_publisher: false,
  publisher_label: '物业小王', announced_at: '2026-12-27 21:30',
  read_count: 1, total_residents: 3,
  readers: [{ label: '张三', read_at: '2026-12-27 21:31' }], unread: null,
  meeting_enabled: true, accounts_enabled: true,
  in_meeting_board: true, in_accounts_board: true, meeting: null, accounts: null };

(async () => {
  // Guest viewing announcement
  let s = await scenario('guest', base);
  check('guest sees card + count', s.html().includes('公告') && s.html().includes('已读 1 / 3 人'));
  check('guest sees nickname reader', s.html().includes('张三'));
  check('guest no unread section', !s.html().includes('催办名单'));
  check('guest no mark/unmark button', !s.html().includes('设为公告') && !s.html().includes('取消公告'));
  check('guest no read POST', !s.calls.some(c => c.path.endsWith('/read')));

  // Certified resident opens -> auto read POST, then shows my_read
  const cert = { ...base, logged_in: true, is_certified: true,
    readers: [{ label: '41栋四单元401 · 张三', read_at: '2026-12-27 21:31' }] };
  const certAfter = { ...cert, my_read: true, read_count: 2,
    readers: [...cert.readers, { label: '42栋三单元502 · 李四', read_at: '2026-12-27 21:32' }] };
  s = await scenario('certified', cert, certAfter);
  check('certified auto POST read on open', s.calls.some(c => c.method === 'POST' && c.path === '/api/hooey/announcement/48/read'));
  check('certified sees room+nickname + count 2', s.html().includes('42栋三单元502 · 李四') && s.html().includes('已读 2 / 3 人'));
  check('certified sees 我已读', s.html().includes('我已读'));

  // Uncertified member: no auto read
  s = await scenario('uncertified', { ...base, logged_in: true, is_certified: false });
  check('uncertified no read POST', !s.calls.some(c => c.path.endsWith('/read')));
  check('uncertified hint shown', s.html().includes('认证住户打开即记已读'));

  // Manager on non-announcement: mark button; click toggles
  const mgr = { ...base, is_announcement: false, can_manage: true, logged_in: true, read_count: 0, readers: [] };
  s = await scenario('manager', mgr);
  check('manager sees 设为公告', s.html().includes('设为公告'));

  // Plain member on non-announcement: nothing
  s = await scenario('member', { ...mgr, can_manage: false });
  check('plain member sees nothing', s.html() === '');

  // Publisher: unread list + copy button + unmark
  const pub = { ...base, can_manage: true, logged_in: true, is_publisher: true,
    unread: [{ label: '42栋三单元502 · 李四' }, { label: '41栋四单元403 · 王五' }] };
  s = await scenario('publisher', pub);
  check('publisher sees unread list', s.html().includes('催办名单（未读 2 人') && s.html().includes('王五'));
  check('publisher sees copy + unmark', s.html().includes('复制未读名单') && s.html().includes('取消公告'));

  // Disabled: nothing
  s = await scenario('disabled', { enabled: false, discussion_id: 48 });
  check('disabled renders nothing', s.html() === '');


  // Meeting minutes card + accounts card with totals
  const both = { ...base, is_announcement: false, read_count: 0, readers: [],
    meeting: { date: '2026-12-20', attendees: '业委会成员5人', resolutions: '1. 通过预算\n2. 选聘审计' },
    accounts: { period: '2026年12月', opening_balance: '1000.00', income_total: '1500.00',
      expense_total: '500.00', balance: '2000.00',
      items: [ { kind: 'income', label: '物业费', amount: '1500.00' },
               { kind: 'expense', label: '电梯维保', amount: '500.00' } ] } };
  s = await scenario('both', both);
  check('meeting badge+date+attendees+resolutions', s.html().includes('会议纪要') && s.html().includes('2026-12-20')
    && s.html().includes('业委会成员5人') && s.html().includes('通过预算'));
  check('meeting archive link', s.html().includes('href="/meetings"'));
  check('accounts badge+period+items', s.html().includes('公共账目') && s.html().includes('2026年12月')
    && s.html().includes('物业费') && s.html().includes('电梯维保'));
  check('accounts totals+balance', s.html().includes('¥1,500.00') && s.html().includes('¥500.00')
    && s.html().includes('上期结余') && s.html().includes('¥2,000.00'));
  check('accounts list link', s.html().includes('href="/accounts"'));
  check('guest no edit buttons', !s.html().includes('ar-meeting-edit') && !s.html().includes('ar-accounts-edit'));

  // Manager in board, unmarked: mark buttons; outside board: none
  s = await scenario('mgr-board', { ...both, meeting: null, accounts: null, can_manage: true, logged_in: true });
  check('manager sees mark meeting+accounts', s.html().includes('标记会议纪要') && s.html().includes('标记公共账目'));
  s = await scenario('mgr-outside', { ...both, meeting: null, accounts: null, can_manage: true, logged_in: true,
    in_meeting_board: false, in_accounts_board: false });
  check('outside board no mark buttons', !s.html().includes('标记会议纪要') && !s.html().includes('标记公共账目'));
  s = await scenario('member-board', { ...both, meeting: null, accounts: null, can_manage: false, logged_in: true });
  check('plain member no mark buttons', !s.html().includes('标记会议纪要') && !s.html().includes('标记公共账目'));

  // Manager opens meeting form, saves -> POST meeting with fields
  s = await scenario('mgr-form', { ...both, meeting: null, accounts: null, can_manage: true, logged_in: true });
  s.dom.window.document.getElementById('ar-meeting-mark').click();
  await sleep(30);
  check('meeting form fields', !!s.dom.window.document.getElementById('ar-meeting-date')
    && !!s.dom.window.document.getElementById('ar-meeting-resolutions'));
  s.dom.window.document.getElementById('ar-meeting-date').value = '2026-12-21';
  s.dom.window.document.getElementById('ar-meeting-attendees').value = '5人';
  s.dom.window.document.getElementById('ar-meeting-resolutions').value = '通过预算';
  s.dom.window.document.getElementById('ar-meeting-save').click();
  await sleep(30);
  check('meeting save POST', s.calls.some(c => c.method === 'POST' && c.path === '/api/hooey/announcement/48/meeting'));

  // Manager opens accounts form, bad line alerts, good lines POST
  let alerted = '';
  s.dom.window.alert = m => { alerted = m; };
  s.dom.window.document.getElementById('ar-accounts-mark').click();
  await sleep(30);
  s.dom.window.document.getElementById('ar-accounts-items').value = '乱写一行';
  s.dom.window.document.getElementById('ar-accounts-save').click();
  await sleep(30);
  check('accounts bad line alerts, no POST', alerted.includes('第 1 行') && !s.calls.some(c => c.path.endsWith('/accounts')));
  s.dom.window.document.getElementById('ar-accounts-period').value = '2026年12月';
  s.dom.window.document.getElementById('ar-accounts-opening').value = '1000';
  s.dom.window.document.getElementById('ar-accounts-items').value = '收入|物业费|1500\n支出|电梯维保|500';
  s.dom.window.document.getElementById('ar-accounts-save').click();
  await sleep(30);
  check('accounts save POST', s.calls.some(c => c.method === 'POST' && c.path === '/api/hooey/announcement/48/accounts'));

  // Archive list pages render via route component registration is SPA-only;
  // here verify list API shape handling by direct page container is covered
  // in live API tests. Disabled features hide cards:
  s = await scenario('features-off', { ...both, meeting_enabled: false, accounts_enabled: false,
    meeting: null, accounts: null });
  check('features off: no cards', !s.html().includes('会议纪要') && !s.html().includes('公共账目'));


  // Archive list pages (/meetings, /accounts) via SPA route registration
  async function listScenario(pathname, listData) {
    const dom = new JSDOM(`<!doctype html><html><head></head><body>
      <script id="flarum-json-payload" type="application/json">{"session":{"csrfToken":"tok"}}</script>
      <div id="page"></div></body></html>`,
      { url: 'https://example.test' + pathname, runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.fetch = () => Promise.resolve({ ok: true, status: 200,
      json: () => Promise.resolve({ data: listData }) });
    let initializer = null;
    const app = { initializers: { add: (name, fn) => { initializer = fn; } }, routes: {} };
    class Comp {}
    dom.window.flarum = { reg: { get: (ns, name) => name === 'forum/app' ? app : Comp } };
    dom.window.m = (tag, attrs) => { attrs.oncreate({ dom: dom.window.document.getElementById('page') }); return {}; };
    dom.window.eval(code.replace('module.exports = {};', ''));
    initializer();
    const route = Object.values(app.routes).find(r => r.path === pathname);
    const page = new route.component();
    page.view();
    await sleep(80);
    return dom.window.document.getElementById('page').innerHTML;
  }
  let listHtml = await listScenario('/meetings', { enabled: true, items: [
    { discussion_id: 9, title: '第二次会议', url: '/d/9-x', tags: ['业委会筹备'],
      date: '2026-12-20', attendees: '5人', resolutions: '通过预算' },
    { discussion_id: 8, title: '第一次会议', url: '/d/8-y', tags: ['小区议事'],
      date: '2026-12-10', attendees: '', resolutions: '成立筹备组' } ] });
  check('meetings page title+items+links', listHtml.includes('会议纪要') && listHtml.includes('第二次会议')
    && listHtml.includes('href="/d/9-x"') && listHtml.includes('通过预算'));
  check('meetings page order preserved (date desc from API)',
    listHtml.indexOf('第二次会议') < listHtml.indexOf('第一次会议'));
  listHtml = await listScenario('/accounts', { enabled: true, items: [
    { discussion_id: 9, title: '12月账目', url: '/d/9-x', tags: ['小区议事'], period: '2026年12月',
      opening_balance: '1000.00', income_total: '1500.00', expense_total: '500.00', balance: '2000.00',
      items: [{ kind: 'income', label: '物业费', amount: '1500.00' }] } ] });
  check('accounts page title+totals+detail', listHtml.includes('公共账目') && listHtml.includes('12月账目')
    && listHtml.includes('¥2,000.00') && listHtml.includes('物业费'));
  listHtml = await listScenario('/meetings', { enabled: true, items: [] });
  check('meetings page empty', listHtml.includes('暂无会议纪要'));


  // Ledger page (/ledger): summary, chips, overdue, follow, manager form
  const ledgerData = { enabled: true, can_manage: true, logged_in: true, is_certified: true,
    categories: ['电梯', '公区', '门禁', '绿化', '其他'],
    statuses: [ { key: 'pending', label: '待回复' }, { key: 'replied', label: '已回复' },
      { key: 'fixing', label: '整改中' }, { key: 'done', label: '已完成' }, { key: 'overdue', label: '逾期' } ],
    overdue_days: 7, summary: { total: 2, open: 2, overdue: 1, done: 0 }, by_category: { '电梯': 1, '公区': 1 },
    items: [
      { id: 2, title: '电梯异常登记', category: '电梯', status: 'pending', status_label: '待回复',
        display_status: 'overdue', display_status_label: '逾期', overdue: true,
        responsible: '', deadline: '', progress: '', discussion_id: 35,
        evidence: { discussion_id: 35, title: '电梯异常登记帖', url: '/d/35-x' },
        follow_count: 3, following: false, created_at: '2026-12-20 10:00', updated_at: '2026-12-20 10:00' },
      { id: 1, title: '公区照明', category: '公区', status: 'fixing', status_label: '整改中',
        display_status: 'fixing', display_status_label: '整改中', overdue: false,
        responsible: '物业服务', deadline: '2027-01-05', progress: '已派单', discussion_id: 32,
        evidence: { discussion_id: 32, title: '公区问题帖', url: '/d/32-y' },
        follow_count: 1, following: true, created_at: '2026-12-21 10:00', updated_at: '2026-12-27 10:00' } ] };
  let ledgerHtml = await listScenario('/ledger', ledgerData);
  check('ledger summary+overdue badge', ledgerHtml.includes('共 2 条') && ledgerHtml.includes('逾期 1')
    && ledgerHtml.includes('ar-badge-ledger-overdue'));
  check('ledger items+evidence+responsible+deadline', ledgerHtml.includes('电梯异常登记')
    && ledgerHtml.includes('href="/d/35-x"') && ledgerHtml.includes('责任方：物业服务')
    && ledgerHtml.includes('承诺期限：2027-01-05') && ledgerHtml.includes('最新进展：</b>已派单'));
  check('ledger follow states+count', ledgerHtml.includes('关注 3 人')
    && ledgerHtml.includes('data-lg-follow="2"') && ledgerHtml.includes('已关注'));
  check('ledger manager new+edit, category/status chips', ledgerHtml.includes('新建条目')
    && ledgerHtml.includes('data-lg-edit="2"') && ledgerHtml.includes('data-lg-cat="门禁"')
    && ledgerHtml.includes('data-lg-status="overdue"'));
  check('ledger no invented responsible for seed-like entry',
    (ledgerHtml.match(/责任方：/g) || []).length === 1);
  ledgerHtml = await listScenario('/ledger', { ...ledgerData, can_manage: false, is_certified: false,
    logged_in: false, items: ledgerData.items.map(i => ({ ...i, following: false })) });
  check('ledger guest: no new/edit, login hint', !ledgerHtml.includes('新建条目')
    && !ledgerHtml.includes('data-lg-edit') && ledgerHtml.includes('登录后可关注'));

  // Weekly page (/weekly): sections, share card, invite link rules
  const weeklyData = { enabled: true, days: 7, range_start: '2026-12-22', range_end: '2026-12-28',
    invite_url: '', wechat_origin: 'https://api.example.test', ledger_enabled: true,
    counts: { posts: 5, announcements: 1, ledger_updates: 1, repairs: 2, activities: 1, group_buys: 3 },
    posts: [ { discussion_id: 50, title: '新帖一', url: '/d/50-a', comment_count: 2, created_at: '2026-12-27 09:00' } ],
    announcements: [ { discussion_id: 49, title: '停水公告', url: '/d/49-b', announced_at: '2026-12-26 09:00' } ],
    ledger_summary: { total: 2, open: 2, overdue: 1, done: 0 },
    ledger: [ { entry_id: 2, title: '电梯异常登记', category: '电梯', display_status: 'overdue',
      display_status_label: '逾期', progress: '', updated_at: '2026-12-27 10:00', url: '/ledger' } ],
    repairs: [ { discussion_id: 48, title: '楼道灯维修', url: '/d/48-c', status: 'processing',
      status_label: '处理中', updated_at: '2026-12-27 11:00' } ],
    activities: [ { discussion_id: 47, title: '周末活动', url: '/d/47-d', activity_date: '2027-01-02',
      activity_time: '10:00', capacity: 20, signup_count: 6 } ],
    group_buys: [ { discussion_id: 46, title: '团购大米', url: '/d/46-e', price: '59.00', unit: '/袋',
      min_people: 10, deadline: '2026-12-31', joined_people: 12, joined_quantity: 15 } ] };
  let weeklyHtml = await listScenario('/weekly', weeklyData);
  check('weekly range+copy button', weeklyHtml.includes('2026-12-22') && weeklyHtml.includes('复制微信文案'));
  check('weekly sections', weeklyHtml.includes('公告（1）') && weeklyHtml.includes('停水公告')
    && weeklyHtml.includes('新帖（5）') && weeklyHtml.includes('维修（2）') && weeklyHtml.includes('处理中')
    && weeklyHtml.includes('近期活动（1）') && weeklyHtml.includes('已报名 6/20')
    && weeklyHtml.includes('团购热门（3）') && weeklyHtml.includes('已参团 12 人'));
  check('weekly ledger summary+overdue item', weeklyHtml.includes('进行中 2 · 逾期 1 · 已完成 0')
    && weeklyHtml.includes('电梯·逾期'));
  check('weekly no invite when unset', !weeklyHtml.includes('业主邀请') && !weeklyHtml.includes('wk-copy-invite'));
  weeklyHtml = await listScenario('/weekly', { ...weeklyData, invite_url: '/invite/abc' });
  check('weekly invite shown when set', weeklyHtml.includes('业主邀请')
    && weeklyHtml.includes('https://example.test/invite/abc') && weeklyHtml.includes('复制邀请链接'));
  weeklyHtml = await listScenario('/weekly', { enabled: false });
  check('weekly disabled', weeklyHtml.includes('未开启'));



  // Ledger interactions: follow click, create form save; weekly copy text
  async function pageScenario(pathname, dataByPath) {
    const calls = [];
    const dom = new JSDOM(`<!doctype html><html><head></head><body>
      <script id="flarum-json-payload" type="application/json">{"session":{"csrfToken":"tok"}}</script>
      <div id="page"></div></body></html>`,
      { url: 'https://example.test' + pathname, runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.fetch = (path, opts) => {
      calls.push({ path, method: (opts && opts.method) || 'GET',
        body: opts && opts.body ? JSON.parse(opts.body) : null });
      const data = typeof dataByPath === 'function' ? dataByPath(path, opts) : dataByPath;
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
    };
    dom.window.confirm = () => true;
    let initializer = null;
    const app = { initializers: { add: (name, fn) => { initializer = fn; } }, routes: {},
      notificationComponents: {}, translator: { trans: k => k } };
    class Comp {}
    dom.window.flarum = { reg: { get: (ns, name) => name === 'forum/app' ? app : Comp } };
    dom.window.m = (tag, attrs) => { if (attrs && attrs.oncreate) attrs.oncreate({ dom: dom.window.document.getElementById('page') }); return {}; };
    dom.window.eval(code.replace('module.exports = {};', ''));
    initializer();
    const route = Object.values(app.routes).find(r => r.path === pathname);
    new route.component().view();
    await sleep(80);
    return { dom, calls, app, html: () => dom.window.document.getElementById('page').innerHTML };
  }
  let ps = await pageScenario('/ledger', ledgerData);
  check('notification component registered', typeof ps.app.notificationComponents.ledgerStatus === 'function');
  ps.dom.window.document.querySelector('[data-lg-follow="2"]').click();
  await sleep(40);
  check('follow click POST follow:true', ps.calls.some(c => c.method === 'POST'
    && c.path === '/api/hooey/ledger/2/follow' && c.body.follow === true));
  ps.dom.window.document.getElementById('lg-new').click();
  await sleep(20);
  check('create form fields', !!ps.dom.window.document.getElementById('lg-title')
    && !!ps.dom.window.document.getElementById('lg-category')
    && !!ps.dom.window.document.getElementById('lg-deadline')
    && !!ps.dom.window.document.getElementById('lg-discussion'));
  ps.dom.window.document.getElementById('lg-title').value = '门禁故障';
  ps.dom.window.document.getElementById('lg-category').value = '门禁';
  ps.dom.window.document.getElementById('lg-discussion').value = '/d/35-abc';
  ps.dom.window.document.getElementById('lg-save').click();
  await sleep(40);
  check('create save POST parses evidence id', ps.calls.some(c => c.method === 'POST'
    && c.path === '/api/hooey/ledger' && c.body.title === '门禁故障' && c.body.discussion_id === 35));

  ps = await pageScenario('/weekly', { ...weeklyData, invite_url: '/invite/abc' });
  let copied = '';
  Object.defineProperty(ps.dom.window.navigator, 'clipboard',
    { value: { writeText: t => { copied = t; return Promise.resolve(); } }, configurable: true });
  ps.dom.window.document.getElementById('wk-copy').click();
  await sleep(40);
  check('weekly copy text sections+absolute urls+invite', copied.includes('【每周简报】2026-12-22 至 2026-12-28')
    && copied.includes('停水公告 https://api.example.test/d/49-b')
    && copied.includes('公共台账：进行中 2 · 逾期 1')
    && copied.includes('[电梯·逾期] 电梯异常登记')
    && copied.includes('完整简报：https://api.example.test/weekly')
    && copied.includes('业主邀请：https://api.example.test/invite/abc') && !copied.includes('https://example.test/'));

  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})();
