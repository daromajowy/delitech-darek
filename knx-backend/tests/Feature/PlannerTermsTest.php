<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Support\PlannerTerms;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class PlannerTermsTest extends TestCase
{
    use RefreshDatabase;

    private const ACCEPT = ['accepted' => '1', 'version' => '1.0', 'privacy_version' => '1.0'];

    public function test_both_documents_are_public_and_available_before_sign_in(): void
    {
        foreach (['/admin/login', '/admin/password-reset/request'] as $page) {
            $this->get($page)->assertOk()->assertSee('/regulamin')->assertSee('/polityka-prywatnosci');
        }
        foreach (['regulamin' => 'Regulamin Pracowni KNX', 'polityka-prywatnosci' => 'Polityka prywatności Pracowni KNX'] as $document => $title) {
            $this->get('/'.$document)->assertOk()->assertSee($title)
                ->assertSee('/dokumenty/'.$document.'-1.0.pdf')->assertSee('Myśliborska 85A/8');
            $this->assertFileExists(public_path('dokumenty/'.$document.'-1.0.pdf'));
            $this->get('/dokumenty/'.$document.'-1.0.pdf')->assertOk()
                ->assertHeader('Content-Type', 'application/pdf')->assertDownload($document.'-1.0.pdf');
        }
        $this->get('/dokumenty/nieznany.pdf')->assertNotFound();
        $this->get('/pierwsze-logowanie')->assertRedirect('/admin/login');
        $this->post('/pierwsze-logowanie', self::ACCEPT)->assertRedirect('/admin/login');
        $this->assertDatabaseCount(PlannerTerms::TABLE, 0);
    }

    public function test_unaccepted_account_cannot_open_projects_panel_or_any_planner_data(): void
    {
        $user = User::factory()->create(['active' => true, 'role' => 'member']);
        $project = Project::create(['id' => (string) Str::uuid(), 'owner_id' => $user->id, 'name' => 'Demo', 'payload' => []]);
        $this->actingAs($user);
        foreach (['/editor', '/admin', '/admin/projects', '/admin/confirm-password', '/projects/'.$project->id.'/download'] as $target) {
            $this->get($target)->assertRedirect('/pierwsze-logowanie');
        }
        foreach (['session', 'projects', 'file', 'revision', 'submission', 'training', 'project-access'] as $action) {
            $this->getJson('/api?api='.$action)->assertStatus(428);
        }
        $this->putJson('/api?api=save', [], ['X-CSRF-Token' => csrf_token()])->assertStatus(428);
        $this->get('/pierwsze-logowanie')->assertOk()->assertSee('Akceptuję Regulamin Pracowni KNX')
            ->assertSee('Nie akceptuję i wylogowuję się')->assertSee('Polityka prywatności');
        $this->post('/odmowa')->assertRedirect('/admin/login');
        $this->assertGuest();
        $this->assertModelExists($project);
        $this->assertDatabaseCount(PlannerTerms::TABLE, 0);
    }

    public function test_acceptance_needs_a_positive_choice_and_both_current_versions(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'member', 'active' => true]));
        foreach (['accepted' => '0', 'version' => '0.9', 'privacy_version' => '0.8'] as $field => $value) {
            $this->from('/pierwsze-logowanie')->post('/pierwsze-logowanie', [$field => $value] + self::ACCEPT)
                ->assertSessionHasErrors($field);
        }
        $this->post('/pierwsze-logowanie')->assertSessionHasErrors(['accepted', 'version', 'privacy_version']);
        $this->assertDatabaseCount(PlannerTerms::TABLE, 0);
    }

    public function test_acceptance_is_versioned_per_person_and_restores_the_original_editor_link(): void
    {
        $this->freezeTime();
        $user = User::factory()->create(['role' => 'member', 'active' => true]);
        $other = User::factory()->create(['role' => 'member', 'active' => true]);
        $project = Project::create(['id' => (string) Str::uuid(), 'owner_id' => $user->id, 'name' => 'Demo', 'payload' => []]);
        $path = '/editor?project='.$project->id;
        $this->actingAs($user)->get($path)->assertRedirect('/pierwsze-logowanie');
        $this->post('/pierwsze-logowanie', self::ACCEPT + ['user_id' => $other->id])->assertRedirect($path);
        $time = now()->utc()->toDateTimeString();
        $this->travel(2)->minutes();
        $this->post('/pierwsze-logowanie', self::ACCEPT)->assertRedirect('/editor');
        $this->assertDatabaseCount(PlannerTerms::TABLE, 1);
        $this->assertDatabaseHas(PlannerTerms::TABLE, [
            'user_id' => $user->id, 'terms_version' => '1.0',
            'privacy_version_shown' => '1.0', 'accepted_at' => $time,
        ]);
        $this->get($path)->assertOk();
        $this->getJson('/api?api=session')->assertOk();
        $this->get('/pierwsze-logowanie')->assertRedirect('/editor');
        $this->actingAs($other)->get('/editor')->assertRedirect('/pierwsze-logowanie');
    }

    public function test_previous_version_needs_renewal_but_privacy_update_alone_does_not(): void
    {
        $user = User::factory()->create(['role' => 'member', 'active' => true]);
        DB::table(PlannerTerms::TABLE)->insert([
            'user_id' => $user->id, 'terms_version' => '0.8', 'privacy_version_shown' => '0.8', 'accepted_at' => now(),
        ]);
        $this->actingAs($user)->get('/editor')->assertRedirect('/pierwsze-logowanie');
        $this->post('/pierwsze-logowanie', self::ACCEPT)->assertRedirect('/editor');
        $this->assertDatabaseCount(PlannerTerms::TABLE, 2);
        DB::table(PlannerTerms::TABLE)->where('terms_version', '1.0')->update(['privacy_version_shown' => '0.9']);
        $this->get('/editor')->assertOk();
    }

    public function test_admin_is_exempt_and_a_disabled_user_cannot_accept(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'active' => true]))
            ->get('/editor')->assertOk();
        $this->post('/pierwsze-logowanie', self::ACCEPT)->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'member', 'active' => false]))
            ->post('/pierwsze-logowanie', self::ACCEPT)->assertForbidden();
        $this->assertDatabaseCount(PlannerTerms::TABLE, 0);
    }
}
