import * as crypto from 'crypto'
import { IOAuthAuthenticator } from '../models/IOAuthAuthenticator'

/**
 * OAuth 1.0a authenticator for Twitter API requests.
 * 
 * Implements the OAuth 1.0a signature generation process:
 * 1. Generate OAuth parameters (timestamp, nonce, etc.)
 * 2. Create signature base string
 * 3. Generate HMAC-SHA1 signature
 * 4. Format Authorization header
 */
export class OAuthAuthenticator implements IOAuthAuthenticator {
  private readonly consumerKey: string
  private readonly consumerSecret: string
  private readonly accessToken: string
  private readonly accessTokenSecret: string

  constructor(
    consumerKey: string,
    consumerSecret: string,
    accessToken: string,
    accessTokenSecret: string
  ) {
    this.consumerKey = consumerKey
    this.consumerSecret = consumerSecret
    this.accessToken = accessToken
    this.accessTokenSecret = accessTokenSecret
  }

  /**
   * Generate OAuth 1.0a Authorization header for a request.
   * 
   * @param method - HTTP method (e.g., "POST", "GET")
   * @param url - Full request URL
   * @param params - Request parameters to include in signature
   * @returns OAuth Authorization header value
   */
  generateAuthHeader(
    method: string,
    url: string,
    params: Record<string, string>
  ): string {
    // Generate OAuth parameters
    const oauthParams: Record<string, string> = {
      oauth_consumer_key: this.consumerKey,
      oauth_token: this.accessToken,
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
      oauth_nonce: this.generateNonce(),
      oauth_version: '1.0'
    }

    // Combine OAuth params with request params for signature
    const allParams = { ...params, ...oauthParams }

    // Generate signature
    const signature = this.generateSignature(method, url, allParams)
    oauthParams.oauth_signature = signature

    // Format Authorization header
    return this.formatAuthHeader(oauthParams)
  }

  /**
   * Generate a random nonce for OAuth request.
   * Uses base64-encoded random bytes.
   */
  private generateNonce(): string {
    return crypto.randomBytes(32).toString('base64')
  }

  /**
   * Generate HMAC-SHA1 signature for OAuth request.
   * 
   * Process:
   * 1. Create signature base string (METHOD&URL&PARAMS)
   * 2. Create signing key (consumer_secret&token_secret)
   * 3. Generate HMAC-SHA1 signature
   * 4. Base64 encode the signature
   */
  private generateSignature(
    method: string,
    url: string,
    params: Record<string, string>
  ): string {
    // Create signature base string
    const signatureBaseString = this.createSignatureBaseString(method, url, params)

    // Create signing key
    const signingKey = `${this.percentEncode(this.consumerSecret)}&${this.percentEncode(this.accessTokenSecret)}`

    // Generate HMAC-SHA1 signature
    const hmac = crypto.createHmac('sha1', signingKey)
    hmac.update(signatureBaseString)
    return hmac.digest('base64')
  }

  /**
   * Create signature base string for OAuth signature.
   * 
   * Format: METHOD&URL&PARAMS
   * - METHOD: Uppercase HTTP method
   * - URL: Percent-encoded base URL (without query string)
   * - PARAMS: Percent-encoded, sorted, concatenated parameters
   */
  private createSignatureBaseString(
    method: string,
    url: string,
    params: Record<string, string>
  ): string {
    // Sort parameters alphabetically
    const sortedKeys = Object.keys(params).sort()
    
    // Create parameter string
    const paramString = sortedKeys
      .map(key => `${this.percentEncode(key)}=${this.percentEncode(params[key])}`)
      .join('&')

    // Combine into signature base string
    return `${method.toUpperCase()}&${this.percentEncode(url)}&${this.percentEncode(paramString)}`
  }

  /**
   * Format OAuth parameters into Authorization header value.
   * 
   * Format: OAuth oauth_consumer_key="...", oauth_token="...", ...
   */
  private formatAuthHeader(oauthParams: Record<string, string>): string {
    const headerParts = Object.keys(oauthParams)
      .sort()
      .map(key => `${key}="${this.percentEncode(oauthParams[key])}"`)
      .join(', ')
    
    return `OAuth ${headerParts}`
  }

  /**
   * Percent-encode a string according to RFC 3986.
   * 
   * Encodes all characters except: A-Z, a-z, 0-9, -, ., _, ~
   */
  private percentEncode(str: string): string {
    return encodeURIComponent(str)
      .replace(/!/g, '%21')
      .replace(/'/g, '%27')
      .replace(/\(/g, '%28')
      .replace(/\)/g, '%29')
      .replace(/\*/g, '%2A')
  }
}
