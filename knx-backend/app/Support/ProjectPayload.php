<?php

namespace App\Support;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Validator;

final class ProjectPayload
{
    private const F50_DISPLAY = 'JUNG F50 z wyświetlaczem';

    private const F50_DISPLAY_KEYS = [4, 8];

    public static function fail(string $message): never
    {
        throw new HttpResponseException(response()->json(['error' => $message], 422));
    }

    public static function identifier(mixed $id): string
    {
        if (! is_string($id) || ! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D', $id)) {
            self::fail('Nieprawidłowy identyfikator.');
        }

        return $id;
    }

    public static function validateStudioLogo(mixed $logo): void
    {
        $prefix = 'data:image/png;base64,';
        $invalid = 'Wybierz prawidłowe logo pracowni.';
        if (! is_string($logo) || strlen($logo) > 80000 || ! str_starts_with($logo, $prefix)) {
            self::fail($invalid);
        }
        $bytes = base64_decode(substr($logo, strlen($prefix)), true);
        if (! $bytes || $prefix.base64_encode($bytes) !== $logo || ! str_ends_with($bytes, "IEND\xaeB\x60\x82")) {
            self::fail($invalid);
        }
        $info = @getimagesizefromstring($bytes);
        if (! $info || $info[2] !== IMAGETYPE_PNG || $info[0] < 1 || $info[0] > 640 || $info[1] < 1 || $info[1] > 200
            || (function_exists('imagecreatefromstring') && ! @imagecreatefromstring($bytes))) {
            self::fail($invalid);
        }
    }

    private static function details(mixed $values): void
    {
        if (! is_array($values) || count($values) > 65) {
            self::fail('Nieprawidłowe parametry instalacji.');
        }
        foreach ($values as $key => $value) {
            if (! is_string($key) || ! preg_match('/^[\pL][\pL\d ]{0,47}$/uD', $key)
                || in_array($key, ['constructor', 'prototype'], true) || ! is_string($value) || mb_strlen($value) > 150) {
                self::fail('Nieprawidłowe pole instalacji.');
            }
        }
        foreach (['fixtures' => 500, 'sockets' => 100, 'switched' => 100, 'height' => 10000, 'powerSockets' => 40, 'lan' => 48, 'supply' => 16] as $key => $limit) {
            $number = $values[$key] ?? '';
            $min = in_array($key, ['sockets', 'switched', 'fixtures'], true) ? 1 : 0;
            if ($number !== '' && (! ctype_digit($number) || (int) $number < $min || (int) $number > $limit)) {
                self::fail('Sprawdź liczbę punktów i wysokość montażu.');
            }
        }
        if ((int) ($values['switched'] ?? 0) > max(1, (int) ($values['sockets'] ?? 1))) {
            self::fail('Liczba gniazd sterowanych przekracza liczbę gniazd.');
        }
    }

    private static function wallSet(array $circuit, array $loads): void
    {
        $control = $circuit['control'];
        if (! in_array($control, ['Włącznik analogowy', 'Ramka wielokrotna'], true)) {
            if (array_key_exists('wallSet', $circuit)) {
                self::fail('Osprzęt przypisano do niewłaściwego punktu.');
            }

            return;
        }
        $set = $circuit['wallSet'] ?? null;
        $slots = $set['slots'] ?? null;
        $standalone = $control === 'Włącznik analogowy';
        if (($circuit['scope'] ?? null) !== 'plan' || $circuit['kind'] !== 'Pozostałe'
            || ! is_array($set) || array_diff(array_keys($set), ['direction', 'slots'])
            || ! in_array($set['direction'] ?? null, ['vertical', 'horizontal'], true)
            || ! is_array($slots) || ! array_is_list($slots)
            || ($standalone ? count($slots) !== 1 : (count($slots) < 2 || count($slots) > 5))) {
            self::fail('Sprawdź zakres i liczbę pól ramki.');
        }
        foreach ($slots as $slot) {
            $type = $slot['type'] ?? null;
            $double = in_array($type, ['Świecznikowy', 'Schodowy podwójny'], true);
            $switch = $double || in_array($type, ['Jednobiegunowy', 'Schodowy', 'Krzyżowy', 'Przycisk chwilowy', 'Roletowy'], true);
            if (! $switch && ($standalone || ! in_array($type, ['Gniazdo 230 V', 'RJ45', 'Podwójne RJ45', 'TV / SAT', 'USB', 'Zaślepka', 'Inny osprzęt'], true))) {
                self::fail('Nieznany mechanizm ramki.');
            }
            $allowed = ['type', 'label'];
            if ($switch) {
                $allowed[] = 'target';
            }
            if ($double) {
                $allowed[] = 'second';
                $allowed[] = 'target2';
            }
            if (array_diff(array_keys($slot), $allowed)) {
                self::fail('Nieprawidłowe ustawienia pola ramki.');
            }
            foreach ($slot as $key => $value) {
                if (! is_string($value) || mb_strlen($value) > 100) {
                    self::fail('Nieprawidłowy opis osprzętu.');
                }
                if (in_array($key, ['target', 'target2'], true) && ! isset($loads[$value])) {
                    self::fail('Włącznik analogowy wymaga obwodu poza KNX.');
                }
            }
        }
    }

    private static function validateZones(array $device, array $roomIds): void
    {
        if (! array_key_exists('zones', $device)) {
            return;
        }
        $zones = $device['zones'];
        $multi = $device['kind'] === 'ventilation' && ($device['details']['distribution'] ?? null) === 'Wielostrefowa';
        if (! in_array($device['kind'], ['ventilation', 'ac'], true) || ! is_array($zones) ||
            ! array_is_list($zones) || count($zones) > ($multi ? 100 : 1)) {
            self::fail('Nieprawidłowy podział na strefy.');
        }
        $seen = [];
        foreach ($zones as $zone) {
            if (! is_array($zone) || ! is_string($zone['name'] ?? null) || mb_strlen($zone['name']) > 80 ||
                ! is_array($zone['rooms'] ?? null) || ! array_is_list($zone['rooms'])) {
                self::fail('Nieprawidłowa strefa.');
            }
            foreach ($zone['rooms'] as $room) {
                if (! is_string($room) || ! isset($roomIds[$room]) || isset($seen[$room])) {
                    self::fail('Pokój nie istnieje lub należy do kilku stref jednej centrali.');
                }
                $seen[$room] = true;
            }
        }
    }

    private static function checkCabinet(array $item, array $cabinets): void
    {
        if (isset($item['cabinetId']) && (! is_string($item['cabinetId']) || ! isset($cabinets[$item['cabinetId']]) || isset($cabinets[$item['id']]))) {
            self::fail('Wybierz rozdzielnicę lub szafę RACK z tego projektu.');
        }
    }

    public static function validate(array $p, array $savedPoints = []): void
    {
        if (array_key_exists('studioLogo', $p)) {
            self::validateStudioLogo($p['studioLogo']);
        }
        Validator::make($p, [
            'floors' => ['sometimes', 'array'], 'floors.*' => ['array'],
            'floors.*.plan' => ['sometimes', 'array'],
            'rooms.*.floorId' => ['sometimes', 'string'],
            'rooms.*' => ['array'], 'rooms.*.circuits.*' => ['array'],
            'rooms.*.circuits.*.offPlan' => ['sometimes', 'boolean:strict'],
            'points.*.bindings.*.reserved' => ['sometimes', 'boolean:strict'],
            'rooms.*.circuits.*.placement' => ['sometimes', 'array'],
            'rooms.*.circuits.*.planNumber' => ['sometimes', 'integer:strict', 'between:1,999999', 'distinct'],
            'nextCircuitNumber' => ['sometimes', 'integer:strict', 'between:1,1000000'],
            'rooms.*.planArea' => ['sometimes', 'array'],
            'scenes.*.trial' => ['sometimes', 'array:testedAt,ok,stale,initial'],
            'scenes.*.trial.testedAt' => ['required_with:scenes.*.trial', 'integer:strict', 'between:1,8640000000000000'],
            'scenes.*.trial.ok' => ['required_with:scenes.*.trial', 'boolean:strict'],
            'scenes.*.trial.stale' => ['sometimes', 'boolean:strict'],
            'scenes.*.trial.initial' => ['sometimes', 'array', 'list', 'max:1000'],
            'scenes.*.roomId' => ['sometimes', 'string'],
            'scenes.*.roomIds' => ['sometimes', 'array'],
            'points.*' => ['array'], 'points.*.bindings.*' => ['array'],
            'points.*.bindings.*.hold' => ['sometimes', 'array'],
            'points.*.panelPages' => ['sometimes', 'array'],
            'points.*.panelPages.*' => ['array'],
            'points.*.detector' => ['sometimes', 'array'],
            'points.*.detector.rules' => ['sometimes', 'array'],
            'points.*.detector.rules.*' => ['array'],
            'points.*.detector.rules.*.actions' => ['sometimes', 'array'],
            'points.*.detector.rules.*.actions.*' => ['array'],
            'points.*.placement' => ['sometimes', 'array'],
            'points.*.placement.documentId' => ['sometimes', 'string'],
            'points.*.photoId' => ['sometimes', 'string'],
            'scenes.*' => ['array'], 'scenes.*.actions.*' => ['array'],
            'integrations.*' => ['array'], 'planView' => ['sometimes', 'array'],
            'planView.documentId' => ['sometimes', 'string'],
        ])->validate();
        self::identifier($p['id'] ?? null);
        if (array_key_exists('nextHomeNumber', $p) && ! array_key_exists('homeDevices', $p)) {
            self::fail('Brak listy urządzeń domu.');
        }
        foreach (['name', 'studio', 'contact', 'email', 'type', 'city', 'stage', 'date', 'budget', 'priority', 'notes'] as $key) {
            if (! isset($p[$key]) || ! is_string($p[$key]) || strlen($p[$key]) > ($key === 'notes' ? 12000 : 600)) {
                self::fail('Nieprawidłowe pole: '.$key);
            }
        }
        if (! trim($p['name'])) {
            self::fail('Podaj nazwę projektu.');
        }
        if (! isset($p['revision']) || ! is_int($p['revision']) || $p['revision'] < 0) {
            self::fail('Nieprawidłowa wersja.');
        }
        if (! array_key_exists('area', $p) || ($p['area'] !== null && (! is_numeric($p['area']) || $p['area'] < 0 || $p['area'] > 100000))) {
            self::fail('Nieprawidłowa powierzchnia.');
        }
        foreach (['scope' => 12, 'rooms' => 100, 'points' => 500, 'scenes' => 100, 'integrations' => 30] as $key => $limit) {
            if (! isset($p[$key]) || ! is_array($p[$key]) || ! array_is_list($p[$key]) || count($p[$key]) > $limit) {
                self::fail('Nieprawidłowa lista: '.$key);
            }
        }
        foreach ($p['scope'] as $v) {
            if (! is_string($v) || strlen($v) > 100) {
                self::fail('Nieprawidłowy zakres.');
            }
        }
        if (array_key_exists('brief', $p)) {
            self::details($p['brief']);
        }
        if (array_key_exists('work', $p)) {
            if (! is_array($p['work']) || array_diff(array_keys($p['work']), ['Wnętrza', 'Teren', 'Instalacje dodatkowe', 'Rozdzielnice', 'Szafy RACK'])) {
                self::fail('Nieprawidłowy zakres wyceny.');
            }
            foreach ($p['work'] as $assignments) {
                self::details($assignments);
                if (array_diff(array_keys($assignments), ['Projekt', 'Dostawa', 'Montaż', 'Okablowanie', 'Integracja'])) {
                    self::fail('Nieprawidłowy zakres odpowiedzialności.');
                }
            }
        }
        $cabinets = [];
        $ids = [];
        $roomIds = [];
        $manualLoads = [];
        $targets = [];
        $blinds = [];
        $addId = function ($id) use (&$ids) {
            self::identifier($id);
            if (isset($ids[$id])) {
                self::fail('Powtórzony identyfikator.');
            } $ids[$id] = true;
        };
        $text = function ($row, $keys) {
            foreach ($keys as $key) {
                if (! isset($row[$key]) || ! is_string($row[$key]) || strlen($row[$key]) > 12000) {
                    self::fail('Nieprawidłowe pole elementu: '.$key);
                }
            }
        };
        $floors = [];
        $floorNames = [];
        if (array_key_exists('floors', $p)) {
            if (! array_is_list($p['floors']) || count($p['floors']) > 100) {
                self::fail('Nieprawidłowa lista kondygnacji.');
            }
            foreach ($p['floors'] as $floor) {
                $addId($floor['id'] ?? null);
                $name = $floor['name'] ?? null;
                if (! is_string($name) || ! trim($name) || mb_strlen($name) > 100) {
                    self::fail('Nieprawidłowa nazwa kondygnacji.');
                }
                $key = mb_strtolower(trim($name));
                if (isset($floorNames[$key])) {
                    self::fail('Nazwy kondygnacji muszą być różne.');
                }
                $floorNames[$key] = true;
                $floors[$floor['id']] = $floor;
            }
        }
        foreach ($p['rooms'] as $r) {
            $addId($r['id'] ?? null);
            $roomIds[$r['id']] = true;
            $text($r, ['name', 'floor', 'notes']);
            if (isset($r['floorId']) && (! isset($floors[$r['floorId']]) || $r['floor'] !== $floors[$r['floorId']]['name'])) {
                self::fail('Pomieszczenie wskazuje nieprawidłową kondygnację.');
            }
            if (! array_key_exists('area', $r) || ($r['area'] !== null && (! is_numeric($r['area']) || $r['area'] < 0 || $r['area'] > 100000))) {
                self::fail('Nieprawidłowa powierzchnia pomieszczenia.');
            }
            if (! isset($r['circuits']) || ! is_array($r['circuits']) || count($r['circuits']) > 200) {
                self::fail('Za dużo obwodów.');
            }
            foreach ($r['circuits'] as $c) {
                $addId($c['id'] ?? null);
                $text($c, ['name', 'kind', 'control', 'priority', 'spec']);
                if (array_key_exists('details', $c)) {
                    self::details($c['details']);
                }
                $scope = $c['scope'] ?? 'knx';
                if (! in_array($scope, ['knx', 'integration', 'plan'], true)) {
                    self::fail('Nieprawidłowy zakres punktu.');
                }
                if ($scope === 'plan' && (in_array($c['kind'], ['Oświetlenie', 'Osłony'], true)
                    || in_array($c['control'], ['Wentylator kanałowy', 'Gniazdo ścienne', 'Gniazdo elewacyjne', 'Gniazdo ogrodowe'], true))) {
                    $manualLoads[$c['id']] = true;
                }
                $passive = in_array($c['control'], ['Rozdzielnica', 'Szafa RACK', 'Przyłącze', 'Przepust', 'Trasa teletechniczna',
                    'Punkt TV', 'RJ45', 'Głośnik', 'Para stereo', 'Subwoofer', 'Punkt sprzętowy'], true);
                if ($passive && $scope !== 'plan') {
                    self::fail('Punkt instalacyjny wymaga zakresu poza KNX.');
                }
                if (in_array($c['control'], ['Rozdzielnica', 'Szafa RACK'], true)) {
                    $cabinets[$c['id']] = true;
                }
                $readOnly = in_array($c['control'], ['Zbicie szyby', 'Tlenek węgla (CO)', 'Gaz ziemny', 'Gaz płynny (LPG)', 'Poziom zbiornika'], true)
                    || ($c['details']['write'] ?? null) === 'Nie'
                    || ($c['control'] === 'Przejście' && ($c['details']['write'] ?? null) !== 'Tak');
                if ($scope !== 'plan' && ! $readOnly) {
                    $targets[$c['id']] = true;
                }
                if ($c['kind'] === 'Osłony' && $c['control'] === 'Żaluzje z lamelami') {
                    $blinds[$c['id']] = true;
                }
            }
        }
        $dali = DaliPayload::validate($p['rooms']);
        $circuits = $targets;
        foreach ($p['scenes'] as $s) {
            $addId($s['id'] ?? null);
            $targets[$s['id']] = true;
        }
        $commands = HomeDevices::validate($p, $roomIds, $circuits, $targets, $addId, $text);
        $sceneIds = array_diff_key($targets, $circuits);
        $targets += $commands;
        $measurementCommands = HomeDevices::measurementCommands($p, $commands);
        // The first command is stored in the legacy fields. Extra commands belong to
        // a single press, never to a scene action or a detector reaction.
        $validateExtra = function (array $press, bool $isKey) use ($targets, $commands, $text, $dali) {
            DaliPayload::validateLook($press, $dali);
            if (! array_key_exists('extra', $press)) {
                return;
            }
            $extra = $press['extra'];
            if (! $isKey || ! is_array($extra) || ! array_is_list($extra) || count($extra) > 99
                || ($extra !== [] && $press['target'] === '')) {
                self::fail('Nieprawidłowa lista działań klawisza.');
            }
            $seen = [$press['target'] => true];
            foreach ($extra as $cmd) {
                if (! is_array($cmd) || count($cmd) !== (array_key_exists('look', $cmd) ? 3 : 2)) {
                    self::fail('Nieprawidłowe działanie klawisza.');
                }
                $text($cmd, ['target', 'action']);
                DaliPayload::validateLook($cmd, $dali);
                $target = $cmd['target'];
                if (! isset($targets[$target]) || isset($seen[$target])) {
                    self::fail('Powtórzony cel lub element spoza projektu.');
                }
                if (isset($commands[$target]) && ! in_array($cmd['action'], $commands[$target], true)) {
                    self::fail('Nieprawidłowe polecenie urządzenia domu.');
                }
                $seen[$target] = true;
            }
        };
        $bindings = function ($rows, bool $isKey = false) use ($addId, $text, &$targets, $commands, $validateExtra) {
            if (! is_array($rows) || ! array_is_list($rows) || count($rows) > 100) {
                self::fail('Nieprawidłowe przypisania.');
            }
            foreach ($rows as $b) {
                $addId($b['id'] ?? null);
                $text($b, ['target', 'action']);
                if ($b['target'] !== '' && ! isset($targets[$b['target']])) {
                    self::fail('Powiązanie wskazuje usunięty element.');
                }
                if (isset($commands[$b['target']]) && ! in_array($b['action'], $commands[$b['target']], true)) {
                    self::fail('Nieprawidłowe polecenie urządzenia domu.');
                }
                if (($b['reserved'] ?? false) && (! $isKey || $b['target'] !== '' || ! empty($b['extra']) || isset($b['hold']))) {
                    self::fail('Klawisz rezerwowy nie może mieć przypisanych działań.');
                }
                $validateExtra($b, $isKey);
                foreach (['label', 'notes'] as $field) {
                    if (isset($b[$field])) {
                        $text($b, [$field]);
                    }
                }
                if (isset($b['hold'])) {
                    if (! is_array($b['hold'])) {
                        self::fail('Nieprawidłowe długie naciśnięcie.');
                    }
                    $text($b['hold'], ['target', 'action']);
                    $validateExtra($b['hold'], $isKey);
                    if (isset($commands[$b['hold']['target']]) && ! in_array($b['hold']['action'], $commands[$b['hold']['target']], true)) {
                        self::fail('Nieprawidłowe polecenie urządzenia przy przytrzymaniu.');
                    }
                    if ($b['hold']['target'] !== '' && ! isset($targets[$b['hold']['target']])) {
                        self::fail('Nieprawidłowy cel długiego naciśnięcia.');
                    }
                }
            }
        };
        $attachments = array_column($p['attachments'] ?? [], null, 'id');
        ArchitecturePayload::validate($p);
        $codes = [];
        $plan = function ($pos) use ($attachments) {
            if (! is_array($pos) || ! is_string($pos['documentId'] ?? null) || ! isset($attachments[$pos['documentId']]) || $attachments[$pos['documentId']]['mime'] !== 'application/pdf') {
                self::fail('Punkt wymaga rzutu PDF należącego do projektu.');
            }
            if (! is_int($pos['page'] ?? null) || $pos['page'] < 1 || $pos['page'] > 200) {
                self::fail('Nieprawidłowa strona rzutu.');
            }
        };
        foreach ($floors as $floor) {
            if (isset($floor['plan'])) {
                $plan($floor['plan']);
            }
        }
        $position = function ($pos, bool $view = false) use ($plan) {
            $plan($pos);
            foreach ($view ? ['zoom', 'centerX', 'centerY'] : ['x', 'y'] as $field) {
                $n = $pos[$field] ?? null;
                if ((! is_int($n) && ! is_float($n)) || ! is_finite((float) $n)) {
                    self::fail('Nieprawidłowa pozycja na rzucie.');
                }
                if (! $view && ($n < 0 || $n > 1)) {
                    self::fail('Punkt poza rzutem.');
                }
                if ($view && ($field === 'zoom' ? ($n < 0.1 || $n > 20) : abs($n) > 1000)) {
                    self::fail('Nieprawidłowy widok rzutu.');
                }
            }
        };
        if (isset($p['planView'])) {
            $position($p['planView'], true);
        }
        $rooms = array_column($p['rooms'], null, 'id');
        $pinNumbers = ['accessPoints' => [], 'cameras' => []];
        foreach ($p['homeDevices'] ?? [] as $device) {
            if (array_key_exists('details', $device)) {
                self::details($device['details']);
            }
            self::validateZones($device, $roomIds);
            foreach (['accessPoints' => 'AP', 'cameras' => 'K'] as $group => $prefix) {
                if (! array_key_exists($group, $device)) {
                    continue;
                }
                $kinds = $group === 'cameras' ? ['monitoring'] : ['lan', 'wifi'];
                if (! in_array($device['kind'], $kinds, true) || ! is_array($device[$group]) || ! array_is_list($device[$group])) {
                    self::fail($group === 'cameras' ? 'Kamery można dodać do integracji z monitoringiem.' : 'Punkty dostępowe można dodać do integracji LAN lub Wi-Fi.');
                }
                foreach ($device[$group] as $pin) {
                    if (! is_array($pin) || count($pinNumbers[$group]) >= 250) {
                        self::fail('Nieprawidłowa lista punktów integracji.');
                    }
                    $addId($pin['id'] ?? null);
                    $text($pin, ['code', 'name', 'model', 'notes']);
                    self::checkCabinet($pin, $cabinets);
                    if (array_key_exists('details', $pin)) {
                        self::details($pin['details']);
                    }
                    if (! preg_match('/^'.$prefix.'-([0-9]{2,6})$/D', $pin['code'], $matches)) {
                        self::fail('Nieprawidłowy numer punktu integracji.');
                    }
                    $number = (int) $matches[1];
                    if ($number < 1 || isset($pinNumbers[$group][$number])) {
                        self::fail('Numer punktu integracji musi być unikalny.');
                    }
                    $pinNumbers[$group][$number] = true;
                    if ($group === 'cameras' && (! is_int($pin['direction'] ?? null) || $pin['direction'] < 0 || $pin['direction'] >= 360
                        || ! is_int($pin['fov'] ?? null) || $pin['fov'] < 1 || $pin['fov'] > 360)) {
                        self::fail('Podaj kierunek kamery od 0° do 359° i kąt widzenia od 1° do 360°.');
                    }
                    if (array_key_exists('placement', $pin)) {
                        $pos = $pin['placement'];
                        if (! is_array($pos) || ! is_string($pos['floorId'] ?? null)) {
                            self::fail('Pozycja wymaga rzutu kondygnacji.');
                        }
                        $position($pos);
                        $drawing = $floors[$pos['floorId']]['plan'] ?? null;
                        if (! $drawing || $pos['documentId'] !== $drawing['documentId'] || $pos['page'] !== $drawing['page']) {
                            self::fail('Pozycja nie pasuje do rzutu kondygnacji.');
                        }
                    }
                }
            }
            if (! array_key_exists('placement', $device)) {
                continue;
            }
            $owner = $rooms[$device['locationRoomId'] ?? ''] ?? null;
            if (! in_array($device['kind'], ['humidity', 'leak'], true) || ! $owner) {
                self::fail('Znacznik wymaga czujnika wilgotności lub zalania z przypisanym pomieszczeniem montażu.');
            }
            $pos = $device['placement'];
            $position($pos);
            $drawing = $owner['planArea'] ?? $floors[$owner['floorId'] ?? '']['plan'] ?? null;
            if (! $drawing || $pos['documentId'] !== ($drawing['documentId'] ?? null) || $pos['page'] !== ($drawing['page'] ?? null)) {
                self::fail('Pozycja czujnika musi wskazywać rzut pomieszczenia montażu.');
            }
        }
        foreach (['accessPoints' => 'nextAccessPointNumber', 'cameras' => 'nextCameraNumber'] as $group => $counter) {
            if ($pinNumbers[$group] || array_key_exists($counter, $p)) {
                $next = $p[$counter] ?? null;
                if (! is_int($next) || $next <= max([0, ...array_keys($pinNumbers[$group])]) || $next > 1000000) {
                    self::fail('Nieprawidłowa numeracja punktów integracji.');
                }
            }
        }
        foreach ($p['rooms'] as $room) {
            foreach ($room['circuits'] as $circuit) {
                self::wallSet($circuit, $manualLoads);
                self::checkCabinet($circuit, $cabinets);
                if (array_key_exists('extraPlacements', $circuit)) {
                    $pins = $circuit['extraPlacements'];
                    if (! is_array($pins) || ! array_is_list($pins) || count($pins) >= 500 ||
                        ! isset($circuit['placement']) || ($circuit['kind'] !== 'Oświetlenie' && $circuit['control'] !== 'Trasa teletechniczna')) {
                        self::fail('Nieprawidłowa lista znaczników.');
                    }
                    foreach ($pins as $pos) {
                        $position($pos);
                        foreach (['documentId', 'page'] as $key) {
                            if ($pos[$key] !== ($circuit['placement'][$key] ?? null)) {
                                self::fail('Wszystkie znaczniki muszą być na tej samej stronie rzutu.');
                            }
                        }
                    }
                }
                if (isset($circuit['placement']) && ($circuit['offPlan'] ?? false)) {
                    self::fail('Obwód poza rzutem nie może mieć znacznika.');
                }
                if (isset($circuit['placement'])) {
                    $position($circuit['placement']);
                }
            }
            if (isset($room['planArea'])) {
                $area = $room['planArea'];
                $position($area);
                foreach (['width', 'height'] as $field) {
                    $n = $area[$field] ?? null;
                    if ((! is_int($n) && ! is_float($n)) || ! is_finite((float) $n) || $n < 0.01 || $n > 1) {
                        self::fail('Nieprawidłowy obszar pomieszczenia.');
                    }
                }
                if ($area['x'] + $area['width'] > 1.000001 || $area['y'] + $area['height'] > 1.000001) {
                    self::fail('Obszar pomieszczenia poza rzutem.');
                }
                if (array_key_exists('vertices', $area)) {
                    self::validateRoomPolygon($area);
                }
            }
        }
        if (isset($p['nextPointNumber']) && (! is_int($p['nextPointNumber']) || $p['nextPointNumber'] < 1 || $p['nextPointNumber'] > 1000000)) {
            self::fail('Nieprawidłowa numeracja punktów.');
        }
        $savedFrames = array_column($savedPoints, 'frame', 'id');
        $jungSeries = static fn (string $sensor): string => $sensor === self::F50_DISPLAY ? 'JUNG F50' : $sensor;
        foreach ($p['points'] as $pt) {
            $addId($pt['id'] ?? null);
            $text($pt, ['name', 'roomId', 'sensor', 'finish', 'status', 'notes']);
            if (! isset($roomIds[$pt['roomId']])) {
                self::fail('Punkt nie ma pomieszczenia.');
            }
            if (! array_key_exists('height', $pt) || ($pt['height'] !== null && (! is_numeric($pt['height']) || $pt['height'] < 0 || $pt['height'] > 500))) {
                self::fail('Nieprawidłowa wysokość.');
            }
            $bindings($pt['bindings'] ?? null, true);
            if (array_key_exists('frame', $pt)) {
                $row = $pt['frame'];
                if (! is_array($row) || ! array_is_list($row) || count($row) < 2 || count($row) > 5
                    || ($row[0]['sensor'] ?? null) !== $pt['sensor'] || isset($pt['detector']) || isset($pt['photoId'])) {
                    self::fail('Nieprawidłowa ramka sensorów JUNG.');
                }
                $total = 0;
                foreach ($row as $module) {
                    $options = match ($module['sensor'] ?? null) {
                        'JUNG F40' => [1, 2, 3, 4],
                        'JUNG F50' => [2, 4, 6, 8],
                        self::F50_DISPLAY => self::F50_DISPLAY_KEYS,
                        default => [],
                    };
                    if (! is_array($module) || ! in_array($module['keys'] ?? null, $options, true)) {
                        self::fail('Nieprawidłowy moduł ramki JUNG.');
                    }
                    // Allow an untouched pre-existing frame only on its original point.
                    if ($jungSeries($module['sensor']) !== $jungSeries($pt['sensor']) && ($savedFrames[$pt['id']] ?? null) !== $row) {
                        self::fail('Wszystkie moduły w ramce muszą należeć do jednej serii JUNG, F40 albo F50.');
                    }
                    $total += $module['keys'];
                }
                if ($total !== count($pt['bindings'])) {
                    self::fail('Liczba przypisań nie zgadza się z układem ramki.');
                }
            } elseif ($pt['sensor'] === self::F50_DISPLAY && ! in_array(count($pt['bindings']), self::F50_DISPLAY_KEYS, true)) {
                self::fail('JUNG F50 z wyświetlaczem wymaga 4 lub 8 klawiszy.');
            }
            if (array_key_exists('rockers', $pt)) {
                $count = match ($pt['rockers']) {
                    'vertical' => 4,
                    'square', 'horizontal' => 8,
                    default => null,
                };
                if ($pt['sensor'] !== 'Ekinex FF · bez ramki (NF)' || $count !== count($pt['bindings'])) {
                    self::fail('Nieprawidłowy układ pól Ekinex FF.');
                }
            }
            if (array_key_exists('detector', $pt)) {
                $detector = $pt['detector'];
                if (! in_array($detector['kind'] ?? null, ['motion', 'presence', 'multi', 'window', 'door'], true)
                    || ! in_array($detector['connection'] ?? null, ['knx', 'binary', 'alarm', 'undecided'], true)
                    || ! is_bool($detector['manualOverride'] ?? null)) {
                    self::fail('Nieprawidłowy rodzaj lub podłączenie czujnika.');
                }
                if ($pt['bindings'] !== [] || array_key_exists('panelPages', $pt)) {
                    self::fail('Czujnik ma reakcje zamiast przypisań klawiszy.');
                }
                $rules = $detector['rules'] ?? null;
                if (! is_array($rules) || ! array_is_list($rules) || count($rules) > 16) {
                    self::fail('Czujnik może mieć do 16 reakcji.');
                }
                HomeDevices::validateMeasurements($detector, $sceneIds, $measurementCommands);
                $events = in_array($detector['kind'], ['motion', 'presence', 'multi'], true) ? ['detected', 'absent'] : ['opened', 'closed'];
                foreach ($rules as $rule) {
                    $addId($rule['id'] ?? null);
                    if (! in_array($rule['event'] ?? null, $events, true)
                        || ! in_array($rule['condition'] ?? null, ['always', 'dark', 'day', 'night'], true)) {
                        self::fail('Zdarzenie lub warunek nie pasuje do czujnika.');
                    }
                    foreach (['delaySeconds' => 86400, 'luxThreshold' => 100000] as $field => $limit) {
                        if (! is_int($rule[$field] ?? null) || $rule[$field] < 0 || $rule[$field] > $limit) {
                            self::fail('Nieprawidłowy czas lub próg jasności reakcji.');
                        }
                    }
                    $actions = $rule['actions'] ?? null;
                    if (! is_array($actions) || ! array_is_list($actions) || count($actions) > 16) {
                        self::fail('Reakcja może mieć do 16 działań.');
                    }
                    $bindings($actions);
                    foreach ($actions as $action) {
                        if (array_key_exists('hold', $action)) {
                            self::fail('Reakcja czujnika nie ma długiego naciśnięcia.');
                        }
                    }
                }
            }
            if (array_key_exists('panelPages', $pt)) {
                $pages = $pt['panelPages'];
                if (! array_is_list($pages) || count($pages) < 1 || count($pages) > 5) {
                    self::fail('LS TOUCH wymaga od 1 do 5 podstron.');
                }
                $bindingIds = array_column($pt['bindings'], 'id');
                foreach ($pages as $page) {
                    $addId($page['id'] ?? null);
                    if (! isset($page['name']) || ! is_string($page['name']) || mb_strlen($page['name']) > 80) {
                        self::fail('Nieprawidłowa nazwa podstrony.');
                    }
                    $fields = $page['bindingIds'] ?? null;
                    if (! is_array($fields) || ! array_is_list($fields) || count($fields) < 1 || count($fields) > 4) {
                        self::fail('Podstrona wymaga od 1 do 4 pól.');
                    }
                    $seenBindings = [];
                    foreach ($fields as $id) {
                        if (! is_string($id) || ! in_array($id, $bindingIds, true) || isset($seenBindings[$id])) {
                            self::fail('Nieprawidłowa lub powtórzona funkcja podstrony.');
                        }
                        $seenBindings[$id] = true;
                    }
                }
            }
            foreach (['deviceType', 'model'] as $field) {
                if (isset($pt[$field])) {
                    $text($pt, [$field]);
                }
            }
            if (isset($pt['code'])) {
                if (! is_string($pt['code']) || ! preg_match('/^P[0-9]{2,6}$/D', $pt['code']) || isset($codes[$pt['code']])) {
                    self::fail('Nieprawidłowy lub powtórzony numer punktu.');
                }$codes[$pt['code']] = true;
            }
            if (isset($pt['placement'])) {
                $position($pt['placement']);
            }
            if (isset($pt['photoId']) && (! isset($attachments[$pt['photoId']]) || ! in_array($attachments[$pt['photoId']]['mime'], ['image/jpeg', 'image/png'], true))) {
                self::fail('Nieprawidłowe zdjęcie sensora.');
            }
        }
        foreach ($p['scenes'] as $s) {
            if (isset($s['trial'])) {
                $trial = $s['trial'];
                if (! isset($trial['testedAt'], $trial['ok'])) {
                    self::fail('Niepełny wynik testu sceny.');
                }
                $seen = [];
                foreach ($trial['initial'] ?? [] as $pair) {
                    if (! is_array($pair) || ! array_is_list($pair) || count($pair) !== 2
                        || ! is_string($pair[1]) || strlen($pair[1]) > 300) {
                        self::fail('Nieprawidłowy stan początkowy testu sceny.');
                    }
                    $target = self::identifier($pair[0]);
                    if (! isset($targets[$target]) || isset($seen[$target])) {
                        self::fail('Nieprawidłowy cel testu sceny.');
                    }
                    $seen[$target] = true;
                }
            }
            if (isset($s['roomId']) && ! isset($roomIds[$s['roomId']])) {
                self::fail('Scena wskazuje nieistniejące pomieszczenie.');
            }
            if (array_key_exists('roomIds', $s)) {
                if (! array_is_list($s['roomIds']) || count($s['roomIds']) > 100) {
                    self::fail('Nieprawidłowa lista pomieszczeń sceny.');
                }
                $sceneRooms = [];
                foreach ($s['roomIds'] as $roomId) {
                    if (! is_string($roomId) || ! isset($roomIds[$roomId]) || isset($sceneRooms[$roomId])) {
                        self::fail('Scena wskazuje nieprawidłowe lub powtórzone pomieszczenie.');
                    }
                    $sceneRooms[$roomId] = true;
                }
            }
            $text($s, ['name', 'icon', 'area', 'priority', 'notes']);
            $bindings($s['actions'] ?? null);
            if (! isset($s['triggers']) || ! is_array($s['triggers']) || count($s['triggers']) > 20 || ! is_bool($s['exception'] ?? null)) {
                self::fail('Nieprawidłowa scena.');
            }
            foreach ($s['triggers'] as $v) {
                if (! is_string($v) || strlen($v) > 200) {
                    self::fail('Nieprawidłowy wyzwalacz.');
                }
            }
            foreach ($s['actions'] as $b) {
                foreach (['delaySeconds', 'offAfterSeconds'] as $field) {
                    if (array_key_exists($field, $b) && (! is_int($b[$field]) || $b[$field] < 0 || $b[$field] > 86400)) {
                        self::fail('Czas działania oświetlenia musi wynosić od 0 do 86400 sekund.');
                    }
                }
                if (preg_match('/^(Zamknij|Wysuń) na /', $b['action']) && ! preg_match('/^(Zamknij|Wysuń) na (100|[1-9]?[0-9])%$/D', $b['action'])) {
                    self::fail('Nieprawidłowa pozycja osłony.');
                }
                if (array_key_exists('slatAngle', $b) || $b['action'] === 'Tylko lamele') {
                    $angle = $b['slatAngle'] ?? null;
                    if (! isset($blinds[$b['target']]) || ! is_int($angle) || $angle < 0 || $angle > 90
                        || ! preg_match('/^(Tylko lamele|Zamknij( na (100|[1-9][0-9]?)%)?)$/D', $b['action'])) {
                        self::fail('Kąt lameli od 0° do 90° wymaga opuszczonej żaluzji.');
                    }
                }
                if ($b['target'] === $s['id']) {
                    self::fail('Scena nie może uruchamiać samej siebie.');
                }
            }
        }
        foreach ($p['integrations'] as $i) {
            $addId($i['id'] ?? null);
            $text($i, ['name', 'model', 'notes']);
            if (! is_bool($i['enabled'] ?? null)) {
                self::fail('Nieprawidłowa integracja.');
            }
        }
    }

    /** @param array{x: float|int, y: float|int, width: float|int, height: float|int, vertices: mixed} $area */
    private static function validateRoomPolygon(array $area): void
    {
        $vertices = $area['vertices'];
        if (! is_array($vertices) || ! array_is_list($vertices) || count($vertices) < 3 || count($vertices) > 100) {
            self::fail('Obrys pomieszczenia wymaga od 3 do 100 narożników.');
        }
        foreach ($vertices as $vertex) {
            if (! is_array($vertex)) {
                self::fail('Nieprawidłowy narożnik pomieszczenia.');
            }
            foreach (['x', 'y'] as $coordinate) {
                $value = $vertex[$coordinate] ?? null;
                if ((! is_int($value) && ! is_float($value)) || ! is_finite((float) $value) || $value < 0 || $value > 1) {
                    self::fail('Narożnik pomieszczenia musi znajdować się na rzucie.');
                }
            }
        }
        $minX = min(array_column($vertices, 'x'));
        $minY = min(array_column($vertices, 'y'));
        $bounds = ['x' => $minX, 'y' => $minY, 'width' => max(array_column($vertices, 'x')) - $minX, 'height' => max(array_column($vertices, 'y')) - $minY];
        foreach ($bounds as $field => $value) {
            if (abs($area[$field] - $value) > 0.000001) {
                self::fail('Granice pomieszczenia nie odpowiadają jego narożnikom.');
            }
        }
        $epsilon = 1e-10;
        $cross = fn (array $a, array $b, array $c): float => ($b['x'] - $a['x']) * ($c['y'] - $a['y']) - ($b['y'] - $a['y']) * ($c['x'] - $a['x']);
        $onSegment = fn (array $point, array $a, array $b): bool => abs($cross($a, $b, $point)) <= $epsilon
            && $point['x'] >= min($a['x'], $b['x']) - $epsilon && $point['x'] <= max($a['x'], $b['x']) + $epsilon
            && $point['y'] >= min($a['y'], $b['y']) - $epsilon && $point['y'] <= max($a['y'], $b['y']) + $epsilon;
        $count = count($vertices);
        $doubleArea = 0;
        for ($i = 0; $i < $count; $i++) {
            $a = $vertices[$i];
            $b = $vertices[($i + 1) % $count];
            $next = $vertices[($i + 2) % $count];
            $doubleArea += $a['x'] * $b['y'] - $b['x'] * $a['y'];
            if (abs($cross($a, $b, $next)) <= $epsilon && ($b['x'] - $a['x']) * ($next['x'] - $b['x']) + ($b['y'] - $a['y']) * ($next['y'] - $b['y']) < 0) {
                self::fail('Boki obrysu pomieszczenia nie mogą się nakładać.');
            }
            for ($j = $i + 1; $j < $count; $j++) {
                $c = $vertices[$j];
                if (hypot($a['x'] - $c['x'], $a['y'] - $c['y']) <= $epsilon) {
                    self::fail('Narożniki pomieszczenia nie mogą się powtarzać.');
                }
                if ($j === $i + 1 || ($i === 0 && $j === $count - 1)) {
                    continue;
                }
                $d = $vertices[($j + 1) % $count];
                $abC = $cross($a, $b, $c);
                $abD = $cross($a, $b, $d);
                $cdA = $cross($c, $d, $a);
                $cdB = $cross($c, $d, $b);
                if (((($abC > $epsilon && $abD < -$epsilon) || ($abC < -$epsilon && $abD > $epsilon))
                    && (($cdA > $epsilon && $cdB < -$epsilon) || ($cdA < -$epsilon && $cdB > $epsilon)))
                    || $onSegment($c, $a, $b) || $onSegment($d, $a, $b) || $onSegment($a, $c, $d) || $onSegment($b, $c, $d)) {
                    self::fail('Boki obrysu pomieszczenia nie mogą się przecinać.');
                }
            }
        }
        if (abs($doubleArea) < 0.000002) {
            self::fail('Obrys pomieszczenia nie obejmuje powierzchni.');
        }
    }
}
