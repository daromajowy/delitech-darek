<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class ArchitectureTest extends TestCase
{
    use RefreshDatabase;

    private function payload(): array
    {
        $p = json_decode(file_get_contents(__DIR__.'/../Fixtures/project.json'), true);
        $p['id'] = (string) Str::uuid();
        $id = (string) Str::uuid();
        $key = $p['rooms'][0]['circuits'][0]['id'];
        $p['architecture'] = ['scales' => [], 'fixtures' => [], 'measurements' => [], 'nodes' => [],
            'walls' => [['id' => $id, 'roomId' => $p['rooms'][0]['id'], 'name' => 'Północ', 'length' => 320, 'height' => 260]],
            'details' => [['key' => $key, 'wall' => $id, 'offset' => 60, 'height' => 110, 'phase' => 'Nowe']],
            'tasks' => [['id' => (string) Str::uuid(), 'key' => $key, 'who' => 'Stolarz', 'done' => false, 'due' => '', 'text' => 'Uzgodnij oś']]];

        return $p;
    }

    private function person(string $role = 'member'): User
    {
        return User::factory()->withPlannerTerms()->create(['active' => true, 'role' => $role]);
    }

    private function putAs(User $user, array $data, string $action = 'save')
    {
        $token = Str::random();

        return $this->actingAs($user)->withSession(['_token' => $token])->putJson('/api?api='.$action, $data, ['X-CSRF-Token' => $token]);
    }

    public function test_point_dimensions_survive_reload_and_ambiguous_origins_return_422(): void
    {
        $p = $this->payload();
        $user = $this->person();
        $p['architecture']['details'][0]['dimension'] = 'B';

        $saved = $this->putAs($user, $p)->assertOk()->json('project');
        $this->actingAs($user)->getJson('/api?api=project&id='.$p['id'])
            ->assertOk()->assertJsonPath('project.architecture.details', $p['architecture']['details']);

        $draft = $saved;
        $draft['architecture']['details'][0]['boundary'] = 'edge:0';
        $this->putAs($user, $draft)->assertStatus(422);
        unset($draft['architecture']['details'][0]['wall']);
        $this->putAs($user, $draft)->assertOk()->assertJsonPath('project.architecture.details', $draft['architecture']['details']);
        $saved = $this->actingAs($user)->getJson('/api?api=project&id='.$p['id'])
            ->assertOk()->assertJsonPath('project.architecture.details', $draft['architecture']['details'])->json('project');

        foreach ([['dimension' => 'C'], ['boundary' => 'edge:-1'], ['dimension' => null], ['offset' => null]] as $invalid) {
            $bad = $saved;
            $bad['architecture']['details'][0] = array_filter($invalid + $bad['architecture']['details'][0], fn ($value) => $value !== null);
            $this->putAs($user, $bad)->assertStatus(422);
        }
        $this->actingAs($user)->getJson('/api?api=project&id='.$p['id'])
            ->assertOk()->assertJsonPath('project.architecture.details', $draft['architecture']['details']);
    }

    public function test_geometry_survives_reload_and_rejects_bad_coordinates_and_foreign_photos(): void
    {
        $p = $this->payload();
        $u = $this->person();
        $saved = $this->putAs($u, $p)->assertOk()->json('project');
        $this->actingAs($u)->getJson('/api?api=project&id='.$p['id'])->assertOk()->assertJsonPath('project.architecture', $p['architecture']);
        $bad = $saved;
        $bad['architecture']['details'][0]['offset'] = 540;
        $this->putAs($u, $bad)->assertStatus(422);
        $bad = $saved;
        $bad['architecture']['tasks'][0]['photoId'] = (string) Str::uuid();
        $this->putAs($u, $bad)->assertStatus(422);
        $bad = $saved;
        $bad['architecture']['scales'][] = ['documentId' => (string) Str::uuid(), 'page' => 1, 'width' => 10, 'height' => 20, 'cm' => 32, 'a' => ['x' => 0, 'y' => 0], 'b' => ['x' => 1, 'y' => 1]];
        $this->putAs($u, $bad)->assertStatus(422);
        $bad = $saved;
        $bad['architecture']['details'][0]['key'] = (string) Str::uuid();
        $this->putAs($u, $bad)->assertStatus(422);
    }

    public function test_calibration_walls_and_references_survive_saving_and_detach_only_their_own_document(): void
    {
        $u = $this->person();
        $p = $this->putAs($u, $this->payload())->assertOk()->json('project');
        $file = (string) Str::uuid();
        $room = $p['rooms'][0]['id'];
        $id = (string) Str::uuid();
        $ref = ['documentId' => $file, 'page' => 1];
        $line = $ref + ['a' => ['x' => 0.1, 'y' => 0.4], 'b' => ['x' => 0.7, 'y' => 0.4]];
        $axis = $line + ['width' => 842, 'height' => 595];
        $a = &$p['architecture'];
        $a['scales'][] = $axis + ['cm' => 320];
        $a['measurements'][] = $line + ['id' => (string) Str::uuid(), 'roomId' => $room, 'label' => '', 'checked' => false];
        $a['walls'][0]['axis'] = $axis;
        $a['nodes'][] = ['id' => $id, 'roomId' => $room, 'kind' => 'Nawiewnik', 'name' => 'Kuchnia', 'code' => 'K01', 'placement' => $ref + $line['a']];
        $a['details'][] = ['key' => $id, 'height' => 250];
        $a['tasks'][] = ['id' => (string) Str::uuid(), 'key' => $id, 'text' => 'Potwierdź wymiar', 'who' => '', 'due' => '', 'done' => false];
        $this->putAs($u, $p)->assertStatus(422);
        Project::findOrFail($p['id'])->documents()->create(['id' => $file, 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'path' => 'sample.pdf', 'size' => 1000]);
        $saved = $this->putAs($u, $p)->assertOk()->json('project');
        $this->actingAs($u)->getJson('/api?api=project&id='.$p['id'])->assertOk()->assertJsonPath('project.architecture', $a);
        $bad = $saved;
        $bad['architecture']['scales'][0]['b'] = $line['a'];
        $this->putAs($u, $bad)->assertStatus(422);
        $bad = $saved;
        $bad['architecture']['nodes'][0]['placement']['x'] = 1.01;
        $this->putAs($u, $bad)->assertStatus(422);
        $token = Str::random();
        $this->actingAs($u)->withSession(['_token' => $token])->postJson('/api?api=remove-file', ['project' => $p['id'], 'revision' => $saved['revision'], 'id' => $file], ['X-CSRF-Token' => $token])
            ->assertOk()->assertJsonPath('project.architecture.nodes', [])->assertJsonMissingPath('project.architecture.walls.0.axis')
            ->assertJsonCount(1, 'project.architecture.tasks')->assertJsonCount(1, 'project.architecture.details')
            ->assertJsonPath('project.architecture.measurements', [])->assertJsonPath('project.architecture.scales', []);
    }

    public function test_review_shows_the_chosen_reference_end_without_legacy_walls_or_coordination_points(): void
    {
        $owner = $this->person();
        $guest = $this->person();
        $p = $this->putAs($owner, $this->payload())->assertOk()->json('project');
        $file = (string) Str::uuid();
        Project::findOrFail($p['id'])->documents()->create(['id' => $file, 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'path' => 'sample.pdf', 'size' => 1000]);
        $plan = ['documentId' => $file, 'page' => 1];
        $p['architecture']['scales'][] = $plan + ['a' => ['x' => 0.1, 'y' => 0.1], 'b' => ['x' => 0.9, 'y' => 0.1], 'width' => 1000, 'height' => 600, 'cm' => 800];
        $p['architecture']['nodes'][] = ['id' => (string) Str::uuid(), 'roomId' => $p['rooms'][0]['id'], 'kind' => 'Nawiewnik', 'name' => 'Ukryty', 'code' => 'K01', 'placement' => $plan + ['x' => 0.7, 'y' => 0.2]];
        $p['rooms'][0]['planArea'] = $plan + ['x' => 0.5, 'y' => 0.1, 'width' => 0.4, 'height' => 0.5];
        $p['rooms'][0]['circuits'][0]['placement'] = $plan + ['x' => 0.792, 'y' => 0.1];
        $p['architecture']['details'][0] = ['key' => $p['rooms'][0]['circuits'][0]['id'], 'boundary' => 'edge:0', 'dimension' => 'B', 'offset' => 292, 'height' => 120];
        $p = $this->putAs($owner, $p)->assertOk()->json('project');
        $this->putAs($owner, ['revision' => $p['revision'], 'action' => 'grant', 'email' => $guest->email], 'review-action&project='.$p['id'])->assertOk();

        $url = '/api?api=review&project='.$p['id'];
        $this->actingAs($guest)->getJson($url)->assertOk()->assertJsonMissing(['code' => 'K01'])
            ->assertJsonPath('items.0.boundary', 1)->assertJsonPath('items.0.distance', 108)->assertJsonPath('items.0.from', 'B')
            ->assertJsonPath('items.0.height', 120)->assertJsonMissingPath('items.0.wall')->assertJsonMissingPath('items.0.offset')->assertJsonMissingPath('items.0.phase');

        $p['rooms'][0]['planArea']['vertices'] = [['x' => 0.5, 'y' => 0.1], ['x' => 0.5, 'y' => 0.6], ['x' => 0.9, 'y' => 0.6], ['x' => 0.9, 'y' => 0.1]];
        $p['architecture']['details'][0]['dimension'] = 'A';
        $p = $this->putAs($owner, $p)->assertOk()->json('project');
        $this->actingAs($guest)->getJson($url)->assertOk()->assertJsonPath('items.0.from', 'A')->assertJsonPath('items.0.distance', 292);
        $p['architecture']['scales'] = [];
        $this->putAs($owner, $p)->assertOk();
        $this->actingAs($guest)->getJson($url)->assertOk()->assertJsonMissingPath('items.0.distance');
    }

    public function test_two_perpendicular_distances_follow_the_placement_and_ambiguous_pairs_return_422(): void
    {
        $owner = $this->person();
        $guest = $this->person();
        $p = $this->putAs($owner, $this->payload())->assertOk()->json('project');
        $file = (string) Str::uuid();
        Project::findOrFail($p['id'])->documents()->create(['id' => $file, 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'path' => 'sample.pdf', 'size' => 1000]);
        $plan = ['documentId' => $file, 'page' => 1];
        $p['architecture']['scales'][] = $plan + ['a' => ['x' => 0.1, 'y' => 0.1], 'b' => ['x' => 0.9, 'y' => 0.1], 'width' => 1000, 'height' => 600, 'cm' => 800];
        $p['rooms'][0]['planArea'] = $plan + ['x' => 0.5, 'y' => 0.1, 'width' => 0.4, 'height' => 0.5];
        $p['rooms'][0]['circuits'][0]['placement'] = $plan + ['x' => 0.62, 'y' => 0.25];
        $p['architecture']['details'][0] = ['key' => $p['rooms'][0]['circuits'][0]['id'], 'edgePair' => [0, 3], 'height' => 260];
        $p = $this->putAs($owner, $p)->assertOk()->json('project');
        $this->actingAs($owner)->getJson('/api?api=project&id='.$p['id'])->assertOk()
            ->assertJsonPath('project.architecture.details.0.edgePair', [0, 3])
            ->assertJsonPath('project.rooms.0.circuits.0.placement.x', 0.62);

        $this->putAs($owner, ['revision' => $p['revision'], 'action' => 'grant', 'email' => $guest->email], 'review-action&project='.$p['id'])->assertOk();
        $url = '/api?api=review&project='.$p['id'];
        $this->actingAs($guest)->getJson($url)->assertOk()
            ->assertJsonPath('items.0.offsets', [['boundary' => 1, 'distance' => 90], ['boundary' => 4, 'distance' => 120]])
            ->assertJsonMissingPath('items.0.vertices')->assertJsonMissingPath('items.0.offset');
        $p['rooms'][0]['planArea']['vertices'] = [['x' => 0.5, 'y' => 0.1], ['x' => 0.5, 'y' => 0.6], ['x' => 0.9, 'y' => 0.6], ['x' => 0.9, 'y' => 0.1]];
        $p['rooms'][0]['circuits'][0]['placement']['y'] = 0.3;
        $p = $this->putAs($owner, $p)->assertOk()->json('project');
        $this->actingAs($guest)->getJson($url)->assertOk()->assertJsonPath('items.0.offsets.0.distance', 120);

        foreach ([[0, 0], [1, 3], [0, 5], ['0', 2], [1], [1, 2, 3], null] as $pair) {
            $bad = $p;
            $bad['architecture']['details'][0]['edgePair'] = $pair;
            $this->putAs($owner, $bad)->assertStatus(422);
        }
        $bad = $p;
        $bad['architecture']['details'][0] += ['boundary' => 'edge:0', 'dimension' => 'A', 'offset' => 120];
        $this->putAs($owner, $bad)->assertStatus(422);
        $bad = $p;
        $bad['architecture']['scales'] = [];
        $this->putAs($owner, $bad)->assertStatus(422);
        $bad = $p;
        $bad['rooms'][0]['circuits'][0]['placement']['x'] = 0.96;
        $this->putAs($owner, $bad)->assertStatus(422);
        $token = Str::random();
        $this->actingAs($owner)->withSession(['_token' => $token])->postJson('/api?api=remove-file', ['project' => $p['id'], 'revision' => $p['revision'], 'id' => $file], ['X-CSRF-Token' => $token])
            ->assertOk()->assertJsonMissingPath('project.architecture.details.0.edgePair')
            ->assertJsonPath('project.architecture.details.0.height', 260);
    }

    public function test_review_is_a_separate_revocable_scope_and_revision_is_locked(): void
    {
        $owner = $this->person();
        $guest = $this->person();
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $p = $this->putAs($owner, $this->payload())->assertOk()->json('project');
        $api = 'review-action&project='.$p['id'];
        $url = '/api?api=review&project='.$p['id'];
        $this->actingAs($guest)->getJson($url)->assertNotFound();
        $give = ['revision' => $p['revision'], 'action' => 'grant', 'email' => $guest->email];
        $this->putAs($owner, array_replace($give, ['email' => $admin->email]), $api)->assertStatus(422);
        $this->putAs($owner, $give, $api)->assertOk()->assertJsonCount(1, 'reviews');
        $this->actingAs($guest)->getJson($url)->assertOk()->assertJsonPath('owner', false)->assertJsonMissingPath('attachments')->assertJsonMissingPath('email')->assertJsonMissingPath('items.0.notes');
        $this->actingAs($guest)->getJson('/api?api=project&id='.$p['id'])->assertNotFound();
        $this->putAs($guest, $give, $api)->assertForbidden();
        $comment = ['action' => 'comment', 'key' => $p['architecture']['details'][0]['key'], 'text' => 'Przesuń', 'revision' => $p['revision']];
        $this->putAs($guest, $comment, $api)->assertOk()->assertJsonPath('reviews.0.comments.0.outdated', false);
        $accept = ['revision' => $p['revision'], 'action' => 'accept'];
        $this->putAs($guest, $accept, $api)->assertOk()->assertJsonPath('reviews.0.accepted', $p['revision']);
        $p['architecture']['details'][0]['offset'] = 90;
        $p = $this->putAs($owner, $p)->assertOk()->json('project');
        $this->putAs($guest, $accept, $api)->assertStatus(409);
        $this->actingAs($owner)->getJson($url)->assertOk()->assertJsonPath('reviews.0.comments.0.outdated', true);
        $this->putAs($owner, ['revision' => $p['revision'], 'reviewer' => $guest->id, 'action' => 'revoke'], $api)->assertOk()->assertJsonCount(0, 'reviews');
        $this->actingAs($guest)->getJson($url)->assertNotFound();
    }
}
