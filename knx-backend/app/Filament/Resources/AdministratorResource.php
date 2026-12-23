<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AdministratorResource\Pages;

class AdministratorResource extends UserResource
{
    protected const ACCOUNT_ROLE = 'admin';

    protected static ?string $slug = 'administrators';

    protected static ?string $modelLabel = 'administrator';

    protected static ?string $pluralModelLabel = 'Administratorzy';

    protected static ?string $navigationLabel = 'Administratorzy';

    protected static string|\UnitEnum|null $navigationGroup = 'Dostęp';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-shield-check';

    protected static ?int $navigationSort = 5;

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdministrators::route('/'),
            'create' => Pages\CreateAdministrator::route('/create'),
            'edit' => Pages\EditAdministrator::route('/{record}/edit'),
        ];
    }
}
