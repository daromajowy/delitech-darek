<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Models\Inquiry;
use App\Models\Project;
use App\Models\ProjectRevision;
use App\Models\ProjectSubmission;
use App\Models\User;
use App\Support\ArchitecturePayload;
use App\Support\ProjectPayload;
use App\Support\ProjectReview;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PlannerController extends Controller
{
    public function dispatch(Request $r): array|StreamedResponse
    {
        $action = $r->query('api');
        $methods = ['session' => 'GET', 'projects' => 'GET', 'project' => 'GET', 'save' => 'PUT',
            'account-logo' => 'PUT', 'account-studio' => 'PUT', 'restore' => 'POST',
            'review' => 'GET', 'review-action' => 'PUT',
            'project-access' => 'GET', 'set-project-access' => 'PUT',
            'training' => 'POST', 'feedback' => 'POST', 'upload' => 'POST', 'file' => 'GET', 'remove-file' => 'POST', 'submit' => 'POST',
            'submission' => 'GET', 'logout' => 'POST', 'revisions' => 'GET', 'revision' => 'GET'];
        abort_unless(is_string($action) && isset($methods[$action]), 404);
        abort_unless($r->method() === $methods[$action], 405);

        return match ($action) {
            'review', 'review-action' => ProjectReview::handle($r),
            'session' => ['csrf' => csrf_token(), 'workspace' => 'Delitech Automatyka', 'user' => $r->user()->only('id', 'name', 'email', 'role'),
                'trainingStep' => $r->user()->planner_training_step, 'studioDefaults' => $r->user()->planner_studio ?? []],
            'training' => $this->training($r),
            'account-logo' => $this->updateAccountLogo($r),
            'projects' => $this->projects($r),
            'account-studio' => $this->updateStudio($r),
            'restore' => $this->restore($r),
            'project' => ['project' => $this->project($r, $r->query('id'))->toPlanner()],
            'project-access' => $this->project($r, $r->query('id'))->plannerAccess($r->user()),
            'set-project-access' => $this->setProjectAccess($r),
            'save' => $this->save($r), 'upload' => $this->upload($r), 'file' => $this->file($r),
            'remove-file' => $this->detach($r), 'submit' => $this->submit($r),
            'submission' => $this->submission($r), 'logout' => $this->logout($r),
            'revisions' => ['revisions' => $this->project($r, $r->query('project'))->revisions()->leftJoin('users', 'users.id', '=', 'project_revisions.author_id')
                ->latest('revision')->get(['revision', 'project_revisions.created_at', 'author_id', 'users.name as author'])],
            'revision' => $this->revision($r),
            'feedback' => $this->feedback($r),
        };
    }

    private function projects(Request $request): array
    {
        $params = $request->validate(['q' => ['nullable', 'string', 'max:180'], 'page' => ['sometimes', 'integer', 'between:1,100000']]);
        $query = Project::accessibleTo($request->user())
            ->select(['id', 'name', 'studio', 'revision', 'updated_at'])->withCount('submissions');
        $term = trim($params['q'] ?? '');
        if ($term !== '') {
            $like = '%'.strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(fn ($q) => $q->whereRaw("name LIKE ? ESCAPE '!'", [$like])->orWhereRaw("studio LIKE ? ESCAPE '!'", [$like]));
        }
        // Older open editor tabs use the submission list instead of the count.
        if (! $request->boolean('summary')) {
            $query->with(['submissions' => fn ($q) => $q->select(['project_id', 'id', 'revision', 'created_at'])->oldest()]);
        }
        $page = $query->latest('updated_at')->orderBy('id')->simplePaginate(24);

        return ['projects' => $page->getCollection()->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'studio' => $p->studio, 'revision' => $p->revision,
            'updatedAt' => $p->updated_at->toIso8601String(), 'submissionCount' => (int) $p->submissions_count,
            ...($p->relationLoaded('submissions') ? ['submissions' => $p->submissions->map(fn ($s) => [
                'id' => $s->id, 'revision' => $s->revision, 'createdAt' => $s->created_at->toIso8601String(),
            ])] : []),
        ]), 'hasMore' => $page->hasMorePages(), 'page' => $page->currentPage()];
    }

    private function updateStudio(Request $request): array
    {
        abort_unless($request->isJson() && strlen($request->getContent()) <= 5000, 422);
        $fields = $request->validate([
            'studio' => ['present', 'nullable', 'string', 'max:180'],
            'contact' => ['present', 'nullable', 'string', 'max:180'],
            'email' => ['present', 'nullable', 'email', 'max:180'],
            'copy' => ['present', 'array', 'list', 'max:3'],
            'copy.*' => ['string', 'distinct', Rule::in(['studio', 'contact', 'email'])],
        ]);
        $user = $request->user();
        $user->planner_studio = $fields;
        $user->saveOrFail();

        return ['saved' => true];
    }

    private function restore(Request $request): array
    {
        $input = $request->validate(['version' => ['required', 'integer', 'min:1'], 'revision' => ['required', 'integer', 'min:1']]);

        return DB::transaction(function () use ($request, $input) {
            $project = $this->project($request, $request->input('project'), true);
            $this->assertRevision($project, $input['revision']);
            abort_unless($input['version'] < $project->revision, 422);
            $snapshot = $project->revisions()->where('revision', $input['version'])->firstOrFail()->payload;
            $files = $project->documents()->where('active', true)->get()->keyBy('id');
            foreach ($snapshot['attachments'] ?? [] as $attachment) {
                $file = $files->get($attachment['id']);
                abort_unless($file && Storage::disk('local')->exists($file->path), 422, 'Brakuje załącznika z tej wersji. Projekt pozostał bez zmian.');
            }
            $snapshot['attachments'] = $project->documentList();
            $snapshot['submissions'] = [];
            $snapshot['revision'] = $project->revision;
            foreach (['nextHomeNumber', 'nextAccessPointNumber', 'nextCameraNumber', 'nextPointNumber', 'nextCircuitNumber'] as $field) {
                if (isset($project->payload[$field]) && ($field !== 'nextHomeNumber' || isset($snapshot['homeDevices']))) {
                    $snapshot[$field] = max($snapshot[$field] ?? 0, $project->payload[$field]);
                }
            }
            abort_if(strlen(json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)) > 999900, 413);
            $this->applyPayload($project, $snapshot);

            return $this->record($project, $request->user());
        });
    }

    /** @return array{saved: bool} */
    private function updateAccountLogo(Request $request): array
    {
        abort_if(strlen($request->getContent()) > 81000, 413);
        abort_unless($request->isJson(), 422);
        $input = $request->json()->all();
        if ($input === ['remove' => true]) {
            $logo = null;
        } elseif (array_keys($input) === ['studioLogo']) {
            $logo = $input['studioLogo'];
            ProjectPayload::validateStudioLogo($logo);
        } else {
            ProjectPayload::fail('Wybierz logo pracowni lub usuń obecne.');
        }
        $user = $request->user();
        $user->planner_studio_logo = $logo;
        $user->saveOrFail();

        return ['saved' => true];
    }

    /** @return array{first: bool, step: int} */
    private function training(Request $request): array
    {
        abort_unless($request->isJson(), 422);
        $input = $request->validate([
            'action' => ['required', Rule::in(['begin', 'save'])],
            'step' => ['required_if:action,save', 'integer', 'between:0,22'],
        ]);
        $account = DB::table('users')->where('id', $request->user()->getKey());
        if ($input['action'] === 'begin') {
            // Only the first editor tab can claim the automatic walkthrough.
            $first = (clone $account)->whereNull('planner_training_step')->update(['planner_training_step' => 0]);

            return ['first' => $first === 1, 'step' => (int) $account->value('planner_training_step')];
        }

        $account->update(['planner_training_step' => $input['step']]);

        return ['first' => false, 'step' => (int) $input['step']];
    }

    /** @return array{reference: string} */
    private function feedback(Request $r): array
    {
        abort_unless($r->isJson() && $r->allFiles() === [], 422);
        abort_if(strlen($r->getContent()) > 24000, 413);
        $data = $r->validate([
            'id' => ['required', 'uuid'],
            'kind' => ['required', 'string', Rule::in(array_keys(Inquiry::PLANNER_KINDS))],
            'step' => ['required', 'string', Rule::in(['Start', 'Przestrzeń', 'Funkcje i sceny', 'Sterowanie', 'Działanie domu', 'Podsumowanie'])],
            'description' => ['required', 'string', 'min:5', 'max:2000', 'regex:/\S/u'],
        ]);
        $userId = $r->user()->id;
        $payload = ['author_id' => $userId, 'step' => $data['step'], 'description' => trim($data['description'])];
        // One reference per author and draft, even if a response was lost in transit.
        $reference = 'KNX-'.strtoupper(substr(hash('sha256', $userId.':'.$data['id']), 0, 16));
        $record = Inquiry::where('reference', $reference)->first();
        if (! $record) {
            $key = 'planner-feedback:'.$userId;
            abort_if(RateLimiter::tooManyAttempts($key, 10), 429);
            RateLimiter::hit($key, 3600);
            $record = Inquiry::createOrFirst(['reference' => $reference], [
                'kind' => $data['kind'], 'payload' => $payload, 'files' => [],
            ]);
        }
        abort_if($record->kind !== $data['kind'] || $record->payload !== $payload, 409);

        return ['reference' => $record->reference];
    }

    private function project(Request $r, mixed $id, bool $lock = false): Project
    {
        ProjectPayload::identifier($id);
        $query = Project::accessibleTo($r->user())->whereKey($id);

        return ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
    }

    private function setProjectAccess(Request $r): array
    {
        $id = $r->input('id');
        ProjectPayload::identifier($id);

        return DB::transaction(function () use ($r, $id) {
            $project = Project::where('owner_id', $r->user()->id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_unless($r->user()->can('share', $project), 403);
            $allow = $r->input('allow');
            $version = $r->input('version');
            abort_unless(is_bool($allow) && is_int($version) && $version >= 0, 422, 'Nieprawidłowa decyzja o dostępie.');
            abort_unless($version === (int) $project->backoffice_access_version, 409, 'Dostęp zmieniono w innym oknie. Sprawdź aktualny stan.');
            if ($allow !== ($project->backoffice_shared_at !== null)) {
                $project->backoffice_shared_at = $allow ? now() : null;
                $project->backoffice_access_version++;
                $project->save();
            }

            return $project->plannerAccess($r->user());
        });
    }

    private function assertRevision(Project $p, mixed $revision): void
    {
        abort_unless(is_numeric($revision) && (string) (int) $revision === (string) $revision && $p->revision === (int) $revision,
            409, 'Ktoś zapisał nowszą wersję. Pobierz kopię JSON swoich zmian i otwórz projekt ponownie.');
    }

    private function record(Project $p, User $user): array
    {
        $p->revision++;
        $p->save();
        $payload = $p->toPlanner();
        $p->revisions()->create(['revision' => $p->revision, 'author_id' => $user->id, 'payload' => $payload, 'created_at' => now()]);
        $old = $p->revisions()->orderByDesc('revision')->skip(30)->take(1000)->pluck('id');
        if ($old->isNotEmpty()) {
            ProjectRevision::whereIn('id', $old)->delete();
        }

        return ['project' => $payload];
    }

    private function save(Request $r): array
    {
        abort_if(strlen($r->getContent()) > 1000000, 413, 'Projekt jest zbyt duży.');
        $data = $r->json()->all();
        ProjectPayload::identifier($data['id'] ?? null);

        return DB::transaction(function () use ($r, $data) {
            // Serialize creation quotas with other writes from the same owner.
            $account = User::whereKey($r->user()->id)->lockForUpdate()->firstOrFail();
            $p = Project::whereKey($data['id'])->lockForUpdate()->first();
            if ($p) {
                abort_unless($p->canEdit($r->user()), 404);
                $this->assertRevision($p, $data['revision'] ?? null);
            } else {
                abort_unless(($data['revision'] ?? null) === 0, 409, 'Projekt nie istnieje.');
                abort_if(Project::where('owner_id', $r->user()->id)->count() >= 100, 422, 'Limit 100 projektów.');
                $p = new Project(['id' => $data['id'], 'owner_id' => $r->user()->id, 'revision' => 0]);
                if (! array_key_exists('studioLogo', $data) && $account->planner_studio_logo !== null) {
                    $data['studioLogo'] = $account->planner_studio_logo;
                    abort_if(strlen(json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)) > 999900,
                        413, 'Projekt z domyślnym logo jest za duży. Wybierz mniejsze logo w ustawieniach konta.');
                }
            }
            // Attachment identities and immutable submissions are always server-owned.
            $data['attachments'] = $p->exists ? $p->documentList() : [];
            $data['submissions'] = [];
            $this->applyPayload($p, $data);

            return $this->record($p, $r->user());
        });
    }

    private function applyPayload(Project $p, array $data): void
    {
        ProjectPayload::validate($data, $p->payload['points'] ?? []);
        $p->name = trim($data['name']);
        $p->studio = $data['studio'];
        $p->payload = collect($data)->except(['attachments', 'submissions', 'owner_id', 'revision', 'updatedAt',
            'backoffice_shared_at', 'backoffice_access_version', 'backofficeAccess', 'projectAccess', 'members', 'ownerId'])->all();
    }

    private function upload(Request $r): array
    {
        $r->validate(['file' => ['required', 'file', 'max:12288', 'mimetypes:application/pdf,image/jpeg,image/png']]);
        ProjectPayload::identifier($r->query('id'));
        $file = $r->file('file');
        $mime = $file->getMimeType();
        if ($mime === 'application/pdf') {
            $handle = fopen($file->getRealPath(), 'rb');
            $magic = fread($handle, 5);
            fclose($handle);
            abort_unless($magic === '%PDF-', 422, 'Nieprawidłowy plik PDF.');
        } else {
            $info = @getimagesize($file->getRealPath());
            abort_unless($info && $info[0] * $info[1] <= 40000000, 422, 'Obraz może mieć najwyżej 40 megapikseli.');
        }
        $stored = null;
        try {
            return DB::transaction(function () use ($r, $file, $mime, &$stored) {
                $p = $this->project($r, $r->query('project'), true);
                $this->assertRevision($p, $r->input('revision'));
                abort_if($p->documents()->where('active', true)->count() >= 20, 422, 'Limit 20 dokumentów w projekcie.');
                abort_if($p->documents()->sum('size') + $file->getSize() > 256 * 1024 * 1024, 422, 'Limit 256 MB dokumentów projektu.');
                abort_if(Document::whereKey($r->query('id'))->exists(), 409, 'Dokument o tym identyfikatorze już istnieje.');
                $stored = $file->storeAs('projects/'.$p->id, $r->query('id'), 'local');
                abort_unless($stored, 500, 'Nie udało się zapisać pliku.');
                $p->documents()->create(['id' => $r->query('id'), 'name' => mb_substr(preg_replace('/[\x00-\x1f\x7f\/\\\\]/u', '_', $file->getClientOriginalName()), 0, 240),
                    'path' => $stored, 'size' => $file->getSize(), 'mime' => $mime]);

                return $this->record($p, $r->user());
            });
        } catch (\Throwable $error) {
            if ($stored) {
                Storage::disk('local')->delete($stored);
            } throw $error;
        }
    }

    private function file(Request $r): StreamedResponse
    {
        $p = $this->project($r, $r->query('project'));
        ProjectPayload::identifier($r->query('id'));
        $d = $p->documents()->findOrFail($r->query('id'));
        abort_unless($d->active || $p->submissions()->get()->contains(fn ($s) => in_array($d->id, array_column($s->payload['attachments'] ?? [], 'id'), true)), 404);

        return Storage::disk('local')->response($d->path, $d->name, ['Content-Type' => $d->mime, 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'], 'attachment');
    }

    private function detach(Request $r): array
    {
        ProjectPayload::identifier($r->input('id'));

        return DB::transaction(function () use ($r) {
            $p = $this->project($r, $r->input('project'), true);
            $this->assertRevision($p, $r->input('revision'));
            $d = $p->documents()->where('active', true)->findOrFail($r->input('id'));
            $d->update(['active' => false]);
            $data = $p->payload;
            if (isset($data['floors'])) {
                foreach ($data['floors'] as &$floor) {
                    if (($floor['plan']['documentId'] ?? null) === $d->id) {
                        unset($floor['plan']);
                    }
                }
                unset($floor);
            }
            foreach ($data['rooms'] as &$room) {
                foreach ($room['circuits'] as &$circuit) {
                    if (($circuit['placement']['documentId'] ?? null) === $d->id) {
                        unset($circuit['placement'], $circuit['extraPlacements']);
                    }
                }
                unset($circuit);
                if (($room['planArea']['documentId'] ?? null) === $d->id) {
                    unset($room['planArea']);
                }
            }
            unset($room);
            foreach ($data['homeDevices'] ?? [] as $index => $device) {
                foreach (['accessPoints', 'cameras'] as $group) {
                    foreach ($device[$group] ?? [] as $n => $pin) {
                        if (($pin['placement']['documentId'] ?? null) === $d->id) {
                            unset($data['homeDevices'][$index][$group][$n]['placement']);
                        }
                    }
                }
                if (($device['placement']['documentId'] ?? null) === $d->id) {
                    unset($data['homeDevices'][$index]['placement']);
                }
            }
            foreach ($data['points'] as &$pt) {
                if (($pt['placement']['documentId'] ?? null) === $d->id) {
                    unset($pt['placement']);
                }
                if (($pt['photoId'] ?? null) === $d->id) {
                    unset($pt['photoId']);
                }
            }
            unset($pt);
            ArchitecturePayload::detach($data, $d->id);
            if (($data['planView']['documentId'] ?? null) === $d->id) {
                unset($data['planView']);
            }
            $p->payload = $data;

            return $this->record($p, $r->user());
        });
    }

    private function submit(Request $r): array
    {
        abort_unless($r->input('consent') === true, 422, 'Potwierdź przekazanie briefu.');
        ProjectPayload::identifier($r->input('submissionId'));

        return DB::transaction(function () use ($r) {
            $p = $this->project($r, $r->input('id'), true);
            abort_if($r->user()->isAdmin() && $p->owner_id !== $r->user()->id, 403, 'Dostęp do edycji nie obejmuje przekazania briefu za projektanta.');
            $existing = $p->submissions()->find($r->input('submissionId'));
            if ($existing) {
                return ['project' => $p->toPlanner()];
            }
            $this->assertRevision($p, $r->input('revision'));
            abort_if(ProjectSubmission::whereKey($r->input('submissionId'))->exists(), 409);
            $p->submissions()->create(['id' => $r->input('submissionId'), 'revision' => $p->revision, 'payload' => $p->toPlanner(), 'author_id' => $r->user()->id, 'created_at' => now()]);
            $p->status = 'submitted';

            return $this->record($p, $r->user());
        });
    }

    private function submission(Request $r): array
    {
        ProjectPayload::identifier($r->query('id'));
        $p = $this->project($r, $r->query('project'));

        return ['project' => $p->submissions()->findOrFail($r->query('id'))->payload];
    }

    private function revision(Request $r): array
    {
        $r->validate(['revision' => ['required', 'integer', 'min:1']]);
        $p = $this->project($r, $r->query('project'));

        return ['project' => $p->revisions()->where('revision', $r->query('revision'))->firstOrFail()->payload];
    }

    private function logout(Request $r): array
    {
        Auth::logout();
        $r->session()->invalidate();
        $r->session()->regenerateToken();

        return ['ok' => true];
    }
}
