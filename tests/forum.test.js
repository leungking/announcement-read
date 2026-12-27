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
  readers: [{ label: '张三', read_at: '2026-12-27 21:31' }], unread: null };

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

  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})();
