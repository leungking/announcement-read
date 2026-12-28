<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

// Certified residents following a ledger entry; they get an in-site
// notification when its status or progress changes.
return Migration::createTable('hooey_ledger_follows', function (Blueprint $table) {
    $table->increments('id');
    $table->integer('entry_id')->unsigned();
    $table->integer('user_id')->unsigned();
    $table->dateTime('created_at')->nullable();
    $table->unique(['entry_id', 'user_id'], 'hooey_ledger_follow_unique');
    $table->index('user_id', 'hooey_ledger_follow_user_index');
    $table->foreign('entry_id')->references('id')->on('hooey_ledger_entries')->onDelete('cascade');
    $table->foreign('user_id')->references('id')->on('users')->onDelete('cascade');
});
