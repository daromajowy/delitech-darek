<?php

namespace App\Http\Controllers;

use App\Support\PlannerTerms;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

class PlannerTermsController extends Controller
{
    public function show(Request $request): View|RedirectResponse
    {
        if ($request->user()->isAdmin() || PlannerTerms::accepted($request->user())) {
            return redirect()->route('planner');
        }

        return view('planner-terms', [
            'version' => PlannerTerms::TERMS_VERSION,
            'privacyVersion' => PlannerTerms::PRIVACY_VERSION,
        ]);
    }

    public function accept(Request $request): RedirectResponse
    {
        $request->validate([
            'accepted' => ['required', 'accepted'],
            'version' => ['required', 'string', Rule::in([PlannerTerms::TERMS_VERSION])],
            'privacy_version' => ['required', 'string', Rule::in([PlannerTerms::PRIVACY_VERSION])],
        ], [
            'accepted.*' => 'Zaznacz pole akceptacji regulaminu, aby przejść do Pracowni KNX.',
            'version.*' => 'Regulamin został zaktualizowany. Sprawdź aktualną wersję.',
            'privacy_version.*' => 'Polityka prywatności została zaktualizowana. Sprawdź aktualną wersję.',
        ]);
        PlannerTerms::accept($request->user());

        return redirect()->route('planner', $request->session()->pull('planner.return_parameters', []));
    }

    public function decline(Request $request): RedirectResponse
    {
        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('filament.admin.auth.login');
    }
}
