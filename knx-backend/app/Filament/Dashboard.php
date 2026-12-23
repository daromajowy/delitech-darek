<?php

namespace App\Filament;

use App\Filament\Resources\Inquiries\InquiryResource;
use App\Filament\Resources\PlannerFeedback\PlannerFeedbackResource;
use App\Filament\Resources\ProjectResource;
use App\Filament\Resources\UserResource;
use Filament\Actions\Action;
use Filament\Pages\Dashboard as BaseDashboard;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Illuminate\Contracts\Support\Htmlable;

class Dashboard extends BaseDashboard
{
    protected static ?string $navigationLabel = 'Pulpit';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-squares-2x2';

    public function getTitle(): string|Htmlable
    {
        return auth()->user()->isAdmin() ? 'Przegląd pracowni' : parent::getTitle();
    }

    protected function getHeaderActions(): array
    {
        if (! auth()->user()->isAdmin()) {
            return parent::getHeaderActions();
        }

        return [
            Action::make('invite')->label('Zaproś projektanta')->icon('heroicon-o-user-plus')
                ->url(UserResource::getUrl('create')),
        ];
    }

    public function content(Schema $schema): Schema
    {
        if (! auth()->user()->isAdmin()) {
            return parent::content($schema);
        }

        $projects = ProjectResource::getEloquentQuery();
        $applications = InquiryResource::pendingApplications();
        $applicationsUrl = InquiryResource::getUrl('index', ['filters' => ['kind' => ['value' => 'planner_access']]]);

        return $schema->components([
            View::make('admin-overview')->viewData([
                'cards' => [
                    ['Wnioski do akceptacji', 'heroicon-o-inbox', $applications->count(), $applicationsUrl],
                    ['Projektanci', 'heroicon-o-users', UserResource::getEloquentQuery()->count(), UserResource::getUrl()],
                    ['Dostępne projekty', 'heroicon-o-square-3-stack-3d', $projects->count(), ProjectResource::getUrl()],
                    ['Zgłoszenia z pracowni', 'heroicon-o-chat-bubble-left-right', PlannerFeedbackResource::getEloquentQuery()->count(), PlannerFeedbackResource::getUrl()],
                ],
                'applications' => $applications->oldest()->limit(5)->get(['id', 'reference', 'created_at', 'payload']),
                'applicationsUrl' => $applicationsUrl,
                'projects' => $projects->latest('updated_at')->limit(5)->get(['id', 'name', 'studio', 'status', 'updated_at']),
                'projectsUrl' => ProjectResource::getUrl(),
            ]),
        ]);
    }
}
