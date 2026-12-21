<!doctype html>
<html lang="pl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Zasady korzystania z Pracowni KNX | Delitech Automatyka</title>
    <link rel="icon" href="{{ asset('planner/brand/favicon.svg') }}">
    <style>
        *{box-sizing:border-box}
        body{margin:0;color:#f5f6f4;background:radial-gradient(circle,#ffffff1e .85px,transparent 1.15px) center/22px 22px,#444648;font:16px/1.53 "Segoe UI",Arial,sans-serif}
        main{width:min(100% - 24px,610px);margin:max(16px,5vh) auto;box-shadow:0 25px 58px -22px #1119,inset 0 0 0 1px #ffffff18;background:#2a2c2e;border-radius:20px;padding:clamp(20px,5vw,39px)}
        header{text-align:center}img{width:min(205px,70%);height:auto;margin:0 auto 26px;display:block}
        h1{font-size:clamp(24px,4vw,30px);letter-spacing:-.7px;line-height:1.2;text-wrap:balance;margin:6px 0 12px}
        header p{color:#d4d7da;max-width:48ch;margin:0 auto 21px;text-wrap:pretty}
        header small{font-weight:600;letter-spacing:1.45px;text-transform:uppercase;color:#b6d75a}
        nav{border:1px solid #636769;background:#232527;border-radius:11px;padding:3px 15px}
        nav div{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:8px 0}
        nav div+div{border-top:1px solid #ffffff25}
        a{color:#c6e67a;text-underline-offset:3px}
        nav a{min-height:44px;display:flex;align-items:center;font-size:.9rem}
        nav a:first-child{color:#f5f6f4;font-size:1rem;font-weight:600}
        a:hover,nav a:hover{color:#d7f293}
        p{color:#d4d7da}p.note{font-size:.91rem;margin:18px 0}
        button,input{cursor:pointer;font:inherit}
        button{display:block;width:100%;padding:12px;border:0;border-radius:9px;font-weight:650;background:#b6d75a;color:#202514}
        button:disabled{background:#45494a;color:#d4d7dc;cursor:not-allowed}
        button:hover:enabled{background:#c9e977}
        button.exit{background:none;color:#ebedee;font-weight:400;font-size:.95rem;margin-top:5px}
        button.exit:hover{background:#373a3c}
        label{display:flex;gap:12px;align-items:flex-start;font-weight:600;cursor:pointer;margin:0 0 20px}
        input{accent-color:#b6d75a;color-scheme:dark;margin:2px 0;width:21px;height:21px;flex:none}
        :focus-visible{outline:3px solid #e5fa9e;outline-offset:3px}
        [role=alert]{color:#ffcbba}
        @media(max-width:480px){main{margin:12px auto}nav{padding-inline:11px}nav a:first-child{font-size:.93rem}}
    </style>
</head>
<body>
<main>
    <header>
        <img src="{{ asset('planner/brand/delitech-automatyka-negatyw.svg') }}" alt="Delitech Automatyka" width="205" height="45">
        <small>Zasady korzystania</small>
        <h1>Witaj w Pracowni KNX</h1>
        <p>Pracownia KNX jest bezpłatna dla partnerów Delitech. Przed otwarciem projektów zapoznaj się z zasadami korzystania z konta.</p>
    </header>
    <nav aria-label="Dokumenty Pracowni KNX">
        <div><a href="{{ route('planner.regulamin') }}" target="_blank" rel="noopener">Regulamin Pracowni KNX</a>
            <a href="{{ asset('dokumenty/regulamin-'.$version.'.pdf') }}" download aria-label="Pobierz regulamin w PDF">↓&nbsp;PDF</a></div>
        <div><a href="{{ route('planner.polityka-prywatnosci') }}" target="_blank" rel="noopener">Polityka prywatności</a>
            <a href="{{ asset('dokumenty/polityka-prywatnosci-'.$privacyVersion.'.pdf') }}" download aria-label="Pobierz politykę prywatności w PDF">↓&nbsp;PDF</a></div>
    </nav>
    <p class="note">Delitech Jasek sp.j. przetwarza Twoje dane, aby prowadzić konto, zapewnić bezpieczeństwo i obsługiwać zgłoszenia. O swoich prawach przeczytasz w <a target="_blank" rel="noopener" href="{{ route('planner.polityka-prywatnosci') }}">polityce prywatności</a>.</p>
    @if ($errors->any())
        <p role="alert">{{ $errors->first() }}</p>
    @endif
    <form method="post" action="{{ route('planner.terms.accept') }}">
        @csrf
        <input type="hidden" name="version" value="{{ $version }}">
        <input type="hidden" name="privacy_version" value="{{ $privacyVersion }}">
        <label><input id="accept" type="checkbox" name="accepted" value="1" autocomplete="off" required> Akceptuję Regulamin Pracowni KNX w wersji {{ $version }}.</label>
        <button id="proceed" type="submit">Akceptuję i przechodzę do Pracowni KNX</button>
    </form>
    <form method="post" action="{{ route('planner.terms.decline') }}">
        @csrf
        <button class="exit" type="submit">Nie akceptuję i wylogowuję się</button>
    </form>
</main>
<script>
    const checkbox = document.getElementById('accept');
    const sync = () => { document.getElementById('proceed').disabled = !checkbox.checked; };
    checkbox.addEventListener('change', sync);
    window.addEventListener('pageshow', sync);
    sync();
</script>
@include('staging-banner')
</body>
</html>
