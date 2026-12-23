<?php

namespace App\Filament\Resources\UserResource\Pages;

use App\Filament\Resources\Inquiries\InquiryResource;
use App\Filament\Resources\UserResource;
use Filament\Actions\Action;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListUsers extends ListRecords
{
    protected static string $resource = UserResource::class;

    protected static ?string $title = 'Dostęp do Pracowni KNX';

    protected ?string $subheading = 'Projektanci ustawiają własne hasło z linku w wiadomości e-mail. Konta zespołu znajdziesz w sekcji Administratorzy.';

    protected function getHeaderActions(): array
    {
        return [
            Action::make('applications')->label('Wnioski o dostęp')->color('gray')
                ->url(InquiryResource::getUrl('index', ['filters' => ['kind' => ['value' => 'planner_access']]])),
            CreateAction::make()->label('Zaproś projektanta'),
        ];
    }
}
