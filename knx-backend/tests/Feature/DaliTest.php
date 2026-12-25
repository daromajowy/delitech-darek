<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class DaliTest extends TestCase
{
    use RefreshDatabase;

    private function project(): array
    {
        $p = json_decode(file_get_contents(__DIR__.'/../Fixtures/project.json'), true);
        $p['id'] = (string) Str::uuid();
        $row = &$p['rooms'][0]['circuits'][0];
        $row['control'] = 'DALI';
        $row['kind'] = 'Oświetlenie';
        $row['details'] = ['fixtures' => '3'];
        $row['dali'] = ['type' => 'TW', 'line' => 1, 'addresses' => [0, 1, 2], 'hcl' => true, 'day' => 6, 'night' => 21];
        $group = ['id' => (string) Str::uuid(), 'name' => 'Jadalnia', 'control' => 'DALI', 'kind' => 'Oświetlenie', 'offPlan' => true, 'priority' => 'Konieczne', 'spec' => '',
            'dali' => ['type' => 'TW', 'line' => 1, 'group' => 0, 'members' => [['target' => $row['id'], 'pin' => 0], ['target' => $row['id'], 'pin' => 2]]]];
        $p['rooms'][0]['circuits'][] = $group;
        $p['scenes'][0]['actions'][] = ['id' => (string) Str::uuid(), 'target' => $group['id'], 'action' => '27%', 'look' => ['kelvin' => 2800, 'fade' => 30]];

        return $p;
    }

    private function save(array $p)
    {
        $token = Str::random();

        return $this->actingAs(User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']))
            ->withSession(['_token' => $token])->putJson('/api?api=save', $p, ['X-CSRF-Token' => $token]);
    }

    public function test_group_and_white_scene_survive_reload(): void
    {
        $p = $this->project();
        $this->save($p)->assertOk();
        $data = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertEquals($p['rooms'][0]['circuits'], $data['rooms'][0]['circuits']);
        $this->assertEquals($p['scenes'][0]['actions'], $data['scenes'][0]['actions']);
    }

    public function test_invalid_group_address_member_and_light_settings_are_rejected(): void
    {
        foreach (['address', 'pin', 'line', 'kelvin', 'fade', 'rgb'] as $problem) {
            $p = $this->project();
            $rows = &$p['rooms'][0]['circuits'];
            $group = &$rows[array_key_last($rows)]['dali'];
            $actions = &$p['scenes'][0]['actions'];
            $look = &$actions[array_key_last($actions)]['look'];
            match ($problem) {
                'address' => $rows[0]['dali']['addresses'][0] = 2,
                'pin' => $group['members'][1]['pin'] = 3,
                'line' => $group['line'] = 2,
                'kelvin' => $look['kelvin'] = 1000,
                'fade' => $look['fade'] = -1,
                'rgb' => $look['color'] = '#bbccdd',
            };
            $this->save($p)->assertStatus(422);
        }
    }
}
