<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>{{ $inquiry->reference }} · Delitech Automatyka</title><link rel="icon" type="image/svg+xml" href="{{ asset('planner/brand/favicon.svg') }}">
@include('admin-standalone')</head>
<body class="knx-document"><main><div style="margin-bottom: 16px;">@include('brand')</div><a href="{{ route('filament.admin.resources.inquiries.index') }}">← Wnioski i zapytania</a><h1>{{ $inquiry->reference }}</h1><p>{{ $inquiry->created_at->timezone('Europe/Warsaw')->format('d.m.Y H:i') }}</p><table>
@php($labels = ['kind'=>'Rodzaj','name'=>'Imię i nazwisko / firma','email'=>'E-mail','phone'=>'Telefon','company'=>'Pracownia / firma','investmentType'=>'Inwestycja','location'=>'Lokalizacja','stage'=>'Etap','areaSquareMeters'=>'Powierzchnia','description'=>'Opis','notes'=>'Uwagi','mode'=>'Forma spotkania','preferredTime'=>'Preferowana pora','topic'=>'Temat','sourceContext'=>'Źródło','scopeItems'=>'Zakres','consent'=>'Zgoda na kontakt','consentMarketing'=>'Zgoda marketingowa'])
@if ($inquiry->kind === 'planner_access')
    @php($labels = ['name' => 'Nazwa pracowni', 'description' => 'Opis pracowni', 'nip' => 'NIP'] + $labels)
@endif
@foreach ($inquiry->payload as $field => $value)
@if ($field === 'kind')
    @php($value = \App\Models\Inquiry::WEBSITE_KINDS[$inquiry->kind] ?? $inquiry->kind)
@endif
<tr><th>{{ $labels[$field] ?? $field }}</th><td>{{ is_array($value) ? implode(', ', $value) : (is_bool($value) ? ($value ? 'Tak' : 'Nie') : $value) }}</td></tr>
@endforeach
</table>
@if ($inquiry->kind === 'planner_access')
<section class="access">
    <h2>Dostęp projektanta do Pracowni KNX</h2>
    @if (session('status'))<p role="status">{{ session('status') }}</p>@endif
    @if ($errors->any())<p role="alert">{{ $errors->first() }}</p>@endif
    @if ($inquiry->planner_approved_at)
        <p>Wniosek zaakceptowany {{ $inquiry->planner_approved_at->timezone('Europe/Warsaw')->format('d.m.Y H:i') }}. Link wysłano na adres <strong>{{ $inquiry->payload['email'] }}</strong>.</p>
    @else
        <p>Link do ustawienia hasła otrzyma <strong>{{ $inquiry->payload['email'] }}</strong>. Jeśli projektant ma już konto, zachowa swoje dane.</p>
        <form method="post" action="{{ route('inquiries.approve', $inquiry) }}">
            @csrf
            <button type="submit">Akceptuj i wyślij link</button>
        </form>
    @endif
    <a href="{{ route('filament.admin.resources.users.index') }}">Przejdź do listy projektantów</a>
</section>
@else
<h2>Prywatne załączniki</h2>
@forelse ($inquiry->files as $index => $file)
<p><a href="{{ route('inquiries.download', [$inquiry, $index]) }}">{{ $file['name'] }}</a> · {{ number_format($file['size'] / 1024, 0, ',', ' ') }} KB</p>
@empty<p>Brak załączników.</p>@endforelse
@endif
</main></body></html>
