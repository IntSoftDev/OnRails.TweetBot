# Bugfix Requirements Document

## Introduction

The OnRails.TweetBot is consuming excessive X.com API tokens, causing rate limits to be hit. The X.com Free tier allows only 1,500 tweets per month (~50 per day), but the bot's architecture multiplies token consumption through per-train tweeting, overlapping route monitoring, frequent polling, and the absence of any daily tweet budget cap. The bot must be fixed to operate sustainably within the API's Free tier limits.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the `postDelayTweet` method is called with multiple delayed trains THEN the system posts one separate tweet for EACH delayed train in the `trains` array, multiplying API token usage per route check

1.2 WHEN the timer trigger runs every 5 minutes from 06:00-20:00 (168 executions/day) and new delayed trains appear on any of the 21+ monitored routes THEN the system posts tweets for every new train without any daily or hourly tweet cap, allowing unbounded tweet volume

1.3 WHEN the same physical train service appears on overlapping routes (e.g., BTN→VIC exists in STATION_ROUTES as `BTN`, in FIXED_ROUTES as `BTN:VIC`, and in AIRPORT_ROUTES as Brighton-Gatwick) THEN the system uses different state keys (`BTN`, `BTN-VIC`, airport route key) and posts duplicate tweets for the same delayed service from different route perspectives

1.4 WHEN delays resolve across multiple overlapping routes that share the same station THEN the system posts resolution tweets for each route state transition, adding to the daily tweet total without budget consideration

1.5 WHEN the airport status trigger fires 3 times daily across 12 airport routes THEN the system posts additional tweets on top of the delay monitor tweets, with no coordination or shared budget between the two triggers

### Expected Behavior (Correct)

2.1 WHEN multiple delayed trains are detected on a route THEN the system SHALL batch delay information into a single consolidated tweet per route rather than posting one tweet per individual train

2.2 WHEN the bot has reached its daily tweet budget (configurable, default ~50 tweets/day) THEN the system SHALL stop posting tweets to X.com for the remainder of the day, regardless of new delays detected

2.3 WHEN the same train service is delayed and visible across multiple overlapping routes THEN the system SHALL deduplicate by service ID globally (not per-route-key) so that each physical train service is only tweeted about once

2.4 WHEN delays resolve THEN the system SHALL consolidate resolution tweets and count them against the daily tweet budget, avoiding multiple resolution posts for overlapping routes that share the same disruption

2.5 WHEN the airport status trigger and delay monitor both operate within the same day THEN the system SHALL share a common daily tweet budget between all triggers, prioritising delay tweets over scheduled airport status posts when budget is constrained

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a genuinely new delay is detected and the daily tweet budget has not been exhausted THEN the system SHALL CONTINUE TO post a tweet about the disruption to X.com

3.2 WHEN delays are detected THEN the system SHALL CONTINUE TO post to Bluesky (which has no rate limit issues) regardless of X.com tweet budget status

3.3 WHEN the bot is in DRY_RUN mode THEN the system SHALL CONTINUE TO log all tweets that would have been posted without actually calling the X.com API

3.4 WHEN state changes are detected (new delays or resolutions) THEN the system SHALL CONTINUE TO use state management to avoid tweeting about the same already-reported service IDs

3.5 WHEN the bot is outside active hours (before 06:00 or after 20:00) THEN the system SHALL CONTINUE TO skip execution entirely

3.6 WHEN a train's delay is less than 10 minutes and the train is not cancelled THEN the system SHALL CONTINUE TO skip that train (delay threshold filtering preserved)
