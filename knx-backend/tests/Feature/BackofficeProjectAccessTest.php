<?php

namespace Tests\Feature;

use App\Filament\Resources\ProjectResource;
use App\Filament\Resources\UserResource\Pages\EditUser;
use App\Models\Document;
use App\Models\Project;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Livewire\Livewire;
use Tests\TestCase;

class BackofficeProjectAccessTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $admin;

    private string $sessionValue;

    private array $draft;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->sessionValue = Str::random(40);
        $this->owner = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $this->admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $data = json_decode(file_get_contents(__DIR__.'/../Fixtures/project.json'), true, flags: JSON_THROW_ON_ERROR);
        $data['id'] = (string) Str::uuid();
        $this->draft = $this->saveProject($this->owner, $data)->assertOk()->json('project');
    }

    private function asUser(User $user): static
    {
        return $this->actingAs($user)->withSession(['_token' => $this->sessionValue, User::PLANNER_ACCESS_SESSION => $user->planner_access_version]);
    }

    private function saveProject(User $user, array $data)
    {
        return $this->asUser($user)->putJson('/api?api=save', $data, ['X-CSRF-Token' => $this->sessionValue]);
    }

    private function grant(User $who, mixed $allow, mixed $version)
    {
        return $this->asUser($who)->putJson('/api?api=set-project-access', [
            'id' => $this->draft['id'], 'allow' => $allow, 'version' => $version,
        ], ['X-CSRF-Token' => $this->sessionValue]);
    }

    public function test_private_by_default_even_with_legacy_admin_membership_and_independent_of_json_and_submissions(): void
    {
        $id = $this->draft['id'];
        $model = Project::findOrFail($id);
        $model->members()->attach($this->admin);
        $this->assertFalse($this->admin->can('share', $model));
        $this->assertFalse($this->admin->can('view', $model));
        $forged = $this->draft + ['backoffice_shared_at' => '2025-01-01', 'backoffice_access_version' => 3, 'projectAccess' => ['shared' => true]];
        $new = $this->saveProject($this->owner, $forged)->assertOk()->assertJsonMissingPath('project.backoffice_shared_at')->json('project');
        $submission = (string) Str::uuid();
        $this->postJson('/api?api=submit', ['id' => $id, 'revision' => $new['revision'], 'consent' => true, 'submissionId' => $submission],
            ['X-CSRF-Token' => $this->sessionValue])->assertOk();
        $this->getJson('/api?api=project-access&id='.$id)->assertOk()->assertJson(['shared' => false, 'version' => 0, 'owner' => true]);
        $this->asUser($this->admin)->getJson('/api?api=projects')->assertOk()->assertJsonCount(0, 'projects');
        $this->assertFalse(ProjectResource::getEloquentQuery()->whereKey($id)->exists());
        foreach (['/editor?project='.$id, '/projects/'.$id.'/download', '/api?api=project&id='.$id,
            '/api?api=project-access&id='.$id, '/api?api=revisions&project='.$id,
            '/api?api=revision&project='.$id.'&revision=1', '/api?api=submission&project='.$id.'&id='.$submission] as $path) {
            $this->getJson($path)->assertNotFound();
        }
        $this->saveProject($this->admin, $forged)->assertNotFound();
        $this->grant($this->admin, true, 0)->assertNotFound();
    }

    public function test_owner_can_grant_and_revoke_one_project_and_stale_admin_edits_or_historical_copies_cannot_restore_access(): void
    {
        $id = $this->draft['id'];
        $second = array_merge($this->draft, ['id' => (string) Str::uuid(), 'revision' => 0]);
        $this->saveProject($this->owner, $second)->assertOk();
        $file = Document::create(['id' => (string) Str::uuid(), 'project_id' => $id, 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 4, 'path' => 'plans/test.pdf']);
        Storage::disk('local')->put('plans/test.pdf', 'test');
        $fileRoute = '/api?api=file&project='.$id.'&id='.$file->id;
        $this->asUser($this->admin)->getJson($fileRoute)->assertNotFound();
        $this->grant($this->owner, true, 0)->assertOk()->assertJson(['version' => 1, 'shared' => true]);
        $this->asUser($this->admin)->getJson('/api?api=projects')->assertJsonCount(1, 'projects')->assertJsonPath('projects.0.id', $id);
        $this->getJson('/api?api=project-access&id='.$id)->assertJson(['owner' => false, 'asSupport' => true]);
        $this->getJson('/api?api=project&id='.$second['id'])->assertNotFound();
        $this->getJson('/api?api=revision&project='.$id.'&revision=1')->assertOk();
        $this->get('/editor?project='.$id)->assertOk();
        $this->get('/projects/'.$id.'/download')->assertOk();
        $this->get($fileRoute)->assertOk();
        $model = Project::findOrFail($id);
        $this->assertTrue($this->admin->can('update', $model));
        $this->assertTrue(ProjectResource::getEloquentQuery()->whereKey($id)->exists());
        $this->grant($this->admin, false, 1)->assertNotFound();
        $this->postJson('/api?api=submit', ['id' => $id, 'revision' => 1, 'consent' => true, 'submissionId' => (string) Str::uuid()],
            ['X-CSRF-Token' => $this->sessionValue])->assertForbidden();
        $modified = array_merge($this->draft, ['name' => 'Wspólny projekt', 'backoffice_shared_at' => null]);
        $latest = $this->saveProject($this->admin, $modified)->assertOk()->json('project');
        $this->grant($this->owner, false, 1)->assertOk()->assertJson(['shared' => false, 'version' => 2]);
        $this->grant($this->owner, true, 0)->assertConflict();
        $this->assertFalse($model->canEdit($this->admin));
        $this->saveProject($this->admin, $latest)->assertNotFound();
        $this->get($fileRoute)->assertNotFound();
        $this->getJson('/api?api=revision&project='.$id.'&revision=2')->assertNotFound();
        $this->get('/projects/'.$id.'/download')->assertNotFound();
        $this->postJson('/api?api=remove-file', ['project' => $id, 'id' => $file->id, 'revision' => $latest['revision']],
            ['X-CSRF-Token' => $this->sessionValue])->assertNotFound();
        $this->assertTrue($file->fresh()->active);
        $this->asUser($this->owner)->getJson('/api?api=project&id='.$id)->assertJsonPath('project.name', 'Wspólny projekt');
        $this->saveProject($this->owner, $latest)->assertOk();
        $this->asUser($this->admin)->getJson('/api?api=project&id='.$id)->assertNotFound();
        $this->grant($this->owner, true, 2)->assertOk();
        $this->asUser($this->admin)->getJson('/api?api=project&id='.$id)->assertOk();
    }

    public function test_members_cannot_grant_and_a_project_grant_does_not_change_membership_or_other_owners(): void
    {
        $member = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $other = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $id = $this->draft['id'];
        Project::findOrFail($id)->members()->attach($member);
        $this->grant($member, true, 0)->assertNotFound();
        $this->grant($other, true, 0)->assertNotFound();
        $this->grant($this->owner, 'true', 0)->assertUnprocessable();
        $this->grant($this->owner, true, null)->assertUnprocessable();
        $this->grant($this->owner, true, 0)->assertOk();
        $this->asUser($other)->getJson('/api?api=project&id='.$id)->assertNotFound();
        $this->grant($this->owner, false, 1)->assertOk();
        $this->saveProject($member, $this->draft)->assertOk();
        $this->getJson('/api?api=project-access&id='.$id)->assertJson(['owner' => false, 'shared' => false]);
        $this->asUser($this->owner)->getJson('/api?api=set-project-access')->assertStatus(405);
        $this->putJson('/api?api=set-project-access', ['id' => $id, 'allow' => true, 'version' => 2])->assertStatus(419);
    }

    public function test_backoffice_cannot_replace_the_designers_login_or_password_through_user_edit(): void
    {
        Filament::setCurrentPanel(Filament::getPanel('admin'));
        $this->confirmBackoffice($this->admin);
        $before = $this->owner->only(['password', 'email']);
        Livewire::test(EditUser::class, ['record' => $this->owner->getRouteKey()])
            ->assertFormFieldIsDisabled('email')->assertFormFieldIsHidden('password')
            ->set('data.email', 'changed@example.test')->set('data.password', Str::random(30))
            ->call('save');
        $this->assertTrue($before === $this->owner->fresh()->only(['password', 'email']));
    }
}
