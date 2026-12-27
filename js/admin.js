(function () {
  var app = flarum.reg.get('core', 'admin/app');
  app.initializers.add('leungking-announcement-read-admin', function () {
    var S = function (key, type, label, help) {
      return { setting: 'leungking-announcement-read.' + key, type: type, label: label, help: help };
    };
    app.registry.for('leungking-announcement-read')
      .registerSetting(S('enabled', 'bool', '开启公告已读', '关闭后公告卡片不再显示，已读记录保留。会议纪要与公共账目也随之关闭。'))
      .registerSetting(S('manager_groups', 'text', '可设置公告的用户组', '组名，多个用英文逗号分隔。管理员始终可以设置。会议纪要与公共账目的标记也用这组人。'))
      .registerSetting(S('resident_group', 'text', '认证住户组名', '该组成员与持有有效房屋认证的住户都会被记已读并计数。'))
      .registerSetting(S('show_reader_list', 'bool', '显示已读名单', '关闭后只显示已读人数，不显示名单。访客只看昵称，登录后显示房号与昵称。'))
      .registerSetting(S('show_unread_to_publisher', 'bool', '发布者可看未读名单', '催办名单始终只有发布者与管理员可见；关闭后只有管理员可见。'))
      .registerSetting(S('meeting_enabled', 'bool', '开启会议纪要', '关闭后纪要卡片与归档页不再显示，已标记的记录保留。'))
      .registerSetting(S('meeting_tag_slugs', 'text', '会议纪要板块', '可标记会议纪要的板块 slug，多个用英文逗号分隔。默认 hoa,community（业委会筹备、小区议事）。'))
      .registerSetting(S('accounts_enabled', 'bool', '开启公共账目', '关闭后账目卡片与公示页不再显示，已标记的记录保留。'))
      .registerSetting(S('notification_retention_days', 'number', '已读通知保留天数', '已读超过该天数的站内通知每日自动清理，未读不删。默认 30 天，填 0 关闭清理。'))
      .registerSetting(S('accounts_tag_slugs', 'text', '公共账目板块', '可标记公共账目的板块 slug，多个用英文逗号分隔。默认 community,hoa（小区议事、业委会筹备）。'));
  });
})();
module.exports = {};
