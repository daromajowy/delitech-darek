<?php

namespace App\Filament\Auth;

use App\Mail\PlannerPasswordLink;
use App\Models\User;
use DanHarrin\LivewireRateLimiting\Exceptions\TooManyRequestsException;
use Filament\Actions\Action;
use Filament\Auth\Pages\PasswordReset\RequestPasswordReset;
use Filament\Notifications\Notification;
use Illuminate\Contracts\Support\Htmlable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\HtmlString;
use SensitiveParameter;
use Throwable;

use function Illuminate\Support\defer;

class PlannerRequestPasswordReset extends RequestPasswordReset
{
    public function getSubheading(): string|Htmlable|null
    {
        $description = app()->environment('staging')
            ? 'Na stronie testowej wysyłka jest wyłączona. Hasło do swojego konta zmienisz na knx.delitech.pl.'
            : 'Podaj adres e-mail używany w Projektancie KNX. Wyślemy na niego link do ustawienia nowego hasła.';

        return new HtmlString(e($description).'<br>'.e(parent::getSubheading()));
    }

    protected function getRequestFormAction(): Action
    {
        return parent::getRequestFormAction()->label('Wyślij link do zmiany hasła');
    }

    public function request(): void
    {
        try {
            $this->rateLimit(2);
        } catch (TooManyRequestsException $exception) {
            $this->getRateLimitedNotification($exception)?->send();

            return;
        }

        $email = $this->form->getState()['email'];
        $this->form->fill();

        if (app()->environment('staging')) {
            Notification::make()->title('Wysyłka na stronie testowej jest wyłączona.')->info()->send();

            return;
        }

        // Do the lookup and delivery after the same response for every address.
        defer(static function () use ($email): void {
            try {
                Password::broker('users')->sendResetLink(
                    ['email' => $email, 'active' => true],
                    static function (User $user, #[SensitiveParameter] string $token): void {
                        $message = new PlannerPasswordLink($user, $token);
                        Mail::mailer(app()->isProduction() ? 'sendmail' : 'array')
                            ->to($user->getEmailForPasswordReset())->send($message);
                    },
                );
            } catch (Throwable) {
                Log::error('KNX: nie udało się wysłać wiadomości do zmiany hasła.');
            }
        });

        Notification::make()
            ->title('Sprawdź pocztę')
            ->body('Jeśli adres należy do aktywnego konta, otrzymasz link do zmiany hasła. Sprawdź też folder Spam.')
            ->success()->persistent()->send();
    }
}
