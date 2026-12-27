<?php

namespace Hooey\AnnouncementRead\Console;

use Illuminate\Console\Scheduling\Event;

/** Daily 03:30 Asia/Shanghai. */
class NotificationCleanupSchedule
{
    public function __invoke(Event $event): void
    {
        $event->dailyAt('03:30')
            ->timezone('Asia/Shanghai')
            ->withoutOverlapping();
    }
}
