<?php

namespace Tests\Feature;

use App\Filament\Auth\PlannerRequestPasswordReset;
use App\Filament\Auth\PlannerResetPassword;
use App\Mail\PlannerPasswordLink;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Livewire\Livewire;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class PlannerPasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Filament::setCurrentPanel(Filament::getPanel('admin'));
        $this->withoutDefer();
    }

    public function test_login_links_to_the_public_recovery_form_without_opening_registration(): void
    {
        $this->get('/admin/login')->assertOk()->assertSee('Nie pamiętam hasła')
            ->assertSee('/admin/password-reset/request')->assertSee('knx-login-scene')->assertDontSee('/admin/register')
            ->assertSee('delitech-automatyka-negatyw.svg')->assertDontSee('Projekty KNX');
        $this->get('/admin/password-reset/request')->assertOk()->assertSee('Projektancie KNX')
            ->assertSee('Wyślij link do zmiany hasła')->assertSee('/admin/login')
            ->assertSee('delitech-automatyka-negatyw.svg')->assertDontSee('Projekty KNX');
        $this->get('/admin/password-reset/reset')->assertForbidden();
    }

    public function test_link_is_one_use_and_reset_requires_a_fresh_login(): void
    {
        $user = User::factory()->create(['active' => true]);
        $oldRemember = $user->getRememberToken();
        $url = $this->requestLink($user);
        $fragment = parse_url($url, PHP_URL_FRAGMENT);
        $form = explode('#', $url, 2)[0];
        $this->assertSame(['signature'], array_keys($this->queryParameters($form)));
        $this->get($form)->assertOk()->assertSee('Sprawdzamy link');
        $password = Str::random(20).'a7';

        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)
            ->assertSet('email', $user->email)
            ->fillForm(['password' => $password, 'passwordConfirmation' => $password])
            ->call('resetPassword')->assertHasNoFormErrors()->assertRedirect('/admin/login');

        $this->assertGuest();
        $this->assertTrue(Hash::check($password, $user->refresh()->password));
        $this->assertNotSame($oldRemember, $user->getRememberToken());
        $this->assertDatabaseCount('password_reset_tokens', 0);
        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)->assertSet('token', null);
    }

    public function test_inactive_and_unknown_addresses_get_the_same_confirmation_without_a_message(): void
    {
        Mail::fake();
        $blocked = User::factory()->create(['active' => false]);

        foreach ([$blocked->email, 'unknown@example.invalid'] as $address) {
            Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $address])
                ->call('request')->assertNotified('Sprawdź pocztę')->assertSet('data.email', null);
        }

        Mail::assertNothingSent();
        $this->assertDatabaseCount('password_reset_tokens', 0);
    }

    public function test_staging_never_delivers_or_logs_real_links(): void
    {
        Mail::fake();
        $user = User::factory()->create(['active' => true]);
        $page = Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email]);
        $this->app->instance('env', 'staging');

        $page->instance()->request();

        $page->assertNotified('Wysyłka na stronie testowej jest wyłączona.');

        Mail::assertNothingSent();
        $this->assertDatabaseCount('password_reset_tokens', 0);
    }

    public function test_production_uses_sendmail_only_for_recovery_and_only_on_the_planner_domain(): void
    {
        Mail::fake();
        $user = User::factory()->create(['active' => true]);
        $page = Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email]);
        $this->app->instance('env', 'production');
        config(['mail.default' => 'log']);
        URL::useOrigin('https://knx.delitech.pl');
        URL::forceScheme('https');

        $page->instance()->request();

        Mail::assertSent(PlannerPasswordLink::class, fn (PlannerPasswordLink $mail): bool => $mail->hasTo($user->email)
            && $mail->mailer === 'sendmail'
            && str_starts_with($mail->url, 'https://knx.delitech.pl/admin/password-reset/reset?'));
        $message = Mail::sent(PlannerPasswordLink::class)->first();
        $message->assertFrom('biuro@intelispaces.pl', 'Delitech Automatyka');
        $this->assertTrue($message->hasReplyTo('automatyka@delitech.pl', 'Delitech Automatyka'));
        $this->assertSame('log', config('mail.default'));
    }

    public function test_production_does_not_send_a_link_to_an_untrusted_host(): void
    {
        Mail::fake();
        $user = User::factory()->create(['active' => true]);
        $page = Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email]);
        $this->app->instance('env', 'production');
        URL::useOrigin('https://other.example.invalid');
        URL::forceScheme('https');

        $page->instance()->request();

        Mail::assertNothingSent();
        $page->assertNotified('Sprawdź pocztę');
    }

    public function test_repeated_requests_do_not_send_a_second_link_within_a_minute(): void
    {
        $user = User::factory()->create(['active' => true]);
        $this->requestLink($user);

        Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email])
            ->call('request')->assertNotified('Sprawdź pocztę');

        Mail::assertSentOnce(PlannerPasswordLink::class);
    }

    public function test_expired_or_corrupt_links_do_not_open_the_form(): void
    {
        $user = User::factory()->create(['active' => true]);
        $fragment = parse_url($this->requestLink($user), PHP_URL_FRAGMENT);
        $this->travel(61)->minutes();

        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)->assertSet('token', null)
            ->call('openLink', 'invalid')->assertSet('token', null)->assertSet('email', null);
        $this->assertGuest();
    }

    public function test_blocking_a_user_after_the_link_is_opened_prevents_the_change(): void
    {
        $user = User::factory()->create(['active' => true]);
        $fragment = parse_url($this->requestLink($user), PHP_URL_FRAGMENT);
        $page = Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment);
        $user->update(['active' => false]);
        $password = Str::random(20).'a7';

        $page->fillForm(['password' => $password, 'passwordConfirmation' => $password])
            ->call('resetPassword')->assertNoRedirect();

        $this->assertFalse(Hash::check($password, $user->refresh()->password));
        $this->assertFalse($user->active);
        $this->assertGuest();
    }

    #[TestWith([9, 'a7'])]
    #[TestWith([14, 'a'])]
    #[TestWith([14, '7'])]
    public function test_reset_enforces_the_planner_password_policy(int $length, string $alphabet): void
    {
        $user = User::factory()->create(['active' => true]);
        $fragment = parse_url($this->requestLink($user), PHP_URL_FRAGMENT);
        $weak = substr(str_repeat($alphabet, $length), 0, $length);

        Livewire::test(PlannerResetPassword::class)->call('openLink', $fragment)
            ->fillForm(['password' => $weak, 'passwordConfirmation' => $weak])
            ->call('resetPassword')->assertHasFormErrors(['password']);

        $this->assertFalse(Hash::check($weak, $user->refresh()->password));
    }

    private function requestLink(User $user): string
    {
        Mail::fake();

        Livewire::test(PlannerRequestPasswordReset::class)->fillForm(['email' => $user->email])
            ->call('request')->assertNotified('Sprawdź pocztę');

        Mail::assertSent(PlannerPasswordLink::class, fn (PlannerPasswordLink $mail): bool => $mail->hasTo($user->email)
            && $mail->mailer === 'array');
        $message = Mail::sent(PlannerPasswordLink::class)->first();
        $message->assertSeeInText('60 minut');
        $message->assertSeeInText($message->url, false);

        return $message->url;
    }

    /** @return array<string, string> */
    private function queryParameters(string $url): array
    {
        parse_str(parse_url($url, PHP_URL_QUERY), $query);

        return $query;
    }
}
