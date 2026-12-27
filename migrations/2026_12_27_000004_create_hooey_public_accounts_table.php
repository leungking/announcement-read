<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

return Migration::createTable('hooey_public_accounts', function (Blueprint $table) {
    $table->increments('id');
    $table->integer('discussion_id')->unsigned();
    $table->string('period', 100)->nullable();
    $table->decimal('opening_balance', 14, 2)->default(0);
    $table->integer('created_by')->unsigned();
    $table->timestamps();
    $table->unique('discussion_id', 'hooey_public_accounts_discussion_unique');
    $table->foreign('discussion_id')->references('id')->on('discussions')->onDelete('cascade');
    $table->foreign('created_by')->references('id')->on('users')->onDelete('cascade');
});
