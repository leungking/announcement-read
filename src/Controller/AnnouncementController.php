<?php

namespace Hooey\AnnouncementRead\Controller;

use Carbon\Carbon;
use Flarum\Discussion\Discussion;
use Flarum\Http\RequestUtil;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Illuminate\Database\Capsule\Manager as DB;
use Hooey\AnnouncementRead\Support\AccessTrait;
use Illuminate\Support\Arr;
use Laminas\Diactoros\Response\JsonResponse;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Announcement read receipts.
 *
 * GET  /api/hooey/announcement/{id}         status for one discussion
 * POST /api/hooey/announcement/{id}/read    record the actor as read
 * POST /api/hooey/announcement/{id}/toggle  {announcement: bool}
 * POST /api/hooey/announcement/{id}/meeting {meeting_date, attendees,
 *      resolutions} or {remove: true} — meeting minutes （会议纪要）
 * POST /api/hooey/announcement/{id}/accounts {period, opening_balance,
 *      items: [{kind, label, amount}]} or {remove: true} — 公共账目
 * GET  /api/hooey/meetings         meeting archive, newest date first
 * GET  /api/hooey/public-accounts  accounts archive, newest first
 *
 * Meeting minutes and public accounts live in this extension because
 * they are the same job as announcements: managers publish an official
 * record on a discussion and residents read it. Marking is limited to
 * the configured boards (tag slugs) and to the same manager groups;
 * editing or removing an existing record stays possible if the
 * discussion later leaves those boards. Archive lists only ever
 * return discussions visible to the actor, so a board hidden from
 * guests never leaks its titles through the archive.
 *
 * Rules:
 * - Only admins and members of the configured manager groups
 *   (default 业委会成员 / 物业服务) may mark or unmark an announcement.
 * - Only certified residents are recorded and counted. Certified =
 *   an active residence membership (when the residences tables are
 *   present) or membership of the configured resident group
 *   (default 认证住户). The counted set is the union, so the reader
 *   list, the total and the unread list always agree.
 * - Reader labels follow the site display-name rule: guests see the
 *   nickname only, logged-in viewers see "房号 · 昵称". Room numbers
 *   are never sent to guests.
 * - The unread (催办) list is returned only to the publisher who
 *   marked the announcement and to admins. Everyone else gets null.
 * - Unmarking deletes the announcement and its read records, so
 *   marking again starts from zero.
 */
class AnnouncementController implements RequestHandlerInterface
{
    use AccessTrait;

    public function __construct(private SettingsRepositoryInterface $settings)
    {
    }

    private function get(string $key, string $default = ''): string
    {
        $value = $this->settings->get('leungking-announcement-read.'.$key, $default);

        return $value === null ? $default : (string) $value;
    }

    private function on(string $key): bool
    {
        return $this->get($key, '1') !== '0';
    }

    public function handle(ServerRequestInterface $request): ResponseInterface
    {
        $actor = RequestUtil::getActor($request);
        $id = (int) Arr::get($request->getAttribute('routeParameters'), 'id');
        $path = $request->getUri()->getPath();

        if (str_ends_with($path, '/hooey/meetings')) {
            return $this->meetingList($actor);
        }
        if (str_ends_with($path, '/hooey/public-accounts')) {
            return $this->accountsList($actor);
        }

        if (! $this->on('enabled')) {
            return new JsonResponse(['data' => ['enabled' => false, 'discussion_id' => $id]]);
        }

        $discussion = Discussion::query()->whereVisibleTo($actor)->find($id);
        if (! $discussion) {
            return new JsonResponse(['errors' => [['detail' => '帖子不存在或不可见。']]], 404);
        }

        if (str_ends_with($path, '/read')) {
            return $this->markRead($actor, $discussion);
        }

        if (str_ends_with($path, '/toggle')) {
            $body = $request->getParsedBody();
            $body = is_array($body) ? $body : [];

            return $this->toggle($actor, $discussion, ! empty($body['announcement']));
        }

        if (str_ends_with($path, '/meeting')) {
            $body = $request->getParsedBody();

            return $this->saveMeeting($actor, $discussion, is_array($body) ? $body : []);
        }

        if (str_ends_with($path, '/accounts')) {
            $body = $request->getParsedBody();

            return $this->saveAccounts($actor, $discussion, is_array($body) ? $body : []);
        }

        return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
    }

    private function markRead(User $actor, Discussion $discussion): ResponseInterface
    {
        if ($actor->isGuest()) {
            return new JsonResponse(['errors' => [['detail' => '请先登录。']]], 403);
        }

        $announcement = $this->announcement((int) $discussion->id);
        if (! $announcement) {
            return new JsonResponse(['errors' => [['detail' => '该帖不是公告。']]], 422);
        }

        // Only certified residents are recorded; anyone else opening
        // the post is a no-op that still returns the current status.
        if (in_array((int) $actor->id, $this->certifiedIds(), true)) {
            DB::table('hooey_announcement_reads')->insertOrIgnore([
                'discussion_id' => (int) $discussion->id,
                'user_id' => (int) $actor->id,
                'read_at' => Carbon::now('UTC')->toDateTimeString(),
            ]);
        }

        return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
    }

    private function toggle(User $actor, Discussion $discussion, bool $on): ResponseInterface
    {
        if (! $this->canManage($actor)) {
            return new JsonResponse(['errors' => [['detail' => '只有管理员、业委会成员或物业服务可以设置公告。']]], 403);
        }

        $discussionId = (int) $discussion->id;

        if ($on) {
            // Idempotent: re-marking keeps the original publisher.
            DB::table('hooey_announcements')->insertOrIgnore([
                'discussion_id' => $discussionId,
                'created_by' => (int) $actor->id,
                'created_at' => Carbon::now('UTC')->toDateTimeString(),
                'updated_at' => Carbon::now('UTC')->toDateTimeString(),
            ]);
        } else {
            DB::transaction(function () use ($discussionId) {
                DB::table('hooey_announcement_reads')->where('discussion_id', $discussionId)->delete();
                DB::table('hooey_announcements')->where('discussion_id', $discussionId)->delete();
            });
        }

        return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
    }

    private function announcement(int $discussionId): ?object
    {
        return DB::table('hooey_announcements')->where('discussion_id', $discussionId)->first();
    }




    private function payload(User $actor, Discussion $discussion): array
    {
        $discussionId = (int) $discussion->id;
        $announcement = $this->announcement($discussionId);
        $certified = $this->certifiedIds();
        $isCertified = ! $actor->isGuest() && in_array((int) $actor->id, $certified, true);

        $base = [
            'enabled' => true,
            'discussion_id' => $discussionId,
            'is_announcement' => $announcement !== null,
            'can_manage' => $this->canManage($actor),
            'logged_in' => ! $actor->isGuest(),
            'is_certified' => $isCertified,
            'my_read' => false,
            'is_publisher' => false,
            'publisher_label' => null,
            'announced_at' => null,
            'read_count' => 0,
            'total_residents' => count($certified),
            'readers' => [],
            'unread' => null,
            'meeting_enabled' => $this->on('meeting_enabled'),
            'accounts_enabled' => $this->on('accounts_enabled'),
            'in_meeting_board' => $this->inBoard($discussion, 'meeting_tag_slugs', 'hoa,community'),
            'in_accounts_board' => $this->inBoard($discussion, 'accounts_tag_slugs', 'community,hoa'),
            'meeting' => $this->on('meeting_enabled') ? $this->meetingPayload($discussionId) : null,
            'accounts' => $this->on('accounts_enabled') ? $this->accountsPayload($discussionId) : null,
        ];

        if (! $announcement) {
            return $base;
        }

        $publisherId = (int) $announcement->created_by;
        $base['is_publisher'] = ! $actor->isGuest() && (int) $actor->id === $publisherId;
        $base['announced_at'] = $this->formatTime($announcement->created_at);
        $base['publisher_label'] = $this->labels($actor, [$publisherId])[$publisherId] ?? null;

        // Only currently-certified residents count, so the reader
        // list, total and unread list always reconcile.
        $readRows = DB::table('hooey_announcement_reads')
            ->where('discussion_id', $discussionId)
            ->whereIn('user_id', $certified === [] ? [0] : $certified)
            ->orderBy('read_at')
            ->orderBy('id')
            ->get(['user_id', 'read_at']);

        $readerIds = $readRows->map(fn ($row) => (int) $row->user_id)->all();
        $base['read_count'] = count($readerIds);
        $base['my_read'] = ! $actor->isGuest() && in_array((int) $actor->id, $readerIds, true);

        if ($this->on('show_reader_list')) {
            $readerLabels = $this->labels($actor, $readerIds);
            $base['readers'] = $readRows->map(fn ($row) => [
                'label' => $readerLabels[(int) $row->user_id] ?? '',
                'read_at' => $this->formatTime($row->read_at),
            ])->all();
        }

        $maySeeUnread = $actor->isAdmin()
            || ($base['is_publisher'] && $this->on('show_unread_to_publisher'));
        if ($maySeeUnread) {
            $unreadIds = array_values(array_diff($certified, $readerIds));
            $unreadLabels = $this->labels($actor, $unreadIds);
            $unread = array_map(
                fn ($uid) => ['label' => $unreadLabels[$uid] ?? ''],
                $unreadIds
            );
            usort($unread, fn ($a, $b) => strnatcmp($a['label'], $b['label']));
            $base['unread'] = $unread;
        }

        return $base;
    }

    /** @return string[] */
    private function slugs(string $key, string $default): array
    {
        $slugs = array_values(array_filter(array_map(
            'trim',
            explode(',', $this->get($key, $default))
        )));

        return $slugs === [] ? explode(',', $default) : $slugs;
    }

    private function inBoard(Discussion $discussion, string $key, string $default): bool
    {
        if (! DB::schema()->hasTable('discussion_tag') || ! DB::schema()->hasTable('tags')) {
            return false;
        }

        return DB::table('discussion_tag')
            ->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->where('discussion_tag.discussion_id', (int) $discussion->id)
            ->whereIn('tags.slug', $this->slugs($key, $default))
            ->exists();
    }

    private function saveMeeting(User $actor, Discussion $discussion, array $body): ResponseInterface
    {
        if (! $this->on('meeting_enabled')) {
            return $this->error('会议纪要未开启。', 422);
        }
        if (! $this->canManage($actor)) {
            return $this->error('只有管理员、业委会成员或物业服务可以标记会议纪要。', 403);
        }

        $discussionId = (int) $discussion->id;
        $existing = DB::table('hooey_meeting_minutes')->where('discussion_id', $discussionId)->first();

        if (! empty($body['remove'])) {
            DB::table('hooey_meeting_minutes')->where('discussion_id', $discussionId)->delete();

            return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
        }

        if (! $existing && ! $this->inBoard($discussion, 'meeting_tag_slugs', 'hoa,community')) {
            return $this->error('只有业委会筹备、小区议事板块的帖子可以标记会议纪要。', 422);
        }

        $date = trim((string) ($body['meeting_date'] ?? ''));
        $attendees = trim((string) ($body['attendees'] ?? ''));
        $resolutions = trim((string) ($body['resolutions'] ?? ''));
        $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
        if (! $parsed || $parsed->format('Y-m-d') !== $date) {
            return $this->error('会议日期必填，格式：年-月-日。', 422);
        }
        if ($resolutions === '') {
            return $this->error('决议必填。', 422);
        }
        if (mb_strlen($attendees) > 2000 || mb_strlen($resolutions) > 5000) {
            return $this->error('参会或决议太长。', 422);
        }

        $now = Carbon::now('UTC')->toDateTimeString();
        if ($existing) {
            DB::table('hooey_meeting_minutes')->where('discussion_id', $discussionId)->update([
                'meeting_date' => $date,
                'attendees' => $attendees === '' ? null : $attendees,
                'resolutions' => $resolutions,
                'updated_at' => $now,
            ]);
        } else {
            DB::table('hooey_meeting_minutes')->insert([
                'discussion_id' => $discussionId,
                'meeting_date' => $date,
                'attendees' => $attendees === '' ? null : $attendees,
                'resolutions' => $resolutions,
                'created_by' => (int) $actor->id,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
    }

    private function saveAccounts(User $actor, Discussion $discussion, array $body): ResponseInterface
    {
        if (! $this->on('accounts_enabled')) {
            return $this->error('公共账目未开启。', 422);
        }
        if (! $this->canManage($actor)) {
            return $this->error('只有管理员、业委会成员或物业服务可以标记公共账目。', 403);
        }

        $discussionId = (int) $discussion->id;
        $existing = DB::table('hooey_public_accounts')->where('discussion_id', $discussionId)->first();

        if (! empty($body['remove'])) {
            // Items cascade with the account row.
            DB::table('hooey_public_accounts')->where('discussion_id', $discussionId)->delete();

            return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
        }

        if (! $existing && ! $this->inBoard($discussion, 'accounts_tag_slugs', 'community,hoa')) {
            return $this->error('只有小区议事、业委会筹备板块的帖子可以标记公共账目。', 422);
        }

        $period = trim((string) ($body['period'] ?? ''));
        if (mb_strlen($period) > 100) {
            return $this->error('账期太长。', 422);
        }
        $opening = $body['opening_balance'] ?? 0;
        if (! is_numeric($opening) || abs((float) $opening) > 999999999) {
            return $this->error('上期结余必须是数字。', 422);
        }

        $rawItems = $body['items'] ?? null;
        if (! is_array($rawItems) || $rawItems === [] || count($rawItems) > 100) {
            return $this->error('明细至少一行，最多 100 行。', 422);
        }
        $items = [];
        foreach ($rawItems as $raw) {
            if (! is_array($raw)) {
                return $this->error('明细格式不对。', 422);
            }
            $kind = (string) ($raw['kind'] ?? '');
            $label = trim((string) ($raw['label'] ?? ''));
            $amount = $raw['amount'] ?? null;
            if (! in_array($kind, ['income', 'expense'], true)
                || $label === '' || mb_strlen($label) > 100
                || ! is_numeric($amount) || (float) $amount <= 0 || (float) $amount > 99999999) {
                return $this->error('明细每行：收入或支出、项目、金额（大于 0）。', 422);
            }
            $items[] = [
                'kind' => $kind,
                'label' => $label,
                'amount' => round((float) $amount, 2),
            ];
        }

        $now = Carbon::now('UTC')->toDateTimeString();
        DB::transaction(function () use ($existing, $discussionId, $period, $opening, $items, $actor, $now) {
            if ($existing) {
                $accountId = (int) $existing->id;
                DB::table('hooey_public_accounts')->where('id', $accountId)->update([
                    'period' => $period === '' ? null : $period,
                    'opening_balance' => round((float) $opening, 2),
                    'updated_at' => $now,
                ]);
                DB::table('hooey_public_account_items')->where('account_id', $accountId)->delete();
            } else {
                $accountId = (int) DB::table('hooey_public_accounts')->insertGetId([
                    'discussion_id' => $discussionId,
                    'period' => $period === '' ? null : $period,
                    'opening_balance' => round((float) $opening, 2),
                    'created_by' => (int) $actor->id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
            foreach ($items as $i => $item) {
                DB::table('hooey_public_account_items')->insert([
                    'account_id' => $accountId,
                    'kind' => $item['kind'],
                    'label' => $item['label'],
                    'amount' => $item['amount'],
                    'sort' => $i,
                ]);
            }
        });

        return new JsonResponse(['data' => $this->payload($actor, $discussion)]);
    }

    private function meetingPayload(int $discussionId): ?array
    {
        if (! DB::schema()->hasTable('hooey_meeting_minutes')) {
            return null;
        }
        $row = DB::table('hooey_meeting_minutes')->where('discussion_id', $discussionId)->first();
        if (! $row) {
            return null;
        }

        return [
            'date' => (string) $row->meeting_date,
            'attendees' => (string) ($row->attendees ?? ''),
            'resolutions' => (string) ($row->resolutions ?? ''),
        ];
    }

    private function accountsPayload(int $discussionId): ?array
    {
        if (! DB::schema()->hasTable('hooey_public_accounts')) {
            return null;
        }
        $row = DB::table('hooey_public_accounts')->where('discussion_id', $discussionId)->first();
        if (! $row) {
            return null;
        }

        return $this->accountsRowPayload($row);
    }

    private function accountsRowPayload(object $row): array
    {
        $items = [];
        $income = 0.0;
        $expense = 0.0;
        foreach (DB::table('hooey_public_account_items')
            ->where('account_id', (int) $row->id)
            ->orderBy('sort')->orderBy('id')->get() as $item) {
            $amount = round((float) $item->amount, 2);
            if ($item->kind === 'income') {
                $income += $amount;
            } else {
                $expense += $amount;
            }
            $items[] = [
                'kind' => (string) $item->kind,
                'label' => (string) $item->label,
                'amount' => number_format($amount, 2, '.', ''),
            ];
        }
        $opening = round((float) $row->opening_balance, 2);
        $income = round($income, 2);
        $expense = round($expense, 2);

        return [
            'period' => (string) ($row->period ?? ''),
            'opening_balance' => number_format($opening, 2, '.', ''),
            'income_total' => number_format($income, 2, '.', ''),
            'expense_total' => number_format($expense, 2, '.', ''),
            'balance' => number_format(round($opening + $income - $expense, 2), 2, '.', ''),
            'items' => $items,
        ];
    }

    private function meetingList(User $actor): ResponseInterface
    {
        if (! $this->on('enabled') || ! $this->on('meeting_enabled')
            || ! DB::schema()->hasTable('hooey_meeting_minutes')) {
            return new JsonResponse(['data' => ['enabled' => false, 'items' => []]]);
        }

        $rows = DB::table('hooey_meeting_minutes')
            ->orderByDesc('meeting_date')->orderByDesc('id')->limit(200)->get();
        $ids = $rows->map(fn ($r) => (int) $r->discussion_id)->all();
        $visible = $this->visibleDiscussions($actor, $ids);
        $tags = $this->tagNames(array_keys($visible));

        $items = [];
        foreach ($rows as $row) {
            $d = $visible[(int) $row->discussion_id] ?? null;
            if (! $d) {
                continue;
            }
            $items[] = [
                'discussion_id' => (int) $d->id,
                'title' => (string) $d->title,
                'url' => $this->discussionUrl($d),
                'tags' => $tags[(int) $d->id] ?? [],
                'date' => (string) $row->meeting_date,
                'attendees' => (string) ($row->attendees ?? ''),
                'resolutions' => (string) ($row->resolutions ?? ''),
            ];
        }

        return new JsonResponse(['data' => ['enabled' => true, 'items' => $items]]);
    }

    private function accountsList(User $actor): ResponseInterface
    {
        if (! $this->on('enabled') || ! $this->on('accounts_enabled')
            || ! DB::schema()->hasTable('hooey_public_accounts')) {
            return new JsonResponse(['data' => ['enabled' => false, 'items' => []]]);
        }

        $rows = DB::table('hooey_public_accounts')
            ->orderByDesc('updated_at')->orderByDesc('id')->limit(200)->get();
        $ids = $rows->map(fn ($r) => (int) $r->discussion_id)->all();
        $visible = $this->visibleDiscussions($actor, $ids);
        $tags = $this->tagNames(array_keys($visible));

        $items = [];
        foreach ($rows as $row) {
            $d = $visible[(int) $row->discussion_id] ?? null;
            if (! $d) {
                continue;
            }
            $items[] = array_merge([
                'discussion_id' => (int) $d->id,
                'title' => (string) $d->title,
                'url' => $this->discussionUrl($d),
                'tags' => $tags[(int) $d->id] ?? [],
                'updated_at' => $this->formatTime($row->updated_at),
            ], $this->accountsRowPayload($row));
        }

        return new JsonResponse(['data' => ['enabled' => true, 'items' => $items]]);
    }

}
