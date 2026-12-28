(function () {
  // Plain-JS admin page (no build step, same as js/forum.js): core
  // modules come from flarum.reg, mithril is the global `m`.
  // Tabs: ledger entries (with followers) / follow records /
  // change logs / settings (the registered settings form, unchanged).
  var app = flarum.reg.get('core', 'admin/app');
  var ExtensionPage = flarum.reg.get('core', 'admin/components/ExtensionPage');

  class AnnouncementAdminPage extends ExtensionPage {
    constructor() {
      super();
      this.tab = 'entries';
      this.loaded = false;
      this.error = '';
      this.entries = [];
      this.follows = [];
      this.logs = [];
    }

    oninit(vnode) {
      super.oninit(vnode);
      this.load();
    }

    load() {
      var self = this;
      app.request({ method: 'GET', url: '/api/hooey/ledger/admin/records' }).then(
        function (res) {
          self.entries = (res && res.entries) || [];
          self.follows = (res && res.follows) || [];
          self.logs = (res && res.logs) || [];
          self.loaded = true;
          self.error = '';
          m.redraw();
        },
        function (e) {
          self.error = (e && e.response && e.response.errors && e.response.errors[0]
            && e.response.errors[0].detail) || '加载失败，请刷新重试。';
          self.loaded = true;
          m.redraw();
        }
      );
    }

    table(headers, rows, emptyText) {
      if (!rows.length) return m('p', emptyText);
      var cell = { padding: '6px 10px 6px 0', verticalAlign: 'top' };
      return m('div', { style: { overflowX: 'auto' } }, [
        m('table', { style: { borderCollapse: 'collapse', width: '100%' } }, [
          m('thead', m('tr', headers.map(function (h) {
            return m('th', { style: Object.assign({}, cell, { textAlign: 'left', borderBottom: '1px solid #ddd', whiteSpace: 'nowrap' }) }, h);
          }))),
          m('tbody', rows.map(function (row) {
            return m('tr', row.map(function (c) {
              return m('td', { style: Object.assign({}, cell, { borderBottom: '1px solid #eee' }) }, c);
            }));
          }))
        ])
      ]);
    }

    entriesPane() {
      return m('div', [
        m('h3', '公共台账条目（' + this.entries.length + '）'),
        m('p', [
          m('a', { href: '/ledger', target: '_blank', rel: 'noopener' }, '打开公共台账'),
          ' · ',
          m('a', { href: '/weekly', target: '_blank', rel: 'noopener' }, '打开每周简报')
        ]),
        this.table(
          ['标题', '分类', '状态', '责任方', '承诺期限', '最新进展', '证据帖', '关注', '关注者', '创建人', '更新时间'],
          this.entries.map(function (it) {
            return [
              it.title,
              it.category,
              it.display_status_label,
              it.responsible || '—',
              it.deadline || '—',
              it.progress || '—',
              it.evidence
                ? m('a', { href: it.evidence.url, target: '_blank', rel: 'noopener' }, it.evidence.title)
                : '—',
              String(it.follow_count),
              (it.followers || []).join('、') || '—',
              it.created_by_label || '—',
              it.updated_at || '—'
            ];
          }),
          '暂无条目。管理员、业委会成员或物业服务在前台「公共台账」新建。'
        )
      ]);
    }

    followsPane() {
      return m('div', [
        m('h3', '关注记录（' + this.follows.length + '）'),
        this.table(
          ['条目', '关注者', '关注时间'],
          this.follows.map(function (r) {
            return [r.entry_title, r.user_label, r.created_at || '—'];
          }),
          '暂无关注记录。'
        )
      ]);
    }

    logsPane() {
      return m('div', [
        m('h3', '变更记录（' + this.logs.length + '）'),
        this.table(
          ['条目', '记录', '状态', '进展', '操作人', '时间'],
          this.logs.map(function (r) {
            var status = r.from_status_label && r.to_status_label && r.from_status_label !== r.to_status_label
              ? r.from_status_label + ' → ' + r.to_status_label
              : (r.to_status_label || '—');
            return [r.entry_title, r.action_label, status, r.note || '—', r.user_label || '—', r.created_at || '—'];
          }),
          '暂无变更记录。'
        )
      ]);
    }

    content() {
      var self = this;
      var tabs = [
        ['entries', '台账条目'],
        ['follows', '关注记录'],
        ['logs', '变更记录'],
        ['settings', '设置']
      ];
      return m('div.container', [
        m('h2', 'lk 公告已读'),
        m('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '12px 0' } },
          tabs.map(function (t) {
            return m('button.Button' + (self.tab === t[0] ? '.Button--primary' : ''), {
              type: 'button',
              onclick: function () { self.tab = t[0]; }
            }, t[1]);
          })),
        this.error ? m('div.Alert.Alert--error', this.error) : null,
        !this.loaded && this.tab !== 'settings' ? m('p', '加载中…') : null,
        this.loaded && this.tab === 'entries' ? this.entriesPane() : null,
        this.loaded && this.tab === 'follows' ? this.followsPane() : null,
        this.loaded && this.tab === 'logs' ? this.logsPane() : null,
        this.tab === 'settings'
          ? m('div.ExtensionPage-settings', this.settingsForm(null))
          : null
      ]);
    }
  }

  app.initializers.add('leungking-announcement-read-admin', function () {
    var S = function (key, type, label, help) {
      return { setting: 'leungking-announcement-read.' + key, type: type, label: label, help: help };
    };
    app.registry.for('leungking-announcement-read')
      .registerSetting(S('enabled', 'bool', '开启公告已读', '关闭后公告卡片不再显示，已读记录保留。会议纪要与公共账目也随之关闭；公共台账与每周简报有各自开关，不受影响。'))
      .registerSetting(S('manager_groups', 'text', '可设置公告的用户组', '组名，多个用英文逗号分隔。管理员始终可以设置。会议纪要、公共账目的标记与公共台账的维护也用这组人。'))
      .registerSetting(S('resident_group', 'text', '认证住户组名', '该组成员与持有有效房屋认证的住户都会被记已读并计数，也可以关注公共台账条目。'))
      .registerSetting(S('show_reader_list', 'bool', '显示已读名单', '关闭后只显示已读人数，不显示名单。访客只看昵称，登录后显示房号与昵称。'))
      .registerSetting(S('show_unread_to_publisher', 'bool', '发布者可看未读名单', '催办名单始终只有发布者与管理员可见；关闭后只有管理员可见。'))
      .registerSetting(S('meeting_enabled', 'bool', '开启会议纪要', '关闭后纪要卡片与归档页不再显示，已标记的记录保留。'))
      .registerSetting(S('meeting_tag_slugs', 'text', '会议纪要板块', '可标记会议纪要的板块 slug，多个用英文逗号分隔。默认 hoa,community（业委会筹备、小区议事）。'))
      .registerSetting(S('accounts_enabled', 'bool', '开启公共账目', '关闭后账目卡片与公示页不再显示，已标记的记录保留。'))
      .registerSetting(S('notification_retention_days', 'number', '已读通知保留天数', '已读超过该天数的站内通知每日自动清理，未读不删。默认 30 天，填 0 关闭清理。'))
      .registerSetting(S('accounts_tag_slugs', 'text', '公共账目板块', '可标记公共账目的板块 slug，多个用英文逗号分隔。默认 community,hoa（小区议事、业委会筹备）。'))
      .registerSetting(S('ledger_enabled', 'bool', '开启公共台账', '关闭后 /ledger 不再显示，条目、关注与记录保留。'))
      .registerSetting(S('ledger_categories', 'text', '公共台账分类', '分类名，多个用逗号分隔。默认 电梯,公区,门禁,绿化,其他。改名后旧条目保留原分类，编辑时仍可保留。'))
      .registerSetting(S('ledger_overdue_days', 'number', '公共台账逾期天数', '未完成条目：承诺期限已过即逾期；没有承诺期限的，超过该天数没有更新也算逾期。默认 7 天，填 0 只按承诺期限判逾期。'))
      .registerSetting(S('weekly_enabled', 'bool', '开启每周简报', '按自然周汇总上周一至周日。关闭后 /weekly 不再显示。'))
      .registerSetting(S('weekly_section_limit', 'number', '每周简报每栏条数', '每个栏目最多列多少条，标题旁的总数不受影响。默认 10，范围 1-30。'))
      .registerSetting(S('weekly_invite_url', 'text', '业主邀请链接', '仅管理员在每周简报里可见可复制，非管理员一律看不到。留空不显示。可以填完整链接或站内路径。'))
      .registerSetting(S('weekly_wechat_origin', 'text', '微信文案域名', '复制微信文案里的链接改用这个域名（如 https://api.example.com），页面上的链接仍用当前域名。留空用当前域名。'))
      .registerPage(AnnouncementAdminPage);
  });
})();
module.exports = {};
