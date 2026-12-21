<?php

namespace App\Providers\Filament;

use App\Filament\Auth\PlannerLogin;
use App\Filament\Auth\PlannerRequestPasswordReset;
use App\Filament\Auth\PlannerResetPassword;
use App\Http\Middleware\RequireBackofficePassword;
use App\Http\Middleware\WorkspaceAccess;
use Filament\Auth\MultiFactor\App\AppAuthentication;
use Filament\Auth\Pages\EditProfile;
use Filament\Http\Middleware\Authenticate;
use Filament\Http\Middleware\AuthenticateSession;
use Filament\Http\Middleware\DisableBladeIconComponents;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Navigation\NavigationItem;
use Filament\Pages\Dashboard;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use Filament\View\PanelsRenderHook;
use Filament\Widgets\AccountWidget;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\View\Middleware\ShareErrorsFromSession;

class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->default()
            ->id('admin')
            ->path('admin')
            ->login(PlannerLogin::class)
            ->passwordReset(PlannerRequestPasswordReset::class, PlannerResetPassword::class)
            ->renderHook(PanelsRenderHook::SIMPLE_LAYOUT_START, fn () => view('auth-background'), [
                PlannerLogin::class, PlannerRequestPasswordReset::class, PlannerResetPassword::class,
            ])
            ->brandName(fn () => (app()->environment('staging') ? 'InteliSpaces Staging' : 'Delitech Automatyka')
                .(auth()->guest() ? '' : ' · Pracownia KNX'))
            ->brandLogo(fn () => view('brand'))
            ->brandLogoHeight('3rem')
            ->favicon(asset('planner/brand/favicon.svg'))
            ->renderHook('panels::body.end', fn () => view('staging-banner'))
            ->profile()
            ->renderHook(PanelsRenderHook::SIMPLE_PAGE_END, fn () => view('planner-links'), [
                PlannerLogin::class, PlannerRequestPasswordReset::class, PlannerResetPassword::class, EditProfile::class,
            ])
            ->renderHook(PanelsRenderHook::SIMPLE_PAGE_START, fn () => view('planner-account-logo', [
                'logo' => auth()->user()->planner_studio_logo,
                'studio' => auth()->user()->planner_studio ?? [],
            ]), [EditProfile::class])
            ->multiFactorAuthentication([AppAuthentication::make()->recoverable()])
            ->navigationItems([
                NavigationItem::make('Otwórz Pracownię KNX')->url(fn () => route('planner'))->icon('heroicon-o-squares-2x2')->sort(-10),
                NavigationItem::make('Regulamin Pracowni KNX')->url(fn () => route('planner.regulamin'), shouldOpenInNewTab: true)->icon('heroicon-o-document-text')->sort(97),
                NavigationItem::make('Polityka prywatności')->url(fn () => route('planner.polityka-prywatnosci'), shouldOpenInNewTab: true)->icon('heroicon-o-shield-check')->sort(98),
                NavigationItem::make('Strona Delitech Automatyka')->url(fn () => config('app.website_url'))->icon('heroicon-o-home')->sort(100),
            ])
            ->colors([
                'primary' => Color::Teal,
            ])
            ->discoverResources(in: app_path('Filament/Resources'), for: 'App\Filament\Resources')
            ->discoverPages(in: app_path('Filament/Pages'), for: 'App\Filament\Pages')
            ->pages([
                Dashboard::class,
            ])
            ->discoverWidgets(in: app_path('Filament/Widgets'), for: 'App\Filament\Widgets')
            ->widgets([
                AccountWidget::class,
            ])
            ->middleware([
                EncryptCookies::class,
                AddQueuedCookiesToResponse::class,
                StartSession::class,
                AuthenticateSession::class,
                ShareErrorsFromSession::class,
                PreventRequestForgery::class,
                SubstituteBindings::class,
                DisableBladeIconComponents::class,
                DispatchServingFilamentEvent::class,
            ])
            ->authMiddleware([
                Authenticate::class,
                WorkspaceAccess::class,
                RequireBackofficePassword::class,
            ], isPersistent: true);
    }
}
