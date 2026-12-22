<?php

namespace Tests\Feature;

use App\Models\Document;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class PlannerTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private string $token = 'test-csrf-token';

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        Storage::fake('local');
    }

    private function payload(): array
    {
        $p = json_decode(file_get_contents(__DIR__.'/../Fixtures/project.json'), true);
        $p['id'] = (string) Str::uuid();

        return $p;
    }

    private function save(array $p, ?User $user = null)
    {
        return $this->actingAs($user ?? $this->owner)->withSession(['_token' => $this->token])->putJson('/api?api=save', $p, ['X-CSRF-Token' => $this->token]);
    }

    private function createProject(): array
    {
        return $this->save($this->payload())->assertOk()->json('project');
    }

    public function test_manual_switches_and_wall_frames_persist_in_order_and_stay_out_of_knx(): void
    {
        $p = $this->payload();
        $common = ['scope' => 'plan', 'priority' => 'Konieczne', 'spec' => '', 'kind' => 'Pozostałe'];
        $light = (string) Str::uuid();
        $group = (string) Str::uuid();
        $switch = (string) Str::uuid();
        $rows = &$p['rooms'][0]['circuits'];
        $rows[] = ['id' => $group, 'control' => 'Ramka wielokrotna', 'name' => 'Przy łóżku', 'wallSet' => [
            'direction' => 'horizontal', 'slots' => [
                ['type' => 'Gniazdo 230 V'], ['type' => 'RJ45'], ['type' => 'Świecznikowy', 'target' => $light, 'second' => 'Kinkiet'],
            ],
        ]] + $common;
        $index = array_key_last($rows);
        $rows[] = ['id' => $light, 'kind' => 'Oświetlenie', 'control' => 'Włącz / wyłącz', 'name' => 'Lampa'] + $common;
        $rows[] = ['id' => $switch, 'control' => 'Włącznik analogowy', 'name' => 'Przy drzwiach', 'wallSet' => [
            'direction' => 'vertical', 'slots' => [['type' => 'Schodowy', 'target' => $light]],
        ]] + $common;
        $saved = $this->save($p)->assertOk()->json('project');
        $read = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertEquals($rows[$index]['wallSet'], $read['rooms'][0]['circuits'][$index]['wallSet']);
        $this->assertEquals($rows[$index + 2]['wallSet'], $read['rooms'][0]['circuits'][$index + 2]['wallSet']);
        foreach ([
            ['scope' => 'knx'], ['wallSet' => null], ['wallSet' => ['direction' => 'other']],
            ['wallSet' => ['slots' => [['type' => 'RJ45']]]],
            ['wallSet' => ['slots' => array_fill(0, 6, ['type' => 'USB'])]],
            ['wallSet' => ['slots' => [['type' => 'Brak'], ['type' => 'USB']]]],
            ['wallSet' => ['slots' => [['type' => 'RJ45', 'target' => $light], ['type' => 'USB']]]],
            ['wallSet' => ['slots' => [['type' => 'Schodowy', 'target' => $switch], ['type' => 'USB']]]],
        ] as $invalid) {
            $bad = $saved;
            if (isset($invalid['wallSet'])) {
                $invalid['wallSet'] += $rows[$index]['wallSet'];
            }
            $bad['rooms'][0]['circuits'][$index] = $invalid + $rows[$index];
            $this->save($bad)->assertUnprocessable();
        }
        $bad = $saved;
        $bad['scenes'][0]['actions'][0]['target'] = $group;
        $this->save($bad)->assertUnprocessable();
        $bad = $saved;
        $bad['points'][0]['bindings'][0]['target'] = $switch;
        $this->save($bad)->assertUnprocessable();
    }

    public function test_installer_scope_keeps_the_cabinet_and_responsibility_without_creating_a_command_target(): void
    {
        $p = $this->payload();
        $p['brief'] = ['document' => 'Projekt wykonawczy', 'heatSource' => 'Pompa ciepła'];
        $p['work'] = ['Szafy RACK' => ['Montaż' => 'Elektryk'], 'Instalacje dodatkowe' => ['Dostawa' => 'Inwestor']];
        $cabinet = (string) Str::uuid();
        $socket = (string) Str::uuid();
        $copy = ['kind' => 'Energia i ładowanie', 'scope' => 'plan', 'priority' => 'Konieczne', 'spec' => ''];
        $p['rooms'][0]['circuits'][] = $copy + ['id' => $cabinet, 'name' => 'R1', 'control' => 'Szafa RACK'];
        $p['rooms'][0]['circuits'][] = $copy + ['id' => $socket, 'name' => 'TV', 'control' => 'Punkt TV', 'cabinetId' => $cabinet, 'details' => ['lan' => '2']];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->getJson('/api?api=project&id='.$p['id'])->assertOk()
            ->assertJsonPath('project.brief.document', 'Projekt wykonawczy')
            ->assertJsonPath('project.work.Szafy RACK.Montaż', 'Elektryk');
        $row = Project::findOrFail($p['id'])->quotationScope();
        $this->assertContains('Szafy RACK · KNX 0 · Integracje 0 · Poza KNX 1', $row);
        $this->assertContains('Montaż · Elektryk', $row);

        $bad = $saved;
        $bad['points'][0]['bindings'][0]['target'] = $socket;
        $this->save($bad)->assertUnprocessable();
        $bad = $saved;
        $bad['scenes'][0]['actions'][0]['target'] = $socket;
        $this->save($bad)->assertUnprocessable();
        $bad = $saved;
        $last = array_key_last($bad['rooms'][0]['circuits']);
        $bad['rooms'][0]['circuits'][$last]['cabinetId'] = (string) Str::uuid();
        $this->save($bad)->assertUnprocessable();
        $bad = $saved;
        $bad['rooms'][0]['circuits'][$last]['details'] = ['sockets' => '2', 'switched' => '3'];
        $this->save($bad)->assertUnprocessable();
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public function test_additional_light_positions_stay_on_the_assigned_sheet_and_zone_membership_is_unambiguous(): void
    {
        $p = $this->save($this->homePayload())->assertOk()->json('project');
        $document = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $p['rooms'][0]['circuits'][0]['kind'] = 'Oświetlenie';
        $pos = ['documentId' => $document->id, 'page' => 1, 'x' => 0.1, 'y' => 0.5];
        $p['rooms'][0]['circuits'][0]['placement'] = $pos;
        $p['rooms'][0]['circuits'][0]['extraPlacements'] = [['x' => 0.5] + $pos];
        $i = array_search('ventilation', array_column($p['homeDevices'], 'kind'), true);
        $this->assertNotFalse($i);
        $p['homeDevices'][$i]['details'] = ['distribution' => 'Wielostrefowa'];
        $zone = ['name' => 'Dzień', 'rooms' => [$p['rooms'][0]['id']]];
        $p['homeDevices'][$i]['zones'] = [$zone];
        $saved = $this->save($p)->assertOk()->assertJsonPath('project.rooms.0.circuits.0.extraPlacements.0.x', 0.5)->json('project');
        $invalid = $saved;
        $invalid['rooms'][0]['circuits'][0]['extraPlacements'][0]['page'] = 2;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $saved;
        $invalid['homeDevices'][$i]['zones'][] = $zone;
        $this->save($invalid)->assertUnprocessable();
    }

    public function test_frame_and_rockers_keep_layout_and_key_assignments_on_reload(): void
    {
        $p = $this->payload();
        $p['points'][0]['sensor'] = 'JUNG F40';
        $p['points'][0]['frame'] = [['sensor' => 'JUNG F40', 'keys' => 1], ['sensor' => 'JUNG F40', 'keys' => 3]];
        $p['points'][1]['sensor'] = 'Ekinex FF · bez ramki (NF)';
        $p['points'][1]['rockers'] = 'vertical';
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['points'][0]['frame'], $saved['points'][0]['frame']);
        $this->assertSame($p['points'][0]['bindings'], $saved['points'][0]['bindings']);
        $this->assertSame('vertical', $saved['points'][1]['rockers']);
    }

    private function f50DisplayPayload(int $keys): array
    {
        $p = $this->payload();
        $p['points'][0]['sensor'] = 'JUNG F50 z wyświetlaczem';
        while (count($p['points'][0]['bindings']) < $keys) {
            $p['points'][0]['bindings'][] = ['id' => (string) Str::uuid(), 'target' => '', 'action' => 'Włącz / wyłącz'];
        }

        return $p;
    }

    public function test_f50_displays_keep_assignments_alone_and_in_either_position_with_standard_f50(): void
    {
        foreach ([4, 8] as $keys) {
            $p = $this->f50DisplayPayload($keys);
            $saved = $this->save($p)->assertOk()->json('project');
            $this->assertSame($p['points'][0]['sensor'], $saved['points'][0]['sensor']);
            $this->assertSame($p['points'][0]['bindings'], $saved['points'][0]['bindings']);

            $p = $this->f50DisplayPayload($keys + 2);
            $bindings = $p['points'][0]['bindings'];
            $display = ['sensor' => $p['points'][0]['sensor'], 'keys' => $keys];
            $standard = ['sensor' => 'JUNG F50', 'keys' => 2];
            foreach ([[$display, $standard], [$standard, $display]] as $frame) {
                $p['points'][0]['sensor'] = $frame[0]['sensor'];
                $p['points'][0]['frame'] = $frame;
                $this->save($p)->assertOk();
                $p = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
                $this->assertSame($frame, $p['points'][0]['frame']);
                $this->assertSame($bindings, $p['points'][0]['bindings']);
            }
        }
    }

    public function test_f50_display_rejects_unsupported_key_counts_and_f40_frames_with_422(): void
    {
        $p = $this->f50DisplayPayload(6);
        $this->save($p)->assertUnprocessable()->assertJsonPath('error', 'JUNG F50 z wyświetlaczem wymaga 4 lub 8 klawiszy.');
        $display = $p['points'][0]['sensor'];
        $p['points'][0]['frame'] = [['sensor' => $display, 'keys' => 2], ['sensor' => 'JUNG F50', 'keys' => 4]];
        $this->save($p)->assertUnprocessable()->assertJsonPath('error', 'Nieprawidłowy moduł ramki JUNG.');
        $p['points'][0]['frame'] = [['sensor' => $display, 'keys' => 4], ['sensor' => 'JUNG F40', 'keys' => 2]];
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseCount('projects', 0);
    }

    public function test_mixed_jung_frames_are_rejected_in_both_orders_even_with_matching_key_counts(): void
    {
        foreach (['JUNG F40', 'JUNG F50'] as $first) {
            $p = $this->payload();
            $p['points'][0]['sensor'] = $first;
            $p['points'][0]['frame'] = [
                ['sensor' => $first, 'keys' => 2],
                ['sensor' => $first === 'JUNG F50' ? 'JUNG F40' : 'JUNG F50', 'keys' => 2],
            ];
            $this->save($p)->assertUnprocessable();
        }
    }

    public function test_existing_mixed_frame_can_be_kept_or_repaired_but_not_duplicated_or_restored_after_repair(): void
    {
        $saved = $this->createProject();
        $project = Project::findOrFail($saved['id']);
        $old = $project->payload;
        $old['points'][0]['sensor'] = 'JUNG F50';
        $old['points'][0]['frame'] = $mixed = [
            ['sensor' => 'JUNG F50', 'keys' => 2],
            ['sensor' => 'JUNG F40', 'keys' => 2],
        ];
        $project->payload = $old;
        $project->save();
        $saved['points'] = $old['points'];
        $saved['name'] = 'Po zmianie nazwy';
        $again = $this->save($saved)->assertOk()->json('project');
        $this->assertSame($mixed, $again['points'][0]['frame']);
        $copy = $again;
        $copy['points'][1]['sensor'] = 'JUNG F50';
        $copy['points'][1]['frame'] = $mixed;
        $this->save($copy)->assertUnprocessable();
        $again['points'][0]['frame'][1]['sensor'] = 'JUNG F50';
        $fixed = $this->save($again)->assertOk()->json('project');
        $this->assertSame($saved['points'][0]['bindings'], $fixed['points'][0]['bindings']);
        $fixed['points'][0]['frame'] = $mixed;
        $this->save($fixed)->assertUnprocessable();
    }

    public function test_invalid_frame_sizes_and_incompatible_sensors_are_rejected(): void
    {
        $p = $this->payload();
        $p['points'][0]['sensor'] = 'JUNG F50';
        $first = ['sensor' => 'JUNG F50', 'keys' => 2];
        foreach ([
            [$first], array_fill(0, 6, $first),
            [$first, ['sensor' => 'JUNG LS TOUCH', 'keys' => 2]],
            [['sensor' => 'JUNG F50', 'keys' => 3], ['sensor' => 'JUNG F40', 'keys' => 1]],
            [$first, ['sensor' => 'JUNG F40', 'keys' => 4]],
        ] as $invalid) {
            $p['points'][0]['frame'] = $invalid;
            $this->save($p)->assertUnprocessable();
        }
        unset($p['points'][0]['frame']);
        $p['points'][0]['sensor'] = 'Ekinex FF · bez ramki (NF)';
        $p['points'][0]['rockers'] = 'horizontal';
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseCount('projects', 0);
    }

    private function homePayload(): array
    {
        $p = $this->payload();
        $catalog = json_decode(file_get_contents(app_path('Support/home-devices.json')), true, flags: JSON_THROW_ON_ERROR);
        $p['homeDevices'] = [];
        foreach ($catalog as $kind => $spec) {
            $device = [
                'id' => (string) Str::uuid(), 'kind' => $kind, 'code' => sprintf('U-%02d', count($p['homeDevices']) + 1),
                'name' => $spec['title'], 'location' => 'Parter', 'manufacturer' => '', 'model' => '', 'gateway' => '',
                'connection' => 'KNX', 'roomIds' => array_column($p['rooms'], 'id'),
                'circuitIds' => [$p['rooms'][0]['circuits'][0]['id']], 'notes' => '', 'schedule' => '', 'limits' => '',
                'priority' => '', 'sourceId' => '', 'boostMinutes' => 15, 'restart' => '', 'channels' => [],
            ];
            if (in_array($kind, ['alarm', 'monitoring', 'lan', 'wifi', 'tablet'], true)) {
                $device['roomIds'] = [];
            }
            foreach ($spec['channels'] as $key => $field) {
                $channel = ['id' => (string) Str::uuid(), 'key' => $key, 'access' => isset($field['commands']) ? 'both' : 'read'];
                if ($kind === 'humidity') {
                    $channel['rule'] = ['direction' => 'above', 'threshold' => 70, 'hold' => 30, 'hysteresis' => 5, 'clear' => 'restore', 'sceneId' => $p['scenes'][0]['id']];
                }
                $device['channels'][] = $channel;
                $ids[$kind][$key] = $channel['id'];
            }
            $p['homeDevices'][] = $device;
        }
        $p['nextHomeNumber'] = count($catalog) + 1;
        $p['scenes'][0]['actions'][] = ['id' => (string) Str::uuid(), 'target' => $ids['ventilation']['mode'], 'action' => 'Przewietrzanie'];
        $p['points'][0]['bindings'][0]['hold'] = ['target' => $ids['heatPump']['water'], 'action' => 'Eco'];

        return $p;
    }

    public function test_monitoring_camera_keeps_angles_in_revisions_and_releases_only_position_on_plan_removal(): void
    {
        $p = $this->payload();
        $home = $this->homePayload();
        $p['rooms'] = $p['points'] = $p['scenes'] = [];
        $monitoring = $home['homeDevices'][array_search('monitoring', array_column($home['homeDevices'], 'kind'), true)];
        $monitoring['circuitIds'] = [];
        $monitoring['locationRoomId'] = null;
        $p['homeDevices'] = [$monitoring];
        $p['nextHomeNumber'] = $home['nextHomeNumber'];
        $p = $this->save($p)->assertOk()->json('project');
        $doc = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $plan = ['documentId' => $doc->id, 'page' => 1];
        $p['floors'] = [['id' => (string) Str::uuid(), 'name' => 'Parter', 'plan' => $plan]];
        $camera = ['id' => (string) Str::uuid(), 'code' => 'K-01', 'direction' => 359, 'fov' => 360, 'name' => 'Wejście', 'model' => 'CCTV', 'notes' => 'Sufit'];
        $pin = $camera + ['placement' => $plan + ['x' => 0.175, 'y' => 0.512, 'floorId' => $p['floors'][0]['id']]];
        $p['homeDevices'][0]['cameras'] = [$pin];
        $p['nextCameraNumber'] = 2;
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame([$pin], $saved['homeDevices'][0]['cameras']);
        $invalid = $saved;
        $invalid['homeDevices'][0]['cameras'][0]['placement']['page'] = 2;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $saved;
        $invalid['homeDevices'][0]['cameras'][0]['placement']['floorId'] = (string) Str::uuid();
        $this->save($invalid)->assertUnprocessable();

        $result = $this->postJson('/api?api=remove-file', ['project' => $p['id'], 'id' => $doc->id, 'revision' => $saved['revision']], ['X-CSRF-Token' => $this->token])->assertOk();
        $this->assertSame([$camera], $result->json('project.homeDevices.0.cameras'));
        $this->assertSame(2, $result->json('project.nextCameraNumber'));
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision='.$saved['revision'])->assertOk();
        $this->assertSame([$pin], $history->json('project.homeDevices.0.cameras'));
    }

    public function test_monitoring_camera_requires_valid_angles_owner_unique_code_and_counter(): void
    {
        $p = $this->homePayload();
        $index = array_flip(array_column($p['homeDevices'], 'kind'));
        $camera = ['id' => (string) Str::uuid(), 'code' => 'K-01', 'name' => 'Hol', 'notes' => '', 'model' => '', 'direction' => 0, 'fov' => 1];
        $monitoring = $index['monitoring'];
        $p['homeDevices'][$monitoring]['cameras'] = [$camera];
        $p['nextCameraNumber'] = 2;
        $p = $this->save($p)->assertOk()->json('project');
        foreach ([['direction', -1], ['direction', 360], ['direction', '45'], ['fov', 0], ['fov', 361], ['fov', 12.5], ['code', 'AP-01']] as [$field, $value]) {
            $invalid = $p;
            $invalid['homeDevices'][$monitoring]['cameras'][0][$field] = $value;
            $this->save($invalid)->assertUnprocessable();
        }
        $invalid = $p;
        $invalid['homeDevices'][$index['wifi']]['cameras'] = [['id' => (string) Str::uuid(), 'code' => 'K-02'] + $camera];
        $invalid['nextCameraNumber'] = 3;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $p;
        $invalid['homeDevices'][$monitoring]['cameras'][] = ['id' => (string) Str::uuid(), 'code' => 'K-001'] + $camera;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $p;
        $invalid['nextCameraNumber'] = 1;
        $this->save($invalid)->assertUnprocessable();
        $this->assertSame($p['homeDevices'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.homeDevices'));
    }

    public function test_humidity_can_set_each_ventilation_speed_but_not_a_temperature(): void
    {
        $p = $this->payload();
        $p['rooms'][0]['circuits'][0]['kind'] = 'Klimat';
        $p['rooms'][0]['circuits'][0]['control'] = 'Wentylacja';
        $target = $p['rooms'][0]['circuits'][0]['id'];
        $p['points'][0]['bindings'] = [];
        $p['points'][0]['detector'] = ['kind' => 'multi', 'connection' => 'knx', 'manualOverride' => true, 'rules' => [],
            'humidity' => ['direction' => 'above', 'threshold' => 70, 'hold' => 20, 'hysteresis' => 5, 'clear' => 'restore', 'sceneId' => '']];
        foreach (['Bieg 1', 'Bieg 2', 'Bieg 3'] as $speed) {
            $p['points'][0]['detector']['humidity']['command'] = ['target' => $target, 'action' => $speed];
            $p = $this->save($p)->assertOk()->assertJsonPath('project.points.0.detector.humidity.command.action', $speed)->json('project');
        }
        foreach (['21°C', 'Bieg 4'] as $invalid) {
            $p['points'][0]['detector']['humidity']['command']['action'] = $invalid;
            $this->save($p)->assertUnprocessable();
        }
        $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->assertJsonPath('project.points.0.detector.humidity.command.action', 'Bieg 3');
    }

    public function test_measurement_action_validates_direct_room_boost_and_temperature_function_with_no_scene(): void
    {
        $p = $this->homePayload();
        $index = array_flip(array_column($p['homeDevices'], 'kind'));
        $fan = $p['homeDevices'][$index['ventilation']]['channels'][0]['id'];
        $ac = $p['homeDevices'][$index['ac']]['channels'][0]['id'];
        $humidity = ['target' => $fan, 'action' => 'Przewietrzanie', 'scope' => 'room'];
        $rule = ['direction' => 'above', 'threshold' => 70, 'hold' => 20, 'hysteresis' => 5, 'clear' => 'keep', 'sceneId' => ''];
        $p['points'][0]['bindings'] = [];
        $p['points'][0]['detector'] = ['kind' => 'multi', 'connection' => 'knx', 'manualOverride' => true, 'rules' => [],
            'humidity' => ['command' => $humidity] + $rule, 'temp' => ['threshold' => 25, 'command' => ['target' => $ac, 'action' => 'Chłodzenie']] + $rule];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame($p['points'], $saved['points']);
        foreach ([['target', (string) Str::uuid()], ['target', $ac], ['target', $p['homeDevices'][$index['monitoring']]['channels'][0]['id']],
            ['action', 'Eco'], ['action', 'Do ustalenia'], ['scope', 'other'], ['scope', null], ['extra', []]] as [$field, $value]) {
            $invalid = $saved;
            $invalid['points'][0]['detector']['humidity']['command'][$field] = $value;
            $this->save($invalid)->assertUnprocessable();
        }
        $invalid = $saved;
        $invalid['points'][0]['detector']['humidity']['sceneId'] = $p['scenes'][0]['id'];
        $this->save($invalid)->assertUnprocessable();
        $invalid = $saved;
        $invalid['homeDevices'][$index['ac']]['channels'][0]['access'] = 'read';
        $this->save($invalid)->assertUnprocessable();
        $this->assertSame($saved['points'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.points'));
    }

    public function test_project_integrations_wifi_pin_survives_history_and_only_its_position_is_detached_with_the_pdf(): void
    {
        $p = $this->payload();
        $home = $this->homePayload();
        $p['rooms'] = $p['points'] = $p['scenes'] = [];
        $wifi = $home['homeDevices'][array_search('wifi', array_column($home['homeDevices'], 'kind'), true)];
        $wifi['circuitIds'] = [];
        $wifi['locationRoomId'] = null;
        $p['homeDevices'] = [$wifi];
        $p['nextHomeNumber'] = $home['nextHomeNumber'];
        $p = $this->save($p)->assertOk()->json('project');
        $doc = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $plan = ['documentId' => $doc->id, 'page' => 1];
        $p['floors'] = [['id' => (string) Str::uuid(), 'name' => 'Parter', 'plan' => $plan]];
        $ap = ['id' => (string) Str::uuid(), 'code' => 'AP-01', 'name' => 'Wejście', 'model' => 'AP', 'notes' => 'Sufit'];
        $pin = $ap + ['placement' => $plan + ['x' => 0.175, 'y' => 0.512, 'floorId' => $p['floors'][0]['id']]];
        $p['homeDevices'][0]['accessPoints'] = [$pin];
        $p['nextAccessPointNumber'] = 2;
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame([$pin], $saved['homeDevices'][0]['accessPoints']);
        $invalid = $saved;
        $invalid['homeDevices'][0]['accessPoints'][0]['placement']['page'] = 2;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $saved;
        $invalid['homeDevices'][0]['accessPoints'][0]['placement']['floorId'] = (string) Str::uuid();
        $this->save($invalid)->assertUnprocessable();

        $result = $this->postJson('/api?api=remove-file', ['project' => $p['id'], 'id' => $doc->id, 'revision' => $saved['revision']], ['X-CSRF-Token' => $this->token])->assertOk();
        $this->assertSame([$ap], $result->json('project.homeDevices.0.accessPoints'));
        $this->assertSame(2, $result->json('project.nextAccessPointNumber'));
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision='.$saved['revision'])->assertOk();
        $this->assertSame([$pin], $history->json('project.homeDevices.0.accessPoints'));
    }

    public function test_project_integrations_reject_duplicate_ap_codes_wrong_owners_and_reused_numbers(): void
    {
        $p = $this->homePayload();
        $index = array_flip(array_column($p['homeDevices'], 'kind'));
        $ap = ['id' => (string) Str::uuid(), 'code' => 'AP-04', 'name' => 'Hol', 'notes' => '', 'model' => ''];
        $p['homeDevices'][$index['lan']]['accessPoints'] = [$ap];
        $p['nextAccessPointNumber'] = 5;
        $p = $this->save($p)->assertOk()->json('project');
        $invalid = $p;
        $invalid['nextAccessPointNumber'] = 4;
        $this->save($invalid)->assertUnprocessable();
        $invalid = $p;
        $invalid['homeDevices'][$index['wifi']]['accessPoints'] = [['id' => (string) Str::uuid()] + $ap];
        $this->save($invalid)->assertUnprocessable();
        $invalid = $p;
        $invalid['homeDevices'][$index['solar']]['accessPoints'] = [['id' => (string) Str::uuid(), 'code' => 'AP-03'] + $ap];
        $this->save($invalid)->assertUnprocessable();
        $this->assertSame($p['homeDevices'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.homeDevices'));
    }

    public function test_tablet_functions_are_saved_only_for_the_tablet_and_must_be_unique_catalog_entries(): void
    {
        $p = $this->homePayload();
        $index = array_flip(array_column($p['homeDevices'], 'kind'));
        $i = $index['tablet'];
        $p['homeDevices'][$i]['tabletFunctions'] = ['lighting', 'scenes', 'blinds'];
        $p['homeDevices'][$i]['connection'] = 'Wi-Fi';
        $p['homeDevices'][$i]['gateway'] = 'Serwer testowy';
        $p = $this->save($p)->assertOk()->json('project');
        foreach (['bad', ['scenes', 'scenes'], ['unknown'], [['lighting']], [null]] as $bad) {
            $invalid = $p;
            $invalid['homeDevices'][$i]['tabletFunctions'] = $bad;
            $this->save($invalid)->assertUnprocessable();
        }
        $invalid = $p;
        $invalid['homeDevices'][$index['wifi']]['tabletFunctions'] = ['lighting'];
        $this->save($invalid)->assertUnprocessable();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.homeDevices');
        $this->assertSame(['lighting', 'scenes', 'blinds'], $saved[$i]['tabletFunctions']);
        $this->assertSame('Serwer testowy', $saved[$i]['gateway']);
    }

    public function test_project_integrations_do_not_assign_rooms_or_allow_commands_to_alarm_and_monitoring(): void
    {
        $p = $this->homePayload();
        $index = array_flip(array_column($p['homeDevices'], 'kind'));
        foreach (['alarm', 'monitoring', 'lan', 'wifi', 'tablet'] as $kind) {
            $invalid = $p;
            $invalid['homeDevices'][$index[$kind]]['roomIds'] = [$p['rooms'][0]['id']];
            $this->save($invalid)->assertUnprocessable();
            $invalid = $p;
            $invalid['homeDevices'][$index[$kind]]['locationRoomId'] = $p['rooms'][0]['id'];
            $this->save($invalid)->assertUnprocessable();
        }
        foreach (['alarm', 'monitoring'] as $kind) {
            $invalid = $p;
            $invalid['homeDevices'][$index[$kind]]['channels'][0]['access'] = 'both';
            $this->save($invalid)->assertUnprocessable();
        }
    }

    public function test_project_integrations_combined_presence_humidity_and_temperature_validate_both_measurements_independently(): void
    {
        $p = $this->payload();
        $rule = ['direction' => 'above', 'threshold' => 72, 'hold' => 30, 'hysteresis' => 5, 'clear' => 'keep', 'sceneId' => $p['scenes'][0]['id']];
        $p['points'][0]['bindings'] = [];
        $p['points'][0]['detector'] = ['kind' => 'multi', 'connection' => 'knx', 'manualOverride' => true, 'rules' => [],
            'humidity' => $rule, 'temp' => ['threshold' => 23, 'hysteresis' => 1] + $rule];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame($p['points'], $saved['points']);
        foreach ([['humidity', 'threshold', 101], ['temp', 'threshold', 500], ['temp', 'sceneId', (string) Str::uuid()]] as [$port, $field, $value]) {
            $invalid = $saved;
            $invalid['points'][0]['detector'][$port][$field] = $value;
            $this->save($invalid)->assertUnprocessable();
        }
        $saved['points'][0]['detector']['kind'] = 'window';
        $this->save($saved)->assertUnprocessable();
    }

    public function test_presence_can_use_optional_temperature_and_humidity_alongside_occupancy(): void
    {
        $p = $this->detectorPayload();
        $detector = $p['points'][0]['detector'];
        $detector['kind'] = 'presence';
        $detector['rules'][0]['event'] = 'detected';
        $detector['temp'] = ['direction' => 'below', 'threshold' => 19, 'hold' => 0, 'hysteresis' => 1,
            'clear' => 'keep', 'sceneId' => $p['scenes'][0]['id']];
        $p['points'][0]['detector'] = $detector;
        $p = $this->save($p)->assertOk()->json('project');
        $detector['humidity'] = ['direction' => 'above', 'threshold' => 70, 'hysteresis' => 5] + $detector['temp'];
        $p['points'][0]['detector'] = $detector;
        $p = $this->save($p)->assertOk()->json('project');
        foreach (['motion', 'window', 'door'] as $kind) {
            $invalid = $p;
            $invalid['points'][0]['detector']['kind'] = $kind;
            $invalid['points'][0]['detector']['rules'] = [];
            $this->save($invalid)->assertUnprocessable();
        }
        $invalid = $p;
        $invalid['points'][0]['detector']['humidity']['threshold'] = 101;
        $this->save($invalid)->assertUnprocessable();
        $this->assertSame($detector, $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.points.0.detector'));
    }

    public function test_home_devices_keep_zones_ports_rules_and_commands_in_revisions(): void
    {
        $p = $this->homePayload();
        $first = $this->save($p)->assertOk()->json('project');
        $this->assertSame($p['homeDevices'], $first['homeDevices']);
        $first['homeDevices'][0]['locationRoomId'] = $first['rooms'][0]['id'];
        $first['homeDevices'][1]['locationRoomId'] = null;
        $first['homeDevices'][0]['location'] = 'Kotłownia';
        $this->save($first)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision=1')->assertOk()->json('project');
        $this->assertSame($p['homeDevices'], $history['homeDevices']);
        $this->assertSame($first['homeDevices'], $saved['homeDevices']);
        $this->assertSame($first['scenes'], $saved['scenes']);
        $this->assertSame($first['points'], $saved['points']);
    }

    public function test_invalid_home_references_read_only_commands_and_incompatible_actions_are_rejected(): void
    {
        $p = $this->homePayload();
        $index = array_search('humidity', array_column($p['homeDevices'], 'kind'), true);
        $port = $p['homeDevices'][$index]['channels'][0];
        $field = "homeDevices.$index.channels.0";
        foreach ([
            "$field.access" => 'both', "$field.rule.hold" => -1, "$field.rule.threshold" => 101,
            "$field.rule.sceneId" => $p['rooms'][0]['id'], "$field.rule.hysteresis" => -1,
            'homeDevices.0.sourceId' => $port['id'], 'homeDevices.0.roomIds.0' => (string) Str::uuid(),
            'homeDevices.0.locationRoomId' => (string) Str::uuid(), 'homeDevices.1.locationRoomId' => [],
            'homeDevices.0.circuitIds.0' => $p['scenes'][0]['id'], 'homeDevices.1.code' => 'U-01',
            'scenes.0.actions.0.target' => $port['id'], 'points.0.bindings.0.target' => $port['id'],
            'points.0.bindings.0.hold.action' => 'Przewietrzanie', 'nextHomeNumber' => 1,
        ] as $path => $value) {
            $invalid = $p;
            data_set($invalid, $path, $value);
            $this->save($invalid)->assertUnprocessable();
        }
        $this->assertDatabaseCount('projects', 0);
    }

    private function multiCommandPayload(): array
    {
        $p = $this->homePayload();
        $heat = $p['points'][0]['bindings'][0]['hold'];
        $first = ['target' => $p['rooms'][0]['circuits'][0]['id'], 'action' => 'Włącz'];
        $second = ['target' => $p['rooms'][0]['circuits'][1]['id'], 'action' => 'Wyłącz'];
        $scene = ['target' => $p['scenes'][0]['id'], 'action' => 'Uruchom scenę'];
        $p['points'][0]['bindings'][0] = $first + [
            'id' => $p['points'][0]['bindings'][0]['id'], 'label' => 'Wspólny klawisz', 'extra' => [$second, $scene, $heat],
            'hold' => $scene + ['extra' => [$first, $second]],
        ];

        return $p;
    }

    public function test_one_key_can_keep_multiple_commands_per_gesture_in_revision_history(): void
    {
        $p = $this->multiCommandPayload();
        $key = $p['points'][0]['bindings'][0];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame($key, $saved['points'][0]['bindings'][0]);
        array_shift($saved['points'][0]['bindings'][0]['extra']);
        $this->save($saved)->assertOk();
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision=1')->assertOk()->json('project');
        $this->assertSame($key, $history['points'][0]['bindings'][0]);
        $current = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($saved['points'], $current['points']);
    }

    public function test_multiple_targets_are_unique_within_each_press_and_limited_to_valid_project_outputs(): void
    {
        $p = $this->multiCommandPayload();
        $key = $p['points'][0]['bindings'][0];
        $reading = array_values(array_filter($p['homeDevices'], fn ($d) => $d['kind'] === 'humidity'))[0]['channels'][0]['id'];
        foreach ([
            'points.0.bindings.0.extra.0.target' => $key['target'],
            'points.0.bindings.0.extra.1.target' => $key['extra'][0]['target'],
            'points.0.bindings.0.extra.2.action' => 'Przewietrzanie',
            'points.0.bindings.0.hold.extra.0.target' => $reading,
            'points.0.bindings.0.hold.extra.1.target' => (string) Str::uuid(),
            'points.0.bindings.0.extra.0.extra' => $key['extra'],
            'points.0.bindings.0.extra.0' => false,
            'points.0.bindings.0.hold.extra' => 'tekst',
            'points.0.bindings.0.extra' => array_fill(0, 100, $key['extra'][0]),
            'scenes.0.actions.0.extra' => $key['extra'],
        ] as $path => $value) {
            $invalid = $p;
            data_set($invalid, $path, $value);
            $this->save($invalid)->assertUnprocessable();
        }
        $this->assertDatabaseCount('projects', 0);
    }

    private function detectorPayload(): array
    {
        $p = $this->payload();
        $p['points'][0]['bindings'] = [];
        unset($p['points'][0]['panelPages']);
        $p['points'][0]['detector'] = [
            'kind' => 'window', 'connection' => 'binary', 'manualOverride' => true,
            'rules' => [[
                'id' => (string) Str::uuid(), 'event' => 'opened', 'condition' => 'always',
                'luxThreshold' => 150, 'delaySeconds' => 60,
                'actions' => [['id' => (string) Str::uuid(), 'target' => $p['rooms'][0]['circuits'][0]['id'], 'action' => 'Wyłącz']],
            ]],
        ];

        return $p;
    }

    public function test_detectors_reactions_and_placements_round_trip_with_revision_history(): void
    {
        $p = $this->save($this->detectorPayload())->assertOk()->json('project');
        $document = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'floor.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/floor']);
        $p['points'][0]['placement'] = ['documentId' => $document->id, 'page' => 2, 'x' => 0.45, 'y' => 0.7];
        foreach (['motion', 'presence', 'door'] as $kind) {
            $point = $p['points'][0];
            $point['id'] = (string) Str::uuid();
            unset($point['code']);
            $point['detector']['kind'] = $kind;
            $point['detector']['rules'][0]['id'] = (string) Str::uuid();
            $point['detector']['rules'][0]['event'] = $kind === 'door' ? 'closed' : 'absent';
            $point['detector']['rules'][0]['actions'][0]['id'] = (string) Str::uuid();
            $p['points'][] = $point;
        }
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['points'], $saved['points']);
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision=2')->assertOk()->json('project');
        $this->assertSame($p['points'], $history['points']);
    }

    #[DataProvider('invalidDetectorData')]
    public function test_malformed_or_cross_project_detector_reactions_are_rejected(string $path, mixed $value): void
    {
        $p = $this->detectorPayload();
        data_set($p, 'points.0.'.$path, $value);
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseCount('projects', 0);
    }

    public static function invalidDetectorData(): array
    {
        return [
            'scalar detector' => ['detector', 'window'],
            'unknown kind' => ['detector.kind', 'leak'],
            'unknown connection' => ['detector.connection', 'cloud'],
            'manual priority must be boolean' => ['detector.manualOverride', 'yes'],
            'invalid contact event' => ['detector.rules.0.event', 'detected'],
            'unknown condition' => ['detector.rules.0.condition', 'maybe'],
            'negative delay' => ['detector.rules.0.delaySeconds', -1],
            'large delay' => ['detector.rules.0.delaySeconds', 86401],
            'fractional delay' => ['detector.rules.0.delaySeconds', 1.2],
            'missing brightness' => ['detector.rules.0.luxThreshold', null],
            'excess brightness' => ['detector.rules.0.luxThreshold', 100001],
            'scalar rules' => ['detector.rules', 'bad'],
            'scalar rule' => ['detector.rules.0', 'bad'],
            'scalar actions' => ['detector.rules.0.actions', 'bad'],
            'scalar action' => ['detector.rules.0.actions.0', 'bad'],
            'foreign target' => ['detector.rules.0.actions.0.target', '11111111-1111-4111-8111-111111111111'],
            'hold is unsupported' => ['detector.rules.0.actions.0.hold', null],
        ];
    }

    public function test_detector_limits_and_duplicate_reaction_identifiers_are_rejected(): void
    {
        $p = $this->detectorPayload();
        $rule = $p['points'][0]['detector']['rules'][0];
        $p['points'][0]['detector']['rules'][] = $rule;
        $this->save($p)->assertUnprocessable();
        $p['points'][0]['detector']['rules'] = array_fill(0, 17, $rule);
        $this->save($p)->assertUnprocessable();
        $p['points'][0]['detector']['rules'] = [$rule];
        $p['points'][0]['detector']['rules'][0]['actions'] = array_fill(0, 17, $rule['actions'][0]);
        $this->save($p)->assertUnprocessable();
        $p = $this->detectorPayload();
        $p['points'][0]['bindings'] = [$rule['actions'][0]];
        $this->save($p)->assertUnprocessable();
    }

    public function test_anonymous_api_and_editor_are_protected(): void
    {
        $this->getJson('/api?api=projects')->assertUnauthorized();
        $this->get('/editor')->assertRedirect('/admin/login');
    }

    public function test_round_trip_preserves_room_points_key_actions_and_plan_view(): void
    {
        $p = $this->createProject();
        $d = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/plan']);
        $p['points'][0]['placement'] = ['documentId' => $d->id, 'page' => 1, 'x' => 0.321, 'y' => 0.765];
        $p['rooms'][0]['circuits'][0]['placement'] = ['documentId' => $d->id, 'page' => 1, 'x' => 0.25, 'y' => 0.4];
        $p['rooms'][0]['circuits'][0]['planNumber'] = 1;
        $p['nextCircuitNumber'] = 2;
        $p['points'][0]['bindings'][0]['hold'] = ['target' => $p['rooms'][0]['circuits'][0]['id'], 'action' => 'Ściemnianie'];
        $p['planView'] = ['documentId' => $d->id, 'page' => 1, 'zoom' => 2.5, 'centerX' => 0.6, 'centerY' => 0.3];
        $p['rooms'][0]['planArea'] = ['documentId' => $d->id, 'page' => 1, 'x' => 0.1, 'y' => 0.2, 'width' => 0.3, 'height' => 0.4];
        $p['scenes'][0]['roomId'] = $p['rooms'][0]['id'];
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['points'], $saved['points']);
        $this->assertSame($p['planView'], $saved['planView']);
        $this->assertSame(2, $saved['nextCircuitNumber']);
        $this->assertSame($p['rooms'], $saved['rooms']);
        $this->assertSame($p['scenes'], $saved['scenes']);
        $this->assertSame(2, $saved['revision']);
        $this->assertDatabaseCount('project_revisions', 2);
    }

    public function test_other_users_cannot_read_overwrite_or_list_a_project(): void
    {
        $p = $this->createProject();
        $other = User::factory()->withPlannerTerms()->create(['active' => true]);
        $this->actingAs($other)->getJson('/api?api=project&id='.$p['id'])->assertNotFound();
        $this->getJson('/api?api=projects')->assertJsonCount(0, 'projects');
        $this->save($p, $other)->assertNotFound();
        $this->get('/projects/'.$p['id'].'/download')->assertNotFound();
    }

    public function test_scene_results_survive_reload_and_invalid_trial_data_cannot_replace_them(): void
    {
        $p = $this->createProject();
        $target = $p['rooms'][0]['circuits'][0]['id'];
        $trial = ['testedAt' => 1797800000000, 'ok' => true, 'initial' => [[$target, 'Wyłączone']]];
        $p['scenes'][0]['trial'] = $trial;
        $this->save($p)->assertOk();
        $url = '/api?api=project&id='.$p['id'];
        $saved = $this->getJson($url)->assertOk()->json('project');
        $this->assertSame($trial, $saved['scenes'][0]['trial']);
        foreach ([['ok' => 'tak'], ['testedAt' => -1], ['initial' => [['unknown', 'Włączone']]], ['initial' => [[$target]]], ['initial' => [[$target, 'A'], [$target, 'B']]]] as $invalid) {
            $bad = $saved;
            $bad['scenes'][0]['trial'] = $invalid + $trial;
            $this->save($bad)->assertStatus(422);
        }
        $this->assertSame($trial, $this->getJson($url)->assertOk()->json('project.scenes.0.trial'));
        $saved['scenes'][0]['trial'] = ['testedAt' => 1797800000001, 'ok' => false, 'stale' => true];
        $this->save($saved)->assertOk();
        $this->assertSame($saved['scenes'][0]['trial'], $this->getJson($url)->assertOk()->json('project.scenes.0.trial'));
    }

    public function test_scene_light_times_and_blind_position_survive_reload_and_reject_invalid_updates(): void
    {
        $p = $this->createProject();
        $circuits = $p['rooms'][0]['circuits'];
        $p['scenes'][0]['actions'] = [
            ['id' => (string) Str::uuid(), 'target' => $circuits[0]['id'], 'action' => 'Włącz', 'delaySeconds' => 12, 'offAfterSeconds' => 45],
            ['id' => (string) Str::uuid(), 'target' => $circuits[1]['id'], 'action' => 'Wyłącz', 'delaySeconds' => 30],
            ['id' => (string) Str::uuid(), 'target' => $circuits[5]['id'], 'action' => 'Zamknij na 63%'],
        ];
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['scenes'], $saved['scenes']);
        foreach ([[0, 'delaySeconds', -1], [1, 'delaySeconds', 1.5], [0, 'offAfterSeconds', 86401], [2, 'action', 'Zamknij na 101%']] as [$index, $key, $value]) {
            $bad = $saved;
            $bad['scenes'][0]['actions'][$index][$key] = $value;
            $this->save($bad)->assertStatus(422);
        }
        $this->assertSame($p['scenes'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.scenes'));
    }

    public function test_scene_slat_angle_and_position_are_independent_and_survive_reload(): void
    {
        $p = $this->createProject();
        $p['rooms'][0]['circuits'][5]['kind'] = 'Osłony';
        $p['rooms'][0]['circuits'][5]['control'] = 'Żaluzje z lamelami';
        $p['rooms'][0]['circuits'][4]['kind'] = 'Osłony';
        $p['rooms'][0]['circuits'][4]['control'] = 'Markiza';
        $circuits = $p['rooms'][0]['circuits'];
        $p['scenes'][0]['actions'] = [
            ['id' => (string) Str::uuid(), 'target' => $circuits[5]['id'], 'action' => 'Zamknij na 63%', 'slatAngle' => 0],
            ['id' => (string) Str::uuid(), 'target' => $circuits[4]['id'], 'action' => 'Wysuń na 75%'],
        ];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame($p['scenes'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.scenes'));
        $saved['scenes'][0]['actions'][0]['action'] = 'Tylko lamele';
        $saved['scenes'][0]['actions'][0]['slatAngle'] = 90;
        $saved = $this->save($saved)->assertOk()->json('project');
        foreach ([-1, 91, 1.5, '30', null] as $angle) {
            $bad = $saved;
            $bad['scenes'][0]['actions'][0]['slatAngle'] = $angle;
            $this->save($bad)->assertUnprocessable();
        }
        foreach ([[0, 'target', $circuits[0]['id']], [0, 'action', 'Stop'], [0, 'action', 'Otwórz'],
            [0, 'action', 'Zamknij na 0%'], [1, 'action', 'Wysuń na 110%'], [1, 'slatAngle', 45]] as [$index, $key, $value]) {
            $bad = $saved;
            $bad['scenes'][0]['actions'][$index][$key] = $value;
            $this->save($bad)->assertUnprocessable();
        }
        $this->assertSame($saved['scenes'], $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project.scenes'));
    }

    public function test_multi_room_scenes_keep_rooms_actions_and_bindings_in_projects_and_revisions(): void
    {
        $p = $this->createProject();
        $room = $p['rooms'][0];
        $room['id'] = (string) Str::uuid();
        $room['name'] = 'Gabinet';
        $room['circuits'] = [$room['circuits'][0]];
        $room['circuits'][0]['id'] = (string) Str::uuid();
        $p['rooms'][] = $room;
        $p['scenes'][0]['roomId'] = $p['rooms'][0]['id'];
        $p['scenes'][0]['roomIds'] = [$p['rooms'][0]['id'], $room['id']];
        $p['scenes'][0]['actions'][] = ['id' => (string) Str::uuid(), 'target' => $room['circuits'][0]['id'], 'action' => 'Wyłącz'];
        $p['points'][0]['bindings'][0]['target'] = $p['scenes'][0]['id'];
        $p['points'][0]['bindings'][0]['action'] = 'Uruchom scenę';
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $history = $this->getJson('/api?api=revision&project='.$p['id'].'&revision=2')->assertOk()->json('project');
        $this->assertSame($p['scenes'], $saved['scenes']);
        $this->assertSame($p['scenes'], $history['scenes']);
        $this->assertSame($p['points'], $saved['points']);
        $p = $saved;
        $p['scenes'][0]['roomIds'] = [];
        unset($p['scenes'][0]['roomId']);
        $this->save($p)->assertOk()->assertJsonPath('project.scenes.0.roomIds', []);
    }

    #[DataProvider('invalidSceneRooms')]
    public function test_malformed_or_foreign_scene_rooms_cannot_be_saved(mixed $rooms): void
    {
        $p = $this->payload();
        $p['scenes'][0]['roomIds'] = $rooms;
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseCount('projects', 0);
    }

    public static function invalidSceneRooms(): array
    {
        return [
            'scalar' => ['salon'],
            'null' => [null],
            'nested list' => [[[]]],
            'number' => [[42]],
            'foreign room' => [['11111111-1111-4111-8111-111111111111']],
            'object instead of list' => [['room' => '11111111-1111-4111-8111-111111111111']],
            'too many rooms' => [array_fill(0, 101, '11111111-1111-4111-8111-111111111111')],
        ];
    }

    public function test_repeated_scene_room_is_rejected_without_overwriting_the_project(): void
    {
        $p = $this->createProject();
        $p['scenes'][0]['roomIds'] = [$p['rooms'][0]['id'], $p['rooms'][0]['id']];
        $this->save($p)->assertUnprocessable();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertArrayNotHasKey('roomIds', $saved['scenes'][0]);
        $this->assertSame(1, $saved['revision']);
    }

    public function test_floor_pdfs_pages_and_empty_floors_survive_save_and_reload(): void
    {
        $p = $this->createProject();
        $documents = [];
        foreach (['parter.pdf', 'pietro.pdf'] as $name) {
            $documents[] = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => $name, 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/'.$name]);
        }
        $p['floors'] = [
            ['id' => (string) Str::uuid(), 'name' => 'Parter', 'plan' => ['documentId' => $documents[0]->id, 'page' => 2]],
            ['id' => (string) Str::uuid(), 'name' => 'Piętro', 'plan' => ['documentId' => $documents[1]->id, 'page' => 1]],
            ['id' => (string) Str::uuid(), 'name' => 'Poddasze'],
        ];
        $p['rooms'][0]['floorId'] = $p['floors'][0]['id'];
        $p['rooms'][0]['floor'] = 'Parter';
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['floors'], $saved['floors']);
        $this->assertSame($p['rooms'], $saved['rooms']);
        $saved['floors'][1]['plan'] = ['documentId' => $documents[0]->id, 'page' => 3];
        $this->save($saved)->assertOk()->assertJsonPath('project.floors.1.plan.page', 3);
    }

    #[DataProvider('invalidFloors')]
    public function test_invalid_floors_cannot_overwrite_a_project(string $case): void
    {
        $p = $this->createProject();
        $d = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/plan']);
        $p['floors'] = [['id' => (string) Str::uuid(), 'name' => 'Parter', 'plan' => ['documentId' => $d->id, 'page' => 1]]];
        $p = $this->save($p)->assertOk()->json('project');
        $before = $p['floors'];
        switch ($case) {
            case 'null': $p['floors'] = null;
                break;
            case 'not-list': $p['floors'] = ['floor' => $p['floors'][0]];
                break;
            case 'scalar-floor': $p['floors'] = ['Parter'];
                break;
            case 'duplicate-id': $p['floors'][] = $p['floors'][0];
                break;
            case 'duplicate-name': $p['floors'][] = ['id' => (string) Str::uuid(), 'name' => ' PARTER '];
                break;
            case 'empty-name': $p['floors'][0]['name'] = ' ';
                break;
            case 'unknown-floor': $p['rooms'][0]['floorId'] = (string) Str::uuid();
                break;
            case 'name-mismatch': $p['rooms'][0]['floorId'] = $p['floors'][0]['id'];
                $p['rooms'][0]['floor'] = 'Piwnica';
                break;
            case 'foreign-pdf': $other = $this->createProject();
                $foreign = Document::create(['id' => (string) Str::uuid(), 'project_id' => $other['id'], 'name' => 'foreign.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/foreign']);
                $p['floors'][0]['plan']['documentId'] = $foreign->id;
                $p['attachments'][] = ['id' => $foreign->id, 'name' => 'forged.pdf', 'mime' => 'application/pdf', 'size' => 100];
                break;
            case 'image': $d->update(['mime' => 'image/png']);
                break;
            case 'zero-page': $p['floors'][0]['plan']['page'] = 0;
                break;
            case 'too-many-pages': $p['floors'][0]['plan']['page'] = 201;
                break;
            case 'string-page': $p['floors'][0]['plan']['page'] = '2';
                break;
        }
        $this->save($p)->assertUnprocessable();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($before, $saved['floors']);
        $this->assertSame($p['revision'], $saved['revision']);
    }

    public static function invalidFloors(): array
    {
        return array_map(fn ($case) => [$case], ['null', 'not-list', 'scalar-floor', 'duplicate-id', 'duplicate-name', 'empty-name', 'unknown-floor', 'name-mismatch', 'foreign-pdf', 'image', 'zero-page', 'too-many-pages', 'string-page']);
    }

    public function test_touch_pages_preserve_layout_and_shared_functions_on_save_and_reload(): void
    {
        $p = $this->createProject();
        $p['points'][0]['sensor'] = 'JUNG LS TOUCH';
        $p['points'][0]['panelPages'] = [
            ['id' => (string) Str::uuid(), 'name' => 'Światło', 'bindingIds' => array_column($p['points'][0]['bindings'], 'id')],
            ['id' => (string) Str::uuid(), 'name' => 'Wieczór', 'bindingIds' => [$p['points'][0]['bindings'][0]['id']]],
        ];
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['points'], $saved['points']);
    }

    #[DataProvider('invalidTouchPages')]
    public function test_invalid_touch_pages_cannot_overwrite_saved_project(string $case): void
    {
        $p = $this->createProject();
        $page = ['id' => (string) Str::uuid(), 'name' => 'Ulubione', 'bindingIds' => [$p['points'][0]['bindings'][0]['id']]];
        $pages = [$page];
        switch ($case) {
            case 'empty': $pages = [];
                break;
            case 'null': $pages = null;
                break;
            case 'not-list': $pages = ['a' => $page];
                break;
            case 'scalar-page': $pages = ['invalid'];
                break;
            case 'six-pages': $pages = array_fill(0, 6, $page);
                break;
            case 'duplicate-page-id': $pages[] = $page;
                break;
            case 'invalid-name': $pages[0]['name'] = [];
                break;
            case 'long-name': $pages[0]['name'] = str_repeat('ą', 81);
                break;
            case 'empty-fields': $pages[0]['bindingIds'] = [];
                break;
            case 'five-fields': $pages[0]['bindingIds'] = array_fill(0, 5, $page['bindingIds'][0]);
                break;
            case 'duplicate-field': $pages[0]['bindingIds'][] = $page['bindingIds'][0];
                break;
            case 'foreign-function': $pages[0]['bindingIds'] = [$p['points'][1]['bindings'][0]['id']];
                break;
            case 'non-string-field': $pages[0]['bindingIds'] = [[]];
                break;
        }
        $p['points'][0]['panelPages'] = $pages;
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public static function invalidTouchPages(): array
    {
        return array_map(fn (string $case): array => [$case], ['empty', 'null', 'not-list', 'scalar-page', 'six-pages', 'duplicate-page-id', 'invalid-name', 'long-name', 'empty-fields', 'five-fields', 'duplicate-field', 'foreign-function', 'non-string-field']);
    }

    public function test_polygon_room_outline_survives_save_and_reload(): void
    {
        $p = $this->createProject();
        $document = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/plan']);
        $p['rooms'][0]['planArea'] = [
            'documentId' => $document->id, 'page' => 2, 'x' => 0.1, 'y' => 0.1, 'width' => 0.7, 'height' => 0.7,
            'vertices' => [['x' => 0.1, 'y' => 0.1], ['x' => 0.8, 'y' => 0.1], ['x' => 0.8, 'y' => 0.3], ['x' => 0.3, 'y' => 0.3], ['x' => 0.3, 'y' => 0.8], ['x' => 0.1, 'y' => 0.8]],
        ];
        $this->save($p)->assertOk();
        $saved = $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->json('project');
        $this->assertSame($p['rooms'], $saved['rooms']);
        $this->assertSame($p['points'], $saved['points']);
        $this->assertSame(2, $saved['revision']);
        $this->assertDatabaseCount('project_revisions', 2);
    }

    #[DataProvider('invalidRoomPolygons')]
    public function test_invalid_polygon_cannot_overwrite_a_saved_room(mixed $vertices, array $bounds = []): void
    {
        $p = $this->createProject();
        $document = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'private/plan']);
        $p['rooms'][0]['planArea'] = array_merge([
            'documentId' => $document->id, 'page' => 1, 'x' => 0.1, 'y' => 0.1, 'width' => 0.7, 'height' => 0.7, 'vertices' => $vertices,
        ], $bounds);
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public static function invalidRoomPolygons(): array
    {
        $triangle = [['x' => 0.1, 'y' => 0.1], ['x' => 0.8, 'y' => 0.1], ['x' => 0.1, 'y' => 0.8]];

        return [
            'not a list' => ['invalid'],
            'null vertices' => [null],
            'too few points' => [array_slice($triangle, 0, 2)],
            'too many points' => [array_fill(0, 101, ['x' => 0.1, 'y' => 0.1])],
            'invalid point' => [['invalid', $triangle[1], $triangle[2]]],
            'outside PDF' => [[['x' => -0.1, 'y' => 0.1], $triangle[1], $triangle[2]]],
            'string coordinate' => [[['x' => '0.1', 'y' => 0.1], $triangle[1], $triangle[2]]],
            'missing coordinate' => [[['x' => 0.1], $triangle[1], $triangle[2]]],
            'duplicate vertex' => [[...$triangle, $triangle[0]]],
            'intersecting edges' => [[['x' => 0.1, 'y' => 0.1], ['x' => 0.8, 'y' => 0.8], ['x' => 0.1, 'y' => 0.8], ['x' => 0.8, 'y' => 0.1]]],
            'overlapping edges' => [[...$triangle, ['x' => 0.1, 'y' => 0.4], ['x' => 0.1, 'y' => 0.6]]],
            'collinear vertices' => [[['x' => 0.1, 'y' => 0.1], ['x' => 0.4, 'y' => 0.4], ['x' => 0.8, 'y' => 0.8]]],
            'negligible area' => [[['x' => 0.1, 'y' => 0.1], ['x' => 0.8, 'y' => 0.8], ['x' => 0.5, 'y' => 0.50000001]]],
            'inconsistent bounds' => [$triangle, ['width' => 0.8]],
        ];
    }

    public function test_shared_member_can_edit_but_cannot_manage_users_or_sharing(): void
    {
        $p = $this->createProject();
        $other = User::factory()->withPlannerTerms()->create(['active' => true]);
        $project = Project::findOrFail($p['id']);
        $project->members()->attach($other);
        $this->save($p, $other)->assertOk();
        $this->assertFalse($other->can('share', $project));
        $this->assertFalse($other->can('viewAny', User::class));
        $this->confirmBackoffice($other)->get('/admin/users')->assertForbidden();
    }

    public function test_disabled_user_is_rejected_even_with_an_existing_session(): void
    {
        $p = $this->createProject();
        $this->owner->update(['active' => false]);
        $this->save($p)->assertForbidden();
    }

    public function test_missing_csrf_and_wrong_http_method_are_rejected(): void
    {
        $this->actingAs($this->owner)->putJson('/api?api=save', $this->payload())->assertStatus(419);
        $this->getJson('/api?api=save')->assertStatus(405);
    }

    public function test_stale_revision_cannot_overwrite_another_edit(): void
    {
        $p = $this->createProject();
        $new = $p;
        $new['name'] = 'Nowsza wersja';
        $this->save($new)->assertOk();
        $this->save($p)->assertConflict();
        $this->assertSame('Nowsza wersja', Project::find($p['id'])->name);
    }

    public function test_invalid_references_coordinates_and_duplicate_ids_are_rejected(): void
    {
        $p = $this->payload();
        $p['points'][0]['roomId'] = (string) Str::uuid();
        $this->save($p)->assertUnprocessable();
        $p = $this->payload();
        $p['points'][0]['bindings'][0]['target'] = (string) Str::uuid();
        $this->save($p)->assertUnprocessable();
        $p = $this->payload();
        $p['rooms'][] = $p['rooms'][0];
        $this->save($p)->assertUnprocessable();
        $p = $this->createProject();
        $d = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'x.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'x']);
        $p['points'][0]['placement'] = ['documentId' => $d->id, 'page' => 1, 'x' => 1.1, 'y' => 0.5];
        $this->save($p)->assertUnprocessable();
    }

    #[TestWith(['humidity'])]
    #[TestWith(['leak'])]
    public function test_sensor_marker_is_saved_in_history_and_detaching_the_plan_keeps_the_reading_rule(string $kind): void
    {
        $p = $this->save($this->homePayload())->assertOk()->json('project');
        $doc = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $i = array_search($kind, array_column($p['homeDevices'], 'kind'), true);
        $this->assertNotFalse($i);
        if ($kind === 'leak') {
            $p['homeDevices'][$i]['channels'][0]['rule'] = [
                'direction' => 'above', 'threshold' => 1, 'hold' => 0, 'hysteresis' => 0,
                'clear' => 'keep', 'sceneId' => $p['scenes'][0]['id'],
            ];
        }
        $plan = ['documentId' => $doc->id, 'page' => 1];
        $p['rooms'][0]['planArea'] = $plan + ['x' => 0.1, 'y' => 0.2, 'width' => 0.5, 'height' => 0.5];
        $p['homeDevices'][$i]['locationRoomId'] = $p['rooms'][0]['id'];
        $sensor = $p['homeDevices'][$i];
        $p['homeDevices'][$i]['placement'] = $plan + ['x' => 0.22, 'y' => 0.35];
        $saved = $this->save($p)->assertOk()->json('project');
        $this->assertSame($p['homeDevices'][$i], $saved['homeDevices'][$i]);

        $result = $this->postJson('/api?api=remove-file', ['project' => $p['id'], 'id' => $doc->id, 'revision' => $saved['revision']], ['X-CSRF-Token' => $this->token])->assertOk();
        $this->assertSame($sensor, $result->json("project.homeDevices.$i"));
        $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->assertJsonMissingPath("project.homeDevices.$i.placement");
        $version = $this->getJson('/api?api=revision&project='.$p['id'].'&revision='.$saved['revision'])->assertOk();
        $this->assertSame($p['homeDevices'][$i], $version->json("project.homeDevices.$i"));
    }

    #[DataProvider('invalidSensorMarkers')]
    public function test_invalid_sensor_marker_returns_422_without_overwriting_the_project(string $kind, string $case, string $message): void
    {
        $p = $this->save($this->homePayload())->assertOk()->json('project');
        $doc = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $i = array_search($kind, array_column($p['homeDevices'], 'kind'), true);
        $this->assertNotFalse($i);
        $p['rooms'][0]['planArea'] = ['documentId' => $doc->id, 'page' => 1, 'x' => 0.1, 'y' => 0.2, 'width' => 0.5, 'height' => 0.5];
        $p['homeDevices'][$i]['locationRoomId'] = $case === 'owner' ? null : $p['rooms'][0]['id'];
        $p['homeDevices'][$i]['placement'] = [
            'documentId' => $case === 'document' ? (string) Str::uuid() : $doc->id,
            'page' => $case === 'page' ? 2 : 1, 'x' => $case === 'outside' ? 1.01 : 0.22, 'y' => 0.35,
        ];

        $this->save($p)->assertUnprocessable()->assertJsonPath('error', $message);

        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public static function invalidSensorMarkers(): array
    {
        $owner = 'Znacznik wymaga czujnika wilgotności lub zalania z przypisanym pomieszczeniem montażu.';

        $cases = ['unsupported device' => ['ventilation', 'device', $owner]];
        foreach (['humidity', 'leak'] as $kind) {
            $cases[$kind.' unassigned device'] = [$kind, 'owner', $owner];
            $cases[$kind.' unknown document'] = [$kind, 'document', 'Punkt wymaga rzutu PDF należącego do projektu.'];
            $cases[$kind.' different plan page'] = [$kind, 'page', 'Pozycja czujnika musi wskazywać rzut pomieszczenia montażu.'];
            $cases[$kind.' outside plan'] = [$kind, 'outside', 'Punkt poza rzutem.'];
        }

        return $cases;
    }

    public function test_a_circuit_outside_the_pdf_returns_422_without_a_new_revision(): void
    {
        $p = $this->createProject();
        $d = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $p['rooms'][0]['circuits'][0]['placement'] = ['documentId' => $d->id, 'page' => 1, 'x' => -0.01, 'y' => 0.5];

        $this->save($p)->assertUnprocessable()->assertJsonPath('error', 'Punkt poza rzutem.');

        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public function test_room_areas_and_scene_room_references_are_validated(): void
    {
        $p = $this->createProject();
        $d = Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'plan.pdf', 'mime' => 'application/pdf', 'size' => 100, 'path' => 'plan']);
        $p['rooms'][0]['planArea'] = ['documentId' => $d->id, 'page' => 1, 'x' => 0.8, 'y' => 0.2, 'width' => 0.4, 'height' => 0.3];
        $this->save($p)->assertUnprocessable();
        $p['rooms'][0]['planArea']['width'] = 0;
        $this->save($p)->assertUnprocessable();
        $p['rooms'][0]['planArea']['width'] = 0.1;
        $p['rooms'][0]['planArea']['documentId'] = (string) Str::uuid();
        $this->save($p)->assertUnprocessable();
        unset($p['rooms'][0]['planArea']);
        $p['scenes'][0]['roomId'] = (string) Str::uuid();
        $this->save($p)->assertUnprocessable();
        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
    }

    public function test_client_cannot_attach_a_foreign_document_or_escalate_ownership(): void
    {
        $p = $this->createProject();
        $other = User::factory()->withPlannerTerms()->create(['active' => true]);
        $foreign = (string) Str::uuid();
        $p['attachments'] = [['id' => $foreign, 'mime' => 'application/pdf', 'name' => 'x', 'size' => 1]];
        $p['points'][0]['placement'] = ['documentId' => $foreign, 'page' => 1, 'x' => 0.5, 'y' => 0.5];
        $this->save($p)->assertUnprocessable();
        unset($p['points'][0]['placement']);
        $p['rooms'][0]['circuits'][0]['placement'] = ['documentId' => $foreign, 'page' => 1, 'x' => 0.5, 'y' => 0.5];
        $this->save($p)->assertUnprocessable();
        unset($p['rooms'][0]['circuits'][0]['placement']);
        $p['owner_id'] = $other->id;
        $this->save($p)->assertOk();
        $this->assertSame($this->owner->id, Project::find($p['id'])->owner_id);
    }

    public function test_upload_is_private_revision_checked_and_scoped(): void
    {
        $p = $this->createProject();
        $id = (string) Str::uuid();
        $this->withSession(['_token' => $this->token])->post('/api?api=upload&project='.$p['id'].'&id='.$id,
            ['revision' => $p['revision'], 'file' => UploadedFile::fake()->image('sensor.png')], ['X-CSRF-Token' => $this->token, 'Accept' => 'application/json'])->assertOk();
        $this->get('/api?api=file&project='.$p['id'].'&id='.$id)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->actingAs(User::factory()->withPlannerTerms()->create(['active' => true]))->getJson('/api?api=file&project='.$p['id'].'&id='.$id)->assertNotFound();
        $this->assertDatabaseCount('documents', 1);
    }

    public function test_executable_disguised_as_image_is_rejected(): void
    {
        $p = $this->createProject();
        $this->withSession(['_token' => $this->token])->post('/api?api=upload&project='.$p['id'].'&id='.Str::uuid(),
            ['revision' => $p['revision'], 'file' => UploadedFile::fake()->createWithContent('photo.png', '<?php echo 1;')], ['X-CSRF-Token' => $this->token, 'Accept' => 'application/json'])->assertUnprocessable();
    }

    private const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    public function test_account_logo_is_copied_once_for_new_projects_and_never_reapplied_on_save(): void
    {
        $existing = $this->createProject();
        $headers = ['X-CSRF-Token' => $this->token];
        $this->putJson('/api?api=account-logo', ['studioLogo' => self::LOGO], $headers)->assertOk()->assertJsonPath('saved', true);
        $this->assertSame(self::LOGO, $this->owner->fresh()->planner_studio_logo);
        $this->assertArrayNotHasKey('planner_studio_logo', $this->owner->fresh()->toArray());
        $this->save($existing)->assertOk()->assertJsonMissingPath('project.studioLogo');

        $new = $this->createProject();
        $this->assertSame(self::LOGO, $new['studioLogo']);
        $this->getJson('/api?api=revision&project='.$new['id'].'&revision=1')->assertOk()->assertJsonPath('project.studioLogo', self::LOGO);
        unset($new['studioLogo']);
        $this->save($new)->assertOk()->assertJsonMissingPath('project.studioLogo');
        $kept = $this->createProject();
        $this->putJson('/api?api=account-logo', ['remove' => true], $headers)->assertOk();
        $this->getJson('/api?api=project&id='.$kept['id'])->assertOk()->assertJsonPath('project.studioLogo', self::LOGO);
        $this->assertArrayNotHasKey('studioLogo', $this->createProject());
    }

    public function test_account_logo_is_private_and_never_overrides_an_explicit_project_logo(): void
    {
        $this->owner->forceFill(['planner_studio_logo' => self::LOGO])->save();
        $other = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $this->save($this->payload(), $other)->assertOk()->assertJsonMissingPath('project.studioLogo');
        $this->putJson('/api?api=account-logo', ['remove' => true, 'user_id' => $this->owner->id],
            ['X-CSRF-Token' => $this->token])->assertUnprocessable();
        $this->assertSame(self::LOGO, $this->owner->fresh()->planner_studio_logo);
        $p = $this->payload();
        $p['studioLogo'] = 'data:image/png;base64,'.base64_encode(UploadedFile::fake()->image('logo.png', 16, 8)->get());
        $this->save($p)->assertOk()->assertJsonPath('project.studioLogo', $p['studioLogo']);
    }

    public function test_account_logo_requires_valid_input_and_a_signed_in_active_account(): void
    {
        $url = '/api?api=account-logo';
        $headers = ['X-CSRF-Token' => $this->token];
        $this->putJson($url, ['remove' => true])->assertUnauthorized();
        $this->owner->forceFill(['planner_studio_logo' => self::LOGO])->save();
        $this->actingAs($this->owner)->withSession(['_token' => $this->token])->putJson($url, ['remove' => true])->assertStatus(419);
        foreach ([[], ['studioLogo' => null], ['studioLogo' => 'https://example.org/logo.png'], ['remove' => false]] as $input) {
            $this->putJson($url, $input, $headers)->assertUnprocessable();
        }
        $this->putJson($url, ['studioLogo' => str_repeat('A', 82000)], $headers)->assertStatus(413);
        $this->actingAs(User::factory()->create(['active' => false]))->putJson($url, ['remove' => true], $headers)->assertForbidden();
        $this->assertSame(self::LOGO, $this->owner->fresh()->planner_studio_logo);
        $this->assertDatabaseCount('projects', 0);
    }

    public function test_profile_shows_the_current_designers_logo_settings(): void
    {
        $this->owner->forceFill(['planner_studio_logo' => self::LOGO])->save();
        $this->confirmBackoffice($this->owner)->get('/admin/profile')->assertOk()->assertSee('Logo pracowni')
            ->assertSee('Zmień logo')->assertSee(self::LOGO, false);
    }

    public function test_studio_logo_is_kept_in_submitted_brief_after_removal_from_project(): void
    {
        $p = $this->payload();
        $logo = self::LOGO;
        $p['studioLogo'] = $logo;
        $p = $this->save($p)->assertOk()->json('project');
        $this->getJson('/api?api=project&id='.$p['id'])->assertOk()->assertJsonPath('project.studioLogo', $logo);
        $id = (string) Str::uuid();
        $body = ['id' => $p['id'], 'revision' => $p['revision'], 'submissionId' => $id, 'consent' => true];
        $p = $this->postJson('/api?api=submit', $body, ['X-CSRF-Token' => $this->token])->assertOk()->json('project');
        unset($p['studioLogo']);
        $this->save($p)->assertOk()->assertJsonMissingPath('project.studioLogo');
        $this->getJson('/api?api=submission&project='.$p['id'].'&id='.$id)->assertOk()->assertJsonPath('project.studioLogo', $logo);
    }

    public function test_studio_logo_rejects_urls_other_formats_and_invalid_images(): void
    {
        $p = $this->payload();
        foreach ([null, [], 'https://example.org/logo.png', 'data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,AAAA',
            'data:image/png;base64,'.str_repeat('A', 80000)] as $invalid) {
            $p['studioLogo'] = $invalid;
            $this->save($p)->assertUnprocessable();
        }
    }

    public function test_submission_is_immutable_idempotent_and_not_public(): void
    {
        $p = $this->createProject();
        $id = (string) Str::uuid();
        $body = ['id' => $p['id'], 'revision' => $p['revision'], 'submissionId' => $id, 'consent' => true];
        $p = $this->postJson('/api?api=submit', $body, ['X-CSRF-Token' => $this->token])->assertOk()->json('project');
        $this->postJson('/api?api=submit', $body, ['X-CSRF-Token' => $this->token])->assertOk();
        $this->assertDatabaseCount('project_submissions', 1);
        $p['name'] = 'Nowa nazwa';
        $this->save($p)->assertOk();
        $this->getJson('/api?api=submission&project='.$p['id'].'&id='.$id)->assertOk()->assertJsonPath('project.name', 'TEST AUTOMATYCZNY KNX');
        $this->actingAs(User::factory()->withPlannerTerms()->create(['active' => true]))->getJson('/api?api=submission&project='.$p['id'].'&id='.$id)->assertNotFound();
    }

    public function test_detaching_document_clears_map_and_photo_but_keeps_submitted_file(): void
    {
        $p = $this->createProject();
        $id = (string) Str::uuid();
        Storage::disk('local')->put('test.pdf', '%PDF-1.7 test');
        Document::create(['id' => $id, 'project_id' => $p['id'], 'name' => 'test.pdf', 'mime' => 'application/pdf', 'size' => 13, 'path' => 'test.pdf']);
        $p['points'][0]['placement'] = ['documentId' => $id, 'page' => 1, 'x' => 0.5, 'y' => 0.5];
        $p['rooms'][0]['circuits'][0]['placement'] = ['documentId' => $id, 'page' => 1, 'x' => 0.3, 'y' => 0.4];
        $p['rooms'][0]['planArea'] = ['documentId' => $id, 'page' => 1, 'x' => 0.1, 'y' => 0.1, 'width' => 0.5, 'height' => 0.5];
        $p['floors'] = [['id' => (string) Str::uuid(), 'name' => 'Parter', 'plan' => ['documentId' => $id, 'page' => 1]]];
        $p = $this->save($p)->json('project');
        $p = $this->postJson('/api?api=submit', ['id' => $p['id'], 'revision' => $p['revision'], 'submissionId' => (string) Str::uuid(), 'consent' => true], ['X-CSRF-Token' => $this->token])->json('project');
        $r = $this->postJson('/api?api=remove-file', ['project' => $p['id'], 'revision' => $p['revision'], 'id' => $id], ['X-CSRF-Token' => $this->token])->assertOk();
        $this->assertArrayNotHasKey('placement', $r->json('project.points.0'));
        $this->assertArrayNotHasKey('placement', $r->json('project.rooms.0.circuits.0'));
        $r->assertJsonPath('project.rooms.0.circuits.0.id', $p['rooms'][0]['circuits'][0]['id']);
        $this->assertArrayNotHasKey('planArea', $r->json('project.rooms.0'));
        $this->assertArrayNotHasKey('plan', $r->json('project.floors.0'));
        $r->assertJsonPath('project.floors.0.name', 'Parter');
        $r->assertJsonCount(0, 'project.attachments');
        $this->get('/api?api=file&project='.$p['id'].'&id='.$id)->assertOk();
    }

    public function test_admin_panel_and_editor_render(): void
    {
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $this->confirmBackoffice($admin)->get('/admin/projects')->assertOk();
        $this->get('/admin/users')->assertOk();
        $this->get('/editor')->assertOk()->assertSee('csrf-token')->assertSee('knx-api');
    }

    #[DataProvider('malformedNestedValues')]
    public function test_malformed_nested_data_returns_422_without_changing_the_project(string $path, mixed $value): void
    {
        $p = $this->createProject();
        data_set($p, $path, $value);

        $this->save($p)->assertUnprocessable();

        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'revision' => 1]);
        $this->assertDatabaseCount('project_revisions', 1);
    }

    public static function malformedNestedValues(): array
    {
        return [
            'room is a string' => ['rooms.0', 'invalid'],
            'point is a string' => ['points.0', 'invalid'],
            'circuit is a number' => ['rooms.0.circuits.0', 42],
            'circuit placement is not a map' => ['rooms.0.circuits.0.placement', 'invalid'],
            'invalid circuit reference' => ['rooms.0.circuits.0.planNumber', -1],
            'invalid circuit counter' => ['nextCircuitNumber', 2.5],
            'binding is a string' => ['points.0.bindings.0', 'invalid'],
            'document identifier is an array' => ['points.0.placement', ['documentId' => [], 'page' => 1, 'x' => 0.5, 'y' => 0.5]],
            'photo identifier is an array' => ['points.0.photoId', []],
            'room area is a string' => ['rooms.0.planArea', 'invalid'],
            'scene room is an array' => ['scenes.0.roomId', []],
        ];
    }

    public function test_studio_profile_is_private_and_applies_only_to_selected_draft_fields(): void
    {
        $p = $this->createProject();
        $headers = ['X-CSRF-Token' => $this->token];
        $profile = ['studio' => 'Projekt', 'contact' => 'Anna', 'email' => 'test@example.org', 'copy' => ['studio', 'email']];
        $this->putJson('/api?api=account-studio', $profile, $headers)->assertOk()->assertJsonPath('saved', true);
        $this->putJson('/api?api=account-studio', [...$profile, 'email' => 'niepoprawny', 'copy' => ['role']], $headers)->assertUnprocessable();
        $this->getJson('/api?api=session')->assertOk()->assertJsonPath('studioDefaults.copy', ['studio', 'email']);
        $this->assertSame('Projekt', $this->owner->fresh()->planner_studio['studio']);
        $this->getJson('/api?api=project&id='.$p['id'])->assertJsonPath('project.studio', $p['studio']);
        $other = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $this->actingAs($other)->getJson('/api?api=session')->assertJsonPath('studioDefaults', []);
    }

    public function test_paginated_search_returns_only_authorized_metadata_and_handles_literal_wildcards(): void
    {
        $p = $this->createProject();
        $project = Project::findOrFail($p['id']);
        for ($i = 1; $i <= 24; $i++) {
            $copy = $project->replicate();
            $copy->id = (string) Str::uuid();
            $copy->studio = 'Pokój '.$i.'%';
            $copy->save();
        }
        $this->getJson('/api?api=projects&summary=1')->assertOk()->assertJsonMissingPath('projects.0.submissions')->assertJsonCount(24, 'projects')->assertJsonPath('hasMore', true)
            ->assertJsonMissingPath('projects.0.payload')->assertJsonMissingPath('projects.0.attachments')->assertJsonPath('projects.0.submissionCount', 0);
        $this->getJson('/api?api=projects&page=2')->assertJsonCount(1, 'projects')->assertJsonPath('hasMore', false);
        $this->getJson('/api?api=projects&q=Pok%C3%B3j%201%25')->assertJsonCount(1, 'projects')->assertJsonPath('projects.0.studio', 'Pokój 1%');
        $this->actingAs(User::factory()->create(['active' => true, 'role' => 'admin']))
            ->getJson('/api?api=projects&q=Pok%C3%B3j')->assertJsonCount(0, 'projects');
    }

    public function test_restore_is_an_authorized_new_revision_and_never_replaces_sent_briefs(): void
    {
        $p = $this->createProject();
        $original = $p['name'];
        $headers = ['X-CSRF-Token' => $this->token];
        $p['name'] = 'Zmiana';
        $p = $this->save($p)->assertOk()->json('project');
        $id = (string) Str::uuid();
        $this->postJson('/api?api=submit', ['id' => $p['id'], 'revision' => 2, 'submissionId' => $id, 'consent' => true], $headers)->assertOk();
        $this->getJson('/api?api=revisions&project='.$p['id'])->assertOk()->assertJsonPath('revisions.0.author', $this->owner->name);
        $body = ['project' => $p['id'], 'version' => 1, 'revision' => 3];
        $this->postJson('/api?api=restore', [...$body, 'revision' => 2], $headers)->assertConflict();
        $this->actingAs(User::factory()->create(['active' => true, 'role' => 'admin']))
            ->postJson('/api?api=restore', $body, $headers)->assertNotFound();
        $this->actingAs($this->owner)->postJson('/api?api=restore', $body, $headers)->assertOk()
            ->assertJsonPath('project.name', $original)->assertJsonPath('project.revision', 4)->assertJsonPath('project.submissions.0.id', $id);
        $this->getJson('/api?api=submission&project='.$p['id'].'&id='.$id)->assertJsonPath('project.name', 'Zmiana');
        $this->assertDatabaseCount('project_revisions', 4);
    }

    public function test_restoring_a_missing_pdf_is_blocked_without_a_new_revision(): void
    {
        $p = $this->createProject();
        Document::create(['id' => (string) Str::uuid(), 'project_id' => $p['id'], 'name' => 'rzut.pdf', 'mime' => 'application/pdf', 'size' => 12, 'path' => 'missing.pdf']);
        $p = $this->save($p)->assertOk()->json('project');
        $p['name'] = 'Wersja 3';
        $this->save($p)->assertOk();
        $this->postJson('/api?api=restore', ['project' => $p['id'], 'version' => 2, 'revision' => 3], ['X-CSRF-Token' => $this->token])->assertUnprocessable();
        $this->assertDatabaseHas('projects', ['id' => $p['id'], 'name' => 'Wersja 3', 'revision' => 3]);
    }

    public function test_spare_keys_and_explicit_exceptions_cannot_contradict_assignments(): void
    {
        $p = $this->payload();
        $p['points'][0]['bindings'][0]['reserved'] = true;
        $p['points'][0]['bindings'][0]['target'] = $p['rooms'][0]['circuits'][0]['id'];
        $this->save($p)->assertUnprocessable();
        $p['points'][0]['bindings'][0]['target'] = '';
        unset($p['points'][0]['bindings'][0]['hold']);
        $p['rooms'][0]['circuits'][0]['offPlan'] = true;
        $this->save($p)->assertOk()->assertJsonPath('project.points.0.bindings.0.reserved', true)
            ->assertJsonPath('project.rooms.0.circuits.0.offPlan', true);
    }
}
