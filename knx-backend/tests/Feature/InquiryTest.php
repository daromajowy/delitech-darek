<?php

namespace Tests\Feature;

use App\Models\Inquiry;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class InquiryTest extends TestCase
{
    use RefreshDatabase;

    private function payload(array $override = []): array
    {
        return array_merge(['kind' => 'project', 'name' => 'Test formularza', 'email' => 'test@example.com', 'phone' => '505260715', 'consentDataProcessing' => true, 'description' => '<script>alert(1)</script>'], $override);
    }

    private function submit(array $data = [], array $files = [], string $origin = 'https://intelispaces.pl')
    {
        return $this->post('/api/inquiries', ['payload' => json_encode($this->payload($data)), 'files' => $files], ['Accept' => 'application/json', 'Origin' => $origin]);
    }

    public function test_submission_is_encrypted_and_private_attachment_requires_an_admin(): void
    {
        Storage::fake('local');
        $this->submit()->assertCreated()->assertJsonStructure(['reference'])->assertJsonMissing(['email' => 'test@example.com']);
        $record = Inquiry::sole();
        $this->assertStringNotContainsString('test@example.com', DB::table('inquiries')->value('payload'));
        $this->assertSame('test@example.com', $record->payload['email']);
        $this->assertSame([], $record->files);
        $this->assertSame([], Storage::disk('local')->allFiles());

        // Existing inquiries can contain attachments saved before uploads were disabled.
        $path = 'inquiries/'.$record->id.'/original';
        Storage::disk('local')->put($path, 'Archived test document');
        $record->update(['files' => [['path' => $path, 'name' => 'rzut.pdf', 'size' => 22]]]);
        $url = route('inquiries.download', [$record, 0]);
        $this->getJson($url)->assertUnauthorized();
        $member = User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']);
        $this->confirmBackoffice($member)->get($url)->assertForbidden();
        $this->get(route('inquiries.show', $record))->assertForbidden();
        $this->get('/admin/inquiries')->assertForbidden();
        $admin = User::factory()->create(['active' => true, 'role' => 'admin']);
        $this->confirmBackoffice($admin)->get($url)->assertOk()->assertDownload('rzut.pdf');
        $this->get(route('inquiries.show', $record))->assertOk()->assertDontSee('<script>alert(1)</script>', false)->assertSee('&lt;script&gt;alert(1)&lt;/script&gt;', false);
        $this->get('/admin/inquiries')->assertOk();
        $admin->update(['active' => false]);
        $this->get($url)->assertForbidden();
    }

    public function test_forms_reject_other_origins_missing_consent_and_attachments(): void
    {
        Storage::fake('local');
        $this->submit(origin: 'https://evil.example')->assertForbidden();
        $this->submit(origin: '')->assertForbidden();
        $this->submit(['consentDataProcessing' => false])->assertUnprocessable();
        $this->submit(['email' => 'invalid'])->assertUnprocessable();
        $file = UploadedFile::fake()->create('plan.pdf', 1, 'application/pdf');
        $this->submit(files: [$file])->assertUnprocessable();
        $this->post('/api/inquiries', ['payload' => json_encode($this->payload()), 'document' => $file], [
            'Accept' => 'application/json', 'Origin' => 'https://intelispaces.pl',
        ])->assertUnprocessable();
        $this->assertDatabaseCount('inquiries', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_valid_consultation_and_limits(): void
    {
        $this->submit(['kind' => 'consultation', 'consentDataProcessing' => true])->assertCreated();
        for ($i = 1; $i < 10; $i++) {
            $this->submit()->assertCreated();
        }
        $this->submit()->assertTooManyRequests();
        $this->assertDatabaseCount('inquiries', 10);
    }

    public function test_studio_can_request_access_without_creating_an_account_and_only_an_admin_can_read_it(): void
    {
        $fields = [
            'kind' => 'planner_access', 'name' => 'Studio Próbne', 'description' => 'Wnętrza <biur>',
            'nip' => 'PL 123-456-32-18', 'phone' => '+48 500 000 000', 'email' => 'studio@example.test',
            'consent' => true,
        ];
        $response = $this->post('/api/inquiries', ['payload' => json_encode($fields + ['role' => 'admin'])], [
            'Accept' => 'application/json', 'Origin' => 'https://automatyka.delitech.pl',
        ]);
        $response->assertCreated();
        $record = Inquiry::sole();
        $response->assertExactJson(['reference' => $record->reference]);
        $this->assertDatabaseCount('users', 0);
        $this->assertSame('planner_access', $record->kind);
        $this->assertEquals(array_replace($fields, ['nip' => '1234563218']), $record->payload);
        $this->assertStringNotContainsString('1234563218', DB::table('inquiries')->value('payload'));

        $url = route('inquiries.show', $record);
        $this->getJson($url)->assertUnauthorized();
        $this->confirmBackoffice(User::factory()->withPlannerTerms()->create(['active' => true, 'role' => 'member']))->get($url)->assertForbidden();
        $this->confirmBackoffice(User::factory()->create(['active' => true, 'role' => 'admin']))
            ->get('/admin/inquiries')->assertOk()->assertSee('Wniosek o dostęp do Pracowni KNX')->assertSee('Studio Próbne');
        $this->get($url)->assertOk()->assertSee('Nazwa pracowni')->assertSee('Opis pracowni')->assertSee('Wnętrza <biur>')
            ->assertSee('NIP')->assertSee('1234563218')->assertSee('+48 500 000 000')->assertSee('studio@example.test');
    }

    public function test_access_request_returns_422_for_missing_fields_bad_nip_or_invalid_contact_details(): void
    {
        $application = ['kind' => 'planner_access'];
        $this->submit($application + ['description' => '  ', 'name' => ' ', 'phone' => '', 'email' => '', 'consentDataProcessing' => false])
            ->assertUnprocessable()->assertJsonValidationErrors(['name', 'description', 'nip', 'phone', 'email', 'consent']);
        $this->submit($application + ['nip' => '1234563219', 'phone' => 'abc123456789', 'email' => 'studio', 'description' => str_repeat('a', 2001)])
            ->assertUnprocessable()->assertJsonValidationErrors(['nip', 'phone', 'email', 'description']);
        foreach (['0000000000', '123456321', '123456321X'] as $nip) {
            $this->submit($application + ['nip' => $nip])->assertUnprocessable()->assertJsonValidationErrors('nip');
        }
        $this->assertDatabaseCount('inquiries', 0);
    }

    public function test_cors_is_limited_to_public_forms_and_does_not_open_project_api(): void
    {
        $headers = ['Origin' => 'https://intelispaces.pl', 'Access-Control-Request-Method' => 'POST', 'Access-Control-Request-Headers' => 'content-type'];
        $this->options('/api/inquiries', [], $headers)->assertNoContent()->assertHeader('Access-Control-Allow-Origin', 'https://intelispaces.pl')->assertHeaderMissing('Access-Control-Allow-Credentials');
        $this->options('/api/inquiries', [], array_merge($headers, ['Origin' => 'https://evil.example']))->assertHeaderMissing('Access-Control-Allow-Origin');
        $this->getJson('/api?api=projects', ['Origin' => 'https://intelispaces.pl'])->assertUnauthorized()->assertHeaderMissing('Access-Control-Allow-Origin');
    }
}
