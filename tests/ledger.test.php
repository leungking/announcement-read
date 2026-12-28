<?php

// Plain-php tests for the pure ledger rules: php tests/ledger.test.php

require __DIR__.'/../src/LedgerStatus.php';

use Hooey\AnnouncementRead\LedgerStatus;

$failures = 0;
function check(string $name, bool $cond): void
{
    global $failures;
    echo ($cond ? 'ok   ' : 'FAIL ').$name."\n";
    if (! $cond) {
        $failures++;
    }
}

// Categories parsing
check('default categories', LedgerStatus::categories('') === ['电梯', '公区', '门禁', '绿化', '其他']);
check('custom categories trimmed/deduped',
    LedgerStatus::categories(' 电梯，公区, 电梯 、门禁 ') === ['电梯', '公区', '门禁']);
check('over-long category dropped', LedgerStatus::categories(str_repeat('长', 21).',电梯') === ['电梯']);

// Stored statuses / labels
check('stored statuses', LedgerStatus::isStoredStatus('pending') && LedgerStatus::isStoredStatus('done')
    && ! LedgerStatus::isStoredStatus('overdue') && ! LedgerStatus::isStoredStatus(''));
check('labels', LedgerStatus::label('pending') === '待回复' && LedgerStatus::label('replied') === '已回复'
    && LedgerStatus::label('fixing') === '整改中' && LedgerStatus::label('done') === '已完成'
    && LedgerStatus::label('overdue') === '逾期');

// Overdue: deadline passed
check('deadline passed = overdue',
    LedgerStatus::isOverdue('fixing', '2026-12-20', '2026-12-27', '2026-12-28', 7));
check('deadline today = not overdue',
    ! LedgerStatus::isOverdue('fixing', '2026-12-28', '2026-12-27', '2026-12-28', 7));
check('deadline future = not overdue even if stale',
    ! LedgerStatus::isOverdue('pending', '2027-01-10', '2026-12-01', '2026-12-28', 7));
check('done never overdue',
    ! LedgerStatus::isOverdue('done', '2026-12-20', '2026-12-01', '2026-12-28', 7));

// Overdue: no deadline, untouched longer than grace days
check('no deadline, 8 days untouched, grace 7 = overdue',
    LedgerStatus::isOverdue('pending', null, '2026-12-20', '2026-12-28', 7));
check('no deadline, exactly 7 days = not overdue',
    ! LedgerStatus::isOverdue('pending', null, '2026-12-21', '2026-12-28', 7));
check('no deadline, grace 0 disables stale rule',
    ! LedgerStatus::isOverdue('pending', null, '2026-01-01', '2026-12-28', 0));
check('empty-string deadline treated as none',
    LedgerStatus::isOverdue('replied', '', '2026-12-20', '2026-12-28', 7));

// Display status + sort weight
check('display overdue wins',
    LedgerStatus::displayStatus('pending', '2026-12-20', '2026-12-27', '2026-12-28', 7) === 'overdue');
check('display keeps stored status',
    LedgerStatus::displayStatus('replied', null, '2026-12-27', '2026-12-28', 7) === 'replied');
check('sort: overdue < pending < replied < fixing < done',
    LedgerStatus::sortWeight('overdue') < LedgerStatus::sortWeight('pending')
    && LedgerStatus::sortWeight('pending') < LedgerStatus::sortWeight('replied')
    && LedgerStatus::sortWeight('replied') < LedgerStatus::sortWeight('fixing')
    && LedgerStatus::sortWeight('fixing') < LedgerStatus::sortWeight('done'));

echo $failures ? $failures." FAILURES\n" : "ALL PASS\n";
exit($failures ? 1 : 0);
