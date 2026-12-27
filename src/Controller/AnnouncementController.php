<?php

namespace Hooey\AnnouncementRead\Controller;

use Carbon\Carbon;
use Flarum\Discussion\Discussion;
use Flarum\Http\RequestUtil;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Illuminate\Database\Capsule\Manager as DB;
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

    /** Admins plus members of the configured manager groups. */
    private function canManage(User $actor): bool
    {
        if ($actor->isGuest()) {
            return false;
        }
        if ($actor->isAdmin()) {
            return true;
        }

        $names = array_values(array_filter(array_map(
            'trim',
            explode(',', $this->get('manager_groups', '业委会成员,物业服务'))
        )));
        if ($names === []) {
            return false;
        }

        return DB::table('group_user')
            ->join('groups', 'groups.id', '=', 'group_user.group_id')
            ->where('group_user.user_id', (int) $actor->id)
            ->where(function ($q) use ($names) {
                $q->whereIn('groups.name_singular', $names)
                    ->orWhereIn('groups.name_plural', $names);
            })
            ->exists();
    }

    /**
     * Certified resident user ids: active residence memberships (when
     * the residences tables exist) union resident-group members.
     *
     * @return int[]
     */
    private function certifiedIds(): array
    {
        $ids = [];

        if (DB::schema()->hasTable('hooey_residence_memberships')) {
            $ids = DB::table('hooey_residence_memberships')
                ->where('status', 'active')
                ->where(function ($q) {
                    $q->whereNull('expires_at')->orWhere('expires_at', '>', Carbon::now());
                })
                ->distinct()
                ->pluck('user_id')
                ->map(fn ($v) => (int) $v)
                ->all();
        }

        $residentGroup = trim($this->get('resident_group', '认证住户'));
        if ($residentGroup !== '') {
            $groupIds = DB::table('group_user')
                ->join('groups', 'groups.id', '=', 'group_user.group_id')
                ->where(function ($q) use ($residentGroup) {
                    $q->where('groups.name_singular', $residentGroup)
                        ->orWhere('groups.name_plural', $residentGroup);
                })
                ->distinct()
                ->pluck('group_user.user_id')
                ->map(fn ($v) => (int) $v)
                ->all();
            $ids = array_merge($ids, $groupIds);
        }

        return array_values(array_unique($ids));
    }

    /**
     * Display labels for the given users, following the site rule:
     * guests nickname only; logged-in viewers "房号 · 昵称" when the
     * user holds an active certified residence, nickname otherwise.
     *
     * @param  int[]  $userIds
     * @return array<int, string>
     */
    private function labels(User $actor, array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }

        $names = [];
        foreach (DB::table('users')->whereIn('id', $userIds)->get(['id', 'username', 'nickname']) as $row) {
            $nickname = trim((string) ($row->nickname ?? ''));
            if ($nickname === '') {
                $nickname = preg_match('/^user_[0-9a-f]{8}$/', (string) $row->username)
                    ? '新邻居'
                    : (string) $row->username;
            }
            $names[(int) $row->id] = $nickname;
        }

        if ($actor->isGuest()
            || ! DB::schema()->hasTable('hooey_residence_memberships')
            || ! DB::schema()->hasTable('hooey_residences')) {
            return $names;
        }

        $rooms = [];
        $rows = DB::table('hooey_residence_memberships')
            ->join('hooey_residences', 'hooey_residences.id', '=', 'hooey_residence_memberships.residence_id')
            ->whereIn('hooey_residence_memberships.user_id', $userIds)
            ->where('hooey_residence_memberships.status', 'active')
            ->where(function ($q) {
                $q->whereNull('hooey_residence_memberships.expires_at')
                    ->orWhere('hooey_residence_memberships.expires_at', '>', Carbon::now());
            })
            ->orderBy('hooey_residence_memberships.id')
            ->get([
                'hooey_residence_memberships.user_id',
                'hooey_residences.building',
                'hooey_residences.unit',
                'hooey_residences.room_no',
            ]);
        foreach ($rows as $row) {
            $uid = (int) $row->user_id;
            if (! isset($rooms[$uid])) {
                $rooms[$uid] = $row->building.$row->unit.$row->room_no;
            }
        }

        foreach ($names as $uid => $nickname) {
            if (isset($rooms[$uid])) {
                $names[$uid] = $rooms[$uid].' · '.$nickname;
            }
        }

        return $names;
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

    /** Stored times are UTC; display in Beijing time. */
    private function formatTime($value): ?string
    {
        if (! $value) {
            return null;
        }

        return Carbon::parse((string) $value, 'UTC')
            ->setTimezone('Asia/Shanghai')
            ->format('Y-m-d H:i');
    }
}
