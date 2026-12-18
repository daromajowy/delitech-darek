<span x-data="{ checking: true }" x-init="
    const fragment = window.location.hash.slice(1)
    history.replaceState(null, '', window.location.pathname + window.location.search)
    $wire.openLink(fragment).finally(() => checking = false)
" aria-live="polite">
    <span x-show="checking">Sprawdzamy link…</span>
    <span x-cloak x-show="!checking">
        Link jest nieważny lub wygasł.
        <x-filament::link :href="filament()->getRequestPasswordResetUrl()">Poproś o nowy link</x-filament::link>
    </span>
</span>
