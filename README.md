# OnRails Auto-Tweet

Azure Timer Function that monitors train delays from the OnRails API and automatically posts tweets when delays are detected or resolved.

## Features

- Monitors multiple train stations for delays to London
- Automatically posts tweets when delays are detected
- Posts resolution tweets when delays are cleared
- Distinguishes between delays and cancellations
- Includes train operator hashtags and mobile app links
- Respects Twitter's 280-character limit with intelligent truncation
- Uses OAuth 1.0a authentication for Twitter API v2
- Property-based testing with 90%+ code coverage

## Prerequisites

- Node.js >= 18.0.0
- Azure Functions Core Tools v4
- Azure subscription (for deployment)
- OnRails API access token
- Twitter Developer account with API credentials (OAuth 1.0a)

## Installation

Install dependencies:
```bash
npm install
```

Install Azure Functions Core Tools (required for local testing):

**macOS (using Homebrew):**
```bash
brew tap azure/functions
brew install azure-functions-core-tools@4
```

**macOS (using npm):**
```bash
npm install -g azure-functions-core-tools@4 --unsafe-perm true
```

**Verify installation:**
```bash
func --version
```

## Configuration

### Required Configuration Keys

Copy `local.settings.json.template` to `local.settings.json` and configure:

#### OnRails API Settings
- `ONRAILS_BASE_URL`: Base URL for OnRails API (e.g., `https://api.onrails.com.au/v1`)
- `ONRAILS_ACCESS_TOKEN`: Your OnRails API access token
- `ONRAILS_STATION_CODES`: Comma-separated list of station codes to monitor (e.g., `BHM,MAN,GLC`)
- `ONRAILS_NUM_ROWS`: Number of delayed trains to fetch per station (e.g., `10`)

#### Twitter API Settings (OAuth 1.0a)
- `TWITTER_CONSUMER_KEY`: Twitter API consumer key (API key)
- `TWITTER_CONSUMER_SECRET`: Twitter API consumer secret (API secret key)
- `TWITTER_ACCESS_TOKEN`: Twitter access token
- `TWITTER_ACCESS_TOKEN_SECRET`: Twitter access token secret

#### Bluesky API Settings (Optional)
- `BLUESKY_IDENTIFIER`: Your Bluesky handle (e.g., `onrailsmobile.bsky.social`)
- `BLUESKY_APP_PASSWORD`: Bluesky app password (generate in Settings → App Passwords)
- `BLUESKY_ENABLED`: Set to `true` to enable Bluesky posting (default: `false`)

**Note:** When Bluesky is enabled, the system posts to both Twitter and Bluesky simultaneously.

#### Tweet Content Settings
- `STATION_HASHTAGS`: JSON object mapping station codes to hashtag arrays
  - Example: `{"BHM":["#BirminghamNewStreet","#WestMidlandsRailway"]}`
- `IOS_APP_LINK`: Link to OnRails iOS app (e.g., `https://apps.apple.com/app/onrails/id123456789`)
- `ANDROID_APP_LINK`: Link to OnRails Android app (e.g., `https://play.google.com/store/apps/details?id=com.onrails.app`)

#### Scheduling
- `POLLING_SCHEDULE`: CRON expression for polling frequency (default: `0 */5 * * * *` = every 5 minutes)

#### Testing
- `DRY_RUN`: Set to `true` to log tweets without posting them (default: `false`)
  - Perfect for testing locally without posting to your real Twitter account
  - Shows exactly what would be tweeted with character counts

### Azure Key Vault Integration

For production deployments, store secrets in Azure Key Vault and reference them:

```json
{
  "TWITTER_CONSUMER_SECRET": "@Microsoft.KeyVault(SecretUri=https://your-keyvault.vault.azure.net/secrets/twitter-consumer-secret/)",
  "TWITTER_ACCESS_TOKEN_SECRET": "@Microsoft.KeyVault(SecretUri=https://your-keyvault.vault.azure.net/secrets/twitter-access-token-secret/)"
}
```

## Development

Build the project:
```bash
npm run build
```

Watch mode for development:
```bash
npm run watch
```

Run locally:
```bash
npm start
```

### Local Testing with Dry Run Mode

To test locally without posting real tweets:

1. Copy the template:
```bash
cp local.settings.json.template local.settings.json
```

2. Set `DRY_RUN` to `true` in `local.settings.json`:
```json
{
  "Values": {
    "DRY_RUN": "true",
    ...
  }
}
```

3. Add your real OnRails API credentials (tweets won't be posted, but delays will be checked)

4. Run the function:
```bash
npm run build && npm start
```

You'll see console output like:
```
[DRY RUN] Would post tweet (156 chars):
🚨 Train delays detected: BHM → LON (5 delays)
#BirminghamNewStreet #WestMidlandsRailway
iOS: https://apps.apple.com/app/onrails/id123456789
Android: https://play.google.com/store/apps/details?id=com.onrails.app
```

### Testing with Real Tweets

To post real tweets, set `DRY_RUN` to `false` and add your Twitter OAuth credentials. Consider using a test Twitter account first.

## Testing

Run all tests:
```bash
npm test
```

Run tests in watch mode:
```bash
npm run test:watch
```

Run tests with coverage:
```bash
npm run test:coverage
```

The test suite includes:
- 126 unit and integration tests
- 27 property-based tests (100 iterations each)
- 90%+ code coverage

## Deployment

### Option 1: Azure CLI

1. Create a Function App:
```bash
az functionapp create \
  --resource-group <resource-group> \
  --consumption-plan-location <location> \
  --runtime node \
  --runtime-version 18 \
  --functions-version 4 \
  --name <function-app-name> \
  --storage-account <storage-account>
```

2. Configure application settings:
```bash
az functionapp config appsettings set \
  --name <function-app-name> \
  --resource-group <resource-group> \
  --settings \
    ONRAILS_BASE_URL="https://api.onrails.com.au/v1" \
    ONRAILS_ACCESS_TOKEN="<your-token>" \
    ONRAILS_STATION_CODES="BHM,MAN,GLC" \
    ONRAILS_NUM_ROWS="10" \
    TWITTER_CONSUMER_KEY="<your-key>" \
    TWITTER_CONSUMER_SECRET="@Microsoft.KeyVault(SecretUri=...)" \
    TWITTER_ACCESS_TOKEN="<your-token>" \
    TWITTER_ACCESS_TOKEN_SECRET="@Microsoft.KeyVault(SecretUri=...)" \
    STATION_HASHTAGS='{"BHM":["#BirminghamNewStreet"]}' \
    IOS_APP_LINK="https://apps.apple.com/app/onrails/id123456789" \
    ANDROID_APP_LINK="https://play.google.com/store/apps/details?id=com.onrails.app" \
    POLLING_SCHEDULE="0 */5 * * * *"
```

3. Deploy the function:
```bash
npm run build
func azure functionapp publish <function-app-name>
```

### Option 2: Azure Portal

1. Create a new Function App in the Azure Portal
2. Choose Node.js 18 runtime
3. Navigate to Configuration → Application Settings
4. Add all required configuration keys from the list above
5. Deploy using VS Code Azure Functions extension or GitHub Actions

### Setting up Azure Key Vault

1. Create a Key Vault:
```bash
az keyvault create \
  --name <keyvault-name> \
  --resource-group <resource-group> \
  --location <location>
```

2. Add secrets:
```bash
az keyvault secret set \
  --vault-name <keyvault-name> \
  --name twitter-consumer-secret \
  --value "<your-secret>"

az keyvault secret set \
  --vault-name <keyvault-name> \
  --name twitter-access-token-secret \
  --value "<your-secret>"
```

3. Grant Function App access to Key Vault:
```bash
az functionapp identity assign \
  --name <function-app-name> \
  --resource-group <resource-group>

az keyvault set-policy \
  --name <keyvault-name> \
  --object-id <function-app-identity> \
  --secret-permissions get
```

## Project Structure

```
src/
├── services/          # Service implementations
│   ├── ConfigurationService.ts
│   ├── DelayMonitor.ts
│   ├── StateManager.ts
│   ├── TweetPublisher.ts
│   └── OAuthAuthenticator.ts
├── models/            # TypeScript interfaces and data models
│   ├── Configuration.ts
│   ├── DelayInfo.ts
│   ├── DelayState.ts
│   ├── OnRailsApiResponse.ts
│   ├── TwitterApiRequest.ts
│   └── I*.ts (service interfaces)
├── utils/             # Utility functions
│   └── ConfigurationError.ts
└── index.ts           # Azure Function entry point

tests/                 # Unit, integration, and property-based tests
```

## How It Works

1. Timer trigger fires every 5 minutes (configurable)
2. For each configured station:
   - Polls OnRails API for delays to London
   - Compares current state with previous state
   - If delays detected or count changed: posts delay tweet
   - If delays resolved: posts resolution tweet
   - Updates state for next check
3. Continues processing all stations even if one fails

## Tweet Format

### Delay Tweet
```
🚨 Train delays detected: BHM → LON (5 delays)
#BirminghamNewStreet #WestMidlandsRailway
iOS: https://apps.apple.com/app/onrails/id123456789
Android: https://play.google.com/store/apps/details?id=com.onrails.app
```

### Resolution Tweet
```
✅ Delays resolved: BHM → LON (service restored)
#BirminghamNewStreet #WestMidlandsRailway
iOS: https://apps.apple.com/app/onrails/id123456789
Android: https://play.google.com/store/apps/details?id=com.onrails.app
```

Tweets are automatically truncated if they exceed 280 characters, preserving essential information (station code, count, emoji) and removing hashtags/links as needed.

## Troubleshooting

### Function not triggering
- Check CRON expression in `POLLING_SCHEDULE` is valid
- Verify function timeout in `host.json` is sufficient (default: 60 seconds)
- Check Azure Functions logs in Application Insights

### Twitter API errors
- Verify OAuth 1.0a credentials are correct
- Check Twitter API rate limits (300 tweets per 3 hours)
- Ensure app has Read and Write permissions

### OnRails API errors
- Verify access token is valid
- Check station codes are correct (3-letter codes)
- Ensure API endpoint is accessible from Azure

### Configuration errors
- Check all required configuration keys are set
- Verify JSON format for `STATION_HASHTAGS`
- Ensure Key Vault references are correct format
- Check Function App has managed identity and Key Vault access

### State not persisting
- State is stored in-memory and resets on cold starts
- This is expected behavior for the MVP
- Consider Azure Table Storage for persistent state in future versions

## License

MIT
