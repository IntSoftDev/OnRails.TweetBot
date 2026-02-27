/**
 * Service interface for generating OAuth 1.0a signatures for Twitter API.
 * 
 * Responsibilities:
 * - Generate OAuth parameters (timestamp, nonce, etc.)
 * - Create signature base string
 * - Generate HMAC-SHA1 signature
 * - Format Authorization header
 */
export interface IOAuthAuthenticator {
  /**
   * Generate OAuth 1.0a Authorization header for a request.
   * 
   * The header includes:
   * - oauth_consumer_key
   * - oauth_token
   * - oauth_signature_method (HMAC-SHA1)
   * - oauth_timestamp
   * - oauth_nonce
   * - oauth_version (1.0)
   * - oauth_signature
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
  ): string
}
