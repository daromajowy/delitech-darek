@include('admin-theme', ['standalone' => true])
<script>
    const preference = localStorage.getItem('theme') ?? 'dark'
    document.documentElement.classList.toggle('dark', preference === 'dark' ||
        (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches))
</script>
<style>
    * { box-sizing: border-box }
    .knx-document { margin: 0; min-height: 100dvh; padding: 1.2rem; font-size: .92rem; line-height: 1.55 }
    .knx-document main {
        margin: 1.5rem auto; padding: clamp(1.15rem, 3.2vw, 2.4rem); width: 100%; max-width: 52rem;
        background: var(--knx-surface); border-radius: .95rem; box-shadow: var(--knx-lift); overflow-wrap: anywhere;
    }
    .knx-document a { color: var(--knx-accent); text-underline-offset: .2rem; font-size: .86rem }
    .knx-document a:hover { text-decoration: none }
    .knx-document h1 { font-size: 1.55rem; margin: 1.3rem 0 .45rem; line-height: 1.25; letter-spacing: -.025em; font-weight: 500 }
    .knx-document h2 { font-size: 1.1rem; font-weight: 500; margin: 1.5rem 0 .5rem }
    .knx-document p { color: var(--knx-muted); margin: 0 0 1.1rem }
    .knx-document button {
        cursor: pointer; margin: .75rem 0; border-radius: .52rem;
        padding: .76rem 1rem; font: inherit; background: #abc838; color: #172007; border: 0;
    }
    .knx-document button:hover { background: #bed958 }
    .knx-document :focus-visible { outline: 2px solid var(--knx-accent); outline-offset: 3px }
    .knx-document [role="alert"] { color: #a32123; font-size: .86rem; margin-top: .5rem }
    .dark .knx-document [role="alert"] { color: #ffadaa }
    .knx-document [role="status"] { color: var(--knx-accent) }
    .knx-document table { width: 100%; border-collapse: collapse; table-layout: fixed }
    .knx-document th, .knx-document td { padding: .72rem .35rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--knx-line) }
    .knx-document th { width: 33%; font-weight: 400; color: var(--knx-muted) }
    .knx-document td { white-space: pre-wrap }
    .knx-document .access { margin-top: 1.2rem; padding: 1.15rem; border-radius: .7rem; border: 1px solid var(--knx-line); background: var(--knx-inset) }
    .knx-document .access h2 { margin-top: 0 }
    .knx-document .access p { margin-bottom: .4rem }
    .knx-confirm { display: grid; place-items: center }
    .knx-confirm main { max-width: 28rem }
    .knx-confirm label { display: block; margin-bottom: .45rem }
    .knx-confirm input { background: var(--knx-inset); width: 100%; font: inherit; color: inherit; padding: .7rem; border: 1px solid var(--knx-line); border-radius: .48rem }
    .knx-confirm button { width: 100%; margin-top: 1.2rem }
    .knx-confirm .back { display: block; text-align: center; margin: .7rem 0 1.4rem }
    .knx-confirm .note { margin: 0; font-size: .78rem }
    @media (max-width: 32rem) {
        .knx-document { padding: .6rem; font-size: .86rem }
        .knx-document main { margin: .3rem auto }
        .knx-document .knx-brand { gap: .75rem }
        .knx-document .knx-brand img { width: 7rem }
        .knx-document .knx-brand > span { padding-left: .75rem }
        .knx-document .access { padding: .85rem }
    }
</style>
