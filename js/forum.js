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
    + '.ar-manage-row{display:flex;justify-content:flex-end;margin:0 0 10px}';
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

  function render() {
    var id = discussionId();
    if (!id || !data || data.discussion_id !== id || data.enabled === false) { removeCard(); return; }
    var host = anchor();
    if (!host) return;

    var html = '';
    if (data.is_announcement) {
      html += '<div class="ar-card"><div class="ar-head">'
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
    } else if (data.can_manage) {
      html += '<div class="ar-manage-row"><button type="button" class="ar-btn" id="ar-mark">设为公告</button></div>';
    } else {
      removeCard();
      return;
    }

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
      removeCard();
      load(id);
      return;
    }
    render();
  }

  function init() {
    injectCss();
    tick();
    new MutationObserver(tick).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
module.exports = {};
