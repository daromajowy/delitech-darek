<?php

namespace App\Support;

final class HomeDevices
{
    /** Register stable device and channel IDs before validating ordinary scene/key bindings. */
    public static function validate(array $project, array $roomIds, array $circuits, array $targets, callable $addId, callable $text): array
    {
        if (! array_key_exists('homeDevices', $project)) {
            return [];
        }
        $devices = $project['homeDevices'];
        if (! is_array($devices) || ! array_is_list($devices) || count($devices) > 250) {
            ProjectPayload::fail('Nieprawidłowa lista urządzeń domu.');
        }
        $catalog = json_decode(file_get_contents(__DIR__.'/home-devices.json'), true, flags: JSON_THROW_ON_ERROR);
        $commands = [];
        $numbers = [];
        $meters = [];
        $sources = [];
        $scenes = array_diff_key($targets, $circuits);
        foreach ($devices as $device) {
            if (! is_array($device)) {
                ProjectPayload::fail('Nieprawidłowe urządzenie.');
            }
            $addId($device['id'] ?? null);
            $text($device, ['kind', 'name', 'code', 'location', 'manufacturer', 'model', 'gateway', 'connection',
                'notes', 'schedule', 'limits', 'priority', 'sourceId', 'restart']);
            $spec = $catalog[$device['kind']] ?? null;
            $code = $device['code'];
            if (! $spec || ! preg_match('/^U-[0-9]{2,6}$/D', $code) || isset($numbers[$code])) {
                ProjectPayload::fail('Nieprawidłowy rodzaj lub numer urządzenia.');
            }
            $numbers[$code] = (int) substr($code, 2);
            if (! is_int($device['boostMinutes'] ?? null) || $device['boostMinutes'] < 1 || $device['boostMinutes'] > 1440) {
                ProjectPayload::fail('Podaj czas przewietrzania od 1 do 1440 minut.');
            }
            // Earlier project integrations can retain legacy room links until explicitly moved.
            if (in_array($device['kind'], ['alarm', 'monitoring', 'lan', 'wifi', 'tablet'], true)
                && (isset($device['locationRoomId']) || ! empty($device['roomIds']))) {
                ProjectPayload::fail('Integracja dotyczy całego projektu.');
            }
            if (array_key_exists('tabletFunctions', $device)) {
                $functions = $device['tabletFunctions'];
                if ($device['kind'] !== 'tablet' || ! is_array($functions) || ! array_is_list($functions)
                    || count($functions) > count($spec['functions'])) {
                    ProjectPayload::fail('Nieprawidłowy zakres sterowania z tabletu.');
                }
                $available = $spec['functions'];
                foreach ($functions as $function) {
                    if (! is_string($function) || ! isset($available[$function])) {
                        ProjectPayload::fail('Nieznana lub powtórzona funkcja tabletu.');
                    }
                    unset($available[$function]);
                }
            }
            if (isset($device['locationRoomId'])) {
                self::references([$device['locationRoomId']], $roomIds);
            }
            self::references($device['roomIds'] ?? null, $roomIds);
            self::references($device['circuitIds'] ?? null, $circuits);
            if ($device['sourceId'] !== '') {
                $sources[$device['id']] = $device['sourceId'];
            }
            $fields = $spec['channels'];
            $channels = $device['channels'] ?? null;
            if (! is_array($channels) || ! array_is_list($channels) || count($channels) !== count($fields)) {
                ProjectPayload::fail('Nieprawidłowa lista funkcji urządzenia.');
            }
            foreach ($channels as $channel) {
                if (! is_array($channel)) {
                    ProjectPayload::fail('Nieprawidłowa funkcja urządzenia.');
                }
                $addId($channel['id'] ?? null);
                $text($channel, ['key', 'access']);
                $field = $fields[$channel['key']] ?? null;
                unset($fields[$channel['key']]);
                $access = $channel['access'];
                $write = in_array($access, ['write', 'both'], true);
                $read = in_array($access, ['read', 'both'], true);
                if (! $field || (! $read && ! $write && ! in_array($access, ['pending', 'off'], true))
                    || ($write && ! isset($field['commands']))) {
                    ProjectPayload::fail('Nieobsługiwany sposób dostępu do funkcji urządzenia.');
                }
                if ($write) {
                    $commands[$channel['id']] = [...$field['commands'], 'Do ustalenia'];
                }
                if ($read && in_array($field['unit'] ?? '', ['kW', 'kWh'], true)) {
                    $meters[$channel['id']] = $device['id'];
                }
                if (array_key_exists('rule', $channel)) {
                    if (! $read || ! isset($field['limit'])) {
                        ProjectPayload::fail('Warunek wymaga odczytu pomiaru.');
                    }
                    self::rule($channel['rule'], $field, $scenes);
                }
            }
        }
        foreach ($sources as $owner => $id) {
            if (! isset($meters[$id]) || $meters[$id] === $owner) {
                ProjectPayload::fail('Źródło pomiaru wymaga odczytu innego urządzenia w tym projekcie.');
            }
        }
        $next = $project['nextHomeNumber'] ?? null;
        if (! is_int($next) || $next <= max([0, ...array_values($numbers)]) || $next > 1000000) {
            ProjectPayload::fail('Nieprawidłowa numeracja urządzeń domu.');
        }

        return $commands;
    }

    private static function references(mixed $ids, array $valid): void
    {
        if (! is_array($ids) || ! array_is_list($ids)) {
            ProjectPayload::fail('Nieprawidłowa lista powiązań urządzenia.');
        }
        foreach ($ids as $id) {
            if (! is_string($id) || ! isset($valid[$id])) {
                ProjectPayload::fail('Obwód lub strefa spoza projektu albo powtórzone powiązanie.');
            }
            unset($valid[$id]);
        }
    }

    public static function measurementCommands(array $project, array $commands): array
    {
        foreach ($project['homeDevices'] ?? [] as $device) {
            if ($device['kind'] === 'valve') {
                foreach ($device['channels'] as $channel) {
                    unset($commands[$channel['id']]);
                }
            }
        }
        foreach ($project['rooms'] as $room) {
            foreach ($room['circuits'] as $circuit) {
                if (($circuit['scope'] ?? 'knx') !== 'plan' && $circuit['kind'] === 'Klimat' && $circuit['control'] !== 'Do ustalenia') {
                    $settings = $circuit['control'] === 'Wentylacja'
                        ? ['Bieg 1', 'Bieg 2', 'Bieg 3']
                        : array_map(fn (int $value) => $value.'°C', range(10, 30));
                    $commands[$circuit['id']] = ['Komfort', 'Eco', ...$settings];
                }
            }
        }

        return $commands;
    }

    public static function validateMeasurements(array $detector, array $scenes, array $commands): void
    {
        foreach (['humidity' => 'humidity', 'temp' => 'temperature'] as $key => $kind) {
            if (! array_key_exists($key, $detector)) {
                continue;
            }
            if (! in_array($detector['kind'], ['multi', 'presence'], true)) {
                ProjectPayload::fail('Pomiary wymagają czujki obecności z obsługą temperatury lub wilgotności.');
            }
            $catalog ??= json_decode(file_get_contents(__DIR__.'/home-devices.json'), true, flags: JSON_THROW_ON_ERROR);
            self::rule($detector[$key], $catalog[$kind]['channels'][$key], $scenes, $commands);
        }
    }

    private static function rule(mixed $rule, array $field, array $scenes, array $commands = []): void
    {
        if (! is_array($rule) || ! is_string($rule['sceneId'] ?? null)
            || ($rule['sceneId'] !== '' && ! isset($scenes[$rule['sceneId']]))
            || ! in_array($rule['direction'] ?? null, ['above', 'below'], true)
            || ! in_array($rule['clear'] ?? null, ['keep', 'restore'], true)
            || ! is_int($rule['hold'] ?? null) || $rule['hold'] < 0 || $rule['hold'] > 86400) {
            ProjectPayload::fail('Nieprawidłowy warunek uruchomienia sceny.');
        }
        if (array_key_exists('command', $rule)) {
            $cmd = $rule['command'];
            if ($rule['sceneId'] !== '' || ! is_array($cmd) || ! is_string($cmd['target'] ?? null)
                || ! is_string($cmd['action'] ?? null) || $cmd['action'] === 'Do ustalenia'
                || ! in_array($cmd['action'], $commands[$cmd['target']] ?? [], true)
                || array_diff(array_keys($cmd), ['target', 'action', 'scope'])
                || (array_key_exists('scope', $cmd) && ($cmd['scope'] !== 'room' || $cmd['action'] !== 'Przewietrzanie'))) {
                ProjectPayload::fail('Wybierz dostępną funkcję pomiaru albo scenę.');
            }
        }
        [$min, $max] = $field['limit'];
        foreach (['threshold', 'hysteresis'] as $name) {
            $number = $rule[$name] ?? null;
            if ((! is_int($number) && ! is_float($number)) || ! is_finite($number)) {
                ProjectPayload::fail('Próg i histereza muszą być liczbami.');
            }
        }
        $threshold = $rule['threshold'];
        $delta = $rule['hysteresis'];
        if ($threshold < $min || $threshold > $max || $delta < 0 || $delta > $max - $min
            || ($field['unit'] === '0 / 1' && ($threshold != 1 || $delta != 0 || $rule['direction'] !== 'above'))) {
            ProjectPayload::fail('Nieprawidłowy próg lub histereza.');
        }
    }
}
