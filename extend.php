<?php

use Flarum\Extend;
use Hooey\AnnouncementRead\Console\NotificationCleanupCommand;
use Hooey\AnnouncementRead\Console\NotificationCleanupSchedule;
use Hooey\AnnouncementRead\Controller\AnnouncementController;

return [
    (new Extend\Frontend('forum'))
        ->js(__DIR__.'/js/forum.js')
        ->route('/meetings', 'hooey.meetings')
        ->route('/accounts', 'hooey.accounts'),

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
        ->default('leungking-announcement-read.notification_retention_days', '30'),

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
        ->get('/hooey/public-accounts', 'hooey.accounts.list', AnnouncementController::class),
];
