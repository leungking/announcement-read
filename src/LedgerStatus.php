<?php

namespace Hooey\AnnouncementRead;

/**
 * Pure public-ledger （公共台账） constants and rules.
 *
 * No Flarum dependencies on purpose: tests/ledger.test.php runs with
 * plain `php` without a forum install.
 *
 * Stored statuses are pending / replied / fixing / done. 逾期
 * (overdue) is never stored; it is derived at read time:
 *  - not done and the promised deadline is before today, or
 *  - not done, no deadline, and the entry has not been updated for
 *    more than the configured overdue days (0 disables this rule).
 * Dates are Asia/Shanghai calendar dates (Y-m-d strings compare
 * correctly as plain strings).
 */
final class LedgerStatus
{
    public const PENDING = 'pending';
    public const REPLIED = 'replied';
    public const FIXING = 'fixing';
    public const DONE = 'done';
    public const OVERDUE = 'overdue';

    /** @var array<string, string> stored status => display label */
    public const LABELS = [
        self::PENDING => '待回复',
        self::REPLIED => '已回复',
        self::FIXING => '整改中',
        self::DONE => '已完成',
        self::OVERDUE => '逾期',
    ];

    /** @var string[] default categories, overridable in settings */
    public const DEFAULT_CATEGORIES = ['电梯', '公区', '门禁', '绿化', '其他'];

    public static function isStoredStatus(string $status): bool
    {
        return in_array($status, [self::PENDING, self::REPLIED, self::FIXING, self::DONE], true);
    }

    public static function label(string $status): string
    {
        return self::LABELS[$status] ?? $status;
    }

    /**
     * Parse the categories setting (comma separated, Chinese or ASCII
     * commas). Falls back to the defaults when empty; duplicates and
     * over-long names are dropped, at most 20 categories.
     *
     * @return string[]
     */
    public static function categories(string $setting): array
    {
        $parts = preg_split('/[,，、]/u', $setting) ?: [];
        $out = [];
        foreach ($parts as $part) {
            $name = trim((string) $part);
            if ($name === '' || mb_strlen($name) > 20 || in_array($name, $out, true)) {
                continue;
            }
            $out[] = $name;
            if (count($out) >= 20) {
                break;
            }
        }

        return $out === [] ? self::DEFAULT_CATEGORIES : $out;
    }

    /**
     * Is this entry overdue on $today (Y-m-d, Asia/Shanghai)?
     *
     * @param  ?string  $deadline  promised date Y-m-d or null
     * @param  string  $updatedDate  last update date Y-m-d (Asia/Shanghai)
     * @param  int  $overdueDays  no-deadline grace days; 0 disables
     */
    public static function isOverdue(
        string $status,
        ?string $deadline,
        string $updatedDate,
        string $today,
        int $overdueDays
    ): bool {
        if ($status === self::DONE) {
            return false;
        }
        if ($deadline !== null && $deadline !== '') {
            return $deadline < $today;
        }
        if ($overdueDays <= 0) {
            return false;
        }
        $updated = \DateTimeImmutable::createFromFormat('Y-m-d', $updatedDate);
        $now = \DateTimeImmutable::createFromFormat('Y-m-d', $today);
        if (! $updated || ! $now) {
            return false;
        }

        return (int) $updated->diff($now)->format('%a') > $overdueDays;
    }

    /** Display status: overdue wins over the stored status. */
    public static function displayStatus(
        string $status,
        ?string $deadline,
        string $updatedDate,
        string $today,
        int $overdueDays
    ): string {
        return self::isOverdue($status, $deadline, $updatedDate, $today, $overdueDays)
            ? self::OVERDUE
            : $status;
    }

    /** Sort weight: overdue first, then open, done last. */
    public static function sortWeight(string $displayStatus): int
    {
        return match ($displayStatus) {
            self::OVERDUE => 0,
            self::PENDING => 1,
            self::REPLIED => 2,
            self::FIXING => 3,
            default => 4,
        };
    }
}
