@php
    $manifestPath = public_path('planner/.vite/manifest.json');
    $entry = is_file($manifestPath) ? (json_decode(file_get_contents($manifestPath), true)['src/account-logo.ts'] ?? null) : null;
@endphp
<section id="logo-pracowni" wire:ignore aria-labelledby="logo-title">
    <h2 id="logo-title">Logo pracowni</h2>
    <p>Dodamy je do każdego nowego projektu KNX. Dotychczasowe projekty i przekazane briefy pozostaną bez zmian.</p>
    <div class="logo-actions">
        <img @if ($logo) src="{{ $logo }}" @else hidden @endif alt="Domyślne logo pracowni">
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="Plik logo pracowni">
        <button type="button" data-pick disabled>{{ $logo ? 'Zmień logo' : 'Dodaj logo' }}</button>
        <button type="button" data-remove @if (! $logo) hidden @endif disabled>Usuń logo</button>
    </div>
    <small>PNG, JPG lub WebP do 5 MB · Logo zapisuje się od razu.</small>
    <div role="status" aria-live="polite">{{ $entry ? '' : 'Edycja logo jest chwilowo niedostępna.' }}</div>
</section>
<form id="dane-pracowni" wire:ignore aria-labelledby="studio-heading">
    <h2 id="studio-heading">Dane pracowni</h2>
    <p>Zaznacz dane, które mamy wpisywać do nowych projektów. Możesz je zmienić w każdej inwestycji.</p>
    @foreach (['studio'=>'Pracownia', 'contact'=>'Osoba kontaktowa', 'email'=>'E-mail do kontaktu'] as $field => $label)
        <div>
            <label for="studio-{{ $field }}">{{ $label }}</label>
            <label><input type="checkbox" name="copy" value="{{ $field }}" @checked(in_array($field, $studio['copy'] ?? [], true))> Kopiuj</label>
        </div>
        <input id="studio-{{ $field }}" name="{{ $field }}" maxlength="180" type="{{ $field === 'email' ? 'email' : 'text' }}" value="{{ $studio[$field] ?? '' }}">
    @endforeach
    <button disabled type="submit">Zapisz dane pracowni</button>
    <div role="status" aria-live="polite"></div>
</form>
<style>
    #dane-pracowni { margin-bottom:1.5rem; border:1px solid #87919655; border-radius:14px; padding:1.1rem; text-align:left; font-size:.875rem; line-height:1.5 }
    #dane-pracowni h2 { font-size:1.05rem; font-weight:600 }
    #dane-pracowni > div { display:flex; flex-wrap:wrap; justify-content:space-between; margin-top:.75rem; gap:.3rem }
    #dane-pracowni input[type=checkbox] { accent-color:#87a824 }
    #dane-pracowni > input { margin-top:.3rem; padding:.55rem; background:transparent; color:inherit; border:1px solid #87919688; border-radius:8px; width:100% }
    #dane-pracowni button { margin-top:1rem; min-height:42px; padding:.45rem .85rem; border-radius:8px; background:#badb41; color:#1e280c; font-weight:500; cursor:pointer }
    #dane-pracowni button:disabled { opacity:.65; cursor:wait }
    #logo-pracowni { margin-bottom:1.5rem; border:1px solid #87919655; border-radius:14px; padding:1.1rem; text-align:left; font-size:.875rem; line-height:1.5 }
    #logo-pracowni h2 { font-size:1.05rem; font-weight:600; margin-bottom:.3rem }
    #logo-pracowni .logo-actions { display:flex; flex-wrap:wrap; gap:.6rem; align-items:center; margin:.9rem 0 .45rem }
    #logo-pracowni img { width:128px; height:56px; padding:6px; background:white; border:1px solid #87919655; border-radius:8px; object-fit:contain }
    #logo-pracowni button { min-height:42px; padding:.45rem .85rem; border-radius:8px; border:1px solid #87919688; font-weight:500; cursor:pointer }
    #logo-pracowni [data-pick] { background:#badb41; color:#1e280c; border-color:transparent }
    #logo-pracowni button:focus-visible { outline:2px solid currentColor; outline-offset:3px }
    #logo-pracowni button:disabled { opacity:.65; cursor:wait }
    #logo-pracowni small { font-size:.78rem; opacity:.85 }
    #logo-pracowni [role=status]:not(:empty) { margin-top:.5rem; font-weight:500 }
</style>
@if ($entry)
    <script type="module" src="{{ asset('planner/'.$entry['file']) }}"></script>
@endif
