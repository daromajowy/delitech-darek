<?php

namespace Tests\Feature;

use App\Models\Inquiry;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class BackofficeDashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_sees_only_shared_or_owned_projects_and_pending_applications(): void
    {
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $owner = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $private = $this->project($owner, 'Prywatna inwestycja');
        $shared = $this->project($owner, 'Udostępniony dom');
        $shared->update(['backoffice_shared_at' => now()]);
        $this->project($admin, 'Własny projekt');
        $waiting = Inquiry::factory()->create(['kind' => 'planner_access']);
        $done = Inquiry::factory()->create(['kind' => 'planner_access']);
        $done->forceFill(['planner_approved_at' => now()])->save();
        $contact = Inquiry::factory()->create(['kind' => 'consultation']);

        $this->confirmBackoffice($admin)->get('/admin')->assertOk()
            ->assertSee('Przegląd pracowni')->assertSee('knx-overview')->assertSee('knx-editor')
            ->assertSee('Wnioski i zapytania')->assertSee('Projektanci')->assertSee('Administratorzy')
            ->assertSee(route('filament.admin.resources.users.create'))
            ->assertSee($shared->name)->assertSee('Własny projekt')
            ->assertDontSee($private->name)->assertDontSee($private->id)
            ->assertSee($waiting->reference)->assertSee(route('inquiries.show', $waiting))
            ->assertDontSee($done->reference)->assertDontSee($contact->reference);

        $shared->update(['backoffice_shared_at' => null]);
        $this->get('/admin')->assertOk()->assertDontSee($shared->name)->assertDontSee($shared->id);
    }

    public function test_guest_and_designer_do_not_get_the_admin_dashboard_or_its_links(): void
    {
        $this->get('/admin/login')->assertOk()->assertDontSee('knx-overview')->assertDontSee('knx-brand-dark');
        $member = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $waiting = Inquiry::factory()->create(['kind' => 'planner_access']);
        $this->confirmBackoffice($member)->get('/admin')->assertOk()
            ->assertDontSee('knx-overview')->assertDontSee('knx-brand-dark')
            ->assertDontSee($waiting->reference)->assertDontSee('Zaproś projektanta')
            ->assertDontSee('Wnioski i zapytania')->assertSee('Otwórz Pracownię KNX');
    }

    public function test_empty_admin_dashboard_explains_visibility_and_has_no_sample_rows(): void
    {
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $this->confirmBackoffice($admin)->get('/admin')->assertOk()
            ->assertSee('Brak wniosków do akceptacji')->assertSee('udostępnione zespołowi');
    }

    private function project(User $owner, string $name): Project
    {
        return Project::create(['id' => (string) Str::uuid(), 'owner_id' => $owner->id, 'name' => $name, 'payload' => []]);
    }
}
