<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

// Public ledger （公共台账）: one row per tracked public issue.
// status is pending|replied|fixing|done; 逾期 is derived at read
// time (deadline passed, or untouched longer than the configured
// overdue days) and never stored. discussion_id is the optional
// evidence post; deleting it keeps the entry, link cleared.
return Migration::createTable('hooey_ledger_entries', function (Blueprint $table) {
    $table->increments('id');
    $table->string('title', 200);
    $table->string('category', 20)->default('其他');
    $table->string('status', 20)->default('pending');
    $table->string('responsible', 100)->nullable();
    $table->date('deadline')->nullable();
    $table->text('progress')->nullable();
    $table->integer('discussion_id')->unsigned()->nullable();
    $table->integer('created_by')->unsigned();
    $table->integer('updated_by')->unsigned()->nullable();
    $table->dateTime('status_changed_at')->nullable();
    $table->timestamps();
    $table->index(['status', 'id']);
    $table->index(['category', 'id']);
    $table->index('discussion_id');
    $table->foreign('discussion_id')->references('id')->on('discussions')->onDelete('set null');
    $table->foreign('created_by')->references('id')->on('users')->onDelete('cascade');
    $table->foreign('updated_by')->references('id')->on('users')->onDelete('set null');
});
