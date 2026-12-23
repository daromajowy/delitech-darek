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
    public const INVITATION_BROKER = 'planner_invitations';

    public const INVITATION_PREFIX = 'invitation|';

    public readonly string $url;

    public function __construct(User $user, #[SensitiveParameter] string $token, public readonly bool $invitation = false)
    {
        $form = URL::signedRoute('filament.admin.auth.password-reset.reset');
        if (app()->isProduction() && ! str_starts_with($form, 'https://knx.delitech.pl/')) {
            throw new RuntimeException('Nieprawidłowa domena Pracowni KNX.');
        }

        // A fragment stays in the browser, outside the web server's access log.
        $purpose = $invitation ? self::INVITATION_PREFIX : '';
        $this->url = $form.'#'.Crypt::encryptString($purpose.$token.'|'.$user->getEmailForPasswordReset());
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            from: new Address('biuro@intelispaces.pl', 'Delitech Automatyka'),
            replyTo: [new Address('automatyka@delitech.pl', 'Delitech Automatyka')],
            subject: $this->invitation ? 'Dostęp do Pracowni KNX – ustaw hasło' : 'Pracownia KNX – ustaw nowe hasło',
        );
    }

    public function content(): Content
    {
        return new Content(
            text: 'password-email',
            with: [
                'minutes' => config('auth.passwords.users.expire'),
                'invitationHours' => intdiv(config('auth.passwords.'.self::INVITATION_BROKER.'.expire'), 60),
            ],
        );
    }
}
