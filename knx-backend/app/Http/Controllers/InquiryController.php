<?php

namespace App\Http\Controllers;

use App\Models\Inquiry;
use App\Support\PlannerInvitations;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InquiryController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless(in_array($request->header('Origin'), config('cors.allowed_origins'), true), 403, 'Nieprawidłowe źródło formularza.');
        $key = 'inquiry:'.hash_hmac('sha256', (string) $request->ip(), config('app.key'));
        abort_if(RateLimiter::tooManyAttempts($key, 10), 429, 'Limit zgłoszeń osiągnięty. Spróbuj później.');
        RateLimiter::hit($key, 3600);
        $request->validate(['payload' => ['required', 'string', 'max:40000'], 'files' => ['prohibited']]);
        abort_if($request->allFiles() !== [], 422, 'Ten formularz nie przyjmuje załączników.');
        $data = json_decode($request->string('payload')->toString(), true);
        abort_unless(is_array($data), 422, 'Nieprawidłowy formularz.');
        $data['consent'] = $data['consentDataProcessing'] ?? $data['consent'] ?? false;
        $rules = [
            'kind' => ['required', 'string', Rule::in(array_keys(Inquiry::WEBSITE_KINDS))],
            'name' => ['required', 'string', 'max:200'],
            'email' => ['required', 'email:rfc', 'max:254'],
            'consent' => ['required', 'accepted'],
            'website' => ['sometimes', 'nullable', 'string', 'max:0'],
        ];
        if (($data['kind'] ?? null) === 'planner_access') {
            foreach (['name', 'description', 'email', 'phone', 'nip'] as $field) {
                if (is_string($data[$field] ?? null)) {
                    $data[$field] = trim($data[$field]);
                }
            }
            if (is_string($data['nip'] ?? null)) {
                $data['nip'] = preg_replace('/^PL|[\s-]+/iu', '', $data['nip']);
            }
            $rules += [
                'description' => ['required', 'string', 'max:2000'],
                'nip' => ['bail', 'required', 'string', 'regex:/^[0-9]{10}$/D', function (string $attribute, string $value, Closure $fail): void {
                    $sum = 0;
                    foreach ([6, 5, 7, 2, 3, 4, 5, 6, 7] as $i => $weight) {
                        $sum += $weight * (int) $value[$i];
                    }
                    if ($value === '0000000000' || $sum % 11 !== (int) $value[9]) {
                        $fail('Sprawdź numer NIP pracowni.');
                    }
                }],
                'phone' => ['bail', 'required', 'string', 'max:30', 'regex:/^\+?(?:[ ()-]*[0-9]){7,15}[ ()-]*$/D'],
            ];
        } else {
            $rules += [
                'phone' => ['required', 'string', 'min:7', 'max:60'],
                'consentMarketing' => ['sometimes', 'boolean'],
                'scopeItems' => ['sometimes', 'array', 'max:20'],
                'scopeItems.*' => ['string', 'max:250'],
            ];
            foreach (['company', 'investmentType', 'location', 'stage', 'areaSquareMeters', 'mode', 'preferredTime', 'topic', 'sourceContext'] as $field) {
                $rules[$field] = ['sometimes', 'nullable', 'string', 'max:500'];
            }
            foreach (['description', 'notes'] as $field) {
                $rules[$field] = ['sometimes', 'nullable', 'string', 'max:10000'];
            }
        }
        $clean = Validator::make($data, $rules)->validate();
        unset($clean['website']);
        try {
            $record = Inquiry::create([
                'reference' => 'IS-'.now()->format('Ymd').'-'.strtoupper(Str::random(10)),
                'kind' => $clean['kind'], 'payload' => $clean, 'files' => [],
            ]);
        } catch (\Throwable $error) {
            report($error);
            abort(500, 'Nie udało się bezpiecznie zapisać zgłoszenia. Spróbuj ponownie.');
        }

        return response()->json(['reference' => $record->reference], 201);
    }

    public function show(Inquiry $inquiry): View
    {
        Gate::authorize('view', $inquiry);
        abort_if(isset(Inquiry::PLANNER_KINDS[$inquiry->kind]), 404);

        return view('inquiry', ['inquiry' => $inquiry]);
    }

    public function approve(Inquiry $inquiry, PlannerInvitations $invitations): RedirectResponse
    {
        $invitations->approve($inquiry);

        return redirect()->route('inquiries.show', $inquiry)->with('status', 'Zaakceptowano wniosek i wysłano link do ustawienia hasła.');
    }

    public function download(Inquiry $inquiry, string $index): StreamedResponse
    {
        Gate::authorize('view', $inquiry);
        abort_if(isset(Inquiry::PLANNER_KINDS[$inquiry->kind]), 404);
        abort_unless(ctype_digit($index), 404);
        $file = $inquiry->files[(int) $index] ?? null;
        abort_unless($file && str_starts_with($file['path'], 'inquiries/'.$inquiry->id.'/') && Storage::disk('local')->exists($file['path']), 404);

        return Storage::disk('local')->download($file['path'], $file['name'], ['Content-Type' => 'application/octet-stream', 'X-Content-Type-Options' => 'nosniff']);
    }
}
