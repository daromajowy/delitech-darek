<style>
    .fi-simple-layout {
        --knx-lime: #9fbf36;
        --knx-accent: #b6d75a;
        --knx-field: #202224;
        --knx-text: #f5f6f4;
        background-color: #444648;
        position: relative;
        isolation: isolate;
    }
    .knx-login-scene {
        position: absolute;
        inset: 0;
        z-index: -1;
        pointer-events: none;
        background: radial-gradient(circle, rgb(255 255 255 / 13%) .85px, transparent 1.15px) center / 22px 22px;
    }
    .fi-simple-layout .fi-simple-main {
        color-scheme: dark;
        color: var(--knx-text);
        background-color: #2a2c2e;
        border-radius: 1.125rem;
        box-shadow: 0 32px 64px -16px rgb(0 0 0 / 46%), 0 6px 16px -4px rgb(0 0 0 / 20%),
                    inset 0 0 0 1px rgb(255 255 255 / 8%);
    }
    .fi-simple-main .fi-simple-header .fi-logo {
        height: auto !important;
        margin-bottom: 1.75rem;
    }
    .knx-login-logo { display: block; width: min(14.25rem, 61vw); height: auto; }
    .fi-simple-main .fi-simple-header-heading {
        color: var(--knx-text);
        font-weight: 600;
        text-wrap: balance;
    }
    .fi-simple-main .fi-simple-header-subheading {
        color: #bec1c4;
        line-height: 1.55;
        text-wrap: pretty;
    }
    .fi-simple-main .fi-fo-field-label-content { color: #ecedeb; }
    .fi-simple-main .fi-fo-field-label-required-mark { color: var(--knx-lime); }
    .fi-simple-main .fi-input-wrp {
        background-color: var(--knx-field);
        box-shadow: 0 0 0 1px #777a7b;
        min-height: 2.75rem;
    }
    .fi-simple-main .fi-input-wrp input {
        color: var(--knx-text);
        caret-color: var(--knx-accent);
        min-height: 2.75rem;
    }
    .fi-simple-main .fi-input-wrp input:autofill {
        -webkit-text-fill-color: var(--knx-text);
        box-shadow: 0 0 0 1000px var(--knx-field) inset;
    }
    .fi-simple-main .fi-input-wrp:focus-within { box-shadow: 0 0 0 2px var(--knx-lime); }
    .fi-simple-main .fi-input-wrp.fi-invalid { box-shadow: 0 0 0 2px #fb9995; }
    .fi-simple-main .fi-fo-field-wrp-error-message { color: #ffaba7; }
    .fi-simple-main .fi-input-wrp-suffix { border-color: #484b4d; }
    .fi-simple-main .fi-input-wrp-suffix .fi-icon { color: #c4c6c7; }
    .fi-simple-main .fi-input-wrp-suffix button:hover .fi-icon { color: var(--knx-accent); }
    .fi-simple-main input.fi-checkbox-input {
        background-color: var(--knx-field);
        box-shadow: 0 0 0 1px #8c9092;
    }
    .fi-simple-main input.fi-checkbox-input:checked {
        background-color: var(--knx-lime);
        box-shadow: none;
    }
    .fi-simple-main .fi-link, .fi-simple-main .fi-link .fi-icon { color: var(--knx-accent); }
    .fi-simple-main .fi-btn[type="submit"] {
        background-color: var(--knx-lime);
        color: #171d0c;
        font-weight: 600;
        min-height: 2.875rem;
        box-shadow: none;
    }
    .fi-simple-main .fi-btn[type="submit"]:hover { background-color: #b2ce52; }
    .fi-simple-main :is(a, button, input[type="checkbox"]):focus-visible {
        outline: 2px solid var(--knx-accent);
        outline-offset: 4px;
    }
    @media (max-width: 40rem) {
        .fi-simple-layout .fi-simple-main-ctn { padding-inline: 1rem; }
        .fi-simple-layout .fi-simple-main { margin-block: 1.5rem; padding: 2rem 1.375rem; }
        .fi-simple-main .fi-input-wrp input { font-size: 1rem; }
        .fi-simple-main .fi-simple-header-heading { font-size: 1.375rem; }
    }
    @media (forced-colors: active) {
        .knx-login-scene { display: none; }
        .fi-simple-layout .fi-simple-main, .fi-simple-main .fi-input-wrp { outline: 1px solid CanvasText; }
        .fi-simple-main .fi-input-wrp:focus-within { outline: 2px solid Highlight; }
    }
</style>
<div class="knx-login-scene" aria-hidden="true"></div>
