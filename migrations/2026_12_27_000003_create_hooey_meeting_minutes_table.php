<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

return Migration::createTable('hooey_meeting_minutes', function (Blueprint $table) {
    $table->increments('id');
    $table->integer('discussion_id')->unsigned();
    $table->date('meeting_date');
    $table->text('attendees')->nullable();
    $table->text('resolutions')->nullable();
    $table->integer('created_by')->unsigned();
    $table->timestamps();
    $table->unique('discussion_id', 'hooey_meeting_minutes_discussion_unique');
    $table->index('meeting_date', 'hooey_meeting_minutes_date_index');
    $table->foreign('discussion_id')->references('id')->on('discussions')->onDelete('cascade');
    $table->foreign('created_by')->references('id')->on('users')->onDelete('cascade');
});
