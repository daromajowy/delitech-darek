<?php

namespace App\Filament;

use Filament\AvatarProviders\Contracts\AvatarProvider;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class InitialsAvatar implements AvatarProvider
{
    public function get(Model $record): string
    {
        $initials = Str::of($record->name)->trim()->split('/\s+/u')->take(2)
            ->map(fn (string $part): string => Str::substr($part, 0, 1))->implode('');
        $label = e(Str::upper($initials ?: 'D'));
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">'
            .'<circle cx="32" cy="32" r="32" fill="#abc838"/>'
            .'<text x="32" y="41" text-anchor="middle" fill="#212325" font-family="sans-serif" font-size="24" font-weight="600">'
            .$label.'</text></svg>';

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }
}
