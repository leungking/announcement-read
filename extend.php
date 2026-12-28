<?php

use Flarum\Extend;
use Hooey\AnnouncementRead\Console\NotificationCleanupCommand;
use Hooey\AnnouncementRead\Console\NotificationCleanupSchedule;
use Hooey\AnnouncementRead\Controller\AnnouncementController;
use Hooey\AnnouncementRead\Controller\LedgerWeeklyController;
use Hooey\AnnouncementRead\Notification\LedgerStatusBlueprint;

return [
    (new Extend\Frontend('forum'))
        ->js(__DIR__.'/js/forum.js')
        ->route('/meetings', 'hooey.meetings')
        ->route('/accounts', 'hooey.accounts')
        ->route('/ledger', 'hooey.ledger')
        ->route('/weekly', 'hooey.weekly'),

    (new Extend\Frontend('admin'))
        ->js(__DIR__.'/js/admin.js'),

    (new Extend\Locales(__DIR__.'/locale')),

    (new Extend\Settings())
        ->default('leungking-announcement-read.enabled', '1')
        ->default('leungking-announcement-read.manager_groups', '业委会成员,物业服务')
        ->default('leungking-announcement-read.resident_group', '认证住户')
        ->default('leungking-announcement-read.show_reader_list', '1')
        ->default('leungking-announcement-read.show_unread_to_publisher', '1')
        ->default('leungking-announcement-read.meeting_enabled', '1')
        ->default('leungking-announcement-read.meeting_tag_slugs', 'hoa,community')
        ->default('leungking-announcement-read.accounts_enabled', '1')
        ->default('leungking-announcement-read.accounts_tag_slugs', 'community,hoa')
        ->default('leungking-announcement-read.notification_retention_days', '30')
        ->default('leungking-announcement-read.ledger_enabled', '1')
        ->default('leungking-announcement-read.ledger_categories', '电梯,公区,门禁,绿化,其他')
        ->default('leungking-announcement-read.ledger_overdue_days', '7')
        ->default('leungking-announcement-read.weekly_enabled', '1')
        ->default('leungking-announcement-read.weekly_section_limit', '10')
        ->default('leungking-announcement-read.weekly_invite_url', '')
        ->default('leungking-announcement-read.weekly_wechat_origin', ''),

    // Daily 03:30 Asia/Shanghai via the host's schedule:run cron:
    // read notifications older than the retention setting are deleted,
    // unread ones are never touched.
    (new Extend\Console())
        ->command(NotificationCleanupCommand::class)
        ->schedule(NotificationCleanupCommand::class, NotificationCleanupSchedule::class),

    (new Extend\Routes('api'))
        ->get('/hooey/announcement/{id}', 'hooey.announcement.show', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/read', 'hooey.announcement.read', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/toggle', 'hooey.announcement.toggle', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/meeting', 'hooey.announcement.meeting', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/accounts', 'hooey.announcement.accounts', AnnouncementController::class)
        ->get('/hooey/meetings', 'hooey.meetings.list', AnnouncementController::class)
        ->get('/hooey/public-accounts', 'hooey.accounts.list', AnnouncementController::class)
        ->get('/hooey/ledger', 'hooey.ledger.list', LedgerWeeklyController::class)
        ->post('/hooey/ledger', 'hooey.ledger.store', LedgerWeeklyController::class)
        ->get('/hooey/ledger/admin/records', 'hooey.ledger.admin.records', LedgerWeeklyController::class)
        ->post('/hooey/ledger/{id}', 'hooey.ledger.update', LedgerWeeklyController::class)
        ->post('/hooey/ledger/{id}/delete', 'hooey.ledger.delete', LedgerWeeklyController::class)
        ->post('/hooey/ledger/{id}/follow', 'hooey.ledger.follow', LedgerWeeklyController::class)
        ->get('/hooey/weekly', 'hooey.weekly.brief', LedgerWeeklyController::class),

    // In-site alert only: followers of a ledger entry are notified
    // when its status or progress changes.
    (new Extend\Notification())
        ->type(LedgerStatusBlueprint::class, ['alert']),
];
