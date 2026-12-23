<?php

namespace App\Filament\Resources\UserResource\Pages;

use App\Filament\Resources\UserResource;
use App\Models\User;
use App\Support\PlannerInvitations;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Resources\Pages\CreateRecord;
use Filament\Schemas\Schema;
use Illuminate\Validation\ValidationException;

class CreateUser extends CreateRecord
{
    protected static string $resource = UserResource::class;

    protected static ?string $title = 'Zaproś projektanta';

    protected static bool $canCreateAnother = false;

    public function form(Schema $schema): Schema
    {
        return $schema->components([
            TextInput::make('email')->label('E-mail projektanta')->email()->required()->maxLength(254)
                ->helperText('Wyślemy jednorazowy link do ustawienia hasła. Zaproszenie daje dostęp do Pracowni KNX jako projektant.'),
        ]);
    }

    protected function handleRecordCreation(array $data): User
    {
        try {
            return app(PlannerInvitations::class)->invite($data['email']);
        } catch (ValidationException $error) {
            throw ValidationException::withMessages(['data.email' => $error->getMessage()]);
        }
    }

    protected function getCreateFormAction(): Action
    {
        return parent::getCreateFormAction()->label('Wyślij zaproszenie');
    }

    protected function getCreatedNotificationTitle(): ?string
    {
        return 'Wysłano link do ustawienia hasła';
    }

    protected function getRedirectUrl(): string
    {
        return UserResource::getUrl('index');
    }
}
