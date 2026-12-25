<?php

namespace App\Support;

final class DaliPayload
{
    private static function number(mixed $n, int $min, int $max): bool
    {
        return is_int($n) && $n >= $min && $n <= $max;
    }

    /** @return array<string,array> */
    public static function validate(array $rooms): array
    {
        $targets = $groups = $addresses = [];
        foreach ($rooms as $room) {
            $lamps = [];
            foreach ($room['circuits'] as $c) {
                if ($c['control'] !== 'DALI' || $c['kind'] !== 'Oświetlenie') {
                    if (array_key_exists('dali', $c)) {
                        ProjectPayload::fail('Parametry DALI wymagają obwodu DALI.');
                    }

                    continue;
                }
                $d = $c['dali'] ?? ['type' => 'DT6', 'line' => 1];
                $targets[$c['id']] = $d;
                if (! is_array($d) || array_diff(array_keys($d), ['type', 'line', 'minK', 'maxK', 'addresses', 'group', 'members', 'hcl', 'day', 'night', 'diagnostics'])
                    || ! self::number($d['line'] ?? null, 1, 999)
                    || ! in_array($d['type'] ?? null, ['DT6', 'TW', 'RGB', 'RGBW'], true)
                    || ! is_bool($d['diagnostics'] ?? false) || ! is_bool($d['hcl'] ?? false)) {
                    ProjectPayload::fail('Nieprawidłowa konfiguracja DALI.');
                }
                $line = $d['line'];
                if ($d['type'] === 'TW') {
                    $low = $d['minK'] ?? 2700;
                    $high = $d['maxK'] ?? 6500;
                    if (! self::number($low, 1000, 19999) || ! self::number($high, $low + 1, 20000)
                        || ! self::number($d['day'] ?? 6, 0, 23) || ! self::number($d['night'] ?? 20, ($d['day'] ?? 6) + 1, 24)) {
                        ProjectPayload::fail('Nieprawidłowy zakres temperatury lub harmonogram HCL.');
                    }
                } elseif (array_intersect(['minK', 'maxK', 'day', 'night', 'hcl'], array_keys($d))) {
                    ProjectPayload::fail('Temperatura bieli wymaga DT8 Tunable White.');
                }
                if (array_key_exists('members', $d)) {
                    if (! self::number($d['group'] ?? null, 0, 15) || isset($groups[$line][$d['group']])
                        || ! is_array($d['members']) || ! array_is_list($d['members']) || count($d['members']) > 64
                        || isset($c['placement']) || isset($d['addresses']) || ($c['scope'] ?? '') === 'plan') {
                        ProjectPayload::fail('Nieprawidłowa lub powtórzona grupa DALI.');
                    }
                    $groups[$line][$d['group']] = true;

                    continue;
                }
                $count = max(1, (int) ($c['details']['fixtures'] ?? 1), 1 + count((array) ($c['extraPlacements'] ?? [])));
                if (isset($d['group']) || ! is_array($d['addresses'] ?? []) || ! array_is_list($d['addresses'] ?? [])
                    || count($d['addresses'] ?? []) > min(500, $count)) {
                    ProjectPayload::fail('Nieprawidłowa liczba adresów DALI.');
                }
                foreach ($d['addresses'] ?? [] as $address) {
                    if ($address === null) {
                        continue;
                    }
                    if (! self::number($address, 0, 63) || isset($addresses[$line][$address])) {
                        ProjectPayload::fail('Nieprawidłowy lub powtórzony adres DALI.');
                    }
                    $addresses[$line][$address] = true;
                }
                if (($c['scope'] ?? '') !== 'plan') {
                    $lamps[$c['id']] = $count;
                }
            }

            foreach ($room['circuits'] as $c) {
                $d = $c['dali'] ?? [];
                $seen = [];
                foreach ($d['members'] ?? [] as $m) {
                    if (! is_array($m) || count($m) !== 2 || ! is_string($m['target'] ?? null)
                        || ! isset($lamps[$m['target']]) || ! self::number($m['pin'] ?? null, 0, min(499, $lamps[$m['target']] - 1))
                        || isset($seen[$m['target']][$m['pin']])) {
                        ProjectPayload::fail('Nieprawidłowa oprawa w grupie DALI.');
                    }
                    $source = $targets[$m['target']];
                    if ($source['line'] !== $d['line'] || ($d['type'] !== 'DT6' && $source['type'] !== $d['type'])
                        || ($d['type'] === 'TW' && (($d['minK'] ?? 2700) < ($source['minK'] ?? 2700) || ($d['maxK'] ?? 6500) > ($source['maxK'] ?? 6500)))) {
                        ProjectPayload::fail('Grupa DALI wymaga jednej linii i zgodnego zakresu opraw.');
                    }
                    $seen[$m['target']][$m['pin']] = true;
                }
            }
        }

        return $targets;
    }

    public static function validateLook(array $command, array $targets): void
    {
        if (! array_key_exists('look', $command)) {
            return;
        }
        $v = $command['look'];
        $d = $targets[$command['target']] ?? null;
        if (! $d || ! is_array($v) || ! $v || array_diff(array_keys($v), ['kelvin', 'fade', 'color', 'white', 'automatic'])
            || in_array(null, $v, true) || ! self::number($v['fade'] ?? 0, 0, 3600)
            || (isset($v['kelvin']) && ($d['type'] !== 'TW' || ! self::number($v['kelvin'], $d['minK'] ?? 2700, $d['maxK'] ?? 6500)))
            || (isset($v['automatic']) && ($v['automatic'] !== true || empty($d['hcl']) || isset($v['kelvin'])))
            || (isset($v['color']) && (! in_array($d['type'], ['RGB', 'RGBW'], true) || ! is_string($v['color']) || ! preg_match('/^#[a-fA-F0-9]{6}$/D', $v['color'])))
            || (isset($v['white']) && ($d['type'] !== 'RGBW' || ! isset($v['color']) || ! self::number($v['white'], 0, 100)))) {
            ProjectPayload::fail('Parametry światła nie pasują do oprawy DALI.');
        }
    }
}
