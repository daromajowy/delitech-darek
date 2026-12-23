<?php

namespace App\Filament\Resources\AdministratorResource\Pages;

use App\Filament\Resources\AdministratorResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListAdministrators extends ListRecords
{
    protected static string $resource = AdministratorResource::class;

    protected static ?string $title = 'Administratorzy';

    protected ?string $subheading = 'Wewnętrzne konta zespołu Delitech z uprawnieniami administracyjnymi.';

    protected function getHeaderActions(): array
    {
        return [CreateAction::make()->label('Dodaj administratora')];
    }
}
