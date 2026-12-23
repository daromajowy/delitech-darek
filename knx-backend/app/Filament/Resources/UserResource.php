<?php

namespace App\Filament\Resources;

use App\Filament\Resources\UserResource\Pages;
use App\Models\User;
use App\Support\PlannerInvitations;
use Filament\Actions\Action;
use Filament\Actions\EditAction;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Schema;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\TernaryFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class UserResource extends Resource
{
    protected static ?string $model = User::class;

    protected const ACCOUNT_ROLE = 'member';

    protected static ?string $modelLabel = 'projektant';

    protected static ?string $pluralModelLabel = 'Projektanci';

    protected static ?string $navigationLabel = 'Projektanci';

    protected static string|\UnitEnum|null $navigationGroup = 'Dostęp';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-users';

    protected static ?int $navigationSort = 4;

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->where('role', static::ACCOUNT_ROLE);
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            TextInput::make('name')->label(static::ACCOUNT_ROLE === 'member' ? 'Projektant lub pracownia' : 'Imię i nazwisko')->required()->maxLength(255),
            TextInput::make('email')->label('E-mail')->email()->required()
                ->disabled(fn (?User $record) => $record && ! $record->is(auth()->user()))->unique(ignoreRecord: true)->maxLength(254)->dehydrateStateUsing(fn ($state) => strtolower(trim($state))),
            TextInput::make('password')->label('Hasło')->password()
                ->visible(fn (?User $record) => ! $record || $record->is(auth()->user()))->autocomplete('new-password')->rule(Password::min(12)->letters()->numbers())->dehydrated(fn ($state) => filled($state))->required(fn (string $operation) => $operation === 'create')->helperText('Minimum 12 znaków, litery i cyfry. Przy edycji pozostaw puste, aby zachować hasło.'),
            Toggle::make('active')->label('Zezwól na logowanie')->default(true)
                ->visible(fn (string $operation): bool => $operation === 'create'),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table->stackedOnMobile()->columns([
            TextColumn::make('name')->label('Użytkownik')->searchable(),
            TextColumn::make('email')->label('E-mail')->searchable(),
            TextColumn::make('active')->label('Dostęp')->badge()
                ->formatStateUsing(fn (User $record): string => ! $record->active ? 'Zablokowany' : ($record->planner_invited_at ? 'Czeka na hasło' : 'Aktywny'))
                ->color(fn (User $record): string => ! $record->active ? 'gray' : ($record->planner_invited_at ? 'warning' : 'success')),
            IconColumn::make('mfa')->label('2FA')->state(fn (User $record) => filled($record->app_authentication_secret))->boolean(),
        ])->filters([
            TernaryFilter::make('active')->label('Dostęp')->placeholder('Wszystkie konta')
                ->trueLabel('Aktywne')->falseLabel('Zablokowane'),
        ])->recordActions([
            EditAction::make(),
            Action::make('resendInvitation')
                ->label('Wyślij ponownie')
                ->visible(fn (User $record): bool => $record->role === 'member' && $record->active && $record->planner_invited_at && Gate::allows('managePlannerAccess', $record))
                ->requiresConfirmation()
                ->modalHeading('Wysłać nowy link do ustawienia hasła?')
                ->modalDescription(fn (User $record): string => 'Nowy link wyślemy na adres '.$record->email.'. Poprzedni przestanie działać.')
                ->modalSubmitActionLabel('Wyślij ponownie')
                ->action(function (User $record, PlannerInvitations $invitations): void {
                    try {
                        $invitations->resend($record);
                    } catch (ValidationException $error) {
                        Notification::make()->danger()->title($error->getMessage())->send();

                        return;
                    }
                    Notification::make()->success()->title('Wysłano nowe zaproszenie')->send();
                }),
            self::accessAction(false), self::accessAction(true),
        ]);
    }

    private static function accessAction(bool $grant): Action
    {
        $label = $grant ? 'Przywróć dostęp' : 'Zablokuj dostęp';

        return Action::make($grant ? 'grantAccess' : 'blockAccess')
            ->label($label)
            ->color($grant ? 'success' : 'danger')
            ->visible(fn (User $record): bool => $record->active !== $grant && Gate::allows('managePlannerAccess', $record))
            ->requiresConfirmation()
            ->modalHeading(fn (User $record): string => $label.' · '.$record->name)
            ->modalDescription(fn (User $record): string => $grant
                ? ($record->planner_invited_at ? 'Po przywróceniu dostępu wyślij projektantowi nowe zaproszenie.' : 'Ta osoba będzie mogła ponownie zalogować się swoim hasłem.')
                : 'Ta osoba straci dostęp do Pracowni KNX. Jej projekty i pliki pozostaną zapisane.')
            ->modalSubmitActionLabel($label)
            ->action(function (User $record) use ($grant): void {
                $record->setPlannerAccess(auth()->user(), $grant);
                Notification::make()->success()->title($grant ? 'Przywrócono dostęp' : 'Zablokowano dostęp')->send();
            });
    }

    public static function getPages(): array
    {
        return ['index' => Pages\ListUsers::route('/'), 'create' => Pages\CreateUser::route('/create'), 'edit' => Pages\EditUser::route('/{record}/edit')];
    }
}
