<?php

namespace App\Policies;

use App\Models\Inquiry;
use App\Models\User;

class InquiryPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->isAdmin();
    }

    public function view(User $user, Inquiry $inquiry): bool
    {
        return $user->isAdmin();
    }

    public function approveAccess(User $user, Inquiry $inquiry): bool
    {
        return $user->isAdmin() && $inquiry->kind === 'planner_access';
    }

    public function create(User $user): bool
    {
        return false;
    }

    public function update(User $user, Inquiry $inquiry): bool
    {
        return false;
    }

    public function delete(User $user, Inquiry $inquiry): bool
    {
        return false;
    }
}
