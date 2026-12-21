@guest
    <img class="knx-login-logo" src="{{ asset('planner/brand/delitech-automatyka-negatyw.svg') }}" alt="Delitech Automatyka" width="228" height="50">
@else
    <div style="display: inline-flex; height: 3.25rem; flex-direction: column; align-items: center; justify-content: center; border-radius: 0.375rem; background: #f7f8f5; padding: 0.25rem 0.625rem; box-sizing: border-box;">
        <img src="{{ asset('planner/brand/delitech-automatyka.svg') }}" alt="Delitech Automatyka" width="142" height="31" style="display: block; width: 142px; height: auto;">
        <span style="font-size: 0.625rem; line-height: 1; color: #333333;">{{ app()->environment('staging') ? 'Staging · Pracownia KNX' : 'Pracownia KNX' }}</span>
    </div>
@endguest
