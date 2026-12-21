<?php

namespace Tests\Feature;

use App\Models\Inquiry;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class PlannerFeedbackTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api?api=feedback';

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();
        $this->member = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
    }

    private function sendFeedback(array $changes = [], ?User $author = null): TestResponse
    {
        $csrf = Str::random(40);

        return $this->actingAs($author ?? $this->member)->withSession(['_token' => $csrf])
            ->postJson(self::URL, $changes + [
                'id' => (string) Str::uuid(),
                'kind' => 'planner_bug',
                'description' => '  Znika przycisk dodawania obwodu.  ',
                'step' => 'Funkcje i sceny',
            ], ['X-CSRF-Token' => $csrf]);
    }

    public function test_feedback_keeps_only_the_encrypted_description_step_and_authenticated_author(): void
    {
        $response = $this->sendFeedback(['project' => ['name' => 'Prywatny'], 'author_id' => 999, 'files' => ['plan']])->assertOk();
        $record = Inquiry::sole();
        $response->assertExactJson(['reference' => $record->reference]);
        $this->assertMatchesRegularExpression('/^KNX-[A-F0-9]{16}$/', $record->reference);
        $this->assertSame('planner_bug', $record->kind);
        $this->assertSame(['author_id' => $this->member->id, 'step' => 'Funkcje i sceny', 'description' => 'Znika przycisk dodawania obwodu.'], $record->payload);
        $this->assertSame([], $record->files);
        $this->assertStringNotContainsString('Znika przycisk', DB::table('inquiries')->value('payload'));
        $this->assertDatabaseCount('projects', 0);
    }

    public function test_feedback_is_visible_only_in_the_admin_feedback_list_and_escaped(): void
    {
        $this->sendFeedback(['kind' => 'planner_idea', 'description' => 'Dodaj <script>alert(1)</script>'])->assertOk();
        $feedback = Inquiry::sole();
        Inquiry::create(['reference' => 'IS-TEST', 'kind' => 'consultation', 'payload' => ['name' => 'Kontakt'], 'files' => []]);
        $url = '/admin/planner-feedback';
        $this->confirmBackoffice($this->member)->get($url)->assertForbidden();
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $this->confirmBackoffice($admin)->get($url)->assertOk()->assertSee($feedback->reference)
            ->assertSee('Pomysł')->assertSee('Funkcje i sceny')->assertSee('Dodaj <script>alert(1)</script>')
            ->assertDontSee('<script>alert(1)</script>', false)->assertDontSee('IS-TEST');
        $this->get('/admin/inquiries')->assertOk()->assertSee('IS-TEST')->assertDontSee($feedback->reference);
        $this->get(route('inquiries.show', $feedback))->assertNotFound();
    }

    public function test_feedback_rejects_anonymous_inactive_wrong_method_and_missing_csrf(): void
    {
        $this->postJson(self::URL)->assertUnauthorized();
        $this->actingAs($this->member)->getJson(self::URL)->assertMethodNotAllowed();
        $this->postJson(self::URL)->assertStatus(419);
        $this->member->update(['active' => false]);
        $this->sendFeedback()->assertForbidden();
        $this->assertDatabaseCount('inquiries', 0);
    }

    public function test_feedback_rejects_invalid_input_with_422(): void
    {
        foreach ([['kind' => 'consultation'], ['description' => '    '], ['description' => 'abcd'], ['description' => str_repeat('ą', 2001)], ['step' => 'Nieznany'], ['id' => '123']] as $invalid) {
            $this->sendFeedback($invalid)->assertUnprocessable();
        }
        $this->assertDatabaseCount('inquiries', 0);
    }

    public function test_same_feedback_draft_is_idempotent_per_author_and_conflicts_return_409(): void
    {
        $draft = ['id' => (string) Str::uuid(), 'step' => 'Start'];
        $reference = $this->sendFeedback($draft)->assertOk()->json('reference');
        $this->sendFeedback($draft)->assertOk()->assertExactJson(['reference' => $reference]);
        $this->sendFeedback($draft + ['kind' => 'planner_idea'])->assertConflict();
        $other = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $this->assertNotSame($reference, $this->sendFeedback($draft, $other)->assertOk()->json('reference'));
        $this->assertDatabaseCount('inquiries', 2);
    }

    public function test_feedback_returns_429_for_the_eleventh_draft_but_allows_retries(): void
    {
        $draft = ['id' => (string) Str::uuid()];
        $this->sendFeedback($draft)->assertOk();
        for ($i = 1; $i < 10; $i++) {
            $this->sendFeedback()->assertOk();
        }
        $this->sendFeedback()->assertTooManyRequests();
        $this->sendFeedback($draft)->assertOk();
        $this->assertDatabaseCount('inquiries', 10);
    }
}
