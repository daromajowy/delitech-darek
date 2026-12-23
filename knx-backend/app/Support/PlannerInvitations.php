<?php

namespace App\Support;

use App\Mail\PlannerPasswordLink;
use App\Models\Inquiry;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;
use Throwable;

final class PlannerInvitations
{
    public function approve(Inquiry $inquiry): void
    {
        Gate::authorize('approveAccess', $inquiry);

        DB::transaction(function () use ($inquiry): void {
            $request = Inquiry::query()->lockForUpdate()->findOrFail($inquiry->getKey());
            Gate::authorize('approveAccess', $request);
            if ($request->planner_approved_at) {
                $this->fail('Ten wniosek został już zaakceptowany.');
            }

            $request->planner_approved_at = now();
            $request->planner_approved_by = auth()->id();
            $request->save();
            $this->issue($request->payload['email'] ?? '', $request->payload['name'] ?? '');
        });
    }

    public function invite(string $email): User
    {
        Gate::authorize('create', User::class);

        return DB::transaction(fn (): User => $this->issue($email));
    }

    public function resend(User $record): void
    {
        DB::transaction(function () use ($record): void {
            $user = User::query()->lockForUpdate()->findOrFail($record->getKey());
            Gate::authorize('managePlannerAccess', $user);
            abort_unless($user->role === 'member', 403);
            if (! $user->active || ! $user->planner_invited_at) {
                $this->fail('Zaproszenia można ponawiać tylko dla osób oczekujących na ustawienie hasła.');
            }

            $this->send($user);
        });
    }

    private function issue(string $email, ?string $applicant = null): User
    {
        $email = Str::lower(trim($email));
        validator(['email' => $email], ['email' => ['required', 'email:rfc', 'max:254']])->validate();
        $user = User::query()->whereRaw('LOWER(email) = ?', [$email])->lockForUpdate()->first();

        if ($user) {
            if ($user->role !== 'member') {
                $this->fail('Ten adres jest przypisany do konta administracyjnego. Użyj innego adresu.');
            }
            if (! $user->active) {
                $this->fail('Konto jest zablokowane. Przywróć dostęp na liście projektantów, jeśli chcesz je odblokować.');
            }
            if ($applicant === null) {
                $this->fail($user->planner_invited_at
                    ? 'Zaproszenie już wysłano. Na liście projektantów wybierz „Wyślij ponownie”.'
                    : 'Ten projektant ma już konto. Hasło może zmienić przez „Nie pamiętam hasła”.');
            }
        } else {
            try {
                $user = User::create([
                    'email' => $email,
                    'name' => filled($applicant) ? $applicant : $email,
                    'role' => 'member',
                    'active' => true,
                    'password' => Str::random(64),
                ]);
            } catch (UniqueConstraintViolationException) {
                $this->fail('Konto o tym adresie już istnieje. Odśwież listę projektantów.');
            }
            $user->planner_invited_at = now();
        }

        $this->send($user);

        return $user;
    }

    private function send(User $user): void
    {
        if (app()->environment('staging')) {
            $this->fail('Na stronie testowej wysyłka zaproszeń jest wyłączona.');
        }

        $invitation = $user->planner_invited_at !== null;
        if ($invitation) {
            $user->planner_invited_at = now();
            $user->save();
        }

        try {
            $result = Password::broker('users')->sendResetLink(
                ['email' => $user->email, 'active' => true, 'role' => 'member'],
                static function (User $recipient, #[SensitiveParameter] string $token) use ($invitation): void {
                    $mail = new PlannerPasswordLink($recipient, $token, $invitation);
                    $sent = Mail::mailer(app()->isProduction() ? 'sendmail' : 'array')
                        ->to($recipient->getEmailForPasswordReset())->send($mail);
                    if (app()->isProduction() && ! $sent) {
                        throw new \RuntimeException('Mail delivery cancelled.');
                    }
                },
            );
        } catch (Throwable) {
            $this->fail('Nie udało się potwierdzić wysyłki linku. Sprawdź pocztę przed ponowieniem.');
        }

        if ($result === Password::RESET_THROTTLED) {
            $this->fail('Link wysłano przed chwilą. Odczekaj minutę przed ponowieniem.');
        }
        if ($result !== Password::RESET_LINK_SENT) {
            $this->fail('Nie można wysłać linku dla tego konta.');
        }
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['email' => $message]);
    }
}
