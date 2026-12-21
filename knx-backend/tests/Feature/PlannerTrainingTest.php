<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class PlannerTrainingTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api?api=training';

    private function send(User $user, array $data): TestResponse
    {
        $csrf = Str::random(40);

        return $this->actingAs($user)->withSession(['_token' => $csrf])
            ->postJson(self::URL, $data, ['X-CSRF-Token' => $csrf]);
    }

    public function test_only_first_editor_claim_starts_training_and_progress_is_per_account(): void
    {
        $member = User::factory()->withPlannerTerms()->create(['active' => true]);
        $other = User::factory()->withPlannerTerms()->create(['active' => true]);
        $this->actingAs($member)->getJson('/api?api=session')->assertOk()->assertJsonPath('trainingStep', null);
        $this->send($member, ['action' => 'begin'])->assertExactJson(['first' => true, 'step' => 0]);
        $this->send($member, ['action' => 'begin'])->assertExactJson(['first' => false, 'step' => 0]);
        $this->send($member, ['action' => 'save', 'step' => 13, 'user_id' => $other->id])->assertOk();
        $this->send($member, ['action' => 'begin'])->assertExactJson(['first' => false, 'step' => 13]);
        $this->send($member, ['action' => 'save', 'step' => 22])->assertOk();
        $this->actingAs($member->fresh())->getJson('/api?api=session')->assertJsonPath('trainingStep', 22);
        $this->send($other, ['action' => 'begin'])->assertExactJson(['first' => true, 'step' => 0]);
        $this->assertDatabaseCount('projects', 0);
    }

    public function test_invalid_or_unauthorised_requests_do_not_consume_first_launch(): void
    {
        $member = User::factory()->withPlannerTerms()->create(['active' => true]);
        $this->postJson(self::URL, ['action' => 'begin'])->assertUnauthorized();
        $this->actingAs($member)->postJson(self::URL, ['action' => 'begin'])->assertStatus(419);
        $this->getJson(self::URL)->assertStatus(405);
        foreach ([['action' => 'save'], ['action' => 'save', 'step' => -1], ['action' => 'save', 'step' => 23], ['action' => 'reset']] as $invalid) {
            $this->send($member, $invalid)->assertUnprocessable();
        }
        $this->assertNull($member->fresh()->planner_training_step);

        $this->send(User::factory()->create(['active' => false]), ['action' => 'begin'])->assertForbidden();
    }
}
