<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('planner_terms_acceptances', function (Blueprint $table): void {
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('terms_version', 32);
            $table->string('privacy_version_shown', 32);
            $table->dateTime('accepted_at');
            $table->primary(['user_id', 'terms_version']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('planner_terms_acceptances');
    }
};
