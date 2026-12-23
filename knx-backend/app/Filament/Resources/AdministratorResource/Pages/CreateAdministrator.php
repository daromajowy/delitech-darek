<?php

namespace App\Filament\Resources\AdministratorResource\Pages;

use App\Filament\Resources\AdministratorResource;
use Filament\Resources\Pages\CreateRecord;

class CreateAdministrator extends CreateRecord
{
    protected static string $resource = AdministratorResource::class;

    protected static ?string $title = 'Dodaj administratora';

    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $data['role'] = 'admin';

        return $data;
    }
}
