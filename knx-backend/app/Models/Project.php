<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['payload' => 'array', 'revision' => 'integer', 'owner_id' => 'integer',
            'backoffice_shared_at' => 'datetime', 'backoffice_access_version' => 'integer'];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class);
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(ProjectSubmission::class);
    }

    public function revisions(): HasMany
    {
        return $this->hasMany(ProjectRevision::class);
    }

    public function scopeAccessibleTo(Builder $q, User $user): Builder
    {
        if (! $user->active) {
            return $q->whereRaw('1 = 0');
        }

        return $q->where(function (Builder $visible) use ($user) {
            $visible->where('owner_id', $user->id);
            if ($user->isAdmin()) {
                // Older collaborator entries must never substitute for the owner's explicit grant.
                $visible->orWhereNotNull('backoffice_shared_at');
            } else {
                $visible->orWhereHas('members', fn (Builder $m) => $m->where('users.id', $user->id));
            }
        });
    }

    /** @return list<string> */
    public function quotationScope(): array
    {
        $work = $this->payload['work'] ?? [];
        if (! is_array($work) || ! $work) {
            return [];
        }
        $totals = [];
        foreach ($this->payload['rooms'] as $room) {
            foreach ($room['circuits'] as $circuit) {
                $scope = $circuit['scope'] ?? 'knx';
                $area = ($circuit['details']['area'] ?? '') ?: match (true) {
                    $circuit['control'] === 'Rozdzielnica' => 'Rozdzielnice',
                    $circuit['control'] === 'Szafa RACK' => 'Szafy RACK',
                    in_array($circuit['kind'], ['Zewnętrzne', 'Ogród i woda'], true),
                    in_array($circuit['control'], ['Gniazdo ogrodowe', 'Gniazdo elewacyjne'], true) => 'Teren',
                    $scope === 'plan' => 'Instalacje dodatkowe',
                    default => 'Wnętrza',
                };
                $totals[$area][$scope] = ($totals[$area][$scope] ?? 0) + 1;
            }
        }
        $lines = [];
        foreach ($work as $area => $row) {
            if (! is_array($row)) {
                continue;
            }
            $counts = $totals[$area] ?? [];
            $lines[] = $area.' · KNX '.($counts['knx'] ?? 0).' · Integracje '.($counts['integration'] ?? 0).' · Poza KNX '.($counts['plan'] ?? 0);
            foreach (['Projekt', 'Dostawa', 'Montaż', 'Okablowanie', 'Integracja'] as $task) {
                $lines[] = $task.' · '.(($row[$task] ?? '') ?: 'Do ustalenia');
            }
        }

        return $lines;
    }

    public function canEdit(User $user): bool
    {
        return $this->exists && self::accessibleTo($user)->whereKey($this->id)->exists();
    }

    /** Access is independent of the editable project and all its snapshots. */
    public function plannerAccess(User $user): array
    {
        $owner = $this->owner_id === $user->id;

        return [
            'owner' => $owner,
            'asSupport' => ! $owner && $user->isAdmin(),
            'shared' => $this->backoffice_shared_at !== null,
            'version' => (int) $this->backoffice_access_version,
        ];
    }

    public function documentList(): array
    {
        return $this->documents()->where('active', true)->get(['id', 'name', 'size', 'mime'])->toArray();
    }

    public function toPlanner(): array
    {
        return array_merge($this->payload, [
            'id' => $this->id, 'name' => $this->name, 'studio' => $this->studio,
            'revision' => $this->revision, 'updatedAt' => $this->updated_at->toIso8601String(),
            'attachments' => $this->documentList(),
            'submissions' => $this->submissions()->orderBy('created_at')->get()->map(fn ($s) => [
                'id' => $s->id, 'revision' => $s->revision, 'createdAt' => $s->created_at->toIso8601String(),
            ])->all(),
        ]);
    }
}
