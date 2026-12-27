# announcement-read

Flarum extension: announcement read receipts （公告已读）.

- Admins and members of the configured manager groups (default
  业委会成员 / 物业服务） can mark any discussion as an announcement
  from the discussion page （设为公告 / 取消公告）.
- Certified residents （认证住户： active residence membership or the
  resident group) are recorded as read automatically when they open
  the announcement. No button to tap.
- The announcement card at the top of the discussion shows
  已读 X / Y 人 and an expandable reader list with read times.
  Labels follow the site display-name rule: guests see nicknames
  only, logged-in viewers see 房号 · 昵称. Room numbers are never
  sent to guests.
- The unread （催办） list is visible only to the publisher who marked
  the announcement and to admins, with a copy button. Other managers
  and residents never receive it from the API.
- Unmarking an announcement deletes its read records; marking again
  starts from zero. Deleting the discussion or a user cascades.

## 后台配置

后台 → 扩展 → 公告已读：总开关、可设置公告的用户组（逗号分隔组名）、
认证住户组名、是否显示已读名单、发布者是否可看未读名单。
