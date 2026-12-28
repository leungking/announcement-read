<?php

namespace Hooey\AnnouncementRead\Notification;

use Flarum\Database\AbstractModel;
use Flarum\Notification\AlertableInterface;
use Flarum\Notification\Blueprint\BlueprintInterface;
use Flarum\User\User;

/**
 * Sent to followers of a public-ledger entry when a manager changes
 * its status or updates its progress. In-site alert only (no email):
 * the entry is not an Eloquent model, so the subject is the manager
 * who made the change and the entry details ride in the data; the
 * forum notification component links to /ledger.
 */
class LedgerStatusBlueprint implements BlueprintInterface, AlertableInterface
{
    public function __construct(
        public User $fromUser,
        public int $entryId,
        public string $title,
        public string $status,
        public string $statusLabel,
        public ?string $progress = null,
    ) {
    }

    public function getSubject(): ?AbstractModel
    {
        return $this->fromUser;
    }

    public function getFromUser(): ?User
    {
        return $this->fromUser;
    }

    public function getData(): mixed
    {
        return [
            'entry_id' => $this->entryId,
            'title' => $this->title,
            'status' => $this->status,
            'status_label' => $this->statusLabel,
            'progress' => $this->progress,
        ];
    }

    public static function getType(): string
    {
        return 'ledgerStatus';
    }

    public static function getSubjectModel(): string
    {
        return User::class;
    }
}
