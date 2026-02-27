# OnRails Auto-Tweet

Azure Timer Function that monitors train delays from the OnRails API and automatically posts tweets when delays are detected.

## Prerequisites

- Node.js >= 18.0.0
- Azure Functions Core Tools
- Azure subscription (for deployment)

## Installation

```bash
npm install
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

## Configuration

See `local.settings.json` for required configuration keys.

## Project Structure

```
src/
├── services/     # Service implementations
├── models/       # TypeScript interfaces and data models
├── utils/        # Utility functions
└── index.ts      # Azure Function entry point

tests/            # Unit and property-based tests
```
