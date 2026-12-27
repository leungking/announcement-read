<?php

namespace Hooey\AnnouncementRead\Console;

use Carbon\Carbon;
use Flarum\Settings\SettingsRepositoryInterface;
use Illuminate\Console\Command;
use Illuminate\Database\Capsule\Manager as DB;

/**
 * Deletes read notifications older than the configured retention
 * (default 30 days, 0 disables). Unread notifications are never
 * deleted. Scheduled daily via Extend\Console; manual use:
 *   php flarum announcement:cleanup-notifications --dry-run
 */
class NotificationCleanupCommand extends Command
{
    protected $signature = 'announcement:cleanup-notifications {--dry-run}';
    protected $description = 'Delete read notifications older than the retention setting (default 30 days)';

    public function __construct(private SettingsRepositoryInterface $settings)
    {
        parent::__construct();
    }

    public function handle(): int
    {
        $days = (int) $this->settings->get('leungking-announcement-read.notification_retention_days', '30');
        if ($days <= 0) {
            $this->info('retention disabled (0 days), nothing deleted');
            return 0;
        }
        $cutoff = Carbon::now()->subDays($days);
        $query = DB::table('notifications')
            ->whereNotNull('read_at')
            ->where('read_at', '<', $cutoff);
        if ($this->option('dry-run')) {
            $this->info(sprintf('dry-run: would delete %d read notifications read before %s (retention %d days)', $query->count(), $cutoff->toDateTimeString(), $days));
            return 0;
        }
        $deleted = $query->delete();
        $this->info(sprintf('deleted %d read notifications read before %s (retention %d days)', $deleted, $cutoff->toDateTimeString(), $days));
        return 0;
    }
}
