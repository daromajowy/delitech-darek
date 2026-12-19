<?php

use App\Http\Controllers\BackofficePasswordController;
use App\Http\Controllers\InquiryController;
use App\Http\Controllers\PlannerController;
use App\Http\Middleware\RequireBackofficePassword;
use App\Http\Middleware\WorkspaceAccess;
use App\Models\Project;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

Route::get('/', fn () => redirect()->route('planner'));
Route::get('/planner/{entry?}', fn (Request $request) => redirect()->route('planner', $request->query()))
    ->where('entry', 'index\.html');
Route::middleware(['auth', 'auth.session', WorkspaceAccess::class])->group(function () {
    Route::get('/admin/confirm-password', [BackofficePasswordController::class, 'show'])->name('backoffice.password');
    Route::post('/admin/confirm-password', [BackofficePasswordController::class, 'confirm'])->name('backoffice.password.confirm');
    Route::middleware(RequireBackofficePassword::class)->group(function () {
        Route::get('/inquiries/{inquiry}', [InquiryController::class, 'show'])->name('inquiries.show');
        Route::get('/inquiries/{inquiry}/files/{index}', [InquiryController::class, 'download'])->name('inquiries.download');
    });
    Route::get('/editor', function (Request $request) {
        if ($request->has('project')) {
            $id = $request->query('project');
            abort_unless(is_string($id) && Str::isUuid($id)
                && Project::accessibleTo($request->user())->whereKey($id)->exists(), 404);
        }

        return view('planner');
    })->name('planner');
    Route::match(['GET', 'PUT', 'POST'], '/api', [PlannerController::class, 'dispatch'])->middleware('throttle:180,1');
    Route::get('/projects/{project}/download', function (Request $r, string $project) {
        $p = Project::accessibleTo($r->user())->findOrFail($project);

        return response()->streamDownload(fn () => print (json_encode($p->toPlanner(), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)), 'projekt-knx.json', ['Content-Type' => 'application/json']);
    })->name('project.download');
});
