<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\URL;
use RuntimeException;
use SensitiveParameter;

class PlannerPasswordLink extends Mailable
{
    public readonly string $url;

    public function __construct(User $user, #[SensitiveParameter] string $token)
    {
        $form = URL::signedRoute('filament.admin.auth.password-reset.reset');
        if (app()->isProduction() && ! str_starts_with($form, 'https://knx.delitech.pl/')) {
            throw new RuntimeException('Nieprawidłowa domena Projektanta KNX.');
        }

        // A fragment stays in the browser, outside the web server's access log.
        $this->url = $form.'#'.Crypt::encryptString($token.'|'.$user->getEmailForPasswordReset());
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            from: new Address('biuro@intelispaces.pl', 'Delitech Automatyka'),
            replyTo: [new Address('automatyka@delitech.pl', 'Delitech Automatyka')],
            subject: 'Projektant KNX – ustaw nowe hasło',
        );
    }

    public function content(): Content
    {
        return new Content(
            text: 'password-email',
            with: ['minutes' => config('auth.passwords.users.expire')],
        );
    }
}
