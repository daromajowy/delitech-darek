<?php

namespace App\Filament\Auth;

use Filament\Auth\Pages\Login;
use Filament\Schemas\Components\Component;
use Illuminate\Contracts\Support\Htmlable;

class PlannerLogin extends Login
{
    protected function getPasswordFormComponent(): Component
    {
        return parent::getPasswordFormComponent()->hint(view('password-reset-link'));
    }

    public function getHeading(): string|Htmlable|null
    {
        return filled($this->userUndertakingMultiFactorAuthentication)
            ? parent::getHeading()
            : 'Logowanie do Projektanta KNX';
    }

    public function getSubheading(): string|Htmlable|null
    {
        return filled($this->userUndertakingMultiFactorAuthentication)
            ? parent::getSubheading()
            : 'Wpisz adres e-mail i hasło do swojego konta. Dostęp nadaje administrator Delitech Automatyka.';
    }
}
