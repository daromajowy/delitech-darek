<?php

namespace App\Filament\Resources\AdministratorResource\Pages;

use App\Filament\Resources\AdministratorResource;
use App\Filament\Resources\UserResource\Pages\EditUser;

class EditAdministrator extends EditUser
{
    protected static string $resource = AdministratorResource::class;
}
