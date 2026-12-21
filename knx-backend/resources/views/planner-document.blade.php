@php
    $title = $document === 'regulamin' ? 'Regulamin Pracowni KNX' : 'Polityka prywatności Pracowni KNX';
@endphp
<!doctype html>
<html lang="pl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $title }} | Delitech Automatyka</title>
    <link rel="icon" href="{{ asset('planner/brand/favicon.svg') }}">
    <style>
        *{box-sizing:border-box}body{margin:0;color:#212621;background:#f3f5f0;font:1rem/1.62 "Segoe UI",Arial,sans-serif}
        header{background:#292c2d;color:white}header div,main{width:min(100%,850px);padding:22px clamp(19px,5vw,52px);margin:auto}
        header div{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap}
        header a{color:#c9e977}img{display:block;width:min(178px,65vw);height:auto}
        main{background:white;padding-block:clamp(24px,5vw,50px)}
        h1,h2{line-height:1.25;text-wrap:balance}h1{font-size:clamp(1.7rem,4vw,2.25rem);margin:0 0 12px}
        h2{margin:1.6em 0 .4em;font-size:1.25rem}p{margin:.75rem 0}
        a{color:#365916;text-underline-offset:3px;overflow-wrap:anywhere}
        a:focus-visible{outline:3px solid currentColor;outline-offset:4px}
        .meta{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;color:#464e47;font-size:.94rem}
        .download{padding:.68rem 1rem;color:#1b240a;font-weight:600;background:#b6d75a;border-radius:7px;text-decoration:none}
        footer{border-top:1px solid #ccd3cc;margin-top:2rem}
        @media print{body{background:white;font:11pt/1.36 Georgia,serif}header,footer,.download{display:none}main{padding:0}h2{break-after:avoid}}
    </style>
</head>
<body>
<header><div>
    <img src="{{ asset('planner/brand/delitech-automatyka-negatyw.svg') }}" alt="Delitech Automatyka" width="178" height="39">
    <a href="{{ route('planner') }}">Przejdź do Pracowni KNX</a>
</div></header>
<main>
    <h1>{{ $title }}</h1>
    <div class="meta">Wersja {{ $version }} od 21 grudnia 2026 r.
        <a class="download" href="{{ asset('dokumenty/'.$document.'-'.$version.'.pdf') }}" download>Pobierz PDF</a>
    </div>
    @include('legal.'.$document.'-'.str_replace('.', '-', $version))
    <footer>@include('planner-links')</footer>
</main>
@include('staging-banner')
</body>
</html>
