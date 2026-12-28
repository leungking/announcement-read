# announcement-read

Flarum extension: announcement read receipts （公告已读）, meeting
minutes archive （会议纪要）, public accounts （公共账目）, public ledger
（公共台账） and weekly brief （每周简报）. They live in one extension
because they are the same job: managers publish an official record
and residents read and follow it.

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
会议纪要开关与板块 slug、公共账目开关与板块 slug、
公共台账开关/分类/逾期天数、每周简报开关/天数/每栏条数/业主邀请链接。
后台页另有台账条目、关注记录、变更记录三个页签。

## 公共台账

- `/ledger` is a public page (guests included) tracking public
  issues: 标题 / 分类（default 电梯、公区、门禁、绿化、其他）/ 状态
  （待回复、已回复、整改中、已完成）/ 责任方 / 承诺期限 / 最新进展 /
  证据帖链接 / 关注人数， with category and status filters and an
  open / overdue / done summary.
- 逾期 is derived, never stored: an unfinished entry is overdue
  when its promised deadline has passed, or — with no deadline —
  when it has not been updated for more than the configured overdue
  days (default 7; 0 = deadline only). Overdue entries sort first.
- Admins and the configured manager groups create and edit entries
  on the page itself. The evidence post is optional (link or id);
  its title and link are only shown to viewers who can see that
  discussion.
- Certified residents (and managers) can follow an entry. When a
  manager changes its status or progress, followers get an in-site
  notification linking back to `/ledger`. Every create / status /
  progress / edit is audit-logged.
- Admin page tabs: 台账条目 (with followers) / 关注记录 / 变更记录 /
  设置. Settings: ledger switch, categories, overdue days.
- `seeds/ledger-seed.sql` optionally seeds two entries from
  existing evidence posts (ids and categories at the top of the
  file; title and creator come from the post, responsible party /
  deadline / progress stay empty). Idempotent; run once after the
  migrations.

## 每周简报

- `/weekly` is a public share card auto-summarising the previous
  natural week (last Monday to Sunday, Asia/Shanghai):
  announcements marked in the window,
  public-ledger summary plus entries changed in the window, new
  posts, repairs touched in the window, upcoming activities with
  signup counts, and hot group buys (still open, most joined
  first). Repair / activity / group-buy sections appear only when
  those extensions' tables exist.
- Only discussions visible to the viewer are aggregated, so hidden
  boards never leak into the brief for guests. Section headings
  show true totals; each section lists at most the configured
  number of items (default 10).
- 复制微信文案 copies a plain-text brief with absolute links, ready
  to paste into a chat group. An owner-invite link set in the admin
  settings is appended to the card and the copied text only for
  logged-in certified residents and admins — guests and uncertified
  members never receive it; empty (default) shows nothing.
- Settings: weekly switch, per-section limit, invite link.
  Ledger and weekly have their own switches and keep working when
  the announcement switch is off.
