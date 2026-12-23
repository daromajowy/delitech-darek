<?php

namespace Tests\Feature;

use App\Filament\Auth\PlannerLogin;
use App\Filament\Auth\PlannerRequestPasswordReset;
use App\Filament\Auth\PlannerResetPassword;
use App\Filament\Resources\AdministratorResource\Pages\CreateAdministrator;
use App\Filament\Resources\AdministratorResource\Pages\ListAdministrators;
use App\Filament\Resources\Inquiries\Pages\ListInquiries;
use App\Filament\Resources\UserResource\Pages\CreateUser;
use App\Filament\Resources\UserResource\Pages\EditUser;
use App\Filament\Resources\UserResource\Pages\ListUsers;
use App\Mail\PlannerPasswordLink;
use App\Models\Inquiry;
use App\Models\User;
use App\Support\PlannerInvitations;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Livewire\Livewire;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\TestCase;

class PlannerInvitationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Filament::setCurrentPanel(Filament::getPanel('admin'));
    }

    private function application(string $email = 'Projektant@example.test'): Inquiry
    {
        return Inquiry::factory()->create([
            'kind' => 'planner_access',
            'payload' => ['kind' => 'planner_access', 'name' => 'Studio Testowe', 'email' => $email],
        ]);
    }

    public function test_approval_sends_one_link_to_the_applicant_who_can_set_a_password_and_log_in(): void
    {
        Mail::fake();
        $request = $this->application();
        $admin = User::factory()->create(['role' => 'admin', 'active' => true]);
        $this->confirmBackoffice($admin);
        $url = route('inquiries.show', $request);
        $this->get($url)->assertOk()->assertSee('Akceptuj i wyślij link');

        $this->from($url)->post(route('inquiries.approve', $request), ['email' => 'other@example.test', 'role' => 'admin'])
            ->assertRedirect($url)->assertSessionHasNoErrors();

        $user = User::where('email', 'projektant@example.test')->sole();
        $this->assertSame('member', $user->role);
        $this->assertSame('Studio Testowe', $user->name);
        $this->assertNotNull($user->planner_invited_at);
        $this->assertSame($admin->id, $request->refresh()->planner_approved_by);
        $this->assertNotNull($request->planner_approved_at);
        $this->get($url)->assertOk()->assertSee('Wniosek zaakceptowany')->assertDontSee('Akceptuj i wyślij link');
        $this->from($url)->post(route('inquiries.approve', $request))->assertSessionHasErrors('email');
        Mail::assertSentOnce(PlannerPasswordLink::class);
        $mail = Mail::sent(PlannerPasswordLink::class)->sole();
        $this->assertTrue($mail->hasTo($user->email));
        $mail->assertHasSubject('Dostęp do Pracowni KNX – ustaw hasło');
        $mail->assertSeeInText('Link jest jednorazowy i ważny przez 24 godziny.');
        $mail->assertSeeInText(route('filament.admin.auth.login'));

        Auth::logout();
        $this->flushSession();
        [$link, $fragment] = explode('#', $mail->url, 2);
        $this->travel(1439)->minutes();
        $this->get($link)->assertOk()->assertSee('Ustaw hasło do Pracowni KNX');
        $password = Str::random(24).'a7';
        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)
            ->assertSet('email', $user->email)
            ->fillForm(['password' => $password, 'passwordConfirmation' => $password])
            ->call('resetPassword')->assertHasNoFormErrors()->assertRedirect('/admin/login');
        $this->assertGuest();
        $this->assertNull($user->refresh()->planner_invited_at);
        $this->assertNotNull($user->email_verified_at);
        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)->assertSet('token', null);
        Livewire::test(PlannerLogin::class)->fillForm(['email' => $user->email, 'password' => $password])
            ->call('authenticate')->assertHasNoFormErrors();
        $this->assertAuthenticatedAs($user);
        $this->get('/editor')->assertRedirect('/pierwsze-logowanie');
        $this->post('/pierwsze-logowanie', ['accepted' => '1', 'version' => '1.0', 'privacy_version' => '1.0'])->assertRedirect('/editor');
        $this->get('/editor')->assertOk();
    }

    public function test_table_approval_works_for_old_requests_and_keeps_existing_designer_details(): void
    {
        Mail::fake();
        $designer = User::factory()->create(['role' => 'member', 'active' => true]);
        $request = $this->application(strtoupper($designer->email));
        $other = Inquiry::factory()->create(['kind' => 'consultation']);
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));
        $original = $designer->only(['name', 'email', 'password', 'role']);

        Livewire::test(ListInquiries::class)->assertTableActionHidden('approveAccess', $other)
            ->callTableAction('approveAccess', $request)
            ->assertTableActionHidden('approveAccess', $request->fresh());

        $this->assertNotNull($request->refresh()->planner_approved_at);
        $this->assertTrue($original === $designer->refresh()->only(['name', 'email', 'password', 'role']));
        $this->assertDatabaseCount('users', 2);
        Mail::assertSent(PlannerPasswordLink::class, fn (PlannerPasswordLink $message): bool => $message->hasTo($designer->email));
    }

    public function test_manual_invitation_only_needs_an_email_and_cannot_create_an_administrator(): void
    {
        Mail::fake();
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));
        $this->get('/admin/users/create')->assertOk()->assertSee('Wyślij zaproszenie');

        Livewire::test(CreateUser::class)->assertFormFieldDoesNotExist('password')->assertFormFieldDoesNotExist('role')
            ->fillForm(['email' => 'STUDIO@example.test'])->set('data.role', 'admin')->set('data.active', false)
            ->call('create')->assertHasNoFormErrors()->assertRedirect('/admin/users');

        $designer = User::where('email', 'studio@example.test')->sole();
        $this->assertSame('member', $designer->role);
        $this->assertTrue($designer->active);
        $this->assertNotNull($designer->planner_invited_at);
        Livewire::test(ListUsers::class)->assertSee('Czeka na hasło')->assertTableActionVisible('resendInvitation', $designer);
        Livewire::test(CreateUser::class)->fillForm(['email' => 'studio@EXAMPLE.test'])->call('create')->assertHasFormErrors(['email']);
        Livewire::test(CreateUser::class)->fillForm(['email' => 'bad-address'])->call('create')->assertHasFormErrors(['email' => 'email']);
        $this->assertDatabaseCount('users', 2);
        Mail::assertSentOnce(PlannerPasswordLink::class);
        Mail::assertSent(PlannerPasswordLink::class, fn (PlannerPasswordLink $message): bool => $message->hasTo('studio@example.test') && $message->invitation);
    }

    public function test_resend_is_throttled_and_replaces_the_old_link_and_blocking_revokes_it(): void
    {
        Mail::fake();
        $admin = User::factory()->create(['role' => 'admin', 'active' => true]);
        $this->confirmBackoffice($admin);
        Livewire::test(CreateUser::class)->fillForm(['email' => 'resend@example.test'])->call('create');
        $user = User::where('email', 'resend@example.test')->sole();

        Livewire::test(ListUsers::class)->callTableAction('resendInvitation', $user);
        Mail::assertSentOnce(PlannerPasswordLink::class);
        $this->travel(61)->seconds();
        Livewire::test(ListUsers::class)->callTableAction('resendInvitation', $user);
        Mail::assertSent(PlannerPasswordLink::class, 2);
        [$old, $new] = Mail::sent(PlannerPasswordLink::class)->map(fn (PlannerPasswordLink $mail): string => parse_url($mail->url, PHP_URL_FRAGMENT))->values()->all();

        Auth::logout();
        Livewire::test(PlannerResetPassword::class)->call('openLink', $old)->assertSet('token', null);
        $this->travel(86355)->seconds();
        Livewire::test(PlannerResetPassword::class)->call('openLink', $new)->assertSet('email', $user->email);
        $user->setPlannerAccess($admin, false);
        $user->setPlannerAccess($admin, true);
        Livewire::test(PlannerResetPassword::class)->call('openLink', $new)->assertSet('token', null);
    }

    public function test_manual_invitation_expires_after_one_day_even_if_the_form_is_already_open(): void
    {
        Mail::fake();
        $this->actingAs(User::factory()->create(['role' => 'admin', 'active' => true]));
        $user = app(PlannerInvitations::class)->invite('expiry@example.test');
        $fragment = parse_url(Mail::sent(PlannerPasswordLink::class)->sole()->url, PHP_URL_FRAGMENT);
        Auth::logout();
        $this->travel(1439)->minutes();
        $page = Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)
            ->assertSet('email', $user->email);
        $broker = Filament::getAuthPasswordBroker();

        $this->travel(61)->seconds();
        $password = Str::random(24).'a7';
        $page->fillForm(['password' => $password, 'passwordConfirmation' => $password])
            ->call('resetPassword')->assertNotified('Link jest nieważny lub wygasł. Poproś o nowy.');
        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)->assertSet('token', null);

        $this->assertSame($broker, Filament::getAuthPasswordBroker());
        $this->assertNotNull($user->refresh()->planner_invited_at);
        $this->assertNull($user->email_verified_at);
    }

    public function test_requesting_recovery_replaces_the_invitation_and_expires_after_one_hour(): void
    {
        Mail::fake();
        $this->withoutDefer();
        $this->actingAs(User::factory()->create(['role' => 'admin', 'active' => true]));
        $user = app(PlannerInvitations::class)->invite('replace@example.test');
        Auth::logout();
        $this->travel(61)->seconds();

        Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email])->call('request');
        Mail::assertSent(PlannerPasswordLink::class, 2);
        [$invite, $reset] = Mail::sent(PlannerPasswordLink::class)->map(fn (PlannerPasswordLink $mail): string => parse_url($mail->url, PHP_URL_FRAGMENT))->values()->all();
        Livewire::test(PlannerResetPassword::class)->call('openLink', $invite)->assertSet('token', null);
        Livewire::test(PlannerResetPassword::class)->call('openLink', $reset)->assertSet('email', $user->email);

        $this->travel(61)->minutes();
        Livewire::test(PlannerResetPassword::class)->call('openLink', $reset)->assertSet('token', null);
    }

    public function test_administrators_and_designers_have_separate_tables_and_edit_pages(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'active' => true]);
        $designer = User::factory()->create(['role' => 'member', 'active' => true]);
        $this->confirmBackoffice($admin);

        Livewire::test(ListUsers::class)->assertCanSeeTableRecords([$designer])->assertCanNotSeeTableRecords([$admin]);
        Livewire::test(ListAdministrators::class)->assertCanSeeTableRecords([$admin])->assertCanNotSeeTableRecords([$designer]);
        $this->get('/admin/users/'.$admin->id.'/edit')->assertNotFound();
        $this->get('/admin/administrators/'.$designer->id.'/edit')->assertNotFound();
        $this->get('/admin/administrators/'.$admin->id.'/edit')->assertOk();
        Livewire::test(EditUser::class, ['record' => $designer->id])->set('data.role', 'admin')->call('save')->assertHasNoFormErrors();
        $this->assertSame('member', $designer->refresh()->role);
    }

    public function test_internal_admin_creation_is_separate_from_client_invitations(): void
    {
        Mail::fake();
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));

        Livewire::test(CreateAdministrator::class)->fillForm([
            'email' => 'team@example.test', 'name' => 'Team', 'password' => Str::random(24).'a7', 'active' => true,
        ])->call('create')->assertHasNoFormErrors();

        $this->assertDatabaseHas('users', ['email' => 'team@example.test', 'role' => 'admin', 'planner_invited_at' => null]);
        Mail::assertNothingSent();
    }

    #[TestWith(['admin', true])]
    #[TestWith(['member', false])]
    public function test_cannot_invite_an_administrator_or_a_blocked_user(string $role, bool $active): void
    {
        Mail::fake();
        $user = User::factory()->create(['role' => $role, 'active' => $active]);
        $request = $this->application($user->email);
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));

        $this->from(route('inquiries.show', $request))->post(route('inquiries.approve', $request))->assertSessionHasErrors('email');
        Livewire::test(CreateUser::class)->fillForm(['email' => $user->email])->call('create')->assertHasFormErrors(['email']);

        $this->assertNull($request->refresh()->planner_approved_at);
        $this->assertDatabaseHas('users', ['id' => $user->id, 'role' => $role, 'active' => $active]);
        $this->assertDatabaseCount('users', 2);
        Mail::assertNothingSent();
    }

    public function test_approval_is_restricted_to_confirmed_administrators_and_access_requests(): void
    {
        Mail::fake();
        $request = $this->application();
        $url = route('inquiries.approve', $request);
        $member = User::factory()->withPlannerTerms()->create(['role' => 'member', 'active' => true]);
        $admin = User::factory()->create(['role' => 'admin', 'active' => true]);

        $this->post($url)->assertRedirect('/admin/login');
        $this->actingAs($admin)->post($url)->assertRedirect(route('backoffice.password'));
        $this->confirmBackoffice($member)->post($url)->assertForbidden();
        $this->get('/admin/administrators')->assertForbidden();
        $this->get('/admin/users/create')->assertForbidden();
        $this->confirmBackoffice($admin)->post(route('inquiries.approve', Inquiry::factory()->create()))->assertForbidden();

        $this->assertDatabaseCount('users', 2);
        $this->assertNull($request->refresh()->planner_approved_at);
        Mail::assertNothingSent();
    }

    public function test_a_delivery_error_rolls_back_the_invitation_token_and_the_approval(): void
    {
        $request = $this->application();
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));
        Mail::shouldReceive('mailer')->once()->andThrow(new RuntimeException('delivery unavailable'));

        $this->from(route('inquiries.show', $request))->post(route('inquiries.approve', $request))->assertSessionHasErrors('email');

        $this->assertNull($request->refresh()->planner_approved_at);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('password_reset_tokens', 0);
    }

    public function test_production_uses_the_planner_domain_and_sends_a_rendered_invitation_to_the_designer(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin', 'active' => true]));
        $this->app->instance('env', 'production');
        URL::useOrigin('https://knx.delitech.pl');
        URL::forceScheme('https');
        config(['mail.mailers.sendmail' => ['transport' => 'array']]);
        $transport = Mail::mailer('sendmail')->getSymfonyTransport();
        $this->assertInstanceOf(ArrayTransport::class, $transport);

        app(PlannerInvitations::class)->invite('test@example.test');

        $message = $transport->messages()->sole()->getOriginalMessage();
        $this->assertSame('test@example.test', $message->getTo()[0]->getAddress());
        $this->assertTrue(str_contains($message->getTextBody(), 'https://knx.delitech.pl/admin/password-reset/reset?signature='));
        $this->assertTrue(str_contains($message->getTextBody(), 'https://knx.delitech.pl/admin/login'));
    }

    public function test_staging_never_delivers_invitations_or_marks_an_application_as_approved(): void
    {
        Mail::fake();
        $request = $this->application();
        $this->confirmBackoffice(User::factory()->create(['role' => 'admin', 'active' => true]));
        $this->app->instance('env', 'staging');
        $csrf = Str::random(40);

        $this->withSession(['_token' => $csrf])->from(route('inquiries.show', $request))
            ->post(route('inquiries.approve', $request), ['_token' => $csrf])
            ->assertRedirect(route('inquiries.show', $request))
            ->assertSessionHasErrors(['email' => 'Na stronie testowej wysyłka zaproszeń jest wyłączona.']);

        $this->assertNull($request->refresh()->planner_approved_at);
        $this->assertDatabaseCount('users', 1);
        Mail::assertNothingSent();
    }
}
