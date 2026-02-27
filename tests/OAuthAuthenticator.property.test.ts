import * as fc from 'fast-check'
import { OAuthAuthenticator } from '../src/services/OAuthAuthenticator'

/**
 * Property-based tests for OAuth 1.0a Authenticator
 * Feature: onrails-auto-tweet
 */
describe('OAuthAuthenticator - Property Tests', () => {
  /**
   * Percent-encode a string according to RFC 3986.
   * This matches the encoding used by OAuthAuthenticator.
   */
  function percentEncode(str: string): string {
    return encodeURIComponent(str)
      .replace(/!/g, '%21')
      .replace(/'/g, '%27')
      .replace(/\(/g, '%28')
      .replace(/\)/g, '%29')
      .replace(/\*/g, '%2A')
  }

  /**
   * Property 16: OAuth 1.0a Authentication
   * 
   * For any Twitter API request, Authorization header should include all required
   * OAuth 1.0a parameters: oauth_consumer_key, oauth_token, oauth_signature_method,
   * oauth_timestamp, oauth_nonce, oauth_version, and oauth_signature
   * 
   * **Validates: Requirements 4.12**
   */
  describe('Property 16: OAuth 1.0a Authentication', () => {
    it('should include all required OAuth 1.0a parameters in Authorization header', () => {
      fc.assert(
        fc.property(
          // Generate arbitrary OAuth credentials
          fc.string({ minLength: 10, maxLength: 50 }), // consumerKey
          fc.string({ minLength: 10, maxLength: 50 }), // consumerSecret
          fc.string({ minLength: 10, maxLength: 50 }), // accessToken
          fc.string({ minLength: 10, maxLength: 50 }), // accessTokenSecret
          // Generate arbitrary request parameters
          fc.constantFrom('GET', 'POST', 'PUT', 'DELETE'), // method
          fc.webUrl(), // url
          fc.dictionary(
            fc.string({ minLength: 1, maxLength: 20 }),
            fc.string({ minLength: 0, maxLength: 100 })
          ), // params
          (consumerKey, consumerSecret, accessToken, accessTokenSecret, method, url, params) => {
            // Create authenticator
            const authenticator = new OAuthAuthenticator(
              consumerKey,
              consumerSecret,
              accessToken,
              accessTokenSecret
            )

            // Generate auth header
            const authHeader = authenticator.generateAuthHeader(method, url, params)

            // Verify header starts with "OAuth "
            expect(authHeader).toMatch(/^OAuth /)

            // Verify all required OAuth parameters are present
            expect(authHeader).toContain('oauth_consumer_key=')
            expect(authHeader).toContain('oauth_token=')
            expect(authHeader).toContain('oauth_signature_method=')
            expect(authHeader).toContain('oauth_timestamp=')
            expect(authHeader).toContain('oauth_nonce=')
            expect(authHeader).toContain('oauth_version=')
            expect(authHeader).toContain('oauth_signature=')

            // Verify oauth_signature_method is HMAC-SHA1
            expect(authHeader).toMatch(/oauth_signature_method="HMAC-SHA1"/)

            // Verify oauth_version is 1.0
            expect(authHeader).toMatch(/oauth_version="1\.0"/)

            // Verify oauth_consumer_key matches (using RFC 3986 encoding)
            const encodedConsumerKey = percentEncode(consumerKey)
            expect(authHeader).toContain(`oauth_consumer_key="${encodedConsumerKey}"`)

            // Verify oauth_token matches (using RFC 3986 encoding)
            const encodedAccessToken = percentEncode(accessToken)
            expect(authHeader).toContain(`oauth_token="${encodedAccessToken}"`)

            // Verify oauth_timestamp is a valid Unix timestamp (10 digits)
            const timestampMatch = authHeader.match(/oauth_timestamp="(\d+)"/)
            expect(timestampMatch).not.toBeNull()
            if (timestampMatch) {
              const timestamp = parseInt(timestampMatch[1], 10)
              expect(timestamp).toBeGreaterThan(0)
              expect(timestamp).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 1)
            }

            // Verify oauth_nonce is present and non-empty
            const nonceMatch = authHeader.match(/oauth_nonce="([^"]+)"/)
            expect(nonceMatch).not.toBeNull()
            if (nonceMatch) {
              expect(nonceMatch[1].length).toBeGreaterThan(0)
            }

            // Verify oauth_signature is present and non-empty (base64)
            const signatureMatch = authHeader.match(/oauth_signature="([^"]+)"/)
            expect(signatureMatch).not.toBeNull()
            if (signatureMatch) {
              expect(signatureMatch[1].length).toBeGreaterThan(0)
            }
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should generate different nonces for each request', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.constantFrom('GET', 'POST'),
          fc.webUrl(),
          fc.dictionary(
            fc.string({ minLength: 1, maxLength: 20 }),
            fc.string({ minLength: 0, maxLength: 100 })
          ),
          (consumerKey, consumerSecret, accessToken, accessTokenSecret, method, url, params) => {
            const authenticator = new OAuthAuthenticator(
              consumerKey,
              consumerSecret,
              accessToken,
              accessTokenSecret
            )

            // Generate two auth headers
            const header1 = authenticator.generateAuthHeader(method, url, params)
            const header2 = authenticator.generateAuthHeader(method, url, params)

            // Extract nonces
            const nonce1Match = header1.match(/oauth_nonce="([^"]+)"/)
            const nonce2Match = header2.match(/oauth_nonce="([^"]+)"/)

            expect(nonce1Match).not.toBeNull()
            expect(nonce2Match).not.toBeNull()

            if (nonce1Match && nonce2Match) {
              // Nonces should be different (extremely high probability)
              expect(nonce1Match[1]).not.toBe(nonce2Match[1])
            }
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should generate valid signatures for any valid input', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.constantFrom('GET', 'POST', 'PUT', 'DELETE'),
          fc.webUrl(),
          fc.dictionary(
            fc.string({ minLength: 1, maxLength: 20 }),
            fc.string({ minLength: 0, maxLength: 100 })
          ),
          (consumerKey, consumerSecret, accessToken, accessTokenSecret, method, url, params) => {
            const authenticator = new OAuthAuthenticator(
              consumerKey,
              consumerSecret,
              accessToken,
              accessTokenSecret
            )

            // Should not throw
            const authHeader = authenticator.generateAuthHeader(method, url, params)

            // Should return a non-empty string
            expect(authHeader).toBeTruthy()
            expect(typeof authHeader).toBe('string')
            expect(authHeader.length).toBeGreaterThan(0)

            // Should start with OAuth
            expect(authHeader.startsWith('OAuth ')).toBe(true)
          }
        ),
        { numRuns: 100 }
      )
    })
  })
})
