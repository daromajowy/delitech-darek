<div class="knx-overview">
    <div class="knx-metrics">
        @foreach ($cards as [$label, $icon, $count, $url])
            <a class="knx-card knx-metric" href="{{ $url }}">
                <span class="knx-icon"><x-filament::icon :icon="$icon" /></span>
                <span class="knx-metric-value">{{ number_format($count, 0, ',', ' ') }}</span>
                <span class="knx-metric-label">{{ $label }}</span>
                <x-filament::icon icon="heroicon-o-arrow-up-right" class="knx-arrow" />
            </a>
        @endforeach
    </div>

    <div class="knx-lists">
        <section class="knx-card" aria-labelledby="knx-applications">
            <header>
                <h2 id="knx-applications"><x-filament::icon icon="heroicon-o-inbox" />Wnioski o dostęp</h2>
                <a href="{{ $applicationsUrl }}">Wszystkie <x-filament::icon icon="heroicon-o-arrow-right" /></a>
            </header>
            @forelse ($applications as $application)
                <a class="knx-row" href="{{ route('inquiries.show', $application) }}">
                    <span class="knx-row-icon"><x-filament::icon icon="heroicon-o-building-office" /></span>
                    <span class="knx-row-label">
                        <span>{{ $application->payload['name'] ?? $application->reference }}</span>
                        <small>{{ $application->reference }} · {{ $application->created_at->timezone('Europe/Warsaw')->format('d.m.Y') }}</small>
                    </span>
                    <x-filament::icon icon="heroicon-o-chevron-right" class="knx-arrow" />
                </a>
            @empty
                <div class="knx-empty"><x-filament::icon icon="heroicon-o-check-circle" />Brak wniosków do akceptacji</div>
            @endforelse
        </section>

        <section class="knx-card" aria-labelledby="knx-projects">
            <header>
                <h2 id="knx-projects"><x-filament::icon icon="heroicon-o-square-3-stack-3d" />Ostatnio edytowane projekty</h2>
                <a href="{{ $projectsUrl }}">Wszystkie <x-filament::icon icon="heroicon-o-arrow-right" /></a>
            </header>
            @forelse ($projects as $project)
                <a class="knx-row" href="{{ route('planner', ['project' => $project->id]) }}">
                    <span class="knx-row-label">
                        <span>{{ $project->name }}</span>
                        <small>@if (filled($project->studio)){{ $project->studio }} · @endif{{ $project->updated_at?->timezone('Europe/Warsaw')->format('d.m.Y') }}</small>
                    </span>
                    @if ($project->status === 'submitted')
                        <span class="knx-status is-sent">Brief przekazany</span>
                    @else
                        <span class="knx-status">W opracowaniu</span>
                    @endif
                    <x-filament::icon icon="heroicon-o-chevron-right" class="knx-arrow" />
                </a>
            @empty
                <div class="knx-empty"><x-filament::icon icon="heroicon-o-folder-open" />Tu zobaczysz własne projekty i te udostępnione zespołowi.</div>
            @endforelse
        </section>
    </div>
</div>
