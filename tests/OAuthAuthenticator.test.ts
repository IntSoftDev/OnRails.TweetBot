import { OAuthAuthenticator } from '../src/services/OAuthAuthenticator'

/**
 * Unit tests for OAuth 1.0a Authenticator
 * Feature: onrails-auto-tweet
 * Requirements: 4.12
 */
describe('OAuthAuthenticator - Unit Tests', () => {
  const mockConsumerKey = 'test_consumer_key'
  const mockConsumerSecret = 'test_consumer_secret'
  const mockAccessToken = 'test_access_token'
  const mockAccessTokenSecret = 'test_access_token_secret'

  let authenticator: OAuthAuthenticator

  beforeEach(() => {
    authenticator = new OAuthAuthenticator(
      mockConsumerKey,
      mockConsumerSecret,
      mockAccessToken,
      mockAccessTokenSecret
    )
  })

  describe('generateAuthHeader', () => {
    it('should generate OAuth header with all required parameters', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = { text: 'Hello World' }

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      // Verify header format
      expect(authHeader).toMatch(/^OAuth /)

      // Verify all required parameters are present
      expect(authHeader).toContain('oauth_consumer_key=')
      expect(authHeader).toContain('oauth_token=')
      expect(authHeader).toContain('oauth_signature_method=')
      expect(authHeader).toContain('oauth_timestamp=')
      expect(authHeader).toContain('oauth_nonce=')
      expect(authHeader).toContain('oauth_version=')
      expect(authHeader).toContain('oauth_signature=')
    })

    it('should use HMAC-SHA1 signature method', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toContain('oauth_signature_method="HMAC-SHA1"')
    })

    it('should use OAuth version 1.0', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toContain('oauth_version="1.0"')
    })

    it('should include consumer key in header', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toContain(`oauth_consumer_key="${mockConsumerKey}"`)
    })

    it('should include access token in header', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toContain(`oauth_token="${mockAccessToken}"`)
    })

    it('should generate valid timestamp', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const beforeTimestamp = Math.floor(Date.now() / 1000)
      const authHeader = authenticator.generateAuthHeader(method, url, params)
      const afterTimestamp = Math.floor(Date.now() / 1000)

      const timestampMatch = authHeader.match(/oauth_timestamp="(\d+)"/)
      expect(timestampMatch).not.toBeNull()

      if (timestampMatch) {
        const timestamp = parseInt(timestampMatch[1], 10)
        expect(timestamp).toBeGreaterThanOrEqual(beforeTimestamp)
        expect(timestamp).toBeLessThanOrEqual(afterTimestamp + 1)
      }
    })

    it('should generate unique nonce for each request', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const header1 = authenticator.generateAuthHeader(method, url, params)
      const header2 = authenticator.generateAuthHeader(method, url, params)

      const nonce1Match = header1.match(/oauth_nonce="([^"]+)"/)
      const nonce2Match = header2.match(/oauth_nonce="([^"]+)"/)

      expect(nonce1Match).not.toBeNull()
      expect(nonce2Match).not.toBeNull()

      if (nonce1Match && nonce2Match) {
        expect(nonce1Match[1]).not.toBe(nonce2Match[1])
      }
    })

    it('should properly encode special characters in parameters', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {
        text: 'Hello! This has special chars: @#$%^&*()'
      }

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      // Should not throw and should generate valid header
      expect(authHeader).toMatch(/^OAuth /)
      expect(authHeader).toContain('oauth_signature=')
    })

    it('should handle empty parameters', () => {
      const method = 'GET'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toMatch(/^OAuth /)
      expect(authHeader).toContain('oauth_signature=')
    })

    it('should handle multiple parameters', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {
        text: 'Hello',
        reply_to: '123456',
        quote_tweet_id: '789012'
      }

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      expect(authHeader).toMatch(/^OAuth /)
      expect(authHeader).toContain('oauth_signature=')
    })

    it('should sort parameters alphabetically for signature', () => {
      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      
      // Create two requests with same params in different order
      const params1 = { z_param: 'value1', a_param: 'value2', m_param: 'value3' }
      const params2 = { a_param: 'value2', m_param: 'value3', z_param: 'value1' }

      // Mock timestamp and nonce to ensure deterministic signatures
      const originalDateNow = Date.now
      const originalRandomBytes = require('crypto').randomBytes
      
      try {
        // Fix timestamp
        Date.now = jest.fn(() => 1234567890000)
        
        // Fix nonce
        let callCount = 0
        require('crypto').randomBytes = jest.fn(() => {
          callCount++
          return Buffer.from('fixed_nonce_' + callCount)
        })

        const header1 = authenticator.generateAuthHeader(method, url, params1)
        
        // Reset for second call
        callCount = 0
        const header2 = authenticator.generateAuthHeader(method, url, params2)

        // Signatures should be identical since params are the same
        const sig1Match = header1.match(/oauth_signature="([^"]+)"/)
        const sig2Match = header2.match(/oauth_signature="([^"]+)"/)

        expect(sig1Match).not.toBeNull()
        expect(sig2Match).not.toBeNull()

        if (sig1Match && sig2Match) {
          expect(sig1Match[1]).toBe(sig2Match[1])
        }
      } finally {
        // Restore original functions
        Date.now = originalDateNow
        require('crypto').randomBytes = originalRandomBytes
      }
    })

    it('should properly encode special characters according to RFC 3986', () => {
      const authenticator = new OAuthAuthenticator(
        'key!with*special(chars)',
        'secret',
        'token',
        'token_secret'
      )

      const method = 'POST'
      const url = 'https://api.twitter.com/2/tweets'
      const params = {}

      const authHeader = authenticator.generateAuthHeader(method, url, params)

      // Should encode special characters: ! ' ( ) *
      expect(authHeader).toContain('oauth_consumer_key="key%21with%2Aspecial%28chars%29"')
    })

    it('should generate different signatures for different methods', () => {
      const url = 'https://api.twitter.com/2/tweets'
      const params = { text: 'Hello' }

      // Fix timestamp and nonce for deterministic comparison
      const originalDateNow = Date.now
      const originalRandomBytes = require('crypto').randomBytes
      
      try {
        Date.now = jest.fn(() => 1234567890000)
        require('crypto').randomBytes = jest.fn(() => Buffer.from('fixed_nonce'))

        const getHeader = authenticator.generateAuthHeader('GET', url, params)
        
        Date.now = jest.fn(() => 1234567890000)
        require('crypto').randomBytes = jest.fn(() => Buffer.from('fixed_nonce'))
        
        const postHeader = authenticator.generateAuthHeader('POST', url, params)

        const getSig = getHeader.match(/oauth_signature="([^"]+)"/)
        const postSig = postHeader.match(/oauth_signature="([^"]+)"/)

        expect(getSig).not.toBeNull()
        expect(postSig).not.toBeNull()

        if (getSig && postSig) {
          // Signatures should be different for different methods
          expect(getSig[1]).not.toBe(postSig[1])
        }
      } finally {
        Date.now = originalDateNow
        require('crypto').randomBytes = originalRandomBytes
      }
    })

    it('should generate different signatures for different URLs', () => {
      const method = 'POST'
      const params = { text: 'Hello' }

      const originalDateNow = Date.now
      const originalRandomBytes = require('crypto').randomBytes
      
      try {
        Date.now = jest.fn(() => 1234567890000)
        require('crypto').randomBytes = jest.fn(() => Buffer.from('fixed_nonce'))

        const header1 = authenticator.generateAuthHeader(method, 'https://api.twitter.com/2/tweets', params)
        
        Date.now = jest.fn(() => 1234567890000)
        require('crypto').randomBytes = jest.fn(() => Buffer.from('fixed_nonce'))
        
        const header2 = authenticator.generateAuthHeader(method, 'https://api.twitter.com/2/users', params)

        const sig1 = header1.match(/oauth_signature="([^"]+)"/)
        const sig2 = header2.match(/oauth_signature="([^"]+)"/)

        expect(sig1).not.toBeNull()
        expect(sig2).not.toBeNull()

        if (sig1 && sig2) {
          expect(sig1[1]).not.toBe(sig2[1])
        }
      } finally {
        Date.now = originalDateNow
        require('crypto').randomBytes = originalRandomBytes
      }
    })
  })
})
