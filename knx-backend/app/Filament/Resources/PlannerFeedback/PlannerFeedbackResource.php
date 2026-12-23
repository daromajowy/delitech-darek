<?php

namespace App\Filament\Resources\PlannerFeedback;

use App\Filament\Resources\PlannerFeedback\Pages\ListPlannerFeedback;
use App\Models\Inquiry;
use Filament\Resources\Resource;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;

class PlannerFeedbackResource extends Resource
{
    protected static ?string $model = Inquiry::class;

    protected static bool $hasTitleCaseModelLabel = false;

    protected static ?string $slug = 'planner-feedback';

    protected static ?string $modelLabel = 'zgłoszenie z Pracowni KNX';

    protected static ?string $pluralModelLabel = 'Zgłoszenia z Pracowni KNX';

    protected static ?string $navigationLabel = 'Zgłoszenia';

    protected static string|\UnitEnum|null $navigationGroup = 'Pracownia';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-chat-bubble-left-right';

    protected static ?int $navigationSort = 3;

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->whereIn('kind', array_keys(Inquiry::PLANNER_KINDS));
    }

    public static function table(Table $table): Table
    {
        return $table->stackedOnMobile()->columns([
            TextColumn::make('reference')->label('Numer')->searchable(),
            TextColumn::make('kind')->label('Typ')->badge()
                ->formatStateUsing(fn (string $state): string => Inquiry::PLANNER_KINDS[$state])
                ->color(fn (string $state): string => $state === 'planner_bug' ? 'warning' : 'success'),
            TextColumn::make('payload.step')->label('Etap'),
            TextColumn::make('payload.description')->label('Opis')->wrap()->extraAttributes(['style' => 'overflow-wrap: anywhere; min-width: min(16rem, 100%); white-space: pre-line']),
            TextColumn::make('payload.author_id')->label('Konto')->prefix('#'),
            TextColumn::make('created_at')->label('Otrzymano')->dateTime('d.m.Y H:i', 'Europe/Warsaw')->sortable(),
        ])->defaultSort('created_at', 'desc')->filters([
            SelectFilter::make('kind')->label('Typ')->options(Inquiry::PLANNER_KINDS),
        ]);
    }

    public static function getPages(): array
    {
        return ['index' => ListPlannerFeedback::route('/')];
    }
}
