<?php

namespace Hooey\AnnouncementRead\Support;

use Carbon\Carbon;
use Flarum\Discussion\Discussion;
use Flarum\User\User;
use Illuminate\Database\Capsule\Manager as DB;
use Laminas\Diactoros\Response\JsonResponse;
use Psr\Http\Message\ResponseInterface;

/**
 * Shared access rules for the announcement / meeting / accounts /
 * ledger / weekly controllers. The using class must provide
 * get(string $key, string $default = ''): string reading this
 * extension's settings.
 */
trait AccessTrait
{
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

    private function isCertified(User $actor): bool
    {
        return ! $actor->isGuest() && in_array((int) $actor->id, $this->certifiedIds(), true);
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

    private function error(string $detail, int $status): ResponseInterface
    {
        return new JsonResponse(['errors' => [['detail' => $detail]]], $status);
    }

    /**
     * Discussions visible to the actor, keyed by id. Lists go through
     * this so hidden boards never leak to guests.
     *
     * @param  int[]  $ids
     * @return array<int, Discussion>
     */
    private function visibleDiscussions(User $actor, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $out = [];
        foreach (Discussion::query()->whereVisibleTo($actor)->whereIn('id', $ids)->get() as $d) {
            $out[(int) $d->id] = $d;
        }

        return $out;
    }

    /** @param int[] $ids @return array<int, string[]> tag names per discussion */
    private function tagNames(array $ids): array
    {
        if ($ids === [] || ! DB::schema()->hasTable('discussion_tag') || ! DB::schema()->hasTable('tags')) {
            return [];
        }
        $out = [];
        foreach (DB::table('discussion_tag')
            ->join('tags', 'tags.id', '=', 'discussion_tag.tag_id')
            ->whereIn('discussion_tag.discussion_id', $ids)
            ->orderBy('tags.position')
            ->get(['discussion_tag.discussion_id', 'tags.name']) as $row) {
            $out[(int) $row->discussion_id][] = (string) $row->name;
        }

        return $out;
    }

    private function discussionUrl(Discussion $discussion): string
    {
        $slug = trim((string) ($discussion->slug ?? ''));

        return '/d/'.(int) $discussion->id.($slug !== '' ? '-'.$slug : '');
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
