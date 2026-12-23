<?php

namespace App\Providers;

use App\Models\User;
use App\Support\BackofficeConfirmation;
use Illuminate\Auth\Events\CurrentDeviceLogout;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Event::listen([Logout::class, CurrentDeviceLogout::class], function (Logout|CurrentDeviceLogout $event): void {
            if ($event->guard === 'web') {
                app(BackofficeConfirmation::class)->forget();
            }
        });

        Event::listen(PasswordReset::class, function (PasswordReset $event): void {
            $user = $event->user;
            if ($user instanceof User && $user->planner_invited_at) {
                $user->planner_invited_at = null;
                $user->email_verified_at ??= now();
                $user->save();
            }
        });

        Event::listen(Login::class, function (Login $event): void {
            if ($event->guard === 'web' && $event->user instanceof User) {
                session()->put(User::PLANNER_ACCESS_SESSION, (int) $event->user->planner_access_version);
            }
        });
    }
}
