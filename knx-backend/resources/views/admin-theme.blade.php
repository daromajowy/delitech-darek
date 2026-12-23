<style>
    @font-face { font-family: KNX; src: url('{{ asset('planner/media/NotoSans-Regular.ttf') }}') format('truetype'); font-weight: 400 500; font-display: swap }
    @font-face { font-family: KNX; src: url('{{ asset('planner/media/NotoSans-Bold.ttf') }}') format('truetype'); font-weight: 600 900; font-display: swap }
    :root {
        color-scheme: light;
        --knx-canvas: #e5e7e8;
        --knx-dot: #444d5026;
        --knx-surface: #fff;
        --knx-inset: #f3f5f5;
        --knx-hover: #f0f2f1;
        --knx-ink: #232628;
        --knx-muted: #566165;
        --knx-line: #d7ddde;
        --knx-accent: #47620b;
        --knx-soft: #e8efd3;
        --knx-active-border: #8fac3e;
        --knx-lift: 0 4px 16px #22272a10, 0 1px 3px #22272a0d;
        --primary-50: #f7faec; --primary-100: #eaf2d1; --primary-200: #d6e8a7;
        --primary-300: #c1e05f; --primary-400: #b7d650; --primary-500: #9fbf36;
        --primary-600: #577710; --primary-700: #47620b; --primary-800: #384d0a;
        --primary-900: #2a3c06; --primary-950: #1a2406;
    }
    :root.dark {
        color-scheme: dark;
        --knx-canvas: #444648;
        --knx-dot: #ffffff24;
        --knx-surface: #282a2c;
        --knx-inset: #212325;
        --knx-hover: #333638;
        --knx-ink: #f2f3f2;
        --knx-muted: #bec4c7;
        --knx-line: #474b4d;
        --knx-accent: #c1e05f;
        --knx-soft: #383f2e;
        --knx-active-border: #758d39;
        --knx-lift: 0 7px 20px #11131547, 0 1px 3px #15171930;
        --gray-700: #474b4d; --gray-800: #333638; --gray-900: #282a2c; --gray-950: #212325;
    }
    body.fi-body, body.knx-document {
        background: radial-gradient(circle, var(--knx-dot) .85px, transparent 1px) 0 0 / 22px 22px var(--knx-canvas);
        color: var(--knx-ink);
        font-family: KNX, system-ui, sans-serif;
    }
    @unless ($standalone ?? false)
    .fi-body { --sidebar-width: 16.5rem; --topbar-height: 4.375rem }
    .fi-body .fi-topbar-ctn { padding: .65rem .8rem 0 }
    .fi-body .fi-topbar {
        min-height: calc(var(--topbar-height) - .65rem);
        border-radius: .8rem;
        padding-inline: 1.15rem;
        background: var(--knx-surface);
        box-shadow: var(--knx-lift);
    }
    @endunless
    .knx-brand { display: inline-flex; align-items: center; gap: 1.2rem; height: 100%; color: var(--knx-ink); vertical-align: middle }
    .knx-brand img { display: block; width: 9.125rem; height: auto }
    .knx-brand .knx-brand-dark, .dark .knx-brand-light { display: none }
    .dark .knx-brand-dark { display: block }
    .knx-brand > span { border-left: 1px solid var(--knx-line); padding-left: 1.15rem; font-size: .84rem; font-weight: 600; line-height: 1.3 }
    .knx-brand small { display: block; margin-top: .13rem; color: var(--knx-accent); font-size: .72rem; font-weight: 400 }
    @unless ($standalone ?? false)
    .knx-editor {
        display: inline-flex; align-items: center; gap: .6rem; padding: .55rem .8rem;
        font-size: .82rem; line-height: 1.25rem; border-radius: .52rem;
        border: 1px solid var(--knx-active-border); color: var(--knx-accent); background: var(--knx-soft);
    }
    .knx-editor:hover { background: var(--knx-accent); color: var(--knx-surface) }
    .knx-editor svg { width: 1.15rem; height: 1.15rem }
    .knx-editor svg:last-child { width: .9rem; height: .9rem; margin-left: .5rem }
    .fi-body .fi-sidebar { background: var(--knx-surface) }
    .fi-body .fi-sidebar-header { background: var(--knx-inset) }
    .fi-body .fi-sidebar-nav { padding: .8rem; gap: 0; scrollbar-width: thin; scrollbar-gutter: auto }
    .fi-body .fi-sidebar-nav-groups { margin-inline: 0; gap: 1.2rem }
    .fi-body .fi-sidebar-group { gap: .36rem }
    .fi-body .fi-sidebar-group-btn { padding: 0 .75rem; min-height: 1.6rem }
    .fi-body .fi-sidebar-group-label { color: var(--knx-muted); font-weight: 500; text-transform: uppercase; font-size: .67rem; letter-spacing: .1em }
    .fi-body .fi-sidebar-group-collapse-btn { color: var(--knx-muted) }
    .fi-body .fi-sidebar-group-items { gap: .19rem }
    .fi-body .fi-sidebar-item-btn {
        min-height: 2.7rem; gap: .72rem; border-radius: .55rem; padding: .52rem .7rem;
        color: var(--knx-ink); border: 1px solid transparent;
    }
    .fi-body .fi-sidebar-item-btn:hover { background: var(--knx-hover) }
    .fi-body .fi-sidebar-item-label { font-weight: 400; font-size: .835rem; line-height: 1.4; color: inherit }
    .fi-body .fi-sidebar-item-icon { color: var(--knx-muted); width: 1.22rem; height: 1.22rem }
    .fi-body .fi-sidebar-item.fi-active > .fi-sidebar-item-btn {
        color: var(--knx-accent); background: var(--knx-soft); border-color: var(--knx-active-border);
    }
    .fi-body .fi-sidebar-item.fi-active .fi-sidebar-item-icon { color: inherit }
    .fi-sidebar-item-badge-ctn .fi-badge { background: var(--knx-soft); color: var(--knx-accent); box-shadow: none }
    .fi-body .fi-main { padding-inline: 1.4rem; max-width: 99rem }
    .fi-body .fi-page-header-main-ctn { gap: 1.2rem; padding-top: 1.35rem }
    .fi-body .fi-header-heading { font-size: clamp(1.35rem, 2.15vw, 1.8rem); font-weight: 400; letter-spacing: -.025em; color: var(--knx-ink) }
    .fi-body .fi-header-subheading, .fi-body .fi-breadcrumbs { color: var(--knx-ink); font-size: .83rem }
    .fi-body .fi-breadcrumbs-item-label, .fi-body .fi-breadcrumbs-item-separator { color: var(--knx-ink); opacity: .9 }
    .fi-body .fi-topbar-open-sidebar-btn .fi-icon, .fi-body .fi-topbar-close-sidebar-btn .fi-icon { color: var(--knx-ink) }
    .fi-body .fi-page-content form.fi-sc-form {
        max-width: 62rem; padding: clamp(1.05rem, 2vw, 1.65rem); background: var(--knx-surface);
        border-radius: .8rem; box-shadow: var(--knx-lift);
    }
    .fi-body .fi-page-content form.fi-sc-form:has(input[type="email"]):not(:has(input:not([type="email"]))) { max-width: 35rem }
    .fi-body .fi-page-content form.fi-sc-form .fi-grid > .fi-grid-col:only-child { grid-column: 1 / -1 }
    .knx-card, .fi-body :is(.fi-ta-ctn, .fi-section, .fi-simple-main, .fi-dropdown-panel, .fi-modal-window) {
        background: var(--knx-surface); color: var(--knx-ink); border-radius: .8rem; box-shadow: var(--knx-lift);
    }
    .fi-body :is(.fi-ta-header-cell, .fi-ta-group-header, .fi-ta-actions-header-cell) { background: var(--knx-inset) }
    .fi-body .fi-ta-row:hover { background: var(--knx-hover) }
    .fi-body .fi-ta-header-cell { padding-block: .8rem }
    .fi-body .fi-ta-cell .fi-ta-col { padding-block: .25rem }
    .fi-body .fi-input::placeholder { color: var(--knx-muted); opacity: .92 }
    .fi-body .fi-input-wrp { background: var(--knx-inset); border-radius: .52rem }
    .fi-body :is(.fi-btn, .fi-input, .fi-ta-text, .fi-ta-header-cell-label) { font-size: .83rem }
    .fi-body .fi-btn { border-radius: .55rem; min-height: 2.5rem; font-weight: 500 }
    .fi-body .fi-btn.fi-color-primary {
        background: #abc838; color: #172007; border: 1px solid #a2bb35; box-shadow: 0 2px 6px #10130019;
    }
    .fi-body .fi-page-content form.fi-sc-form .fi-btn:not(.fi-color-primary):not(.fi-color-danger) { background: var(--knx-hover) }
    .fi-body .fi-btn.fi-color-primary svg { color: inherit }
    .fi-body .fi-btn.fi-color-primary:hover { background: #bed958 }
    .fi-body .fi-btn.fi-color-gray, .fi-body .fi-btn:not(.fi-color) { background: var(--knx-surface); color: var(--knx-ink) }
    .fi-body :is(a, button, input, select, textarea):focus-visible { outline: 2px solid var(--knx-accent); outline-offset: 3px }

    .knx-overview, .knx-metrics, .knx-lists { display: grid; min-width: 0; gap: 1rem }
    .knx-overview { grid-template-columns: minmax(0, 1fr) }
    .knx-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)) }
    .knx-metric {
        position: relative; display: grid; align-items: center; grid-template-columns: auto minmax(0, 1fr);
        column-gap: .95rem; row-gap: .12rem; padding: 1.35rem 1.1rem; outline: 1px solid transparent;
    }
    .knx-metric:hover { outline-color: var(--knx-active-border) }
    .knx-icon, .knx-row-icon {
        display: grid; place-items: center; flex: none; width: 2.8rem; height: 2.8rem; border-radius: .7rem;
        color: var(--knx-accent); background: var(--knx-soft); grid-row: span 2;
    }
    .knx-icon svg { width: 1.45rem; height: 1.45rem }
    .knx-metric-value { font-size: 1.75rem; line-height: 1.1; font-variant-numeric: tabular-nums }
    .knx-metric-label { font-size: .79rem; line-height: 1.4; color: var(--knx-muted) }
    .knx-overview .knx-arrow { flex: none; width: 1rem; height: 1rem; color: var(--knx-muted) }
    .knx-metric .knx-arrow { position: absolute; top: .8rem; right: .8rem }
    .knx-overview a:hover .knx-arrow { color: var(--knx-accent) }
    .knx-lists { grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); align-items: start }
    .knx-lists section { padding: .3rem .6rem .58rem }
    .knx-lists header, .knx-lists h2, .knx-lists header a, .knx-row { display: flex; align-items: center; gap: .65rem }
    .knx-lists header { justify-content: space-between; padding: .9rem .7rem 1.05rem; border-bottom: 1px solid var(--knx-line) }
    .knx-lists h2 { font-size: .98rem; line-height: 1.3; font-weight: 500; letter-spacing: -.01em }
    .knx-lists h2 svg { color: var(--knx-accent); width: 1.22rem; height: 1.22rem; flex: none }
    .knx-lists header a { color: var(--knx-accent); font-size: .76rem; gap: .3rem; padding-block: .2rem }
    .knx-lists header a:hover { text-decoration: underline }
    .knx-lists header a svg { width: .95rem; height: .95rem }
    .knx-row { padding: .96rem .7rem; font-size: .87rem; line-height: 1.4; gap: .8rem }
    .knx-row + .knx-row { border-top: 1px solid var(--knx-line) }
    .knx-row-icon { background: var(--knx-hover); color: var(--knx-muted); border-radius: .5rem; width: 2.2rem; height: 2.2rem }
    .knx-row-icon svg { width: 1.16rem; height: 1.16rem }
    .knx-row-label { flex: 1; min-width: 0; overflow-wrap: anywhere }
    .knx-row-label small { display: block; color: var(--knx-muted); font-size: .73rem; margin-top: .22rem }
    .knx-row:hover { background: var(--knx-hover); border-radius: .44rem }
    .knx-status { padding: .27rem .54rem; background: var(--knx-hover); color: var(--knx-muted); font-size: .69rem; border-radius: .4rem; text-align: center }
    .knx-status.is-sent { background: var(--knx-soft); color: var(--knx-accent) }
    .knx-empty { display: grid; justify-items: center; gap: .6rem; color: var(--knx-muted); font-size: .84rem; padding: 2.2rem 1.2rem; text-align: center }
    .knx-empty svg { width: 1.8rem; height: 1.8rem; color: var(--knx-accent) }
    @media (min-width: 64rem) {
        .fi-body .fi-sidebar { background: transparent; padding: 1rem 0 .85rem .8rem }
        .fi-body .fi-sidebar-nav {
            background: var(--knx-surface); border-radius: .8rem; box-shadow: var(--knx-lift);
            flex: 0 1 auto; max-height: 100%; padding: .8rem;
        }
    }
    @media (max-width: 78rem) {
        .knx-metric { grid-template-columns: auto 1fr; gap: .6rem; padding: .95rem }
        .knx-icon { grid-row: auto; height: 2.2rem; width: 2.2rem }
        .knx-metric-label { grid-column: span 2 }
        .knx-lists { grid-template-columns: minmax(0, 1fr) }
    }
    @media (max-width: 63.99rem) {
        .fi-body .fi-topbar-start { display: flex; margin-right: .4rem }
        .fi-body .fi-topbar { padding-inline: .72rem }
        .fi-body .fi-main { padding-inline: .85rem }
        .fi-sidebar-header .knx-brand > span { display: none }
    }
    @media (max-width: 46rem) {
        .fi-body .fi-topbar-ctn { padding-inline: .55rem }
        .fi-body .fi-topbar-end { gap: .65rem }
        .fi-body .fi-main { padding-inline: .65rem }
        .fi-body .fi-page-header-main-ctn { gap: .85rem; padding-top: 1rem }
        .fi-body .fi-topbar .knx-brand > span, .knx-editor svg:last-child, .knx-editor span { display: none }
        .fi-body .fi-topbar .knx-brand img { width: clamp(5.5rem, 34vw, 8.5rem) }
        .knx-editor { padding: .6rem }
        .knx-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)) }
        .knx-overview, .knx-metrics, .knx-lists { gap: .65rem }
        .knx-metric { padding: .85rem .72rem }
        .knx-metric-value { font-size: 1.45rem }
        .knx-lists header, .knx-row { padding-inline: .3rem; gap: .48rem }
        .knx-lists h2 { font-size: .91rem }
        .knx-status { max-width: 6.8rem; padding-inline: .36rem }
        .knx-row-label small { text-wrap: pretty }
    }
    .fi-body .fi-ta-ctn { container-type: inline-size; container-name: knx-table }
    .fi-body .fi-ta-table :is(.fi-ta-text, .fi-ta-icon) { padding-block: .4rem; overflow-wrap: anywhere; white-space: normal }
    .fi-body .fi-ta-table .fi-ta-cell { padding-block: .2rem }
    .fi-body .fi-ta-table .fi-ta-header-cell-label { white-space: normal }
    .fi-body .fi-ta-cell-label { overflow-wrap: anywhere; white-space: normal }
    .fi-body .fi-ta-table .fi-ta-actions { flex-wrap: wrap }
    .fi-body .fi-ta-table .fi-ta-actions .fi-link { white-space: nowrap; min-height: 1.7rem }
    .fi-body .fi-ta-table .fi-badge { height: auto; line-height: 1.35; white-space: normal }
    @foreach ([
        ['(max-width: 59rem)', '.fi-ta-table-stacked-on-mobile', 3],
        ['(59rem < width <= 80rem)', '.fi-ta-table:has(.fi-ta-cell-quotation-scope)', 5],
    ] as [$widthCondition, $tableSelector, $columnCount])
    @container knx-table {!! $widthCondition !!} {
        {{ $tableSelector }}, {{ $tableSelector }} > :is(thead, tbody) { display: block }
        {{ $tableSelector }} > thead > tr { display: none }
        {{ $tableSelector }} > thead > .fi-ta-table-stacked-header-row { display: block }
        {{ $tableSelector }} > tbody > .fi-ta-row {
            display: grid; grid-template-columns: repeat({{ $columnCount }}, minmax(0, 1fr));
            gap: .45rem .95rem; padding: 1rem 1.15rem;
        }
        {{ $tableSelector }} > tbody > tr > .fi-ta-cell {
            display: block; min-width: 0; padding: 0;
        }
        {{ $tableSelector }} .fi-ta-cell .fi-ta-cell-label { display: block; font-size: .73rem; font-weight: 400; line-height: 1.35; color: var(--knx-muted); padding: 0 }
        {{ $tableSelector }} .fi-ta-cell :is(.fi-ta-col, .fi-ta-text, .fi-ta-icon) { padding: .12rem 0 }
        {{ $tableSelector }} .fi-ta-cell:has(.fi-ta-actions) { grid-column: 1 / -1; align-self: end }
        {{ $tableSelector }} .fi-ta-actions { justify-content: flex-start; gap: .6rem 1rem; padding: .3rem 0 0 }
    }
    @endforeach
    @media (max-width: 39.99rem) {
        .fi-body .fi-ta-table-stacked-on-mobile > tbody > .fi-ta-row { grid-template-columns: 1fr; gap: .35rem; padding: .85rem 1rem }
        .fi-body .fi-ta-table-stacked-on-mobile > tbody > .fi-ta-row > .fi-ta-cell:not(:has(.fi-ta-actions)) {
            display: grid; align-items: center; grid-template-columns: 30% minmax(0, 1fr); gap: .75rem;
        }
        .fi-body .fi-ta-table-stacked-on-mobile .fi-ta-cell { padding-block: .12rem }
        .fi-body .fi-ta-table-stacked-on-mobile :is(.fi-ta-col, .fi-ta-cell-content, .fi-ta-text, .fi-badge) {
            min-width: 0; white-space: normal; overflow-wrap: anywhere;
        }
        .fi-body .fi-ta-table .fi-ta-actions { flex-wrap: wrap; row-gap: .6rem; padding-block: .7rem }
        .fi-body .fi-ta-table .fi-ta-cell-label { color: var(--knx-muted); font-weight: 400; font-size: .79rem }
    }
    @media (max-height: 46rem) {
        .fi-body .fi-sidebar-nav-groups { gap: .65rem }
        .fi-body .fi-sidebar-item-btn { min-height: 2.35rem; padding-block: .4rem }
    }
    @media (prefers-reduced-motion: no-preference) {
        .knx-metric, .knx-row, .knx-editor, .fi-sidebar-item-btn { transition: background-color .15s, color .15s, outline-color .15s }
    }
    @endunless
</style>
