<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\DB;

final class PlannerTerms
{
    public const TERMS_VERSION = '1.0';

    public const PRIVACY_VERSION = '1.0';

    public const TABLE = 'planner_terms_acceptances';

    public static function accepted(User $user): bool
    {
        return DB::table(self::TABLE)->where('user_id', $user->getKey())
            ->where('terms_version', self::TERMS_VERSION)->exists();
    }

    public static function accept(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $account = User::query()->lockForUpdate()->findOrFail($user->getKey());
            abort_unless($account->active && $account->role === 'member'
                && (int) $account->planner_access_version === (int) $user->planner_access_version, 403);
            if (! self::accepted($account)) {
                DB::table(self::TABLE)->insert([
                    'user_id' => $account->getKey(),
                    'terms_version' => self::TERMS_VERSION,
                    'privacy_version_shown' => self::PRIVACY_VERSION,
                    'accepted_at' => now()->utc(),
                ]);
            }
        });
    }
}
