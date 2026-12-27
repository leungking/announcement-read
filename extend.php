<?php

use Flarum\Extend;
use Hooey\AnnouncementRead\Controller\AnnouncementController;

return [
    (new Extend\Frontend('forum'))
        ->js(__DIR__.'/js/forum.js'),

    (new Extend\Frontend('admin'))
        ->js(__DIR__.'/js/admin.js'),

    (new Extend\Locales(__DIR__.'/locale')),

    (new Extend\Settings())
        ->default('leungking-announcement-read.enabled', '1')
        ->default('leungking-announcement-read.manager_groups', '业委会成员,物业服务')
        ->default('leungking-announcement-read.resident_group', '认证住户')
        ->default('leungking-announcement-read.show_reader_list', '1')
        ->default('leungking-announcement-read.show_unread_to_publisher', '1'),

    (new Extend\Routes('api'))
        ->get('/hooey/announcement/{id}', 'hooey.announcement.show', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/read', 'hooey.announcement.read', AnnouncementController::class)
        ->post('/hooey/announcement/{id}/toggle', 'hooey.announcement.toggle', AnnouncementController::class),
];
