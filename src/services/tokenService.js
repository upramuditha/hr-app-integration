/**
 * HRAPP OAuth Token Service
 * 
 * Manages OAuth token generation and caching for HRAPP API authentication.
 * 
 * Features:
 * - Token generation via GraphQL mutation
 * - In-memory token caching
 * - Automatic refresh before expiry (5-minute buffer)
 * - Thread-safe token retrieval via singleton pattern
 */

const axios = require('axios');
const { config } = require('../config/env');
const { buildOAuthMutation } = require('../config/hrapp');
const { isExpired } = require('../utils/dateUtil');
const logger = require('../utils/logger');

// Token cache
let cachedToken = null;
let tokenExpiresAt = null;

/**
 * Generate a new OAuth token from HRAPP
 * 
 * @returns {Promise<string>} - Bearer token
 * @throws {Error} - If token generation fails
 */
async function generateToken() {
    const { orgCode, apiKey, secretKey, oauthUrl } = config.hrapp;

    if (!orgCode || !apiKey || !secretKey) {
        throw new Error('HRAPP credentials not configured');
    }

    const mutation = buildOAuthMutation(orgCode, apiKey, secretKey);

    try {
        const response = await axios.post(
            oauthUrl,
            { query: mutation },
            {
                headers: {
                    'Content-Type': 'application/json',
                },
                timeout: 30000, // 30 seconds timeout
            }
        );

        const result = response.data;

        // Check for GraphQL errors
        if (result.errors) {
            const errorMessage = result.errors[0]?.message || 'Unknown error';
            throw new Error(`HRAPP OAuth error: ${errorMessage}`);
        }

        const tokenData = result.data?.generateOAuthToken;

        if (!tokenData?.success) {
            throw new Error(`HRAPP OAuth failed: ${tokenData?.message || 'Unknown error'}`);
        }

        const { bearerToken, expiresIn } = tokenData.data;

        // Cache the token
        cachedToken = bearerToken;
        tokenExpiresAt = expiresIn; // Already a Unix timestamp

        logger.hrapp.tokenGenerated(expiresIn);

        return bearerToken;
    } catch (error) {
        logger.hrapp.apiError('oauth/tokens', error);
        throw error;
    }
}

/**
 * Get a valid OAuth token
 * 
 * Returns cached token if still valid, otherwise generates a new one.
 * Uses a 5-minute buffer before token expiry to ensure tokens are refreshed
 * before they actually expire.
 * 
 * @returns {Promise<string>} - Valid bearer token
 */
async function getToken() {
    // Check if cached token is still valid (with 5-minute buffer)
    if (cachedToken && tokenExpiresAt && !isExpired(tokenExpiresAt, 300)) {
        return cachedToken;
    }

    // Token expired or doesn't exist, generate new one
    if (cachedToken) {
        logger.hrapp.tokenRefreshed();
    }

    return generateToken();
}

/**
 * Force token refresh
 * 
 * Clears the cached token and generates a new one.
 * Use this when receiving 401 Unauthorized responses.
 * 
 * @returns {Promise<string>} - New bearer token
 */
async function refreshToken() {
    cachedToken = null;
    tokenExpiresAt = null;
    return generateToken();
}

/**
 * Get token expiry time
 * 
 * @returns {number|null} - Unix timestamp of expiry, or null if no token
 */
function getTokenExpiry() {
    return tokenExpiresAt;
}

/**
 * Check if token is valid
 * 
 * @returns {boolean} - True if token exists and is not expired
 */
function isTokenValid() {
    return cachedToken !== null && tokenExpiresAt !== null && !isExpired(tokenExpiresAt, 300);
}

/**
 * Clear cached token (for testing or logout)
 */
function clearToken() {
    cachedToken = null;
    tokenExpiresAt = null;
}

module.exports = {
    getToken,
    refreshToken,
    getTokenExpiry,
    isTokenValid,
    clearToken,
};
