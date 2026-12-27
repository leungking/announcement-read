(function () {
  function payload() {
    try { return JSON.parse(document.getElementById('flarum-json-payload').textContent) || {}; }
    catch (e) { return {}; }
  }
  function csrf() { return (payload().session || {}).csrfToken || ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function discussionId() {
    var m = window.location.pathname.match(/^\/d\/(\d+)(?:[-/]|$)/);
    return m ? parseInt(m[1], 10) : null;
  }

  var CSS = ''
    + '.ar-card{border:1px solid var(--control-bg,#e3e8ea);border-left:4px solid #0f766e;'
    + 'border-radius:8px;padding:10px 14px;margin:0 0 14px;background:var(--body-bg,#fff);color:var(--text-color,#222)}'
    + '.ar-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}'
    + '.ar-badge{background:#0f766e;color:#fff;border-radius:4px;padding:1px 8px;font-size:13px;font-weight:600}'
    + '.ar-count{font-weight:600}'
    + '.ar-note{color:var(--muted-color,#888);font-size:13px}'
    + '.ar-spacer{flex:1}'
    + '.ar-btn{border:1px solid var(--control-bg,#d8dee2);background:transparent;color:var(--text-color,#222);'
    + 'border-radius:6px;padding:3px 10px;font-size:13px;cursor:pointer}'
    + '.ar-btn:hover{border-color:#0f766e;color:#0f766e}'
    + '.ar-details{margin-top:8px}'
    + '.ar-details summary{cursor:pointer;font-size:14px;color:#0f766e}'
    + '.ar-list{margin:8px 0 2px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px}'
    + '.ar-list .ar-time{color:var(--muted-color,#888);font-size:12px;margin-left:4px}'
    + '.ar-empty{color:var(--muted-color,#888);font-size:14px;margin-top:6px}'
    + '.ar-manage-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin:0 0 10px}'
    + '.ar-badge-meeting{background:#1d4ed8}.ar-badge-accounts{background:#b45309}'
    + '.ar-card-meeting{border-left-color:#1d4ed8}.ar-card-accounts{border-left-color:#b45309}'
    + '.ar-field{margin-top:6px;font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word}'
    + '.ar-field b{font-weight:600}'
    + '.ar-link{font-size:13px;color:#0f766e;text-decoration:none}.ar-link:hover{text-decoration:underline}'
    + '.ar-table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}'
    + '.ar-table th,.ar-table td{border-bottom:1px solid var(--control-bg,#e3e8ea);padding:5px 8px;text-align:left}'
    + '.ar-table .ar-num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}'
    + '.ar-table tfoot td{font-weight:600;border-bottom:none}'
    + '.ar-form{margin-top:8px;display:flex;flex-direction:column;gap:8px;font-size:14px}'
    + '.ar-form label{display:flex;flex-direction:column;gap:4px;font-weight:600}'
    + '.ar-form input,.ar-form textarea{border:1px solid var(--control-bg,#d8dee2);border-radius:6px;padding:6px 8px;'
    + 'background:var(--body-bg,#fff);color:var(--text-color,#222);font-size:14px;font-weight:400;width:100%;box-sizing:border-box}'
    + '.ar-form-actions{display:flex;flex-wrap:wrap;gap:8px}'
    + '.ar-btn-primary{background:#0f766e;border-color:#0f766e;color:#fff;font-weight:600}'
    + '.ar-btn-primary:hover{color:#fff;opacity:.9}'
    + '.ar-wrap{max-width:860px;margin:0 auto;padding:16px 12px 40px}'
    + '.ar-wrap h2{margin:0 0 12px;font-size:20px}'
    + '.ar-item-title{font-weight:600;font-size:16px;color:var(--text-color,#222);text-decoration:none}'
    + '.ar-item-title:hover{color:#0f766e}';
  function injectCss() {
    if (document.getElementById('ar-css')) return;
    var style = document.createElement('style');
    style.id = 'ar-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  var currentId = null;   // discussion the card belongs to
  var loadingId = null;   // discussion currently being fetched
  var data = null;        // last payload for currentId
  var showMeetingForm = false;
  var showAccountsForm = false;

  function money(v) {
    var n = Number(v || 0);
    var sign = n < 0 ? '-' : '';
    return sign + '¥' + Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function api(method, path, body) {
    var opts = { method: method, headers: {}, credentials: 'same-origin' };
    if (method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['X-CSRF-Token'] = csrf();
      opts.body = JSON.stringify(body || {});
    }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var msg = (j.errors && j.errors[0] && j.errors[0].detail) || ('请求失败（' + r.status + '）');
          throw new Error(msg);
        }
        return j.data || {};
      });
    });
  }

  function anchor() {
    return document.querySelector('.DiscussionPage-stream .PostStream')
      || document.querySelector('.PostStream')
      || document.querySelector('.DiscussionPage-stream');
  }

  function removeCard() {
    var el = document.getElementById('ar-root');
    if (el) el.remove();
  }

  function meetingCardHtml() {
    var m = data.meeting;
    var html = '<div class="ar-card ar-card-meeting"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-meeting">会议纪要</span>'
      + '<span class="ar-count">' + esc(m.date) + '</span>'
      + '<span class="ar-spacer"></span>'
      + '<a class="ar-link" href="/meetings">会议纪要归档</a>';
    if (data.can_manage) html += '<button type="button" class="ar-btn" id="ar-meeting-edit">编辑</button>';
    html += '</div>';
    if (m.attendees) html += '<div class="ar-field"><b>参会：</b>' + esc(m.attendees) + '</div>';
    if (m.resolutions) html += '<div class="ar-field"><b>决议：</b>' + esc(m.resolutions) + '</div>';
    html += '</div>';
    return html;
  }

  function accountsTableHtml(a) {
    var html = '<table class="ar-table"><thead><tr><th>项目</th><th class="ar-num">收入</th><th class="ar-num">支出</th></tr></thead><tbody>';
    (a.items || []).forEach(function (it) {
      html += '<tr><td>' + esc(it.label) + '</td>'
        + '<td class="ar-num">' + (it.kind === 'income' ? money(it.amount) : '') + '</td>'
        + '<td class="ar-num">' + (it.kind === 'expense' ? money(it.amount) : '') + '</td></tr>';
    });
    html += '</tbody><tfoot>'
      + '<tr><td>合计</td><td class="ar-num">' + money(a.income_total) + '</td><td class="ar-num">' + money(a.expense_total) + '</td></tr>'
      + '<tr><td>上期结余</td><td class="ar-num" colspan="2">' + money(a.opening_balance) + '</td></tr>'
      + '<tr><td>结余</td><td class="ar-num" colspan="2">' + money(a.balance) + '</td></tr>'
      + '</tfoot></table>';
    return html;
  }

  function accountsCardHtml() {
    var a = data.accounts;
    var html = '<div class="ar-card ar-card-accounts"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-accounts">公共账目</span>';
    if (a.period) html += '<span class="ar-count">' + esc(a.period) + '</span>';
    html += '<span class="ar-note">收入 ' + money(a.income_total) + ' · 支出 ' + money(a.expense_total)
      + ' · 结余 ' + money(a.balance) + '</span>'
      + '<span class="ar-spacer"></span>'
      + '<a class="ar-link" href="/accounts">账目公示</a>';
    if (data.can_manage) html += '<button type="button" class="ar-btn" id="ar-accounts-edit">编辑</button>';
    html += '</div>' + accountsTableHtml(a) + '</div>';
    return html;
  }

  function meetingFormHtml() {
    var m = data.meeting || {};
    return '<div class="ar-card ar-card-meeting"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-meeting">会议纪要</span></div>'
      + '<div class="ar-form">'
      + '<label>会议日期<input type="date" id="ar-meeting-date" value="' + esc(m.date || '') + '"></label>'
      + '<label>参会<textarea id="ar-meeting-attendees" rows="2" placeholder="参会人员或单位">' + esc(m.attendees || '') + '</textarea></label>'
      + '<label>决议<textarea id="ar-meeting-resolutions" rows="4" placeholder="会议决议，一行一条">' + esc(m.resolutions || '') + '</textarea></label>'
      + '<div class="ar-form-actions">'
      + '<button type="button" class="ar-btn ar-btn-primary" id="ar-meeting-save">保存</button>'
      + '<button type="button" class="ar-btn" id="ar-meeting-cancel">取消</button>'
      + (data.meeting ? '<button type="button" class="ar-btn" id="ar-meeting-remove">取消标记</button>' : '')
      + '</div></div></div>';
  }

  function accountsFormHtml() {
    var a = data.accounts || {};
    var lines = (a.items || []).map(function (it) {
      return (it.kind === 'income' ? '收入' : '支出') + '|' + it.label + '|' + it.amount;
    }).join('\n');
    return '<div class="ar-card ar-card-accounts"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-accounts">公共账目</span></div>'
      + '<div class="ar-form">'
      + '<label>账期<input type="text" id="ar-accounts-period" value="' + esc(a.period || '') + '" placeholder="如 2026年12月"></label>'
      + '<label>上期结余（元）<input type="number" step="0.01" id="ar-accounts-opening" value="' + esc(a.opening_balance || '0') + '"></label>'
      + '<label>明细（一行一条：收入|项目|金额）<textarea id="ar-accounts-items" rows="6" '
      + 'placeholder="收入|物业费|1000&#10;支出|电梯维保|500">' + esc(lines) + '</textarea></label>'
      + '<div class="ar-form-actions">'
      + '<button type="button" class="ar-btn ar-btn-primary" id="ar-accounts-save">保存</button>'
      + '<button type="button" class="ar-btn" id="ar-accounts-cancel">取消</button>'
      + (data.accounts ? '<button type="button" class="ar-btn" id="ar-accounts-remove">取消标记</button>' : '')
      + '</div></div></div>';
  }

  function announcementCardHtml() {
    var html = '<div class="ar-card"><div class="ar-head">'
      + '<span class="ar-badge">公告</span>'
      + '<span class="ar-count">已读 ' + data.read_count + ' / ' + data.total_residents + ' 人</span>';
    if (data.my_read) html += '<span class="ar-note">我已读</span>';
    else if (data.logged_in && !data.is_certified) html += '<span class="ar-note">认证住户打开即记已读</span>';
    else if (!data.logged_in) html += '<span class="ar-note">登录后打开即记已读</span>';
    if (data.publisher_label) {
      html += '<span class="ar-note">' + esc(data.publisher_label) + ' 发布'
        + (data.announced_at ? ' · ' + esc(data.announced_at) : '') + '</span>';
    }
    html += '<span class="ar-spacer"></span>';
    if (data.can_manage) html += '<button type="button" class="ar-btn" id="ar-unmark">取消公告</button>';
    html += '</div>';

    if (data.readers && data.readers.length) {
      html += '<details class="ar-details"><summary>已读名单（' + data.readers.length + ' 人）</summary><ul class="ar-list">'
        + data.readers.map(function (r) {
          return '<li>' + esc(r.label)
            + (r.read_at ? '<span class="ar-time">' + esc(r.read_at) + '</span>' : '') + '</li>';
        }).join('')
        + '</ul></details>';
    } else if (data.read_count === 0) {
      html += '<div class="ar-empty">暂无已读</div>';
    }

    if (data.unread) {
      html += '<details class="ar-details"><summary>催办名单（未读 ' + data.unread.length + ' 人，仅发布者与管理员可见）</summary>';
      if (data.unread.length) {
        html += '<ul class="ar-list">'
          + data.unread.map(function (r) { return '<li>' + esc(r.label) + '</li>'; }).join('')
          + '</ul><div style="margin-top:8px"><button type="button" class="ar-btn" id="ar-copy-unread">复制未读名单</button></div>';
      } else {
        html += '<div class="ar-empty">全部已读</div>';
      }
      html += '</details>';
    }
    html += '</div>';
    return html;
  }

  function render() {
    var id = discussionId();
    if (!id || !data || data.discussion_id !== id || data.enabled === false) { removeCard(); return; }
    var host = anchor();
    if (!host) return;

    var html = '';
    if (data.is_announcement) html += announcementCardHtml();
    if (data.meeting_enabled && data.meeting && !showMeetingForm) html += meetingCardHtml();
    if (showMeetingForm) html += meetingFormHtml();
    if (data.accounts_enabled && data.accounts && !showAccountsForm) html += accountsCardHtml();
    if (showAccountsForm) html += accountsFormHtml();

    if (data.can_manage) {
      var buttons = '';
      if (!data.is_announcement) buttons += '<button type="button" class="ar-btn" id="ar-mark">设为公告</button>';
      if (data.meeting_enabled && !data.meeting && data.in_meeting_board && !showMeetingForm) {
        buttons += '<button type="button" class="ar-btn" id="ar-meeting-mark">标记会议纪要</button>';
      }
      if (data.accounts_enabled && !data.accounts && data.in_accounts_board && !showAccountsForm) {
        buttons += '<button type="button" class="ar-btn" id="ar-accounts-mark">标记公共账目</button>';
      }
      if (buttons) html += '<div class="ar-manage-row">' + buttons + '</div>';
    }

    if (!html) { removeCard(); return; }

    var root = document.getElementById('ar-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'ar-root';
      host.parentNode.insertBefore(root, host);
    } else if (root.nextSibling !== host && host.parentNode) {
      host.parentNode.insertBefore(root, host);
    }
    if (root.dataset.html !== html) {
      root.innerHTML = html;
      root.dataset.html = html;
      bindButtons(id);
    }
  }

  function bindButtons(id) {
    var mark = document.getElementById('ar-mark');
    if (mark) mark.addEventListener('click', function () {
      if (!window.confirm('把这个帖子设为公告？认证住户打开即记已读。')) return;
      api('POST', '/api/hooey/announcement/' + id + '/toggle', { announcement: true })
        .then(function (d) { data = d; render(); })
        .catch(function (e) { window.alert(e.message); });
    });
    var unmark = document.getElementById('ar-unmark');
    if (unmark) unmark.addEventListener('click', function () {
      if (!window.confirm('取消公告？已读记录会一并清除，再次设为公告将重新计数。')) return;
      api('POST', '/api/hooey/announcement/' + id + '/toggle', { announcement: false })
        .then(function (d) { data = d; render(); })
        .catch(function (e) { window.alert(e.message); });
    });
    var copy = document.getElementById('ar-copy-unread');
    if (copy) copy.addEventListener('click', function () {
      var text = (data.unread || []).map(function (r) { return r.label; }).join('\n');
      function done() { copy.textContent = '已复制'; setTimeout(function () { copy.textContent = '复制未读名单'; }, 1500); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { window.prompt('复制未读名单', text); });
      } else {
        window.prompt('复制未读名单', text);
      }
    });

    function on(elId, fn) {
      var el = document.getElementById(elId);
      if (el) el.addEventListener('click', fn);
    }
    function save(path, body, done) {
      api('POST', path, body).then(function (d) { data = d; if (done) done(); render(); })
        .catch(function (e) { window.alert(e.message); });
    }
    on('ar-meeting-mark', function () { showMeetingForm = true; render(); });
    on('ar-meeting-edit', function () { showMeetingForm = true; render(); });
    on('ar-meeting-cancel', function () { showMeetingForm = false; render(); });
    on('ar-meeting-save', function () {
      save('/api/hooey/announcement/' + id + '/meeting', {
        meeting_date: document.getElementById('ar-meeting-date').value,
        attendees: document.getElementById('ar-meeting-attendees').value,
        resolutions: document.getElementById('ar-meeting-resolutions').value
      }, function () { showMeetingForm = false; });
    });
    on('ar-meeting-remove', function () {
      if (!window.confirm('取消会议纪要标记？')) return;
      save('/api/hooey/announcement/' + id + '/meeting', { remove: true },
        function () { showMeetingForm = false; });
    });
    on('ar-accounts-mark', function () { showAccountsForm = true; render(); });
    on('ar-accounts-edit', function () { showAccountsForm = true; render(); });
    on('ar-accounts-cancel', function () { showAccountsForm = false; render(); });
    on('ar-accounts-save', function () {
      var lines = document.getElementById('ar-accounts-items').value.split(/\r?\n/);
      var items = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line) continue;
        var parts = line.split(/[|｜]/).map(function (x) { return x.trim(); });
        var kind = (parts[0] === '收入' || parts[0] === '+' || parts[0] === 'income') ? 'income'
          : (parts[0] === '支出' || parts[0] === '-' || parts[0] === 'expense') ? 'expense' : null;
        var amount = Number(parts[2]);
        if (!kind || parts.length !== 3 || !parts[1] || !(amount > 0)) {
          window.alert('明细第 ' + (i + 1) + ' 行不对：一行一条，收入|项目|金额');
          return;
        }
        items.push({ kind: kind, label: parts[1], amount: amount });
      }
      if (!items.length) { window.alert('明细至少一行。'); return; }
      save('/api/hooey/announcement/' + id + '/accounts', {
        period: document.getElementById('ar-accounts-period').value,
        opening_balance: Number(document.getElementById('ar-accounts-opening').value || 0),
        items: items
      }, function () { showAccountsForm = false; });
    });
    on('ar-accounts-remove', function () {
      if (!window.confirm('取消公共账目标记？')) return;
      save('/api/hooey/announcement/' + id + '/accounts', { remove: true },
        function () { showAccountsForm = false; });
    });
  }

  function load(id) {
    if (loadingId === id) return;
    loadingId = id;
    api('GET', '/api/hooey/announcement/' + id).then(function (d) {
      if (discussionId() !== id) return;
      // 打开即记已读: certified residents are recorded on open.
      if (d.is_announcement && d.logged_in && d.is_certified && !d.my_read) {
        return api('POST', '/api/hooey/announcement/' + id + '/read', {}).then(function (d2) {
          if (discussionId() !== id) return;
          data = d2; currentId = id; render();
        });
      }
      data = d; currentId = id; render();
    }).catch(function () {
      if (discussionId() === id) removeCard();
    }).then(function () {
      if (loadingId === id) loadingId = null;
    });
  }

  function tick() {
    var id = discussionId();
    if (!id) {
      if (currentId !== null) { currentId = null; data = null; removeCard(); }
      return;
    }
    if (id !== currentId) {
      data = null;
      showMeetingForm = false;
      showAccountsForm = false;
      removeCard();
      load(id);
      return;
    }
    render();
  }


  function listItemHead(it, badgeClass, badgeText, extra) {
    var html = '<div class="ar-head"><span class="ar-badge ' + badgeClass + '">' + esc(badgeText) + '</span>'
      + (extra ? '<span class="ar-count">' + esc(extra) + '</span>' : '')
      + ((it.tags && it.tags.length) ? '<span class="ar-note">' + esc(it.tags.join(' · ')) + '</span>' : '')
      + '</div><div style="margin-top:6px"><a class="ar-item-title" href="' + esc(it.url) + '">'
      + esc(it.title) + '</a></div>';
    return html;
  }

  function renderListPage(container, kind) {
    if (!container || container.dataset.arDone) return;
    var path = window.location.pathname.replace(/\/$/, '');
    if (path !== (kind === 'meetings' ? '/meetings' : '/accounts')) return;
    container.dataset.arDone = '1';
    injectCss();
    var title = kind === 'meetings' ? '会议纪要' : '公共账目';
    var other = kind === 'meetings'
      ? '<a class="ar-link" href="/accounts">公共账目</a>'
      : '<a class="ar-link" href="/meetings">会议纪要</a>';
    container.innerHTML = '<div class="ar-wrap"><h2>' + title + ' ' + other + '</h2>'
      + '<div id="ar-list-body"><div class="ar-card">加载中…</div></div></div>';
    api('GET', kind === 'meetings' ? '/api/hooey/meetings' : '/api/hooey/public-accounts')
      .then(function (d) {
        var body = document.getElementById('ar-list-body');
        if (!body) return;
        if (d.enabled === false) { body.innerHTML = '<div class="ar-card">未开启</div>'; return; }
        var items = d.items || [];
        if (!items.length) {
          body.innerHTML = '<div class="ar-card">暂无' + title + '</div>';
          return;
        }
        body.innerHTML = items.map(function (it) {
          if (kind === 'meetings') {
            var html = '<div class="ar-card ar-card-meeting">'
              + listItemHead(it, 'ar-badge-meeting', '会议纪要', it.date);
            if (it.attendees) html += '<div class="ar-field"><b>参会：</b>' + esc(it.attendees) + '</div>';
            if (it.resolutions) html += '<div class="ar-field"><b>决议：</b>' + esc(it.resolutions) + '</div>';
            return html + '</div>';
          }
          var html2 = '<div class="ar-card ar-card-accounts">'
            + listItemHead(it, 'ar-badge-accounts', '公共账目', it.period || '')
            + '<div class="ar-field">收入 ' + money(it.income_total) + ' · 支出 ' + money(it.expense_total)
            + ' · 结余 ' + money(it.balance) + '</div>'
            + '<details class="ar-details"><summary>明细</summary>' + accountsTableHtml(it) + '</details>';
          return html2 + '</div>';
        }).join('');
      })
      .catch(function () {
        var body = document.getElementById('ar-list-body');
        if (body) body.innerHTML = '<div class="ar-card">加载失败</div>';
      });
  }

  try {
    var reg = window.flarum && window.flarum.reg;
    var appMod = reg && reg.get('core', 'forum/app');
    var compMod = reg && reg.get('core', 'common/Component');
    var flarumApp = appMod && (appMod.default || appMod);
    var BaseComponent = compMod && (compMod.default || compMod);
    if (flarumApp && flarumApp.initializers && BaseComponent) {
      flarumApp.initializers.add('leungking-announcement-read', function () {
        class MeetingsPage extends BaseComponent {
          view() { return window.m('div', { oncreate: function (vnode) { renderListPage(vnode.dom, 'meetings'); } }); }
        }
        class AccountsPage extends BaseComponent {
          view() { return window.m('div', { oncreate: function (vnode) { renderListPage(vnode.dom, 'accounts'); } }); }
        }
        flarumApp.routes['hooey.meetings'] = { path: '/meetings', component: MeetingsPage };
        flarumApp.routes['hooey.accounts'] = { path: '/accounts', component: AccountsPage };
      });
    }
  } catch (e) { /* never break boot */ }

  function init() {
    injectCss();
    tick();
    new MutationObserver(tick).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
module.exports = {};
