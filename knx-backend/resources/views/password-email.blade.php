Pracownia KNX · Delitech Automatyka

@if ($invitation)
Masz już dostęp do Pracowni KNX. Ustaw hasło, aby rozpocząć pracę.
Link jest jednorazowy i ważny przez {{ $invitationHours }} godziny.
@else
Aby ustawić nowe hasło, otwórz poniższy link. Możesz go użyć raz w ciągu {{ $minutes }} minut.
@endif

{!! $url !!}

@if ($invitation)
Po ustawieniu hasła zaloguj się adresem e-mail, na który przyszło zaproszenie.
{!! route('filament.admin.auth.login') !!}

Jeśli link wygaśnie, wybierz „Nie pamiętam hasła” na stronie logowania.

@endif
Przed pierwszym wejściem zapoznaj się z dokumentami Pracowni KNX.
Regulamin: {!! route('planner.regulamin') !!}
Polityka prywatności: {!! route('planner.polityka-prywatnosci') !!}

@if ($invitation)
Jeśli nie oczekujesz tego zaproszenia, zignoruj wiadomość.
@else
Jeśli to nie Ty prosisz o zmianę, zignoruj wiadomość. Twoje hasło pozostanie bez zmian.
@endif
