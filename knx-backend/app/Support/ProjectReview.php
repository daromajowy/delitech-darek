<?php

namespace App\Support;

use App\Models\Project;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ProjectReview
{
    /** Comments and grants never travel in the editable project or a restored version. */
    public static function handle(Request $request): array
    {
        $id = ProjectPayload::identifier($request->query('project'));
        $actor = $request->user();

        return DB::transaction(function () use ($id, $actor, $request) {
            $project = Project::whereKey($id)->lockForUpdate()->firstOrFail();
            $owner = $project->owner_id === $actor->id;
            $query = DB::table('project_reviews')->where('project_id', $id);
            $mine = (clone $query)->where('reviewer_id', $actor->id);
            abort_unless($owner || ($actor->active && $actor->role === 'member' && $mine->exists() && ! $project->canEdit($actor)), 404);
            $points = self::points($project->payload);
            if ($request->isMethod('put')) {
                abort_unless($request->input('revision') === $project->revision, 409, 'Projekt został zmieniony. Odśwież uzgodnienia.');
                $op = $request->input('action');
                if ($owner) {
                    abort_unless(in_array($op, ['grant', 'revoke'], true), 403);
                    if ($op === 'grant') {
                        $request->validate(['email' => 'required|string|email|max:254']);
                        $user = User::where('email', strtolower(trim($request->input('email'))))->where('active', true)->where('role', 'member')->first();
                        abort_unless($user && $user->id !== $actor->id && ! $project->canEdit($user), 422, 'Wskaż aktywne konto projektanta bez dostępu do edycji.');
                        abort_if((clone $query)->count() >= 10, 422, 'Limit 10 osób do uzgodnień.');
                        if (! (clone $query)->where('reviewer_id', $user->id)->exists()) {
                            DB::table('project_reviews')->insert(['project_id' => $id, 'reviewer_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);
                        }
                    } else {
                        $request->validate(['reviewer' => 'required|integer']);
                        (clone $query)->where('reviewer_id', $request->input('reviewer'))->delete();
                    }
                } elseif ($op === 'accept') {
                    abort_if(! $points, 422, 'Brak punktów do zatwierdzenia.');
                    $mine->update(['accepted_revision' => $project->revision, 'accepted_at' => now(), 'updated_at' => now()]);
                } elseif ($op === 'comment') {
                    $v = $request->validate(['key' => 'required|string|max:90', 'text' => 'required|string|max:600']);
                    abort_unless(isset($points[$v['key']]) && trim($v['text']) !== '', 422);
                    $comments = json_decode((clone $mine)->value('comments') ?? '[]', true);
                    abort_if(count($comments) >= 200, 422, 'Limit 200 komentarzy.');
                    $comments[] = ['key' => $v['key'], 'text' => trim($v['text']), 'revision' => $project->revision,
                        'version' => self::version($points[$v['key']]), 'date' => now()->toIso8601String()];
                    $mine->update(['comments' => json_encode($comments, JSON_THROW_ON_ERROR), 'accepted_revision' => null, 'accepted_at' => null, 'updated_at' => now()]);
                } else {
                    abort(403);
                }
            }
            $rows = ($owner ? $query : $mine)->join('users', 'users.id', '=', 'reviewer_id')->get(['reviewer_id', 'email', 'comments', 'accepted_revision', 'accepted_at']);
            $reviews = [];
            foreach ($rows as $row) {
                $comments = [];
                foreach (json_decode($row->comments ?? '[]', true) as $comment) {
                    $comment['outdated'] = ! isset($points[$comment['key']]) || $comment['version'] !== self::version($points[$comment['key']]);
                    unset($comment['version']);
                    $comments[] = $comment;
                }
                $reviews[] = ['reviewer' => $row->reviewer_id, 'email' => $row->email, 'comments' => $comments, 'accepted' => $row->accepted_revision, 'at' => $row->accepted_at];
            }

            // Keep historical fields for comment versioning only.
            foreach ($points as $key => $point) {
                unset($points[$key]['wall'], $points[$key]['phase'], $points[$key]['offset']);
            }

            return ['owner' => $owner, 'name' => $project->name, 'revision' => $project->revision, 'items' => array_values($points), 'reviews' => $reviews];
        });
    }

    private static function version(array $item): string
    {
        return hash('sha256', json_encode($item, JSON_THROW_ON_ERROR));
    }

    /** @return array{boundary: int, from: string, distance: float}|null */
    private static function dimension(array $detail, ?array $area, ?array $position, ?array $scale): ?array
    {
        if (! isset($detail['boundary'], $detail['dimension'], $detail['offset']) || ! $area || ! $position || ! $scale
            || $position['documentId'] !== $area['documentId'] || $position['page'] !== $area['page']) {
            return null;
        }
        $edge = (int) substr($detail['boundary'], 5);
        $vertices = $area['vertices'] ?? [
            ['x' => $area['x'], 'y' => $area['y']],
            ['x' => $area['x'] + $area['width'], 'y' => $area['y']],
            ['x' => $area['x'] + $area['width'], 'y' => $area['y'] + $area['height']],
            ['x' => $area['x'], 'y' => $area['y'] + $area['height']],
        ];
        $size = count($vertices);
        if (! isset($vertices[$edge])) {
            return null;
        }
        // Match clockwiseVertices on the plan, preserving the first corner.
        $signed = 0;
        foreach ($vertices as $index => $vertex) {
            $next = $vertices[($index + 1) % $size];
            $signed += $vertex['x'] * $next['y'] - $next['x'] * $vertex['y'];
        }
        if ($signed < 0) {
            $vertices = [$vertices[0], ...array_reverse(array_slice($vertices, 1))];
        }
        $pixels = static fn (array $a, array $b): float => hypot(($a['x'] - $b['x']) * $scale['width'], ($a['y'] - $b['y']) * $scale['height']);
        $base = $pixels($scale['a'], $scale['b']);
        if ($base <= 0) {
            return null;
        }
        $length = round($pixels($vertices[$edge], $vertices[($edge + 1) % $size]) * $scale['cm'] / $base, 1);
        $offset = (float) $detail['offset'];
        if ($length <= 0 || $offset < 0 || $offset > $length) {
            return null;
        }

        return ['boundary' => $edge + 1, 'from' => $detail['dimension'],
            'distance' => $detail['dimension'] === 'B' ? round($length - $offset, 1) : $offset];
    }

    /** Explicit projection only. Never return the raw payload, notes, attachments or contact fields. */
    private static function points(array $p): array
    {
        $a = $p['architecture'] ?? [];
        $details = array_column($a['details'] ?? [], null, 'key');
        $walls = array_column($a['walls'] ?? [], 'name', 'id');
        $rooms = array_column($p['rooms'], null, 'id');
        $scales = [];
        foreach ($a['scales'] ?? [] as $scale) {
            $scales[$scale['documentId']][$scale['page']] = $scale;
        }
        $out = [];
        $add = function (string $key, string $roomId, array $row, ?array $pos, string $code, mixed $height = null) use (&$out, $rooms, $details, $walls, $scales): void {
            $d = $details[$key] ?? [];
            if (! isset($rooms[$roomId])) {
                return;
            }
            $room = $rooms[$roomId];
            $out[$key] = ['key' => $key, 'name' => (string) ($row['name'] ?? ''), 'room' => ($room['floor'] ?? '').' · '.$room['name'],
                'code' => $code, 'height' => $height ?? $d['height'] ?? null, 'wall' => $walls[$d['wall'] ?? ''] ?? null,
                'offset' => $d['offset'] ?? null, 'phase' => $d['phase'] ?? 'Nowe', 'x' => $pos['x'] ?? null, 'y' => $pos['y'] ?? null,
                'sheet' => $pos ? substr(hash('sha256', $pos['documentId'].'/'.$pos['page']), 0, 16) : null];
            if (isset($d['boundary']) && $pos) {
                $scale = $scales[$pos['documentId']][$pos['page']] ?? null;
                $out[$key] += self::dimension($d, $room['planArea'] ?? null, $pos, $scale) ?? [];
            }
        };
        foreach ($rooms as $room) {
            foreach ($room['circuits'] as $c) {
                $code = isset($c['planNumber']) ? ((($c['scope'] ?? '') === 'plan' ? 'I-' : 'O-')).str_pad((string) $c['planNumber'], 2, '0', STR_PAD_LEFT) : '';
                $add($c['id'], $room['id'], $c, $c['placement'] ?? null, $code, $c['details']['height'] ?? null);
                foreach ($c['extraPlacements'] ?? [] as $index => $pos) {
                    $add($c['id'].'.'.($index + 2), $room['id'], $c, $pos, $code.'.'.($index + 2));
                }
            }
        }
        foreach ($p['points'] as $pt) {
            $add($pt['id'], $pt['roomId'], $pt, $pt['placement'] ?? null, $pt['code'] ?? '', $pt['height'] ?? null);
        }

        return $out;
    }
}
