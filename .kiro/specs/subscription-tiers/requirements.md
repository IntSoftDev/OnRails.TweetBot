# Requirements Document

## Introduction

The On Rails iOS and Android apps currently offer a single subscription tier — "On Rails Pro" at £1.50/month — which unlocks premium features including the journey planner, widgets, and other enhancements. With the introduction of the AI Search feature (which carries a per-query LLM cost of approximately £0.0002/query), the product needs a graded subscription tier system to sustainably fund AI usage while providing an upsell path for engaged users.

The proposed structure introduces three tiers: Free (basic features with 1–2 AI searches/day as a trial), Pro (current £1.50/month with all existing premium features plus 3–5 AI searches/day as an upsell mechanism), and Premium (new tier at approximately £2.50–3.00/month with everything in Pro plus unlimited AI search). Premium replaces Pro — users hold exactly one subscription at a time, not stacked tiers. Existing Pro subscribers retain all current features with no degradation. The system must integrate cleanly with App Store and Google Play subscription management for upgrades, downgrades, and billing.

The current user base is approximately 500–1,000 daily active users with growth ambitions. The tier system must handle migration of existing Pro subscribers gracefully and present clear, non-intrusive paywall UX that drives conversion without harming the free user experience.

## Glossary

- **Tier_System**: The subscription management system that defines, enforces, and tracks the three subscription tiers (Free, Pro, Premium) across the On Rails iOS and Android apps
- **Free_Tier**: The default tier for users without an active subscription, providing access to basic features (departures, delays, basic search) and a limited number of AI searches per day
- **Pro_Tier**: The existing £1.50/month subscription tier providing access to the journey planner, widgets, and other premium features, plus a limited number of AI searches per day
- **Premium_Tier**: A new subscription tier at approximately £2.50–3.00/month providing all Pro_Tier features plus unlimited AI search queries
- **AI_Search_Quota**: The maximum number of AI search queries a user may execute per calendar day, determined by the user's active subscription tier
- **Feature_Gate**: The client-side and server-side mechanism that checks a user's active tier and enables or disables features accordingly
- **Subscription_Store**: The platform-specific subscription management system (App Store for iOS, Google Play for Android) that handles purchase, renewal, upgrade, downgrade, and cancellation of subscriptions
- **Entitlement**: A specific feature or capability unlocked by a subscription tier, verified via the Subscription_Store receipt or token
- **Paywall_Screen**: A UI screen presented to users when they attempt to access a feature not available in their current tier, showing tier comparison and purchase options
- **Migration_Handler**: The server-side process that maps existing Pro subscribers to the correct tier and entitlements when the new tier system is deployed
- **Receipt_Validator**: The server-side component that validates App Store and Google Play purchase receipts to determine a user's active subscription tier
- **Upgrade_Flow**: The in-app process by which a user moves from a lower tier to a higher tier via the Subscription_Store, with prorated billing handled by the platform
- **Downgrade_Flow**: The in-app process by which a user moves from a higher tier to a lower tier, taking effect at the end of the current billing period as managed by the Subscription_Store

## Requirements

### Requirement 1: Tier Structure Definition

**User Story:** As a product owner, I want three clearly defined subscription tiers, so that users have a free entry point, a mid-range option, and a premium option that funds AI search costs.

#### Acceptance Criteria

1. THE Tier_System SHALL define exactly three tiers: Free_Tier, Pro_Tier, and Premium_Tier
2. THE Free_Tier SHALL provide access to departures, delays, basic station search, and nearby stations at no cost
3. THE Pro_Tier SHALL provide access to all Free_Tier features plus the journey planner, home screen widgets, and all other features currently included in the existing On Rails Pro subscription, at a price of £1.50 per month
4. THE Premium_Tier SHALL provide access to all Pro_Tier features plus unlimited AI search queries, at a price between £2.50 and £3.00 per month
5. THE Tier_System SHALL enforce that each user holds exactly one active tier at any time — Premium_Tier replaces Pro_Tier rather than stacking on top of Pro_Tier

### Requirement 2: AI Search Quota Enforcement

**User Story:** As a product owner, I want AI search usage limited by tier, so that the free taste drives conversions while the per-query LLM cost is covered by paying subscribers.

#### Acceptance Criteria

1. WHILE the user is on the Free_Tier, THE Feature_Gate SHALL allow a maximum of 2 AI search queries per calendar day
2. WHILE the user is on the Pro_Tier, THE Feature_Gate SHALL allow a maximum of 5 AI search queries per calendar day
3. WHILE the user is on the Premium_Tier, THE Feature_Gate SHALL allow unlimited AI search queries with no daily cap
4. WHEN a user exceeds the AI_Search_Quota for the Free_Tier or Pro_Tier, THE Feature_Gate SHALL return HTTP 429 with a JSON body containing the tier name, the daily limit, and a message prompting the user to upgrade
5. THE Feature_Gate SHALL reset the AI_Search_Quota counter for each user at midnight UTC each calendar day
6. THE Feature_Gate SHALL track AI_Search_Quota usage by anonymous user identifier without storing query content or personal data

### Requirement 3: Feature Gating

**User Story:** As a commuter, I want to understand which features are available on my current tier, so that I know what I get for free and what requires a subscription.

#### Acceptance Criteria

1. WHILE the user is on the Free_Tier, THE Feature_Gate SHALL disable access to the journey planner, home screen widgets, and all other Pro_Tier-exclusive features
2. WHILE the user is on the Pro_Tier or Premium_Tier, THE Feature_Gate SHALL enable access to the journey planner, home screen widgets, and all Pro_Tier features
3. WHILE the user is on the Free_Tier or Pro_Tier, THE Feature_Gate SHALL display the remaining AI_Search_Quota count in the Search_Prompt UI after each query
4. WHEN a Free_Tier user attempts to access a Pro_Tier-exclusive feature, THE Feature_Gate SHALL present the Paywall_Screen showing the benefits of upgrading to Pro_Tier or Premium_Tier
5. WHEN a Pro_Tier user exhausts the daily AI_Search_Quota, THE Feature_Gate SHALL present an inline upgrade prompt in the Search_Prompt suggesting the Premium_Tier for unlimited AI search
6. THE Feature_Gate SHALL verify the user's active tier on each app launch by validating the subscription receipt with the Receipt_Validator

### Requirement 4: Existing Pro Subscriber Migration

**User Story:** As an existing Pro subscriber, I want to keep all my current features when the new tier system launches, so that I am not penalised for being an early supporter.

#### Acceptance Criteria

1. WHEN the new Tier_System is deployed, THE Migration_Handler SHALL map all existing active Pro subscribers to the Pro_Tier with all current entitlements preserved
2. THE Migration_Handler SHALL ensure that no existing Pro subscriber loses access to any feature they currently have (journey planner, widgets, and all other current Pro features)
3. WHEN an existing Pro subscriber opens the app after the tier system update, THE app SHALL display a one-time informational message explaining the new tier structure and the availability of Premium_Tier as an upgrade option
4. THE Migration_Handler SHALL complete the mapping of existing subscribers without requiring any action from the user — the transition is automatic and seamless
5. IF the Migration_Handler encounters a subscription receipt that cannot be mapped to a tier, THEN THE Migration_Handler SHALL default the user to Pro_Tier and log the anomaly for manual review

### Requirement 5: App Store and Google Play Subscription Integration

**User Story:** As a commuter, I want to purchase, upgrade, or downgrade my subscription through the standard App Store or Play Store flow, so that billing is handled by the platform I trust.

#### Acceptance Criteria

1. THE Tier_System SHALL offer Pro_Tier and Premium_Tier as separate subscription products in both the App Store and Google Play Store
2. WHEN a user purchases a Pro_Tier or Premium_Tier subscription, THE app SHALL send the purchase receipt to the Receipt_Validator for server-side validation before granting entitlements
3. WHEN a Pro_Tier subscriber initiates an upgrade to Premium_Tier, THE Upgrade_Flow SHALL use the platform's native subscription upgrade mechanism (App Store subscription group upgrade or Google Play subscription replacement) with prorated billing handled by the platform
4. WHEN a Premium_Tier subscriber initiates a downgrade to Pro_Tier, THE Downgrade_Flow SHALL use the platform's native downgrade mechanism, with the downgrade taking effect at the end of the current billing period
5. WHILE a downgrade is pending (Premium_Tier to Pro_Tier), THE Tier_System SHALL maintain Premium_Tier entitlements until the current billing period ends
6. WHEN a subscription expires or is cancelled, THE Tier_System SHALL revert the user to the Free_Tier after the paid period ends
7. THE Tier_System SHALL place Pro_Tier and Premium_Tier within the same App Store subscription group and the same Google Play base plan, so that the platform handles upgrade and downgrade billing automatically

### Requirement 6: Receipt Validation

**User Story:** As a product owner, I want server-side receipt validation, so that subscription status is verified securely and cannot be spoofed by modified clients.

#### Acceptance Criteria

1. THE Receipt_Validator SHALL validate App Store receipts using the App Store Server API (v2) and Google Play receipts using the Google Play Developer API
2. WHEN the app launches or returns to the foreground, THE app SHALL send the latest subscription receipt to the Receipt_Validator for validation
3. WHEN the Receipt_Validator confirms an active subscription, THE Receipt_Validator SHALL return the user's active tier (Pro_Tier or Premium_Tier) and the subscription expiry date to the app
4. IF the Receipt_Validator cannot reach the App Store or Google Play API, THEN THE Receipt_Validator SHALL use the most recent cached validation result for up to 24 hours before requiring re-validation
5. IF the Receipt_Validator determines a receipt is invalid or expired, THEN THE Receipt_Validator SHALL return Free_Tier status to the app
6. THE Receipt_Validator SHALL store only the subscription tier, expiry date, and anonymous user identifier — the Receipt_Validator SHALL NOT store raw purchase receipts or payment details

### Requirement 7: Paywall and Upgrade UX

**User Story:** As a commuter, I want a clear and non-intrusive way to see what each tier offers and upgrade if I choose, so that I can make an informed decision without feeling pressured.

#### Acceptance Criteria

1. WHEN the Paywall_Screen is presented, THE Paywall_Screen SHALL display a comparison of all three tiers showing the tier name, monthly price (or "Free"), and a list of included features for each tier
2. THE Paywall_Screen SHALL visually highlight the user's current tier and indicate the recommended upgrade tier
3. WHEN the user taps a subscription option on the Paywall_Screen, THE app SHALL initiate the platform-native purchase flow via the Subscription_Store
4. WHEN a purchase completes successfully, THE app SHALL dismiss the Paywall_Screen and immediately grant the purchased tier's entitlements
5. IF a purchase fails or is cancelled by the user, THEN THE app SHALL return the user to the Paywall_Screen without changing the current tier
6. THE Paywall_Screen SHALL include a "Restore Purchases" button that triggers the platform's subscription restoration flow for users who have previously purchased a subscription on another device
7. THE Paywall_Screen SHALL display the subscription terms (monthly billing, auto-renewal, cancellation policy) and links to the Terms of Service and Privacy Policy as required by App Store and Google Play guidelines

### Requirement 8: AI Search Quota Display

**User Story:** As a commuter, I want to see how many AI searches I have left today, so that I can decide whether to use one now or save it for later.

#### Acceptance Criteria

1. WHILE the user is on the Free_Tier or Pro_Tier, THE Search_Prompt SHALL display the remaining AI_Search_Quota (e.g., "2 of 5 AI searches remaining today") below the search input field
2. WHEN the user submits an AI search query and receives a successful response, THE Search_Prompt SHALL decrement and update the displayed remaining AI_Search_Quota count
3. WHEN the remaining AI_Search_Quota reaches zero, THE Search_Prompt SHALL disable the AI search submit action and display a message indicating the daily limit is reached with an option to upgrade
4. WHILE the user is on the Premium_Tier, THE Search_Prompt SHALL NOT display a quota counter — the Search_Prompt SHALL display an "Unlimited" badge or equivalent indicator instead
5. WHEN the AI_Search_Quota resets at midnight UTC, THE Search_Prompt SHALL update the displayed count on next app launch or foreground event

### Requirement 9: Pricing and Billing

**User Story:** As a product owner, I want clear pricing that covers AI costs and provides value at each tier, so that the business model is sustainable as the user base grows.

#### Acceptance Criteria

1. THE Tier_System SHALL set the Pro_Tier price at £1.50 per month, matching the current On Rails Pro subscription price
2. THE Tier_System SHALL set the Premium_Tier price at £2.99 per month
3. THE Tier_System SHALL support monthly auto-renewing subscriptions only — no annual plans at launch
4. WHEN the app displays pricing, THE app SHALL show prices in the user's local currency as provided by the Subscription_Store (App Store or Google Play), not a hardcoded GBP value
5. THE Tier_System SHALL support introductory offers (e.g., free trial period) for the Premium_Tier as configured in the Subscription_Store

### Requirement 10: Upgrade Prompts and Upsell Triggers

**User Story:** As a product owner, I want contextual upgrade prompts at natural moments, so that users discover the value of higher tiers without being spammed.

#### Acceptance Criteria

1. WHEN a Free_Tier user attempts to use the journey planner, THE Feature_Gate SHALL present the Paywall_Screen with the Pro_Tier and Premium_Tier options
2. WHEN a Free_Tier user exhausts the daily AI_Search_Quota, THE Search_Prompt SHALL display an inline prompt showing the Pro_Tier (more AI searches) and Premium_Tier (unlimited AI searches) upgrade options
3. WHEN a Pro_Tier user exhausts the daily AI_Search_Quota, THE Search_Prompt SHALL display an inline prompt showing the Premium_Tier upgrade option with the price difference from Pro_Tier
4. THE Tier_System SHALL NOT display upgrade prompts more than once per user session for the same trigger event — repeated prompts for the same blocked action within a single session are suppressed
5. WHEN an upgrade prompt is displayed, THE upgrade prompt SHALL include a dismiss option that allows the user to continue using the app without upgrading

### Requirement 11: Subscription Status Persistence and Offline Access

**User Story:** As a commuter, I want my subscription features to work even when I have poor connectivity, so that I can use the journey planner and widgets underground or in signal dead zones.

#### Acceptance Criteria

1. THE app SHALL cache the user's validated subscription tier and expiry date locally on the device after each successful Receipt_Validator response
2. WHILE the device is offline, THE Feature_Gate SHALL use the locally cached subscription tier to determine feature access
3. IF the cached subscription tier has an expiry date that has passed and the device is offline, THEN THE Feature_Gate SHALL continue granting the cached tier's entitlements for a grace period of up to 7 days
4. WHEN the device regains connectivity after the grace period has expired, THE app SHALL re-validate the subscription receipt with the Receipt_Validator and update the cached tier accordingly
5. WHILE the device is offline, THE Feature_Gate SHALL NOT allow AI search queries (AI search requires network connectivity regardless of tier)

### Requirement 12: Analytics and Monitoring

**User Story:** As a product owner, I want visibility into tier distribution, conversion rates, and AI search usage, so that I can make data-driven pricing and feature decisions.

#### Acceptance Criteria

1. THE Tier_System SHALL log anonymised events for: subscription purchase, upgrade, downgrade, cancellation, and renewal
2. THE Tier_System SHALL track daily AI_Search_Quota usage per tier (aggregate counts, not per-user query content) to monitor cost and usage patterns
3. THE Tier_System SHALL track Paywall_Screen impressions and conversion rates (impression → purchase) per trigger point
4. THE Tier_System SHALL track the number of Free_Tier users who hit the daily AI_Search_Quota limit and the percentage who subsequently upgrade
5. WHEN a user upgrades from Pro_Tier to Premium_Tier, THE Tier_System SHALL log the trigger event that preceded the upgrade (e.g., AI quota exhausted, paywall shown from journey planner)
