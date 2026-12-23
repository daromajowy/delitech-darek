<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->timestamp('planner_invited_at')->nullable();
        });
        Schema::table('inquiries', function (Blueprint $table): void {
            $table->timestamp('planner_approved_at')->nullable();
            $table->unsignedBigInteger('planner_approved_by')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('inquiries', function (Blueprint $table): void {
            $table->dropColumn(['planner_approved_at', 'planner_approved_by']);
        });
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('planner_invited_at');
        });
    }
};
