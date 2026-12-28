<?php

namespace Hooey\AnnouncementRead\Controller;

use Carbon\Carbon;
use Flarum\Discussion\Discussion;
use Flarum\Http\RequestUtil;
use Flarum\Notification\NotificationSyncer;
use Flarum\Settings\SettingsRepositoryInterface;
use Flarum\User\User;
use Hooey\AnnouncementRead\LedgerStatus;
use Hooey\AnnouncementRead\Notification\LedgerStatusBlueprint;
use Hooey\AnnouncementRead\Support\AccessTrait;
use Illuminate\Database\Capsule\Manager as DB;
use Laminas\Diactoros\Response\JsonResponse;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Public ledger （公共台账） and weekly brief （每周简报）.
 *
 * GET  /api/hooey/ledger                    public list (guests too)
 * POST /api/hooey/ledger                    create (managers)
 * POST /api/hooey/ledger/{id}               edit (managers)
 * POST /api/hooey/ledger/{id}/delete        delete (managers)
 * POST /api/hooey/ledger/{id}/follow        {follow: bool}
 *      certified residents (and managers) follow an entry; status or
 *      progress changes send them an in-site notification
 * GET  /api/hooey/ledger/admin/records      admin: entries, follows, logs
 * GET  /api/hooey/weekly                    weekly brief aggregate
 *
 * Managers = admins plus the configured manager groups, same as
 * announcements. 逾期 is derived, never stored (see LedgerStatus).
 * The evidence discussion title/link is only returned when that
 * discussion is visible to the viewer. The weekly brief only ever
 * aggregates discussions visible to the viewer, and reads the
 * repair / activity / group-buy tables only when they exist, so
 * this extension works without those extensions installed.
 */
class LedgerWeeklyController implements RequestHandlerInterface
{
    use AccessTrait;

    public function __construct(
        private SettingsRepositoryInterface $settings,
        private NotificationSyncer $notifications,
    ) {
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

    private function intSetting(string $key, int $default, int $min, int $max): int
    {
        $value = $this->get($key, (string) $default);
        $n = is_numeric($value) ? (int) $value : $default;

        return max($min, min($max, $n));
    }

    /** @return string[] */
    private function categories(): array
    {
        return LedgerStatus::categories($this->get('ledger_categories', implode(',', LedgerStatus::DEFAULT_CATEGORIES)));
    }

    private function overdueDays(): int
    {
        return $this->intSetting('ledger_overdue_days', 7, 0, 365);
    }

    private function ledgerReady(): bool
    {
        return $this->on('ledger_enabled') && DB::schema()->hasTable('hooey_ledger_entries');
    }

    public function handle(ServerRequestInterface $request): ResponseInterface
    {
        $actor = RequestUtil::getActor($request);
        $path = $request->getUri()->getPath();
        $method = strtoupper($request->getMethod());
        $body = $request->getParsedBody();
        $body = is_array($body) ? $body : [];

        if (str_ends_with($path, '/hooey/weekly')) {
            return $this->weekly($actor);
        }
        if (str_ends_with($path, '/hooey/ledger/admin/records')) {
            return $this->adminRecords($actor);
        }
        if (preg_match('#/hooey/ledger/(\d+)/(follow|delete)$#', $path, $m)) {
            return $m[2] === 'follow'
                ? $this->follow($actor, (int) $m[1], ! empty($body['follow']))
                : $this->deleteEntry($actor, (int) $m[1]);
        }
        if (preg_match('#/hooey/ledger/(\d+)$#', $path, $m) && $method === 'POST') {
            return $this->saveEntry($actor, (int) $m[1], $body);
        }
        if (str_ends_with($path, '/hooey/ledger')) {
            return $method === 'POST'
                ? $this->saveEntry($actor, null, $body)
                : $this->ledgerList($actor);
        }

        return $this->error('不存在。', 404);
    }

    // ---- ledger -------------------------------------------------

    private function entryPayload(User $actor, object $row, array $followCounts, array $myFollows, array $evidence): array
    {
        $today = Carbon::now('Asia/Shanghai')->format('Y-m-d');
        $updatedDate = Carbon::parse((string) $row->updated_at, 'UTC')
            ->setTimezone('Asia/Shanghai')->format('Y-m-d');
        $display = LedgerStatus::displayStatus(
            (string) $row->status,
            $row->deadline ? (string) $row->deadline : null,
            $updatedDate,
            $today,
            $this->overdueDays()
        );
        $id = (int) $row->id;
        $discussionId = $row->discussion_id ? (int) $row->discussion_id : null;
        $evidenceDiscussion = $discussionId ? ($evidence[$discussionId] ?? null) : null;

        return [
            'id' => $id,
            'title' => (string) $row->title,
            'category' => (string) $row->category,
            'status' => (string) $row->status,
            'status_label' => LedgerStatus::label((string) $row->status),
            'display_status' => $display,
            'display_status_label' => LedgerStatus::label($display),
            'overdue' => $display === LedgerStatus::OVERDUE,
            'responsible' => (string) ($row->responsible ?? ''),
            'deadline' => $row->deadline ? (string) $row->deadline : '',
            'progress' => (string) ($row->progress ?? ''),
            'discussion_id' => $discussionId,
            'evidence' => $evidenceDiscussion ? [
                'discussion_id' => (int) $evidenceDiscussion->id,
                'title' => (string) $evidenceDiscussion->title,
                'url' => $this->discussionUrl($evidenceDiscussion),
            ] : null,
            'follow_count' => $followCounts[$id] ?? 0,
            'following' => isset($myFollows[$id]),
            'created_at' => $this->formatTime($row->created_at),
            'updated_at' => $this->formatTime($row->updated_at),
        ];
    }

    /** @return array{0: array<int,int>, 1: array<int,bool>} follow counts, my follows */
    private function followState(User $actor): array
    {
        $counts = [];
        $mine = [];
        if (! DB::schema()->hasTable('hooey_ledger_follows')) {
            return [$counts, $mine];
        }
        foreach (DB::table('hooey_ledger_follows')
            ->selectRaw('entry_id, COUNT(*) AS c')->groupBy('entry_id')->get() as $row) {
            $counts[(int) $row->entry_id] = (int) $row->c;
        }
        if (! $actor->isGuest()) {
            foreach (DB::table('hooey_ledger_follows')->where('user_id', (int) $actor->id)->pluck('entry_id') as $entryId) {
                $mine[(int) $entryId] = true;
            }
        }

        return [$counts, $mine];
    }

    private function ledgerList(User $actor): ResponseInterface
    {
        if (! $this->ledgerReady()) {
            return new JsonResponse(['data' => ['enabled' => false, 'items' => []]]);
        }

        $rows = DB::table('hooey_ledger_entries')->orderByDesc('updated_at')->orderByDesc('id')->limit(500)->get();
        [$counts, $mine] = $this->followState($actor);
        $evidenceIds = $rows->map(fn ($r) => $r->discussion_id ? (int) $r->discussion_id : 0)
            ->filter()->unique()->values()->all();
        $evidence = $this->visibleDiscussions($actor, $evidenceIds);

        $items = $rows->map(fn ($row) => $this->entryPayload($actor, $row, $counts, $mine, $evidence))->all();
        usort($items, function ($a, $b) {
            $w = LedgerStatus::sortWeight($a['display_status']) <=> LedgerStatus::sortWeight($b['display_status']);

            return $w !== 0 ? $w : strcmp((string) $b['updated_at'], (string) $a['updated_at']);
        });

        $byCategory = [];
        $summary = ['total' => count($items), 'open' => 0, 'overdue' => 0, 'done' => 0];
        foreach ($items as $item) {
            $byCategory[$item['category']] = ($byCategory[$item['category']] ?? 0) + 1;
            if ($item['status'] === LedgerStatus::DONE) {
                $summary['done']++;
            } else {
                $summary['open']++;
                if ($item['overdue']) {
                    $summary['overdue']++;
                }
            }
        }

        return new JsonResponse(['data' => [
            'enabled' => true,
            'can_manage' => $this->canManage($actor),
            'logged_in' => ! $actor->isGuest(),
            'is_certified' => $this->isCertified($actor),
            'categories' => $this->categories(),
            'statuses' => array_map(
                fn ($key) => ['key' => $key, 'label' => LedgerStatus::label($key)],
                [LedgerStatus::PENDING, LedgerStatus::REPLIED, LedgerStatus::FIXING, LedgerStatus::DONE, LedgerStatus::OVERDUE]
            ),
            'overdue_days' => $this->overdueDays(),
            'summary' => $summary,
            'by_category' => $byCategory,
            'items' => $items,
        ]]);
    }

    private function saveEntry(User $actor, ?int $id, array $body): ResponseInterface
    {
        if (! $this->ledgerReady()) {
            return $this->error('公共台账未开启。', 422);
        }
        if (! $this->canManage($actor)) {
            return $this->error('只有管理员、业委会成员或物业服务可以维护公共台账。', 403);
        }

        $existing = $id ? DB::table('hooey_ledger_entries')->where('id', $id)->first() : null;
        if ($id && ! $existing) {
            return $this->error('条目不存在。', 404);
        }

        $title = trim((string) ($body['title'] ?? ''));
        $category = trim((string) ($body['category'] ?? ''));
        $status = trim((string) ($body['status'] ?? LedgerStatus::PENDING));
        $responsible = trim((string) ($body['responsible'] ?? ''));
        $deadline = trim((string) ($body['deadline'] ?? ''));
        $progress = trim((string) ($body['progress'] ?? ''));
        $discussionId = isset($body['discussion_id']) && $body['discussion_id'] !== '' && $body['discussion_id'] !== null
            ? (int) $body['discussion_id'] : null;

        if ($title === '' || mb_strlen($title) > 200) {
            return $this->error('标题必填，最多 200 字。', 422);
        }
        $allowedCategories = $this->categories();
        if ($existing && ! in_array((string) $existing->category, $allowedCategories, true)) {
            $allowedCategories[] = (string) $existing->category;
        }
        if (! in_array($category, $allowedCategories, true)) {
            return $this->error('分类不对。', 422);
        }
        if (! LedgerStatus::isStoredStatus($status)) {
            return $this->error('状态不对。', 422);
        }
        if (mb_strlen($responsible) > 100) {
            return $this->error('责任方太长。', 422);
        }
        if ($deadline !== '') {
            $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $deadline);
            if (! $parsed || $parsed->format('Y-m-d') !== $deadline) {
                return $this->error('承诺期限格式：年-月-日。', 422);
            }
        }
        if (mb_strlen($progress) > 2000) {
            return $this->error('最新进展太长。', 422);
        }
        if ($discussionId !== null) {
            $visible = $this->visibleDiscussions($actor, [$discussionId]);
            if (! isset($visible[$discussionId])) {
                return $this->error('证据帖不存在或不可见。', 422);
            }
        }

        $now = Carbon::now('UTC')->toDateTimeString();
        $values = [
            'title' => $title,
            'category' => $category,
            'status' => $status,
            'responsible' => $responsible === '' ? null : $responsible,
            'deadline' => $deadline === '' ? null : $deadline,
            'progress' => $progress === '' ? null : $progress,
            'discussion_id' => $discussionId,
            'updated_by' => (int) $actor->id,
            'updated_at' => $now,
        ];

        if (! $existing) {
            $entryId = (int) DB::table('hooey_ledger_entries')->insertGetId($values + [
                'created_by' => (int) $actor->id,
                'status_changed_at' => $now,
                'created_at' => $now,
            ]);
            $this->log($entryId, $actor, 'created', null, $status, $progress === '' ? null : $progress, $now);
        } else {
            $entryId = (int) $existing->id;
            $statusChanged = (string) $existing->status !== $status;
            $progressChanged = (string) ($existing->progress ?? '') !== $progress;
            if ($statusChanged) {
                $values['status_changed_at'] = $now;
            }
            DB::table('hooey_ledger_entries')->where('id', $entryId)->update($values);
            if ($statusChanged) {
                $this->log($entryId, $actor, 'status', (string) $existing->status, $status,
                    $progress === '' ? null : $progress, $now);
            } elseif ($progressChanged) {
                $this->log($entryId, $actor, 'progress', $status, $status,
                    $progress === '' ? null : $progress, $now);
            } else {
                $this->log($entryId, $actor, 'edited', $status, $status, null, $now);
            }
            if ($statusChanged || $progressChanged) {
                $this->notifyFollowers($actor, $entryId, $title, $status, $progress);
            }
        }

        return $this->ledgerList($actor);
    }

    private function deleteEntry(User $actor, int $id): ResponseInterface
    {
        if (! $this->ledgerReady()) {
            return $this->error('公共台账未开启。', 422);
        }
        if (! $this->canManage($actor)) {
            return $this->error('只有管理员、业委会成员或物业服务可以维护公共台账。', 403);
        }
        // Follows and logs cascade with the entry.
        DB::table('hooey_ledger_entries')->where('id', $id)->delete();

        return $this->ledgerList($actor);
    }

    private function follow(User $actor, int $id, bool $follow): ResponseInterface
    {
        if (! $this->ledgerReady() || ! DB::schema()->hasTable('hooey_ledger_follows')) {
            return $this->error('公共台账未开启。', 422);
        }
        if ($actor->isGuest()) {
            return $this->error('请先登录。', 403);
        }
        if (! DB::table('hooey_ledger_entries')->where('id', $id)->exists()) {
            return $this->error('条目不存在。', 404);
        }
        if ($follow) {
            if (! $this->isCertified($actor) && ! $this->canManage($actor)) {
                return $this->error('认证住户可以关注台账条目。', 403);
            }
            DB::table('hooey_ledger_follows')->insertOrIgnore([
                'entry_id' => $id,
                'user_id' => (int) $actor->id,
                'created_at' => Carbon::now('UTC')->toDateTimeString(),
            ]);
        } else {
            DB::table('hooey_ledger_follows')
                ->where('entry_id', $id)->where('user_id', (int) $actor->id)->delete();
        }

        return $this->ledgerList($actor);
    }

    private function log(int $entryId, User $actor, string $action, ?string $from, ?string $to, ?string $note, string $now): void
    {
        if (! DB::schema()->hasTable('hooey_ledger_logs')) {
            return;
        }
        DB::table('hooey_ledger_logs')->insert([
            'entry_id' => $entryId,
            'user_id' => (int) $actor->id,
            'action' => $action,
            'from_status' => $from,
            'to_status' => $to,
            'note' => $note,
            'created_at' => $now,
        ]);
    }

    private function notifyFollowers(User $actor, int $entryId, string $title, string $status, string $progress): void
    {
        if (! DB::schema()->hasTable('hooey_ledger_follows')) {
            return;
        }
        $followerIds = DB::table('hooey_ledger_follows')
            ->where('entry_id', $entryId)
            ->where('user_id', '!=', (int) $actor->id)
            ->pluck('user_id')->map(fn ($v) => (int) $v)->all();
        if ($followerIds === []) {
            return;
        }
        $recipients = User::query()->whereIn('id', $followerIds)->get();
        $this->notifications->sync(new LedgerStatusBlueprint(
            $actor,
            $entryId,
            $title,
            $status,
            LedgerStatus::label($status),
            $progress === '' ? null : $progress
        ), $recipients);
    }

    private function adminRecords(User $actor): ResponseInterface
    {
        if (! $actor->isAdmin()) {
            return $this->error('只有管理员可以查看。', 403);
        }
        if (! DB::schema()->hasTable('hooey_ledger_entries')) {
            return new JsonResponse(['entries' => [], 'follows' => [], 'logs' => []]);
        }

        $rows = DB::table('hooey_ledger_entries')->orderByDesc('updated_at')->orderByDesc('id')->limit(500)->get();
        [$counts, $mine] = $this->followState($actor);
        $evidenceIds = $rows->map(fn ($r) => $r->discussion_id ? (int) $r->discussion_id : 0)
            ->filter()->unique()->values()->all();
        $evidence = $this->visibleDiscussions($actor, $evidenceIds);
        $titles = [];
        foreach ($rows as $row) {
            $titles[(int) $row->id] = (string) $row->title;
        }

        $followRows = DB::schema()->hasTable('hooey_ledger_follows')
            ? DB::table('hooey_ledger_follows')->orderByDesc('id')->limit(500)->get()
            : collect();
        $logRows = DB::schema()->hasTable('hooey_ledger_logs')
            ? DB::table('hooey_ledger_logs')->orderByDesc('id')->limit(500)->get()
            : collect();

        $userIds = array_values(array_unique(array_merge(
            $followRows->map(fn ($r) => (int) $r->user_id)->all(),
            $logRows->map(fn ($r) => (int) ($r->user_id ?? 0))->filter()->all(),
            $rows->map(fn ($r) => (int) $r->created_by)->all()
        )));
        $labels = $this->labels($actor, $userIds);

        $followersByEntry = [];
        foreach ($followRows as $row) {
            $followersByEntry[(int) $row->entry_id][] = $labels[(int) $row->user_id] ?? '';
        }

        $entries = $rows->map(function ($row) use ($actor, $counts, $mine, $evidence, $labels, $followersByEntry) {
            $item = $this->entryPayload($actor, $row, $counts, $mine, $evidence);
            $item['created_by_label'] = $labels[(int) $row->created_by] ?? '';
            $item['followers'] = $followersByEntry[(int) $row->id] ?? [];

            return $item;
        })->all();

        $actionLabels = ['created' => '新建', 'status' => '状态变化', 'progress' => '进展更新', 'edited' => '编辑'];

        return new JsonResponse([
            'entries' => $entries,
            'follows' => $followRows->map(fn ($row) => [
                'entry_id' => (int) $row->entry_id,
                'entry_title' => $titles[(int) $row->entry_id] ?? '',
                'user_label' => $labels[(int) $row->user_id] ?? '',
                'created_at' => $this->formatTime($row->created_at),
            ])->all(),
            'logs' => $logRows->map(fn ($row) => [
                'entry_id' => (int) $row->entry_id,
                'entry_title' => $titles[(int) $row->entry_id] ?? '',
                'user_label' => $row->user_id ? ($labels[(int) $row->user_id] ?? '') : '',
                'action' => (string) $row->action,
                'action_label' => $actionLabels[(string) $row->action] ?? (string) $row->action,
                'from_status_label' => $row->from_status ? LedgerStatus::label((string) $row->from_status) : '',
                'to_status_label' => $row->to_status ? LedgerStatus::label((string) $row->to_status) : '',
                'note' => (string) ($row->note ?? ''),
                'created_at' => $this->formatTime($row->created_at),
            ])->all(),
        ]);
    }

    // ---- weekly brief -------------------------------------------

    /**
     * Rows whose discussion is visible to the actor, newest first as
     * given, capped at $limit; also returns the visible total.
     *
     * @return array{0: array<int, array{0: object, 1: Discussion}>, 1: int}
     */
    private function visibleRows(User $actor, $rows, int $limit): array
    {
        $ids = [];
        foreach ($rows as $row) {
            $ids[] = (int) $row->discussion_id;
        }
        $visible = $this->visibleDiscussions($actor, array_values(array_unique($ids)));
        $out = [];
        $total = 0;
        foreach ($rows as $row) {
            $discussion = $visible[(int) $row->discussion_id] ?? null;
            if (! $discussion) {
                continue;
            }
            $total++;
            if (count($out) < $limit) {
                $out[] = [$row, $discussion];
            }
        }

        return [$out, $total];
    }

    private function weekly(User $actor): ResponseInterface
    {
        if (! $this->on('weekly_enabled')) {
            return new JsonResponse(['data' => ['enabled' => false]]);
        }

        $limit = $this->intSetting('weekly_section_limit', 10, 1, 30);
        $todaySh = Carbon::now('Asia/Shanghai');
        // Natural week: last Monday 00:00 to last Sunday 24:00
        // (Asia/Shanghai), i.e. [last Monday, this Monday).
        $thisMondaySh = $todaySh->copy()->startOfWeek(Carbon::MONDAY)->startOfDay();
        $startSh = $thisMondaySh->copy()->subWeek();
        $endSh = $thisMondaySh->copy()->subDay();
        $sinceUtc = $startSh->copy()->setTimezone('UTC')->toDateTimeString();
        $untilUtc = $thisMondaySh->copy()->setTimezone('UTC')->toDateTimeString();
        $today = $todaySh->format('Y-m-d');

        // New posts visible to the viewer.
        $postQuery = Discussion::query()->whereVisibleTo($actor)
            ->where('discussions.created_at', '>=', $sinceUtc)
            ->where('discussions.created_at', '<', $untilUtc);
        $postCount = (clone $postQuery)->count();
        $posts = $postQuery->orderByDesc('discussions.created_at')->orderByDesc('discussions.id')
            ->limit($limit)->get()
            ->map(fn (Discussion $d) => [
                'discussion_id' => (int) $d->id,
                'title' => (string) $d->title,
                'url' => $this->discussionUrl($d),
                'comment_count' => (int) ($d->comment_count ?? 0),
                'created_at' => $this->formatTime($d->created_at),
            ])->all();

        // Announcements marked in the window.
        $announcements = [];
        $announcementCount = 0;
        if (DB::schema()->hasTable('hooey_announcements')) {
            $rows = DB::table('hooey_announcements')
                ->where('created_at', '>=', $sinceUtc)
                ->where('created_at', '<', $untilUtc)
                ->orderByDesc('created_at')->orderByDesc('id')->limit(200)->get();
            [$visible, $announcementCount] = $this->visibleRows($actor, $rows, $limit);
            foreach ($visible as [$row, $d]) {
                $announcements[] = [
                    'discussion_id' => (int) $d->id,
                    'title' => (string) $d->title,
                    'url' => $this->discussionUrl($d),
                    'announced_at' => $this->formatTime($row->created_at),
                ];
            }
        }

        // Ledger progress: latest change per entry in the window,
        // plus the open / overdue / done summary over all entries.
        $ledgerItems = [];
        $ledgerSummary = null;
        if ($this->ledgerReady()) {
            $all = DB::table('hooey_ledger_entries')->get();
            $ledgerSummary = ['total' => $all->count(), 'open' => 0, 'overdue' => 0, 'done' => 0];
            foreach ($all as $row) {
                if ((string) $row->status === LedgerStatus::DONE) {
                    $ledgerSummary['done']++;
                } else {
                    $ledgerSummary['open']++;
                    $updatedDate = Carbon::parse((string) $row->updated_at, 'UTC')
                        ->setTimezone('Asia/Shanghai')->format('Y-m-d');
                    if (LedgerStatus::isOverdue((string) $row->status,
                        $row->deadline ? (string) $row->deadline : null,
                        $updatedDate, $today, $this->overdueDays())) {
                        $ledgerSummary['overdue']++;
                    }
                }
            }
            if (DB::schema()->hasTable('hooey_ledger_logs')) {
                $logs = DB::table('hooey_ledger_logs')
                    ->join('hooey_ledger_entries', 'hooey_ledger_entries.id', '=', 'hooey_ledger_logs.entry_id')
                    ->where('hooey_ledger_logs.created_at', '>=', $sinceUtc)
                    ->where('hooey_ledger_logs.created_at', '<', $untilUtc)
                    ->orderByDesc('hooey_ledger_logs.id')->limit(200)
                    ->get([
                        'hooey_ledger_logs.entry_id', 'hooey_ledger_logs.action',
                        'hooey_ledger_logs.to_status', 'hooey_ledger_logs.note',
                        'hooey_ledger_logs.created_at as log_created_at',
                        'hooey_ledger_entries.title', 'hooey_ledger_entries.category',
                        'hooey_ledger_entries.status', 'hooey_ledger_entries.progress',
                        'hooey_ledger_entries.deadline', 'hooey_ledger_entries.updated_at as entry_updated_at',
                    ]);
                $seen = [];
                foreach ($logs as $log) {
                    $entryId = (int) $log->entry_id;
                    if (isset($seen[$entryId]) || count($ledgerItems) >= $limit) {
                        continue;
                    }
                    $seen[$entryId] = true;
                    $updatedDate = Carbon::parse((string) $log->entry_updated_at, 'UTC')
                        ->setTimezone('Asia/Shanghai')->format('Y-m-d');
                    $display = LedgerStatus::displayStatus((string) $log->status,
                        $log->deadline ? (string) $log->deadline : null,
                        $updatedDate, $today, $this->overdueDays());
                    $ledgerItems[] = [
                        'entry_id' => $entryId,
                        'title' => (string) $log->title,
                        'category' => (string) $log->category,
                        'display_status' => $display,
                        'display_status_label' => LedgerStatus::label($display),
                        'progress' => (string) ($log->progress ?? ''),
                        'updated_at' => $this->formatTime($log->log_created_at),
                        'url' => '/ledger',
                    ];
                }
            }
        }

        // Repairs touched in the window (when that extension exists).
        $repairs = [];
        $repairCount = 0;
        if (DB::schema()->hasTable('hooey_repairs')) {
            $rows = DB::table('hooey_repairs')
                ->where(function ($q) use ($sinceUtc, $untilUtc) {
                    $q->where(function ($w) use ($sinceUtc, $untilUtc) {
                        $w->where('created_at', '>=', $sinceUtc)->where('created_at', '<', $untilUtc);
                    })->orWhere(function ($w) use ($sinceUtc, $untilUtc) {
                        $w->where('updated_at', '>=', $sinceUtc)->where('updated_at', '<', $untilUtc);
                    });
                })
                ->orderByDesc('updated_at')->orderByDesc('id')->limit(200)->get();
            [$visible, $repairCount] = $this->visibleRows($actor, $rows, $limit);
            $repairLabels = ['pending' => '已受理', 'processing' => '处理中', 'done' => '已完成'];
            foreach ($visible as [$row, $d]) {
                $repairs[] = [
                    'discussion_id' => (int) $d->id,
                    'title' => (string) $d->title,
                    'url' => $this->discussionUrl($d),
                    'status' => (string) $row->status,
                    'status_label' => $repairLabels[(string) $row->status] ?? (string) $row->status,
                    'updated_at' => $this->formatTime($row->updated_at),
                ];
            }
        }

        // Upcoming activities (today onwards), with signup counts.
        $activities = [];
        $activityCount = 0;
        if (DB::schema()->hasTable('hooey_activities')) {
            $rows = DB::table('hooey_activities')
                ->where('activity_date', '>=', $today)
                ->orderBy('activity_date')->orderBy('id')->limit(200)->get();
            [$visible, $activityCount] = $this->visibleRows($actor, $rows, $limit);
            $signupCounts = [];
            if ($visible !== [] && DB::schema()->hasTable('hooey_activity_signups')) {
                $ids = array_map(fn ($pair) => (int) $pair[1]->id, $visible);
                foreach (DB::table('hooey_activity_signups')
                    ->selectRaw('discussion_id, COUNT(*) AS c')
                    ->whereIn('discussion_id', $ids)->groupBy('discussion_id')->get() as $row) {
                    $signupCounts[(int) $row->discussion_id] = (int) $row->c;
                }
            }
            foreach ($visible as [$row, $d]) {
                $activities[] = [
                    'discussion_id' => (int) $d->id,
                    'title' => (string) $d->title,
                    'url' => $this->discussionUrl($d),
                    'activity_date' => (string) $row->activity_date,
                    'activity_time' => isset($row->activity_time) ? (string) ($row->activity_time ?? '') : '',
                    'capacity' => (int) ($row->capacity ?? 0),
                    'signup_count' => $signupCounts[(int) $d->id] ?? 0,
                ];
            }
        }

        // Hot group buys: still open, most joined first.
        $groupBuys = [];
        $groupBuyCount = 0;
        if (DB::schema()->hasTable('hooey_group_buy_offers')) {
            $rows = DB::table('hooey_group_buy_offers')
                ->where(function ($q) use ($today) {
                    $q->whereNull('deadline')->orWhere('deadline', '>=', $today);
                })
                ->orderByDesc('updated_at')->orderByDesc('id')->limit(200)->get();
            [$visible, $groupBuyCount] = $this->visibleRows($actor, $rows, 200);
            $joined = [];
            if ($visible !== [] && DB::schema()->hasTable('hooey_group_buy_signups')) {
                $ids = array_map(fn ($pair) => (int) $pair[1]->id, $visible);
                foreach (DB::table('hooey_group_buy_signups')
                    ->selectRaw('discussion_id, COUNT(*) AS people, COALESCE(SUM(quantity), 0) AS qty')
                    ->whereIn('discussion_id', $ids)->groupBy('discussion_id')->get() as $row) {
                    $joined[(int) $row->discussion_id] = [
                        'people' => (int) $row->people,
                        'quantity' => (int) $row->qty,
                    ];
                }
            }
            foreach ($visible as [$row, $d]) {
                $groupBuys[] = [
                    'discussion_id' => (int) $d->id,
                    'title' => (string) $d->title,
                    'url' => $this->discussionUrl($d),
                    'price' => $row->price !== null ? number_format((float) $row->price, 2, '.', '') : '',
                    'unit' => (string) ($row->unit ?? ''),
                    'min_people' => $row->min_people !== null ? (int) $row->min_people : 0,
                    'deadline' => $row->deadline ? (string) $row->deadline : '',
                    'joined_people' => $joined[(int) $d->id]['people'] ?? 0,
                    'joined_quantity' => $joined[(int) $d->id]['quantity'] ?? 0,
                ];
            }
            usort($groupBuys, fn ($a, $b) => $b['joined_people'] <=> $a['joined_people']
                ?: $b['joined_quantity'] <=> $a['joined_quantity']);
            $groupBuys = array_slice($groupBuys, 0, $limit);
        }

        // The owner-invite link is admin-only: anyone holding it
        // could register, so it is never returned to non-admins
        // (guests, members and certified residents alike).
        $inviteUrl = '';
        if ($actor->isAdmin()) {
            $inviteUrl = trim($this->get('weekly_invite_url', ''));
            if ($inviteUrl !== '' && ! preg_match('#^(https?://|/)#', $inviteUrl)) {
                $inviteUrl = '';
            }
        }

        $wechatOrigin = rtrim(trim($this->get('weekly_wechat_origin', '')), '/');
        if (! preg_match('#^https?://[^/]+$#', $wechatOrigin)) {
            $wechatOrigin = '';
        }

        return new JsonResponse(['data' => [
            'enabled' => true,
            'wechat_origin' => $wechatOrigin,
            'range_start' => $startSh->format('Y-m-d'),
            'range_end' => $endSh->format('Y-m-d'),
            'invite_url' => $inviteUrl,
            'ledger_enabled' => $this->ledgerReady(),
            'counts' => [
                'posts' => $postCount,
                'announcements' => $announcementCount,
                'ledger_updates' => count($ledgerItems),
                'repairs' => $repairCount,
                'activities' => $activityCount,
                'group_buys' => $groupBuyCount,
            ],
            'posts' => $posts,
            'announcements' => $announcements,
            'ledger_summary' => $ledgerSummary,
            'ledger' => $ledgerItems,
            'repairs' => $repairs,
            'activities' => $activities,
            'group_buys' => $groupBuys,
        ]]);
    }
}
