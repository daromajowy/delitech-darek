<style>
    .fi-simple-layout {
        position: relative;
        isolation: isolate;
        background: #303134;
    }
    .knx-login-scene {
        position: fixed;
        inset: 0;
        z-index: -1;
        width: 100%;
        height: 100%;
        pointer-events: none;
    }
    .fi-simple-layout .fi-simple-main {
        box-shadow: 0 34px 72px -16px rgb(0 0 0 / 48%), 0 8px 18px -5px rgb(0 0 0 / 25%),
                    0 0 0 1px rgb(255 255 255 / 9%);
    }
    .fi-simple-main a:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 4px;
        border-radius: 2px;
    }
    @media (max-width: 34rem) {
        .fi-simple-layout .fi-simple-main-ctn { padding-inline: 1rem; }
        .fi-simple-layout .fi-simple-main { padding: 1.75rem 1.25rem; border-radius: .875rem; }
        .fi-simple-main .fi-simple-header-heading { text-wrap: balance; }
    }
    @media (orientation: portrait) {
        .knx-login-scene { width: 160vh; left: -20vh; }
    }
    @media (forced-colors: active) {
        .knx-login-scene { display: none; }
        .fi-simple-layout .fi-simple-main { outline: 1px solid CanvasText; }
    }
</style>
<svg class="knx-login-scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
        <linearGradient id="sky" x2=".28" y2="1">
            <stop stop-color="#27292c"/><stop offset="1" stop-color="#515357"/>
        </linearGradient>
        <linearGradient id="concrete" x1="0" x2="1" y2=".6">
            <stop stop-color="#545558"/><stop offset="1" stop-color="#393b3e"/>
        </linearGradient>
        <linearGradient id="soffit" x2=".2" y2="1">
            <stop stop-color="#141618"/><stop offset="1" stop-color="#303235"/>
        </linearGradient>
        <linearGradient id="shade" x2="0" y2="1">
            <stop stop-color="#101214" stop-opacity=".85"/><stop offset=".7" stop-color="#25272b" stop-opacity=".05"/>
        </linearGradient>
        <radialGradient id="light" cx=".49" cy=".38" r=".75">
            <stop stop-color="#a1a2a3" stop-opacity=".08"/><stop offset="1" stop-color="#0d0f11" stop-opacity=".32"/>
        </radialGradient>
        <pattern id="fins" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="skewY(17)">
            <rect width="22" height="22" fill="#222427"/>
            <path d="M1 0V22" stroke="#484a4c" stroke-width="2"/>
            <path d="M6 0V22" stroke="#36383a" stroke-width="8"/>
        </pattern>
        <filter id="grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency=".64" numOctaves="3" stitchTiles="stitch"/>
            <feColorMatrix type="saturate" values="0"/>
        </filter>
        <pattern id="texture" width="168" height="168" patternUnits="userSpaceOnUse">
            <rect width="168" height="168" filter="url(#grain)" opacity=".085"/>
        </pattern>
    </defs>
    <rect width="1600" height="1000" fill="url(#sky)"/>
    <path d="M0 0H330L660 1000H0Z" fill="#26282b"/>
    <path d="M0 0H330L373 130 0 258Z" fill="url(#concrete)"/>
    <path d="M0 258 373 130 311 225 0 330Z" fill="url(#soffit)"/>
    <path d="M0 322 311 225 595 1000H0Z" fill="url(#fins)"/>
    <path d="M0 322 311 225 381 416 0 572Z" fill="url(#shade)"/>
    <path d="M0 488 414 362 450 466 0 612Z" fill="url(#concrete)"/>
    <path d="M0 612 450 466 405 521 0 659Z" fill="url(#soffit)"/>
    <path d="M0 659 405 521 450 644 0 803Z" fill="url(#shade)"/>
    <path d="M0 866 528 679 635 1000H0Z" fill="url(#concrete)"/>
    <path d="M76 0 146 208M231 0 283 161M123 451 163 559M293 399 333 504M102 830 166 1000M291 763 376 1000M445 709 543 1000" stroke="#1b1d1f" opacity=".6" fill="none"/>
    <path d="M0 488 414 362 450 466M0 866 528 679 635 1000M330 0 373 130" fill="none" stroke="#ccc" stroke-opacity=".22"/>
    <path d="M1600 112 1082 374V1000H1600Z" fill="#292b2e"/>
    <path d="M1600 112 1082 374 1194 418 1600 241Z" fill="url(#soffit)"/>
    <path d="M1600 241 1194 418V1000H1600Z" fill="url(#concrete)"/>
    <path d="M1600 241 1194 418V603L1600 366Z" fill="url(#shade)"/>
    <path d="M1600 241 1194 418 1194 866 1600 577Z" fill="#1c1e20" opacity=".46"/>
    <path d="M1320 363V1000M1486 291V1000M1194 604 1600 393M1194 831 1600 570" stroke="#17191b" stroke-opacity=".48" fill="none"/>
    <path d="M1600 112 1082 374V1000M1194 418V1000" stroke="#fff" stroke-opacity=".13" fill="none"/>
    <path d="M1600 750 1192 1000H1600Z" fill="url(#soffit)"/>
    <rect width="1600" height="1000" fill="url(#light)"/>
    <rect width="1600" height="1000" fill="url(#texture)"/>
</svg>
