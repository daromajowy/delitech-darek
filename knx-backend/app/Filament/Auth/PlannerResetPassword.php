<?php

namespace App\Filament\Auth;

use App\Mail\PlannerPasswordLink;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Auth\Http\Responses\Contracts\PasswordResetResponse;
use Filament\Auth\Pages\PasswordReset\ResetPassword;
use Filament\Facades\Filament;
use Filament\Schemas\Components\Component;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Contracts\Support\Htmlable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Lang;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\HtmlString;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Livewire\Attributes\Locked;
use SensitiveParameter;

class PlannerResetPassword extends ResetPassword
{
    #[Locked]
    public bool $invitation = false;

    public function mount(?string $email = null, #[SensitiveParameter] ?string $token = null): void
    {
        if (Filament::auth()->check()) {
            redirect()->intended(Filament::getUrl());
        }

        $this->form->fill();
    }

    public function openLink(#[SensitiveParameter] string $fragment): void
    {
        if (blank($fragment) || strlen($fragment) > 2048 || filled($this->token)) {
            return;
        }

        try {
            $payload = Crypt::decryptString($fragment);
        } catch (DecryptException) {
            return;
        }

        $invitation = str_starts_with($payload, PlannerPasswordLink::INVITATION_PREFIX);
        if ($invitation) {
            $payload = substr($payload, strlen(PlannerPasswordLink::INVITATION_PREFIX));
        }
        if (! str_contains($payload, '|')) {
            return;
        }

        [$token, $email] = explode('|', $payload, 2);
        $user = User::where('email', $email)->where('active', true)->first();
        $broker = $invitation ? PlannerPasswordLink::INVITATION_BROKER : 'users';
        if ($user && (! $invitation || $user->role === 'member') && Password::broker($broker)->tokenExists($user, $token)) {
            $this->invitation = $invitation;
            $this->token = $token;
            $this->form->fill(['email' => $email]);
        }
    }

    public function getHeading(): string|Htmlable|null
    {
        return 'Ustaw hasło do Pracowni KNX';
    }

    public function getResetPasswordFormAction(): Action
    {
        return parent::getResetPasswordFormAction()->label('Zapisz hasło');
    }

    public function getSubheading(): string|Htmlable|null
    {
        return filled($this->token)
            ? 'Użyj co najmniej 12 znaków, w tym liter i cyfr.'
            : new HtmlString(view('password-open-link')->render());
    }

    public function getFormContentComponent(): Component
    {
        return parent::getFormContentComponent()->visible(fn (): bool => filled($this->token));
    }

    protected function getPasswordFormComponent(): Component
    {
        return parent::getPasswordFormComponent()
            ->rule(PasswordRule::min(12)->letters()->numbers())
            ->validationMessages([
                'min' => 'Hasło musi mieć co najmniej 12 znaków.',
                'same' => 'Hasła muszą być identyczne.',
            ]);
    }

    public function resetPassword(): ?PasswordResetResponse
    {
        if (blank($this->token) || blank($this->email)) {
            return null;
        }

        Lang::addLines([
            'passwords.reset' => 'Hasło zostało zapisane. Zaloguj się nowym hasłem.',
            'passwords.token' => 'Link jest nieważny lub wygasł. Poproś o nowy.',
            'passwords.user' => 'Link jest nieważny lub wygasł. Poproś o nowy.',
        ], app()->getLocale());

        if (! $this->invitation) {
            return parent::resetPassword();
        }

        $panel = Filament::getCurrentOrDefaultPanel();
        $previous = $panel->getAuthPasswordBroker();
        try {
            $panel->authPasswordBroker(PlannerPasswordLink::INVITATION_BROKER);

            return parent::resetPassword();
        } finally {
            $panel->authPasswordBroker($previous);
        }
    }
}
