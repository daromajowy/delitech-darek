<?php

namespace App\Filament\Resources;

use App\Filament\Resources\ProjectResource\Pages\ListProjects;
use App\Models\Project;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class ProjectResource extends Resource
{
    protected static ?string $model = Project::class;

    protected static ?string $modelLabel = 'projekt KNX';

    protected static ?string $pluralModelLabel = 'Projekty KNX';

    protected static ?string $navigationLabel = 'Projekty i briefy';

    protected static string|\UnitEnum|null $navigationGroup = 'Pracownia';

    protected static string|\BackedEnum|null $navigationIcon = 'heroicon-o-square-3-stack-3d';

    protected static ?int $navigationSort = 1;

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->accessibleTo(auth()->user());
    }

    public static function table(Table $table): Table
    {
        return $table->stackedOnMobile(auth()->user()->isAdmin())->columns([
            TextColumn::make('name')->label('Projekt')->searchable()->sortable(),
            TextColumn::make('studio')->label('Pracownia')->searchable(),
            TextColumn::make('owner.name')->label('Właściciel'),
            TextColumn::make('backoffice_shared_at')->label('Dostęp Delitech')
                ->dateTime('d.m.Y H:i')->placeholder('Nie udostępniono'),
            TextColumn::make('status')->label('Status')->formatStateUsing(fn ($state) => $state === 'submitted' ? 'Brief przekazany' : 'W opracowaniu')->badge(),
            TextColumn::make('quotation_scope')->label('Zakres do wyceny · obwody i punkty')
                ->state(fn (Project $record): array => $record->quotationScope())
                ->placeholder('Brak uzgodnień')->listWithLineBreaks()->limitList(1)->expandableLimitedList()->wrap(),
            TextColumn::make('revision')->label('Wersja'),
            TextColumn::make('submissions_count')->counts('submissions')->label('Briefy'),
            TextColumn::make('updated_at')->label('Ostatni zapis')->dateTime('d.m.Y H:i')->sortable(),
        ])->defaultSort('updated_at', 'desc')->recordActions([
            Action::make('open')->label('Otwórz')->url(fn (Project $record) => route('planner', ['project' => $record->id])),
            Action::make('json')->label('Kopia JSON')->url(fn (Project $record) => route('project.download', $record)),
            Action::make('share')->label('Współpracownicy')->visible(fn (Project $record) => Gate::allows('share', $record))
                ->fillForm(fn (Project $record) => ['emails' => $record->members()->where('role', 'member')->pluck('email')->join("\n")])
                ->schema([Textarea::make('emails')->label('Adresy e-mail, po jednym w wierszu')->helperText('Wpisz konta projektantów. Współpracownik może edytować cały projekt. Dostęp dla administratorów Delitech włączysz osobno w ustawieniach projektu.')->maxLength(4000)])
                ->action(function (Project $record, array $data) {
                    Gate::authorize('share', $record);
                    $emails = collect(preg_split('/[\s,;]+/', strtolower(trim($data['emails'] ?? '')), -1, PREG_SPLIT_NO_EMPTY))->unique();
                    if ($emails->count() > 20) {
                        throw ValidationException::withMessages(['emails' => 'Maksymalnie 20 współpracowników.']);
                    }
                    $users = User::where('active', true)->where('role', 'member')->whereKeyNot($record->owner_id)->whereIn('email', $emails)->get();
                    if ($users->count() !== $emails->count()) {
                        throw ValidationException::withMessages(['emails' => 'Wybierz aktywnych projektantów innych niż właściciel. Dostęp Delitech zmienisz w ustawieniach projektu.']);
                    }
                    $record->members()->sync($users->pluck('id'));
                    Notification::make()->title('Zapisano dostęp do projektu')->success()->send();
                }),
        ]);
    }

    public static function getPages(): array
    {
        return ['index' => ListProjects::route('/')];
    }
}
