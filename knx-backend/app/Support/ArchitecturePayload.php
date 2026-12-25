<?php

namespace App\Support;

final class ArchitecturePayload
{
    private static function check(bool $valid): void
    {
        if (! $valid) {
            ProjectPayload::fail('Sprawdź wymiary, odniesienia do rysunków i punkty pomieszczeń.');
        }
    }

    private static function number(mixed $n, float $min = 0, float $max = 1000000): bool
    {
        return (is_int($n) || is_float($n)) && is_finite($n) && $n >= $min && $n <= $max;
    }

    private static function coord(mixed $v): void
    {
        self::check(is_array($v) && self::number($v['x'] ?? null, 0, 1) && self::number($v['y'] ?? null, 0, 1));
    }

    private static function fields(array $o, string $required, string $optional = ''): void
    {
        $required = explode(' ', $required);
        self::check(! array_diff($required, array_keys($o)) && ! array_diff(array_keys($o), [...$required, ...explode(' ', $optional)]));
    }

    public static function validate(array $p): void
    {
        if (! array_key_exists('architecture', $p)) {
            return;
        }
        $a = $p['architecture'];
        self::check(is_array($a));
        $groups = 'walls nodes scales fixtures measurements details tasks';
        self::fields($a, $groups, 'next hidden');
        self::check(! isset($a['next']) || is_int($a['next']) && self::number($a['next']));
        if (isset($a['hidden'])) {
            self::check(is_array($a['hidden']) && array_is_list($a['hidden']) && count($a['hidden']) <= 30 && count($a['hidden']) === count(array_filter($a['hidden'], 'is_string')));
        }
        $files = array_column($p['attachments'] ?? [], 'mime', 'id');
        $plan = function (mixed $v) use ($files) {
            self::check(is_array($v) && is_string($v['documentId'] ?? null) && ($files[$v['documentId']] ?? null) === 'application/pdf' && is_int($v['page'] ?? null) && self::number($v['page'], 1, 200));
        };
        $axis = function (mixed $v, bool $dimensions = true) use ($plan) {
            $plan($v);
            if ($dimensions) {
                self::check(self::number($v['width'] ?? null, .001) && self::number($v['height'] ?? null, .001));
            }
            self::coord($v['a'] ?? null);
            self::coord($v['b'] ?? null);
            self::check(hypot($v['b']['x'] - $v['a']['x'], $v['b']['y'] - $v['a']['y']) > .000001);
        };
        $rooms = array_column($p['rooms'], null, 'id');
        $keys = [];
        $positions = [];
        $lights = [];
        foreach ($rooms as $r) {
            foreach ($r['circuits'] as $c) {
                $keys[$c['id']] = $r['id'];
                $positions[$c['id']] = $c['placement'] ?? null;
                if ($c['kind'] === 'Oświetlenie') {
                    $lights[$c['id']] = true;
                }
                foreach ($c['extraPlacements'] ?? [] as $index => $pos) {
                    $keys[$c['id'].'.'.($index + 2)] = $r['id'];
                    $positions[$c['id'].'.'.($index + 2)] = $pos;
                }
            }
        }
        foreach ($p['points'] as $pt) {
            $keys[$pt['id']] = $pt['roomId'];
            $positions[$pt['id']] = $pt['placement'] ?? null;
        }
        foreach ($p['homeDevices'] ?? [] as $device) {
            $keys[$device['id']] = $device['locationRoomId'] ?? '';
            $positions[$device['id']] = $device['placement'] ?? null;
            foreach ([...$device['accessPoints'] ?? [], ...$device['cameras'] ?? []] as $pin) {
                $keys[$pin['id']] = '';
                $positions[$pin['id']] = $pin['placement'] ?? null;
            }
        }
        $ids = $keys;
        $pages = [];
        $walls = [];
        $fixtures = [];
        $details = [];
        foreach (explode(' ', $groups) as $group) {
            self::check(is_array($a[$group]) && array_is_list($a[$group]) && count($a[$group]) <= 5000);
            foreach ($a[$group] as $v) {
                self::check(is_array($v));
                if (! in_array($group, ['scales', 'details'], true)) {
                    $id = ProjectPayload::identifier($v['id'] ?? null);
                    self::check(! isset($ids[$id]));
                    $ids[$id] = true;
                }
                if (in_array($group, ['walls', 'nodes', 'measurements'], true)) {
                    self::check(is_string($v['roomId'] ?? null) && isset($rooms[$v['roomId']]));
                }
                foreach ($v as $field => $value) {
                    if (in_array($field, ['a', 'b', 'axis', 'placement', 'previous', 'background', 'end', 'parts', 'edgePair'], true)) {
                        self::check(is_array($value));

                        continue;
                    }
                    if (in_array($field, ['page', 'cm', 'width', 'length', 'height', 'offset', 'angle', 'depth', 'manual', 'xCm', 'yCm'], true)) {
                        self::check(self::number($value));
                    } elseif (in_array($field, ['check', 'done', 'checked'], true)) {
                        self::check(is_bool($value));
                    } else {
                        self::check(is_string($value) && mb_strlen($value) <= 600);
                    }
                }
                if (isset($v['photoId'])) {
                    self::check(str_starts_with($files[$v['photoId']] ?? '', 'image/'));
                }
                switch ($group) {
                    case 'walls':
                        self::fields($v, 'id roomId name height length', 'axis background');
                        self::check($v['length'] > 0 && $v['height'] > 0);
                        if (isset($v['axis'])) {
                            $axis($v['axis']);
                        }
                        if (isset($v['background'])) {
                            $plan($v['background']);
                        }
                        $walls[$id] = $v;
                        break;
                    case 'scales':
                        self::fields($v, 'documentId page width height a b cm');
                        $axis($v);
                        $key = $v['documentId'].'/'.$v['page'];
                        self::check($v['cm'] > 0 && ! isset($pages[$key]));
                        $pages[$key] = $v;
                        break;
                    case 'measurements':
                        self::fields($v, 'id roomId documentId page a b label', 'manual checked');
                        $axis($v, false);
                        self::check(empty($v['checked']) || ($v['manual'] ?? 0) > 0);
                        break;
                    case 'nodes':
                        self::fields($v, 'id code roomId name kind placement', 'end target service who');
                        $plan($v['placement']);
                        self::coord($v['placement']);
                        if (isset($v['end'])) {
                            self::coord($v['end']);
                        }
                        if (isset($v['target'])) {
                            self::check(isset($lights[$v['target']]));
                        }
                        $keys[$id] = $v['roomId'];
                        break;
                    case 'fixtures':
                        self::fields($v, 'id symbol model finish kelvin power method', 'photoId');
                        $fixtures[$id] = true;
                        break;
                    case 'tasks':
                        self::fields($v, 'id key text who due done', 'photoId');
                        self::check(isset($keys[$v['key']]));
                        break;
                    case 'details':
                        self::fields($v, 'key', 'wall offset dimension boundary edgePair height origin reference phase previous family finish parts floor depth cover opening inserts fixtureId angle note check xCm yCm');
                        self::check(isset($keys[$v['key']]) && ! isset($details[$v['key']]));
                        $details[$v['key']] = true;
                        if (isset($v['wall'])) {
                            $w = $walls[$v['wall']] ?? null;
                            self::check($w && (! $keys[$v['key']] || $keys[$v['key']] === $w['roomId']) && ($v['offset'] ?? 0) <= $w['length']);
                        }
                        if (isset($v['dimension'])) {
                            self::check(in_array($v['dimension'], ['A', 'B'], true) && isset($v['offset']));
                            self::check(isset($v['wall']) !== isset($v['boundary']));
                        }
                        if (isset($v['boundary'])) {
                            self::check(isset($v['dimension']) && preg_match('/^edge:(0|[1-9][0-9]{0,2})$/D', $v['boundary']) === 1);
                        }
                        if (isset($v['edgePair'])) {
                            $pair = $v['edgePair'];
                            self::check(array_is_list($pair) && count($pair) === 2 && $pair[0] !== $pair[1]);
                            foreach ($pair as $edge) {
                                self::check(is_int($edge) && $edge >= 0 && $edge < 100);
                            }
                            self::check(! array_intersect(['wall', 'boundary', 'offset', 'dimension'], array_keys($v)));
                            $pos = $positions[$v['key']] ?? null;
                            self::coord($pos);
                            $plan($pos);
                            $scale = $pages[$pos['documentId'].'/'.$pos['page']] ?? null;
                            self::check(isset($scale));
                            $roomId = $keys[$v['key']];
                            if ($roomId !== '') {
                                $area = $rooms[$roomId]['planArea'] ?? null;
                                self::check(is_array($area) && self::offsets($pair, $area, $pos, $scale) !== null);
                            }
                        }
                        if (isset($v['fixtureId'])) {
                            self::check(isset($fixtures[$v['fixtureId']]));
                        }
                        if (isset($v['previous'])) {
                            $plan($v['previous']);
                            self::coord($v['previous']);
                        }
                        if (isset($v['phase'])) {
                            self::check(in_array($v['phase'], ['Nowe', 'Pozostaje', 'Do przeniesienia', 'Do usunięcia'], true));
                        }
                        if (isset($v['parts'])) {
                            self::check(array_is_list($v['parts']) && count($v['parts']) <= 40);
                            foreach ($v['parts'] as $t) {
                                self::check(is_array($t) && is_string($t['name'] ?? null) && is_string($t['sku'] ?? null) && mb_strlen($t['name']) <= 150 && mb_strlen($t['sku']) <= 150 && is_int($t['qty'] ?? null) && self::number($t['qty'], 1, 1000));
                            }
                        }
                        break;
                }
            }
        }
    }

    /** @return list<array{x: float|int, y: float|int}> */
    public static function outline(array $area): array
    {
        self::coord($area);
        self::check(self::number($area['width'] ?? null, 0, 1) && self::number($area['height'] ?? null, 0, 1));
        $vertices = $area['vertices'] ?? [
            ['x' => $area['x'], 'y' => $area['y']],
            ['x' => $area['x'] + $area['width'], 'y' => $area['y']],
            ['x' => $area['x'] + $area['width'], 'y' => $area['y'] + $area['height']],
            ['x' => $area['x'], 'y' => $area['y'] + $area['height']],
        ];
        self::check(is_array($vertices) && array_is_list($vertices) && count($vertices) >= 3 && count($vertices) <= 100);
        foreach ($vertices as $vertex) {
            self::coord($vertex);
        }
        $size = count($vertices);
        // Match clockwiseVertices on the plan, preserving the first corner.
        $signed = 0;
        foreach ($vertices as $index => $vertex) {
            $next = $vertices[($index + 1) % $size];
            $signed += $vertex['x'] * $next['y'] - $next['x'] * $vertex['y'];
        }
        if ($signed < 0) {
            $vertices = [$vertices[0], ...array_reverse(array_slice($vertices, 1))];
        }

        return $vertices;
    }

    /** @return list<array{boundary:int, distance:float}>|null */
    public static function offsets(array $pair, array $area, array $pos, array $scale): ?array
    {
        if (($area['documentId'] ?? null) !== $pos['documentId'] || ($area['page'] ?? null) !== $pos['page']) {
            return null;
        }
        $vertices = self::outline($area);
        $width = $scale['width'];
        $height = $scale['height'];
        $base = hypot(($scale['b']['x'] - $scale['a']['x']) * $width, ($scale['b']['y'] - $scale['a']['y']) * $height);
        if ($base <= 0) {
            return null;
        }
        $unit = $scale['cm'] / $base;
        $first = null;
        $marks = [];
        foreach ($pair as $edge) {
            if (! isset($vertices[$edge])) {
                return null;
            }
            $a = $vertices[$edge];
            $b = $vertices[($edge + 1) % count($vertices)];
            $dx = ($b['x'] - $a['x']) * $width * $unit;
            $dy = ($b['y'] - $a['y']) * $height * $unit;
            $length = hypot($dx, $dy);
            if ($length <= 0) {
                return null;
            }
            $nx = -$dy / $length;
            $ny = $dx / $length;
            if ($first && abs($first[0] * $ny - $first[1] * $nx) < 1e-7) {
                return null;
            }
            $first = [$nx, $ny];
            $x = ($pos['x'] - $a['x']) * $width * $unit;
            $y = ($pos['y'] - $a['y']) * $height * $unit;
            $gap = $x * $nx + $y * $ny;
            $along = $x * $ny - $y * $nx;
            if ($gap < -1e-7 || $along < -1e-7 || $along > $length + 1e-7) {
                return null;
            }
            $marks[] = ['boundary' => $edge + 1, 'distance' => max(0.0, round($gap, 1))];
        }

        return $marks;
    }

    public static function detach(array &$p, string $id): void
    {
        if (! isset($p['architecture'])) {
            return;
        }
        $a = &$p['architecture'];
        $gone = [];
        $placed = [];
        foreach ([...$p['points'], ...($p['homeDevices'] ?? [])] as $entry) {
            foreach ([$entry, ...($entry['accessPoints'] ?? []), ...($entry['cameras'] ?? [])] as $point) {
                if (isset($point['placement']) && $point['placement']['documentId'] !== $id) {
                    $placed[$point['id']] = true;
                }
            }
        }
        $empty = [];
        foreach ($a['nodes'] as $n) {
            if ($n['placement']['documentId'] === $id) {
                $gone[$n['id']] = true;
            }
        }
        foreach ($p['rooms'] as $r) {
            foreach ($r['circuits'] as $c) {
                if (! isset($c['placement'])) {
                    $empty[$c['id']] = true;
                } elseif ($c['placement']['documentId'] !== $id) {
                    $placed[$c['id']] = true;
                    foreach ($c['extraPlacements'] ?? [] as $index => $pos) {
                        $placed[$c['id'].'.'.($index + 2)] = true;
                    }
                }
            }
        }
        foreach (['nodes', 'measurements', 'scales', 'tasks', 'details', 'walls', 'fixtures'] as $group) {
            foreach ($a[$group] as $k => &$v) {
                foreach (['background', 'axis', 'previous'] as $field) {
                    if (($v[$field]['documentId'] ?? null) === $id) {
                        unset($v[$field]);
                    }
                }
                if (($v['photoId'] ?? null) === $id) {
                    unset($v['photoId']);
                }
                if (isset($v['edgePair']) && ! isset($placed[$v['key']])) {
                    unset($v['edgePair'], $v['origin']);
                }
                $parts = explode('.', $v['key'] ?? '');
                if (isset($gone[$v['id'] ?? $v['key'] ?? '']) || isset($gone[$v['key'] ?? '']) || ($v['documentId'] ?? null) === $id || (count($parts) > 1 && isset($empty[$parts[0]]))) {
                    unset($a[$group][$k]);
                }
            }
            unset($v);
            $a[$group] = array_values($a[$group]);
        }
    }
}
