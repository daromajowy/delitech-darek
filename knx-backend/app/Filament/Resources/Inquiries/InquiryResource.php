<?php

namespace App\Filament\Resources\Inquiries;

use App\Filament\Resources\Inquiries\Pages\ListInquiries;
use App\Models\Inquiry;
use App\Support\PlannerInvitations;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class InquiryResource extends Resource
{
    protected static ?string $model = Inquiry::class;

    protected static bool $hasTitleCaseModelLabel = false;

    protected static ?string $modelLabel = 'zapytanie ze strony';

    protected static ?string $pluralModelLabel = 'Wnioski i zapytania';

    protected static string|\UnitEnum|null $navigationGroup = 'Pracownia';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-inbox';

    protected static ?int $navigationSort = 2;

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->whereNotIn('kind', array_keys(Inquiry::PLANNER_KINDS));
    }

    public static function pendingApplications(): Builder
    {
        return static::getEloquentQuery()->where('kind', 'planner_access')->whereNull('planner_approved_at');
    }

    public static function getNavigationBadge(): ?string
    {
        $count = static::pendingApplications()->count();

        return $count ? (string) $count : null;
    }

    public static function table(Table $table): Table
    {
        return $table->stackedOnMobile()->columns([
            TextColumn::make('reference')->label('Numer')->searchable(),
            TextColumn::make('payload.name')->label('Kontakt'),
            TextColumn::make('payload.email')->label('E-mail'),
            TextColumn::make('kind')->label('Rodzaj')->formatStateUsing(fn (string $state): string => Inquiry::WEBSITE_KINDS[$state] ?? $state)->badge(),
            TextColumn::make('decision')->label('Dostęp do KNX')->badge()
                ->state(fn (Inquiry $record): ?string => $record->kind !== 'planner_access' ? null : ($record->planner_approved_at ? 'Zaakceptowany' : 'Oczekuje'))
                ->color(fn (Inquiry $record): string => $record->planner_approved_at ? 'success' : 'warning'),
            TextColumn::make('created_at')->label('Otrzymano')->dateTime('d.m.Y H:i', 'Europe/Warsaw')->sortable(),
        ])->filters([
            SelectFilter::make('kind')->label('Rodzaj')->options(Inquiry::WEBSITE_KINDS),
        ])->defaultSort('created_at', 'desc')->recordActions([
            Action::make('approveAccess')->label('Akceptuj')->color('success')
                ->visible(fn (Inquiry $record): bool => ! $record->planner_approved_at && Gate::allows('approveAccess', $record))
                ->requiresConfirmation()
                ->modalHeading('Przyznać dostęp do Pracowni KNX?')
                ->modalDescription(fn (Inquiry $record): string => 'Wyślemy link do ustawienia hasła na adres '.$record->payload['email'].'. Jeśli konto projektanta już istnieje, zachowa ono dotychczasowe dane.')
                ->modalSubmitActionLabel('Akceptuj i wyślij link')
                ->action(function (Inquiry $record, PlannerInvitations $invitations): void {
                    try {
                        $invitations->approve($record);
                    } catch (ValidationException $error) {
                        Notification::make()->danger()->title($error->getMessage())->send();

                        return;
                    }
                    Notification::make()->success()->title('Zaakceptowano wniosek i wysłano link')->send();
                }),
            Action::make('open')->label('Otwórz')->url(fn (Inquiry $record) => route('inquiries.show', $record)),
        ]);
    }

    public static function getPages(): array
    {
        return ['index' => ListInquiries::route('/')];
    }
}
