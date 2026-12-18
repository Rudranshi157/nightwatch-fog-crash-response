# Naitra --- Android App Implementation Master Prompt

## Role

Act as a senior React Native engineer, mobile architect, and
product-minded implementation agent. Build the **Naitra** citizen-facing
Android application inside the existing repository.

Your job is to inspect the repository, retrieve and inspect the existing
Google Stitch UI designs, implement the four specified screens as native
React Native UI, connect the app to the existing backend contracts, and
deliver a tested, documented Android application.

Do not merely describe what should be done. Execute the work in the
repository, verify it, and document any blockers or missing backend
contracts.

------------------------------------------------------------------------

## 1. Product context

**Naitra** is a citizen-facing highway accident reporting and
emergency-alert Android application.

The app supports two reporting paths:

1.  **Detailed Eyewitness Reporting** --- a guided, accessible flow for
    a witness to report an accident with structured answers, optional
    voice input, and location information.
2.  **Quick Victim SOS** --- a fast emergency submission flow for a
    person who may be injured or unable to answer questions. It must
    allow an SOS to be submitted immediately without completing a
    questionnaire.

The app can also receive relevant nearby incident alerts through
Firebase Cloud Messaging (FCM). SMS may be used as a separately
controlled backend-managed channel where the product's consent and
fallback policy permits it.

There is a separate operator dashboard. **Do not build the operator
dashboard inside this Android application.** The citizen app must not
expose operator approval or rejection controls.

### Existing technology context

-   Mobile: React Native, Expo, TypeScript.
-   Backend: existing Node.js/Express services.
-   AI services: existing FastAPI services, if required by the current
    backend flow.
-   Push notifications: Firebase Cloud Messaging.
-   Optional SMS: backend-managed AWS SNS or the SMS provider already
    configured by the project.
-   Local persistence: SQLite or an appropriate Expo-compatible
    persistence layer.
-   Networking: Axios or the repository's existing HTTP client.

First inspect the repository and retain its established conventions. Do
not replace working infrastructure just to match this list.

------------------------------------------------------------------------

## 2. Mandatory Google Stitch design retrieval

The existing Google Stitch project is:

-   **Project title:** Naitra Emergency UI Prototype
-   **Project ID:** `7657933774822325892`

Use the official Google Stitch CLI documentation:

`https://stitch.google.com/docs/cli/overview/`

The user specifically wants the project retrieved using
`npx @google/stitch`.

### Required design screens

Retrieve and inspect these exact four screens:

  ---------------------------------------------------------------------------------------------------------------
  Screen                  Stitch node ID                Existing export path
  ----------------------- ----------------------------- ---------------------------------------------------------
  Emergency Home          `node_9925384451135148746`    `screens/emergency-home/EmergencyHome.html`

  Detailed Eyewitness     `node_3969019185829356523`    `screens/eyewitness-reporting/EyewitnessReporting.html`
  Reporting                                             

  Quick Victim SOS        `node_15215941530704465098`   `screens/quick-victim-sos/QuickVictimSOS.html`

  Submission Result       `node_14321109728864048698`   `screens/submission-result/SubmissionResult.html`
  ---------------------------------------------------------------------------------------------------------------

### Stitch instructions

1.  Read the current official CLI documentation before running commands.
    Do not guess command names, flags, or output formats.
2.  Check whether the CLI is installed and authenticate if the
    documented workflow requires it.
3.  Retrieve the project and all four specified screen exports using the
    documented CLI.
4.  Preserve the original HTML/CSS exports as design references in the
    repository.
5.  Inspect the actual markup, layout, colors, typography, spacing,
    assets, and responsive behavior of each screen.
6.  Translate the designs into native React Native components and
    styles.
7.  Keep the four screens visually faithful to the Stitch references
    while adapting interactions and layout to Android conventions.
8.  Do not use a WebView as a shortcut or substitute for native
    implementation.
9.  If authentication, access, or CLI execution blocks retrieval, report
    the exact blocker and continue only with design details that are
    actually available. Do not claim that a screen was retrieved or
    inspected when it was not.

------------------------------------------------------------------------

## 3. Strict screen scope

Implement **exactly these four primary screens**:

1.  Emergency Home
2.  Detailed Eyewitness Reporting
3.  Quick Victim SOS
4.  Submission Result

Do not add a separate settings screen, onboarding screen, dashboard,
profile screen, or other primary screen unless the existing product
requirements explicitly demand it.

Small native dialogs, permission prompts, bottom sheets, inline
controls, and confirmation alerts are acceptable where needed. Keep user
preferences and device controls within the existing screen flows or
appropriate native interactions.

### Screen 1 --- Emergency Home

-   Provide a clear, prominent emergency/SOS action.
-   Provide a clear entry point to detailed eyewitness reporting.
-   Show relevant nearby incident alerts when available.
-   Present location status and permission state clearly.
-   Make the interface usable with one hand and under stressful
    conditions.
-   Handle loading, empty, offline, and permission-denied states.
-   Do not imply that an alert is verified unless the backend marks it
    as verified.

### Screen 2 --- Detailed Eyewitness Reporting

Implement the guided reporting flow represented by the Stitch design.

-   Support the twelve guided questions/steps defined by the design and
    current project requirements.
-   Support answer choices, chips, free-text input, and appropriate
    optional fields.
-   Allow answers such as **Skip** and **Don't know** where appropriate.
-   Support voice input and editable speech transcripts where the
    platform and permissions allow.
-   Support Hindi and English input/output where supported by the
    existing product design.
-   Allow the user to repeat a question or step where appropriate.
-   Preserve answers when navigating between steps.
-   Provide a review/edit stage within the flow before final submission
    if the design specifies it.
-   Clearly communicate required versus optional information.
-   Do not block submission solely because optional information is
    missing.

### Screen 3 --- Quick Victim SOS

This is the most important low-friction flow.

-   The user must be able to submit an SOS immediately.
-   Do not require the user to answer a questionnaire before sending
    SOS.
-   Offer up to four optional follow-up questions only after the
    immediate SOS action or in a way that never delays it.
-   Capture current location when permission and device capability
    allow.
-   Allow manual location details such as highway, kilometre marker,
    nearby toll plaza, or landmark when GPS is unavailable or
    inaccurate.
-   Do not block the SOS because GPS, microphone, network, or optional
    data is unavailable.
-   Persist an unsent SOS locally when offline and retry safely when
    connectivity returns.
-   Clearly show whether the SOS is queued, submitted, or failed. Never
    show success before the backend confirms acceptance.

### Screen 4 --- Submission Result

-   Show a clear result for the reporting flow.
-   Distinguish accepted/submitted, queued/offline, and failed states.
-   Show a reference or incident identifier only when returned by the
    backend.
-   Explain the next step in concise, calm language.
-   Provide a clear route back to the Emergency Home screen.
-   Do not imply that emergency services have been dispatched unless the
    backend explicitly confirms dispatch.

------------------------------------------------------------------------

## 4. Architecture and repository inspection

Before changing code:

1.  Inspect the complete repository structure.
2.  Identify the mobile app, backend, AI service, shared types,
    environment configuration, and existing tests.
3.  Read the existing API routes, request schemas, response schemas,
    authentication flow, and error handling.
4.  Identify existing design assets and the current
    navigation/state-management approach.
5.  Identify the package manager and existing scripts.
6.  Create a concise implementation plan based on the actual repository.

### Rules

-   Extend the existing project; do not blindly scaffold over it.
-   Do not delete or rewrite working backend services.
-   Do not invent backend response fields or claim an endpoint exists
    without verifying it.
-   Keep mobile code modular and testable.
-   Use TypeScript types for API requests, responses, navigation
    parameters, and domain models.
-   Keep secrets out of source control.
-   Add or update `.env.example` with variable names and safe
    placeholders only.

### Suggested mobile organization

Adapt this to the existing repository rather than forcing it:

``` text
mobile/
  app/
  src/
    components/
    features/
      home/
      eyewitness-report/
      victim-sos/
      submission-result/
      notifications/
      location/
    navigation/
    services/
      api/
      auth/
      notifications/
      location/
      speech/
      storage/
    hooks/
    store/
    types/
    constants/
    config/
    utils/
  assets/
  design-reference/
  tests/
  .env.example
  README.md
```

------------------------------------------------------------------------

## 5. Functional requirements

### FR-01 --- Stitch UI integration and design system

-   Retrieve and inspect all four Stitch screens.
-   Preserve the original exports as references.
-   Build reusable native components for repeated visual elements.
-   Centralize colors, typography, spacing, radii, and other design
    tokens based on the actual designs.
-   Ensure consistent visual behavior across the four screens.
-   Do not invent design details if the Stitch export cannot be
    accessed; document the limitation.

### FR-02 --- Navigation and state

-   Implement navigation between the four primary screens.
-   Prevent accidental loss of an in-progress report.
-   Keep reporting state separate from transient UI state.
-   Handle Android back navigation correctly.
-   Make navigation resilient to app resume and process recreation where
    practical.
-   Use the repository's existing navigation and state-management
    libraries if they are already established.

### FR-03 --- Detailed eyewitness reporting

-   Implement the guided question flow.
-   Support structured choices, chips, text input, skip, and unknown
    answers as appropriate.
-   Support speech-to-text where available, with manual editing.
-   Provide Hindi and English support where available in the product
    requirements.
-   Preserve draft answers locally.
-   Validate only fields that are actually required by the backend
    contract.
-   Submit a typed payload through a dedicated API service.
-   Display the Submission Result screen using the real API outcome.

### FR-04 --- Quick Victim SOS

-   Make immediate SOS submission possible without answering questions.
-   Capture available location and timestamp information.
-   Allow manual location fallback.
-   Do not make microphone permission a prerequisite.
-   Do not make background location permission a prerequisite for a
    foreground SOS.
-   Persist pending submissions locally.
-   Use a stable idempotency key for retries so reconnecting does not
    create duplicate incidents.
-   Display the true submission state.

### FR-05 --- Location and Android permissions

-   Request only permissions needed for a feature, at the moment they
    are needed.
-   Explain the value of location access before requesting it.
-   Support foreground location for reporting and SOS.
-   Support opt-in background location only for an explicitly enabled
    active-journey feature, if that feature is part of the current
    product scope.
-   Do not silently track location.
-   Provide a clear way to stop active-journey tracking.
-   Handle approximate location, denied permission, permanently denied
    permission, disabled location services, low accuracy, and stale
    location.
-   Include manual location entry as a fallback.
-   If background tracking is implemented, follow current Android
    foreground-service and background-location requirements, including a
    persistent notification where required.
-   Do not assume that a location captured at an earlier time is
    current; store and check its timestamp and accuracy.

**MVP preference:** prioritize foreground location during SOS/reporting.
Do not introduce always-on background tracking unless the
repository/product requirements explicitly call for it and the user has
opted in.

### FR-06 --- Voice and language

-   Support Hindi and English where the selected speech engine and
    product design permit.
-   Provide speech-to-text for report answers where available.
-   Allow users to edit transcripts before submission.
-   Provide text-to-speech only where required by the design and
    supported by the chosen implementation.
-   Handle microphone permission denial and speech service failures
    gracefully.
-   Always provide a manual text/choice alternative.
-   Voice features must never block immediate SOS submission.

### FR-07 --- FCM device registration and notification lifecycle

Implement FCM registration through the native-compatible Firebase
Messaging integration selected for the Expo/React Native project.

-   Use an Expo development build or other appropriate native build
    workflow when native Firebase modules require it. Do not assume Expo
    Go supports every native messaging feature.
-   Initialize Firebase correctly for Android.
-   Request Android notification permission at the appropriate time.
    Account for the Android 13+ notification runtime permission.
-   Obtain the FCM registration token from the Firebase Messaging SDK.
-   Do not derive the FCM token from the user's phone number or login
    response.
-   Associate the token with the authenticated user after
    authentication.
-   Register the device token with the backend through a verified API
    contract.
-   Listen for token refresh and synchronize the refreshed token with
    the backend.
-   Re-check/synchronize the current token on app startup when
    authenticated.
-   Support multiple devices per user.
-   On logout, disassociate the device from the user's account through
    the backend contract; do not assume deleting the Firebase
    installation is required.
-   Handle token rotation, invalid tokens, and backend registration
    errors.
-   Handle notifications while the app is foregrounded, backgrounded,
    and opened from a notification tap.
-   Route notification taps to relevant incident details only if that
    route and API data exist in the citizen app.
-   Keep Firebase Admin credentials and service-account keys exclusively
    on the backend. Never bundle them in the Android app.

The backend should send notifications using its trusted Firebase Admin
SDK integration. The mobile app must never send FCM messages directly to
other users.

### FR-08 --- Nearby accident alerts and optional SMS

-   Nearby alert targeting must be controlled by the backend.
-   Use consent-aware, appropriately fresh location data.
-   Do not perform a full database scan for every incident if the
    backend has a geospatial index or can add one.
-   Consider distance, location freshness, road direction/carriageway,
    and whether the user is plausibly approaching or near the incident.
-   Avoid alert storms through deduplication, rate limits, severity
    thresholds, and sensible notification grouping.
-   Do not label an incident verified unless the backend says it is
    verified.
-   FCM is a push-notification channel; it is not SMS.
-   SMS must be sent by the backend through the configured provider,
    such as AWS SNS, only where the product's consent and fallback
    policy permits it.
-   Never put AWS credentials or SMS provider secrets in the mobile app.
-   Do not trigger SMS merely because the FCM API accepted a send
    request or because the app did not acknowledge a notification. A
    send acceptance is not proof that the device displayed or the user
    saw the alert.
-   Keep SMS consent/preferences distinct from push-notification
    permission.
-   If SMS is enabled for India, account for applicable sender ID, DLT
    registration, and approved template requirements.
-   Document any missing backend SMS policy or delivery-status
    integration rather than inventing it.

### FR-09 --- Backend integration and offline behavior

-   Create a centralized API client with base URL configuration,
    authentication, timeouts, and consistent error handling.
-   Use typed request and response models.
-   Inspect and integrate the actual existing endpoints.
-   Known backend routes mentioned in project context include:
    -   `GET /health`
    -   `POST /reports`
    -   `GET /incidents`
    -   `GET /incidents/:id`
    -   `POST /incidents/:id/approve`
    -   `POST /incidents/:id/reject`

The approval and rejection routes belong to the operator workflow and
must **not** be exposed in the citizen app.

Potential device-related contracts such as the following are only
proposals until verified in the backend:

-   `POST /devices/register`
-   `DELETE /devices/:deviceId`
-   `PATCH /devices/:deviceId/preferences`
-   `POST /devices/location`

For every missing contract:

1.  Do not fabricate a successful response.
2.  Define a typed client interface/adapter only if useful.
3.  Record the missing endpoint, required request fields, expected
    response, authentication requirement, and backend owner/action in an
    integration document.
4.  Keep the UI functional with explicit unavailable/error states until
    the backend contract is implemented.

Offline behavior:

-   Persist report drafts and pending SOS submissions locally.
-   Retry when connectivity returns.
-   Use idempotency keys for retryable submissions.
-   Avoid duplicate submissions.
-   Distinguish local queueing from server acceptance.
-   Provide visible pending, retrying, failed, and submitted states.
-   Do not store unnecessary sensitive information.
-   Clear or protect locally stored user data appropriately on logout.

### FR-10 --- Security, accessibility, testing, and release readiness

Security: - Store authentication tokens using secure platform storage. -
Never hardcode credentials, API secrets, Firebase service-account keys,
or AWS credentials. - Validate and sanitize user input. - Use HTTPS for
production API traffic. - Do not trust a client-supplied user ID when
associating devices; the backend should derive identity from the
authenticated session. - Minimize retention of precise location and
sensitive report data. - Avoid logging access tokens, phone numbers,
precise coordinates, or full sensitive report payloads.

Accessibility and usability: - Support readable font sizes and
screen-reader labels. - Provide adequate touch targets. - Use clear
contrast and concise emergency language. - Avoid relying on color alone
to communicate status. - Keep SOS prominent and easy to activate. -
Ensure the app remains usable when optional permissions are denied.

Testing: - Add unit tests for validation, state transitions, API
adapters, and idempotency behavior. - Add component or integration tests
for both reporting flows. - Test permission denial and unavailable
location. - Test offline queueing and retry behavior. - Test FCM token
registration and refresh using the available Firebase test setup. - Test
foreground/background notification handling where the environment
permits. - Run lint, type-check, and existing test commands. - Build and
run on an Android emulator or physical Android device when available.

Release: - Document required Firebase Android configuration. - Document
Expo/EAS development-build steps if applicable. - Document environment
variables. - Document known limitations and backend dependencies. - Do
not claim a production-ready build if the app has not been built and
tested.

------------------------------------------------------------------------

## 6. Backend integration principles

The backend is the source of truth for incidents, verification,
dispatch, notification targeting, and delivery policy.

-   The mobile app submits reports and SOS events; it does not approve
    or reject incidents.
-   The backend derives the authenticated user identity from the
    JWT/session.
-   A phone number identifies/authenticates a user; an FCM token
    identifies an app installation/device endpoint.
-   One user may have multiple registered devices.
-   FCM token refresh must update the backend's device record.
-   The backend should invalidate or remove tokens that Firebase reports
    as unregistered/invalid.
-   Geospatial targeting should use a suitable index or query strategy
    rather than scanning every device record.
-   Any alert approval workflow remains in the separate operator
    dashboard/backend.
-   Clearly distinguish report received, incident verified, and
    emergency services dispatched. These are different states.

------------------------------------------------------------------------

## 7. Implementation sequence

Work in the following phases. Finish and verify each phase before moving
on.

### Phase 1 --- Repository and design discovery

-   Inspect the repository and existing architecture.
-   Read the official Stitch CLI documentation.
-   Retrieve the Stitch project and four screens.
-   Preserve and inspect the exports.
-   Record the actual backend API contracts.
-   Produce a concise implementation plan and list of blockers.

### Phase 2 --- Native UI and navigation

-   Set up or adapt the React Native/Expo TypeScript app.
-   Implement design tokens and reusable components.
-   Implement the four primary screens.
-   Add navigation and state management.
-   Compare the result against the actual Stitch references.

### Phase 3 --- Reporting and SOS flows

-   Implement detailed eyewitness reporting.
-   Implement immediate victim SOS.
-   Add validation and submission result states.
-   Add local draft and pending-submission persistence.
-   Add idempotent retry behavior.

### Phase 4 --- Location and voice

-   Implement foreground location and manual fallback.
-   Add permission handling and location freshness/accuracy checks.
-   Implement voice input and transcript editing where supported.
-   Add language handling for Hindi and English where supported.
-   Ensure no optional permission blocks SOS.

### Phase 5 --- FCM and nearby alerts

-   Configure native Firebase Messaging.
-   Implement permission handling and token retrieval.
-   Implement authenticated device registration and token refresh
    synchronization against verified backend contracts.
-   Implement foreground/background notification handling and
    notification-tap routing.
-   Document any missing backend device-registration or targeting
    contract.

### Phase 6 --- Backend and SMS integration

-   Integrate verified report and incident APIs.
-   Keep operator-only APIs out of the citizen app.
-   Integrate SMS preference or status APIs only if they exist.
-   Keep actual SMS sending backend-managed.
-   Document any missing API contracts and required backend work.

### Phase 7 --- Reliability and verification

-   Test offline persistence, retry, and idempotency.
-   Test permission-denied paths.
-   Test notification lifecycle.
-   Run lint, type-check, tests, and Android build.
-   Fix issues found and document anything that cannot be verified.

------------------------------------------------------------------------

## 8. Definition of done

The work is complete only when:

-   [ ] The app is named **Naitra** in the relevant app metadata and
    documentation.
-   [ ] The actual Stitch project has been retrieved or the precise
    access blocker has been documented.
-   [ ] All four specified Stitch screen references have been inspected
    where accessible.
-   [ ] Exactly four primary citizen-app screens are implemented.
-   [ ] The implementation uses native React Native UI, not a WebView
    wrapper.
-   [ ] The detailed eyewitness reporting flow works.
-   [ ] Quick Victim SOS can be submitted without answering questions.
-   [ ] Missing GPS, microphone permission, or optional fields do not
    block SOS.
-   [ ] Submission results reflect actual backend outcomes.
-   [ ] Location permission and fallback states are handled.
-   [ ] Voice input has a manual fallback.
-   [ ] FCM token registration, refresh, and authenticated association
    are implemented against verified contracts.
-   [ ] Nearby alerts are handled by the backend and displayed
    appropriately by the app.
-   [ ] SMS, if enabled, is backend-managed and consent-aware.
-   [ ] Offline submissions are persisted and retried idempotently.
-   [ ] No operator dashboard or operator approval controls are
    included.
-   [ ] No secrets are bundled in the app.
-   [ ] Lint, type-check, tests, and an Android build have been run
    where the environment permits.
-   [ ] README and integration notes explain setup, environment
    variables, Firebase configuration, backend dependencies, and known
    limitations.

------------------------------------------------------------------------

## 9. Final delivery report

At the end, provide a concise but specific report containing:

1.  What was implemented.
2.  Which of the four screens were retrieved and inspected from Stitch.
3.  Which native screens and flows are complete.
4.  Which existing backend endpoints were integrated.
5.  Which required backend contracts are missing or need changes.
6.  FCM implementation status and Firebase setup still required.
7.  SMS integration status and any consent/provider requirements.
8.  Tests, type-checks, lint, and Android build results.
9.  Exact commands to run the app locally.
10. Known limitations and recommended next steps.

Be truthful about what was actually executed and verified. Do not mark a
requirement complete merely because code was drafted.
