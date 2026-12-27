<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

return Migration::createTable('hooey_public_account_items', function (Blueprint $table) {
    $table->increments('id');
    $table->integer('account_id')->unsigned();
    $table->string('kind', 10); // income | expense
    $table->string('label', 100);
    $table->decimal('amount', 14, 2);
    $table->integer('sort')->default(0);
    $table->index('account_id', 'hooey_public_account_items_account_index');
    $table->foreign('account_id')->references('id')->on('hooey_public_accounts')->onDelete('cascade');
});
