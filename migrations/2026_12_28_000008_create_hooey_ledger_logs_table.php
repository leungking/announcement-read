<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

// Audit trail per entry: created / status / progress / edited.
// Feeds the admin records tab and the weekly brief's ledger section.
return Migration::createTable('hooey_ledger_logs', function (Blueprint $table) {
    $table->increments('id');
    $table->integer('entry_id')->unsigned();
    $table->integer('user_id')->unsigned()->nullable();
    $table->string('action', 20);
    $table->string('from_status', 20)->nullable();
    $table->string('to_status', 20)->nullable();
    $table->text('note')->nullable();
    $table->dateTime('created_at')->nullable();
    $table->index(['entry_id', 'id']);
    $table->index('created_at');
    $table->foreign('entry_id')->references('id')->on('hooey_ledger_entries')->onDelete('cascade');
    $table->foreign('user_id')->references('id')->on('users')->onDelete('set null');
});
