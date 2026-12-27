(function () {
  var app = flarum.reg.get('core', 'admin/app');
  app.initializers.add('leungking-announcement-read-admin', function () {
    var S = function (key, type, label, help) {
      return { setting: 'leungking-announcement-read.' + key, type: type, label: label, help: help };
    };
    app.registry.for('leungking-announcement-read')
      .registerSetting(S('enabled', 'bool', '开启公告已读', '关闭后公告卡片不再显示，已读记录保留。'))
      .registerSetting(S('manager_groups', 'text', '可设置公告的用户组', '组名，多个用英文逗号分隔。管理员始终可以设置。'))
      .registerSetting(S('resident_group', 'text', '认证住户组名', '该组成员与持有有效房屋认证的住户都会被记已读并计数。'))
      .registerSetting(S('show_reader_list', 'bool', '显示已读名单', '关闭后只显示已读人数，不显示名单。访客只看昵称，登录后显示房号与昵称。'))
      .registerSetting(S('show_unread_to_publisher', 'bool', '发布者可看未读名单', '催办名单始终只有发布者与管理员可见；关闭后只有管理员可见。'));
  });
})();
module.exports = {};
