/*
 * Cookieless analytics for claude-guides.com (PostHog, project "Claude Guides").
 * No cookies, no local storage, no session recording, no surveys. Visits are counted with a
 * server-side hash that changes daily, so a visitor cannot be followed from one day to the next.
 * Runs only on the live site: local previews and the tests send nothing.
 * Requests go to claude-guides.com/ingest (a Cloudflare Worker route, shared/posthog-proxy in the Cleanly repo,
 * forwards them to PostHog), so ad blockers that drop *.posthog.com do not drop them.
 * The project token is public by design: it can only send events, not read them.
 */
(function () {
  if (location.hostname !== 'claude-guides.com') return;
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
  window.posthog.init('phc_qM5wzGJAmnf7DaLw4Xt7TNqEjH8yCKZg7b4WgpamBLH8', {
    api_host: '/ingest',
    ui_host: 'https://us.posthog.com',
    defaults: '2026-08-30',
    cookieless_mode: 'always',
    person_profiles: 'identified_only',
    disable_session_recording: true,
    disable_surveys: true,
    // A Dodo redirect carries the license key and the buyer's email; the page removes them at once,
    // and these keep them out of any event that might still see them.
    mask_personal_data_properties: true,
    custom_personal_data_properties: ['license_key', 'email', 'payment_id'],
  });
})();
