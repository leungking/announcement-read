# announcement-read

Flarum extension: announcement read receipts （公告已读）, meeting
minutes archive （会议纪要） and public accounts （公共账目）. The three
live in one extension because they are the same job: managers publish
an official record on a discussion and residents read it.

## 公告已读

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

## 会议纪要

- Discussions in the configured boards (default `hoa,community`:
  业委会筹备 / 小区议事） can be marked as meeting minutes by the same
  manager groups: 会议日期 / 参会 / 决议， edited in place on the
  discussion page.
- The discussion shows a 会议纪要 badge card with date, attendees and
  resolutions. `/meetings` is the archive list, newest meeting date
  first.

## 公共账目

- Discussions in the configured boards (default `community,hoa`:
  小区议事 / 业委会筹备） can be marked as public accounts: 账期 /
  上期结余 / 明细行（收入或支出、项目、金额，一行一条
  `收入|项目|金额`).
- The discussion shows a 公共账目 badge card with an item table and
  server-computed totals: 收入合计 / 支出合计 /
  结余 = 上期结余 + 收入 − 支出. `/accounts` is the public list.

Archive lists only return discussions visible to the viewer, so a
board hidden from guests never leaks its titles through `/meetings`
or `/accounts`. Editing or removing an existing record stays possible
if the discussion later leaves the configured boards.

## 后台配置

后台 → 扩展 → 公告已读：总开关、可设置公告的用户组（逗号分隔组名）、
认证住户组名、是否显示已读名单、发布者是否可看未读名单、
会议纪要开关与板块 slug、公共账目开关与板块 slug。
