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
    + '.ar-badge-ledger{background:#0e7490}.ar-card-ledger{border-left-color:#0e7490}'
    + '.ar-badge-ledger-pending{background:#b45309}.ar-badge-ledger-replied{background:#1d4ed8}'
    + '.ar-badge-ledger-fixing{background:#7c3aed}.ar-badge-ledger-done{background:#15803d}'
    + '.ar-badge-ledger-overdue{background:#b91c1c}'
    + '.ar-badge-weekly{background:#0f766e}.ar-card-weekly{border-left-color:#0f766e}'
    + '.ar-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}'
    + '.ar-chip{border:1px solid var(--control-bg,#d8dee2);background:transparent;color:var(--text-color,#222);'
    + 'border-radius:999px;padding:2px 12px;font-size:13px;cursor:pointer}'
    + '.ar-chip-on{background:#0e7490;border-color:#0e7490;color:#fff;font-weight:600}'
    + '.ar-form select{border:1px solid var(--control-bg,#d8dee2);border-radius:6px;padding:6px 8px;'
    + 'background:var(--body-bg,#fff);color:var(--text-color,#222);font-size:14px;font-weight:400;width:100%;box-sizing:border-box}'
    + '.ar-weekly-sec{margin-top:12px}.ar-weekly-sec h3{margin:0 0 6px;font-size:15px}'
    + '.ar-weekly-list{margin:0;padding-left:18px;font-size:14px;line-height:1.7}'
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
    } else if (host.parentNode && (root.parentNode !== host.parentNode
        || (root.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_PRECEDING))) {
      // Only move when not already before host. Several plugin cards
      // share this anchor; each insisting on being immediately before
      // it makes them re-insert each other via MutationObserver in a
      // tight loop that freezes the page.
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


  // ---- public ledger (/ledger) --------------------------------
  var ledgerData = null;
  var ledgerCat = '全部';
  var ledgerStatus = '全部';
  var ledgerEditing = null; // null | 'new' | entry id

  var LEDGER_STATUS_CLASS = {
    pending: 'ar-badge-ledger-pending', replied: 'ar-badge-ledger-replied',
    fixing: 'ar-badge-ledger-fixing', done: 'ar-badge-ledger-done',
    overdue: 'ar-badge-ledger-overdue'
  };

  function ledgerItemHtml(it) {
    var html = '<div class="ar-card ar-card-ledger"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-ledger">' + esc(it.category) + '</span>'
      + '<span class="ar-badge ' + (LEDGER_STATUS_CLASS[it.display_status] || '') + '">'
      + esc(it.display_status_label) + '</span>'
      + '<span class="ar-note">关注 ' + it.follow_count + ' 人</span>'
      + '<span class="ar-spacer"></span>';
    if (ledgerData.is_certified || ledgerData.can_manage) {
      html += '<button type="button" class="ar-btn" data-lg-follow="' + it.id + '">'
        + (it.following ? '已关注' : '关注') + '</button>';
    } else if (ledgerData.logged_in) {
      html += '<span class="ar-note">认证住户可关注</span>';
    } else {
      html += '<span class="ar-note">登录后可关注</span>';
    }
    if (ledgerData.can_manage) {
      html += '<button type="button" class="ar-btn" data-lg-edit="' + it.id + '">编辑</button>';
    }
    html += '</div><div style="margin-top:6px"><span class="ar-item-title">' + esc(it.title) + '</span></div>';
    var meta = [];
    if (it.responsible) meta.push('责任方：' + it.responsible);
    if (it.deadline) meta.push('承诺期限：' + it.deadline);
    if (it.updated_at) meta.push('更新：' + it.updated_at);
    if (meta.length) html += '<div class="ar-field">' + esc(meta.join(' · ')) + '</div>';
    if (it.progress) html += '<div class="ar-field"><b>最新进展：</b>' + esc(it.progress) + '</div>';
    if (it.evidence) {
      html += '<div class="ar-field">证据帖：<a class="ar-link" href="' + esc(it.evidence.url) + '">'
        + esc(it.evidence.title) + '</a></div>';
    }
    return html + '</div>';
  }

  function ledgerFormHtml() {
    var it = null;
    if (ledgerEditing !== 'new') {
      (ledgerData.items || []).forEach(function (x) { if (x.id === ledgerEditing) it = x; });
    }
    it = it || { title: '', category: (ledgerData.categories || ['其他'])[0], status: 'pending',
      responsible: '', deadline: '', progress: '', discussion_id: '' };
    var cats = (ledgerData.categories || []).slice();
    if (cats.indexOf(it.category) < 0) cats.push(it.category);
    var catOpts = cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === it.category ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var statusOpts = (ledgerData.statuses || []).filter(function (s) { return s.key !== 'overdue'; })
      .map(function (s) {
        return '<option value="' + esc(s.key) + '"' + (s.key === it.status ? ' selected' : '') + '>'
          + esc(s.label) + '</option>';
      }).join('');
    return '<div class="ar-card ar-card-ledger"><div class="ar-head">'
      + '<span class="ar-badge ar-badge-ledger">公共台账</span>'
      + '<span class="ar-count">' + (ledgerEditing === 'new' ? '新建条目' : '编辑条目') + '</span></div>'
      + '<div class="ar-form">'
      + '<label>标题<input type="text" id="lg-title" maxlength="200" value="' + esc(it.title) + '"></label>'
      + '<label>分类<select id="lg-category">' + catOpts + '</select></label>'
      + '<label>状态<select id="lg-status">' + statusOpts + '</select></label>'
      + '<label>责任方<input type="text" id="lg-responsible" maxlength="100" value="' + esc(it.responsible || '')
      + '" placeholder="如 物业服务，未定可留空"></label>'
      + '<label>承诺期限<input type="date" id="lg-deadline" value="' + esc(it.deadline || '') + '"></label>'
      + '<label>最新进展<textarea id="lg-progress" rows="3" placeholder="责任方回复或整改进展">'
      + esc(it.progress || '') + '</textarea></label>'
      + '<label>证据帖<input type="text" id="lg-discussion" value="'
      + esc(it.discussion_id ? '/d/' + it.discussion_id : '') + '" placeholder="帖子链接或编号，如 /d/35，可留空"></label>'
      + '<div class="ar-form-actions">'
      + '<button type="button" class="ar-btn ar-btn-primary" id="lg-save">保存</button>'
      + '<button type="button" class="ar-btn" id="lg-cancel">取消</button>'
      + (ledgerEditing !== 'new' ? '<button type="button" class="ar-btn" id="lg-delete">删除条目</button>' : '')
      + '</div></div></div>';
  }

  function renderLedgerPage(container) {
    if (!container || container.dataset.arDone) return;
    if (window.location.pathname.replace(/\/$/, '') !== '/ledger') return;
    container.dataset.arDone = '1';
    injectCss();
    container.innerHTML = '<div class="ar-wrap"><h2>公共台账 '
      + '<a class="ar-link" href="/weekly">每周简报</a></h2>'
      + '<div id="lg-body"><div class="ar-card">加载中…</div></div></div>';

    function draw() {
      var body = document.getElementById('lg-body');
      if (!body || !ledgerData) return;
      if (ledgerData.enabled === false) { body.innerHTML = '<div class="ar-card">未开启</div>'; return; }
      var s = ledgerData.summary || {};
      var html = '<div class="ar-card ar-card-ledger"><div class="ar-head">'
        + '<span class="ar-count">共 ' + (s.total || 0) + ' 条 · 进行中 ' + (s.open || 0)
        + ' · 逾期 ' + (s.overdue || 0) + ' · 已完成 ' + (s.done || 0) + '</span>'
        + '<span class="ar-spacer"></span>'
        + (ledgerData.can_manage && !ledgerEditing
          ? '<button type="button" class="ar-btn ar-btn-primary" id="lg-new">新建条目</button>' : '')
        + '</div><div class="ar-chips">';
      ['全部'].concat(ledgerData.categories || []).forEach(function (c) {
        html += '<button type="button" class="ar-chip' + (ledgerCat === c ? ' ar-chip-on' : '')
          + '" data-lg-cat="' + esc(c) + '">' + esc(c) + '</button>';
      });
      html += '</div><div class="ar-chips">';
      [{ key: '全部', label: '全部状态' }].concat(ledgerData.statuses || []).forEach(function (st) {
        html += '<button type="button" class="ar-chip' + (ledgerStatus === st.key ? ' ar-chip-on' : '')
          + '" data-lg-status="' + esc(st.key) + '">' + esc(st.label) + '</button>';
      });
      html += '</div></div>';
      if (ledgerEditing) html += ledgerFormHtml();
      var items = (ledgerData.items || []).filter(function (it) {
        return (ledgerCat === '全部' || it.category === ledgerCat)
          && (ledgerStatus === '全部' || it.display_status === ledgerStatus);
      });
      html += items.length ? items.map(ledgerItemHtml).join('')
        : '<div class="ar-card">暂无条目</div>';
      body.innerHTML = html;
      bind();
    }

    function refresh(d) { ledgerData = d; ledgerEditing = null; draw(); }
    function fail(e) { window.alert(e.message); }

    function bind() {
      body0().querySelectorAll('[data-lg-cat]').forEach(function (el) {
        el.addEventListener('click', function () { ledgerCat = el.getAttribute('data-lg-cat'); draw(); });
      });
      body0().querySelectorAll('[data-lg-status]').forEach(function (el) {
        el.addEventListener('click', function () { ledgerStatus = el.getAttribute('data-lg-status'); draw(); });
      });
      body0().querySelectorAll('[data-lg-follow]').forEach(function (el) {
        el.addEventListener('click', function () {
          var id = parseInt(el.getAttribute('data-lg-follow'), 10);
          var it = (ledgerData.items || []).filter(function (x) { return x.id === id; })[0];
          api('POST', '/api/hooey/ledger/' + id + '/follow', { follow: !(it && it.following) })
            .then(function (d) { ledgerData = d; draw(); }).catch(fail);
        });
      });
      body0().querySelectorAll('[data-lg-edit]').forEach(function (el) {
        el.addEventListener('click', function () {
          ledgerEditing = parseInt(el.getAttribute('data-lg-edit'), 10); draw();
          window.scrollTo(0, 0);
        });
      });
      var nb = document.getElementById('lg-new');
      if (nb) nb.addEventListener('click', function () { ledgerEditing = 'new'; draw(); });
      var cancel = document.getElementById('lg-cancel');
      if (cancel) cancel.addEventListener('click', function () { ledgerEditing = null; draw(); });
      var save = document.getElementById('lg-save');
      if (save) save.addEventListener('click', function () {
        var raw = document.getElementById('lg-discussion').value.trim();
        var m = raw.match(/(\d+)/);
        var payload = {
          title: document.getElementById('lg-title').value,
          category: document.getElementById('lg-category').value,
          status: document.getElementById('lg-status').value,
          responsible: document.getElementById('lg-responsible').value,
          deadline: document.getElementById('lg-deadline').value,
          progress: document.getElementById('lg-progress').value,
          discussion_id: raw ? (m ? parseInt(m[1], 10) : raw) : ''
        };
        var path = ledgerEditing === 'new' ? '/api/hooey/ledger' : '/api/hooey/ledger/' + ledgerEditing;
        api('POST', path, payload).then(refresh).catch(fail);
      });
      var del = document.getElementById('lg-delete');
      if (del) del.addEventListener('click', function () {
        if (!window.confirm('删除这个台账条目？关注与记录会一并删除。')) return;
        api('POST', '/api/hooey/ledger/' + ledgerEditing + '/delete', {}).then(refresh).catch(fail);
      });
    }
    function body0() { return document.getElementById('lg-body'); }

    api('GET', '/api/hooey/ledger').then(function (d) { ledgerData = d; draw(); })
      .catch(function () {
        var body = document.getElementById('lg-body');
        if (body) body.innerHTML = '<div class="ar-card">加载失败</div>';
      });
  }

  // ---- weekly brief (/weekly) ---------------------------------
  function absUrl(url) {
    if (!url) return '';
    return /^https?:\/\//.test(url) ? url : window.location.origin + url;
  }

  // Links inside the copied WeChat text use the configured WeChat
  // origin (the domain reachable inside WeChat); links shown on the
  // page itself keep the current domain.
  function wxUrl(d, url) {
    if (!url) return '';
    var origin = (d && d.wechat_origin) || window.location.origin;
    if (!/^https?:\/\//.test(url)) return origin + url;
    try {
      var u = new URL(url);
      return origin + u.pathname + u.search + u.hash;
    } catch (e) { return url; }
  }

  function weeklyShareText(d) {
    var lines = ['【每周简报】' + d.range_start + ' 至 ' + d.range_end];
    function section(title, items, line) {
      if (!items || !items.length) return;
      lines.push('', title);
      items.forEach(function (it) { lines.push('- ' + line(it)); });
    }
    section('公告（' + d.counts.announcements + '）', d.announcements, function (it) {
      return it.title + ' ' + wxUrl(d, it.url);
    });
    if (d.ledger_summary) {
      lines.push('', '公共台账：进行中 ' + d.ledger_summary.open + ' · 逾期 '
        + d.ledger_summary.overdue + ' · 已完成 ' + d.ledger_summary.done + ' ' + wxUrl(d, '/ledger'));
      (d.ledger || []).forEach(function (it) {
        lines.push('- [' + it.category + '·' + it.display_status_label + '] ' + it.title
          + (it.progress ? '：' + it.progress : ''));
      });
    }
    section('新帖（' + d.counts.posts + '）', d.posts, function (it) {
      return it.title + ' ' + wxUrl(d, it.url);
    });
    section('维修（' + d.counts.repairs + '）', d.repairs, function (it) {
      return '[' + it.status_label + '] ' + it.title + ' ' + wxUrl(d, it.url);
    });
    section('近期活动（' + d.counts.activities + '）', d.activities, function (it) {
      return it.activity_date + (it.activity_time ? ' ' + it.activity_time : '') + ' ' + it.title
        + '（已报名 ' + it.signup_count + (it.capacity ? '/' + it.capacity : '') + '） ' + wxUrl(d, it.url);
    });
    section('团购热门（' + d.counts.group_buys + '）', d.group_buys, function (it) {
      return it.title + (it.price ? ' ¥' + it.price + (it.unit || '') : '')
        + '（已参团 ' + it.joined_people + ' 人） ' + wxUrl(d, it.url);
    });
    lines.push('', '完整简报：' + wxUrl(d, '/weekly'));
    if (d.invite_url) lines.push('业主邀请：' + wxUrl(d, d.invite_url));
    return lines.join('\n');
  }

  function weeklySectionHtml(title, items, lineHtml) {
    if (!items || !items.length) return '';
    return '<div class="ar-weekly-sec"><h3>' + esc(title) + '</h3><ul class="ar-weekly-list">'
      + items.map(function (it) { return '<li>' + lineHtml(it) + '</li>'; }).join('')
      + '</ul></div>';
  }

  function renderWeeklyPage(container) {
    if (!container || container.dataset.arDone) return;
    if (window.location.pathname.replace(/\/$/, '') !== '/weekly') return;
    container.dataset.arDone = '1';
    injectCss();
    container.innerHTML = '<div class="ar-wrap"><h2>每周简报 '
      + '<a class="ar-link" href="/ledger">公共台账</a></h2>'
      + '<div id="wk-body"><div class="ar-card">加载中…</div></div></div>';
    api('GET', '/api/hooey/weekly').then(function (d) {
      var body = document.getElementById('wk-body');
      if (!body) return;
      if (d.enabled === false) { body.innerHTML = '<div class="ar-card">未开启</div>'; return; }
      var titleLink = function (it, extra) {
        return '<a class="ar-link" href="' + esc(it.url) + '">' + esc(it.title) + '</a>'
          + (extra ? ' <span class="ar-note">' + esc(extra) + '</span>' : '');
      };
      var html = '<div class="ar-card ar-card-weekly" id="wk-card"><div class="ar-head">'
        + '<span class="ar-badge ar-badge-weekly">每周简报</span>'
        + '<span class="ar-count">' + esc(d.range_start) + ' 至 ' + esc(d.range_end) + '</span>'
        + '<span class="ar-spacer"></span>'
        + '<button type="button" class="ar-btn ar-btn-primary" id="wk-copy">复制微信文案</button>'
        + '</div>';
      html += weeklySectionHtml('公告（' + d.counts.announcements + '）', d.announcements, function (it) {
        return titleLink(it, it.announced_at || '');
      });
      if (d.ledger_summary) {
        html += '<div class="ar-weekly-sec"><h3>公共台账</h3>'
          + '<div class="ar-field">进行中 ' + d.ledger_summary.open + ' · 逾期 '
          + d.ledger_summary.overdue + ' · 已完成 ' + d.ledger_summary.done
          + ' <a class="ar-link" href="/ledger">查看台账</a></div>';
        if (d.ledger && d.ledger.length) {
          html += '<ul class="ar-weekly-list">' + d.ledger.map(function (it) {
            return '<li><span class="ar-badge ' + (LEDGER_STATUS_CLASS[it.display_status] || '') + '">'
              + esc(it.category) + '·' + esc(it.display_status_label) + '</span> '
              + esc(it.title) + (it.progress ? ' <span class="ar-note">' + esc(it.progress) + '</span>' : '')
              + '</li>';
          }).join('') + '</ul>';
        }
        html += '</div>';
      }
      html += weeklySectionHtml('新帖（' + d.counts.posts + '）', d.posts, function (it) {
        return titleLink(it, it.created_at || '');
      });
      html += weeklySectionHtml('维修（' + d.counts.repairs + '）', d.repairs, function (it) {
        return titleLink(it, it.status_label);
      });
      html += weeklySectionHtml('近期活动（' + d.counts.activities + '）', d.activities, function (it) {
        return titleLink(it, it.activity_date + (it.activity_time ? ' ' + it.activity_time : '')
          + ' · 已报名 ' + it.signup_count + (it.capacity ? '/' + it.capacity : ''));
      });
      html += weeklySectionHtml('团购热门（' + d.counts.group_buys + '）', d.group_buys, function (it) {
        return titleLink(it, (it.price ? '¥' + it.price + (it.unit || '') + ' · ' : '')
          + '已参团 ' + it.joined_people + ' 人' + (it.deadline ? ' · 截止 ' + it.deadline : ''));
      });
      if (!d.counts.posts && !d.counts.announcements && !d.counts.repairs
        && !d.counts.activities && !d.counts.group_buys && !d.ledger_summary) {
        html += '<div class="ar-empty">暂无内容</div>';
      }
      if (d.invite_url) {
        html += '<div class="ar-field" style="margin-top:10px">业主邀请：<a class="ar-link" href="'
          + esc(d.invite_url) + '">' + esc(absUrl(d.invite_url)) + '</a> '
          + '<button type="button" class="ar-btn" id="wk-copy-invite">复制邀请链接</button></div>';
      }
      html += '</div>';
      body.innerHTML = html;

      function copyText(text, btn, label) {
        function done() { btn.textContent = '已复制'; setTimeout(function () { btn.textContent = label; }, 1500); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () { window.prompt(label, text); });
        } else {
          window.prompt(label, text);
        }
      }
      var copyBtn = document.getElementById('wk-copy');
      if (copyBtn) copyBtn.addEventListener('click', function () {
        copyText(weeklyShareText(d), copyBtn, '复制微信文案');
      });
      var inviteBtn = document.getElementById('wk-copy-invite');
      if (inviteBtn) inviteBtn.addEventListener('click', function () {
        copyText(absUrl(d.invite_url), inviteBtn, '复制邀请链接');
      });
    }).catch(function () {
      var body = document.getElementById('wk-body');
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
        class LedgerPage extends BaseComponent {
          view() { return window.m('div', { oncreate: function (vnode) { renderLedgerPage(vnode.dom); } }); }
        }
        class WeeklyPage extends BaseComponent {
          view() { return window.m('div', { oncreate: function (vnode) { renderWeeklyPage(vnode.dom); } }); }
        }
        flarumApp.routes['hooey.ledger'] = { path: '/ledger', component: LedgerPage };
        flarumApp.routes['hooey.weekly'] = { path: '/weekly', component: WeeklyPage };
        try {
          var notifMod = reg.get('core', 'forum/components/Notification');
          var Notification = notifMod && (notifMod.default || notifMod);
          if (Notification && flarumApp.notificationComponents) {
            class LedgerStatusNotification extends Notification {
              view(vnode) {
                var v = Notification.prototype.view ? Notification.prototype.view.call(this, vnode) : null;
                if (v && v.attrs) {
                  v.attrs.avatar = window.m('span.Avatar.SystemNotificationAvatar', {
                    title: '系统通知', 'aria-label': '系统通知',
                    style: 'background:linear-gradient(135deg,#0e7490,#155e75);color:#fff;'
                  }, window.m('i.fas.fa-bell', { 'aria-hidden': 'true' }));
                }
                return v;
              }
              icon() { return 'fas fa-clipboard-list'; }
              href() { return '/ledger'; }
              content() {
                var data = this.attrs.notification.content() || {};
                return '公共台账「' + (data.title || '') + '」' + (data.status_label || '状态更新');
              }
              excerpt() {
                var data = this.attrs.notification.content() || {};
                return data.progress || '';
              }
            }
            flarumApp.notificationComponents.ledgerStatus = LedgerStatusNotification;
            var gridMod = reg.get('core', 'forum/components/NotificationGrid');
            var NotificationGrid = gridMod && (gridMod.default || gridMod);
            var extMod = reg.get('core', 'common/extend');
            var extendFn = extMod && extMod.extend;
            if (NotificationGrid && extendFn) {
              extendFn(NotificationGrid.prototype, 'notificationTypes', function (items) {
                items.add('ledgerStatus', {
                  name: 'ledgerStatus',
                  icon: 'fas fa-clipboard-list',
                  label: flarumApp.translator.trans('leungking-announcement-read.forum.settings.notify_ledger_status_label')
                });
              });
            }
          }
        } catch (e) { /* never break boot */ }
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
